// Settlements — collection cycle independent of group cycles, plus the FINANCE CALENDAR:
// per-platform settlement day, reminder lead, and automatic fee-demand list (warn passed & unpaid).
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { groupsInScope, assertGroupScope } from './assignments.js';
import * as payments from './payments.js';
import * as cycles from './cycles.js';
import { getCenterByName, shareOf } from './centers.js';
import * as notify from './notify.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const todayISO = () => iso(new Date());
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const dayAfter = ds => { const d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + 1); return iso(d); };
export const PRE_SYSTEM = 'pre-system';
const CAL_DEFAULT = { dueDay: 15, remindDaysBefore: 3, feeDemand: true, feeDemandDay: 0, lastDemandRun: null, lastSettleRun: null };

/* ---------------- finance calendar ---------------- */
function meta(){ return repo.get('meta', 'platform') || { id: 'platform' }; }
export function calendar(){ return { ...CAL_DEFAULT, ...(meta().financeCalendar || {}) }; }
export function saveCalendar(patch){
  const user = auth.getCurrentUser();
  requireCap(user, 'platformSettings');
  const cur = calendar();
  const next = {
    ...cur, ...patch,
    dueDay: Math.min(28, Math.max(1, Number(patch.dueDay ?? cur.dueDay) || 15)),
    remindDaysBefore: Math.min(14, Math.max(0, Number(patch.remindDaysBefore ?? cur.remindDaysBefore) || 0)),
    feeDemandDay: Math.min(28, Math.max(0, Number(patch.feeDemandDay ?? cur.feeDemandDay) || 0))
  };
  repo.set('meta', 'platform', { ...meta(), financeCalendar: next });
  try { auth.auditLog('finance-calendar', 'platform', next); } catch {}
  EventBus.publish('notify:policy', { calendar: true });
  return next;
}
export function markRun(kind){
  const cur = calendar();
  const key = kind === 'demand' ? 'lastDemandRun' : 'lastSettleRun';
  repo.set('meta', 'platform', { ...meta(), financeCalendar: { ...cur, [key]: todayISO() } });
}
/** Next settlement date for a center: this month's dueDay if still ahead, else next month. */
export function nextDue(center){
  const cal = calendar();
  const last = lastClosed(center);
  const now = new Date();
  let y = now.getFullYear(), m = now.getMonth();
  const daysIn = (yy, mm) => new Date(yy, mm + 1, 0).getDate();
  let day = Math.min(cal.dueDay, daysIn(y, m));
  let date = iso(new Date(y, m, day));
  if(date < todayISO() || (last && last.to >= date)){
    m += 1; if(m > 11){ m = 0; y += 1; }
    day = Math.min(cal.dueDay, daysIn(y, m));
    date = iso(new Date(y, m, day));
  }
  const days = Math.round((new Date(date + 'T12:00:00') - new Date(todayISO() + 'T12:00:00')) / 86400000);
  return { date, days, soon: days <= cal.remindDaysBefore, cal };
}
/** Every center in scope with its next due, debt and last settlement. */
export function dueBoard(user = auth.getCurrentUser()){
  const names = [...new Set(groupsInScope(user).map(g => g.center).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  return names.map(name => {
    const nd = nextDue(name);
    const last = lastClosed(name);
    return { center: name, doc: getCenterByName(name), next: nd.date, days: nd.days, soon: nd.soon, debt: carriedDebt(name), last, groups: groupsInScope(user).filter(g => (g.center || '') === name).length };
  }).sort((a, b) => a.days - b.days);
}
/** Students whose group warn threshold passed and still owe the current cycle. */
export function demandList(user = auth.getCurrentUser()){
  const out = [];
  for(const g of groupsInScope(user)){
    const key = cycles.openRangeOf(g).key;
    const v = cycles.groupSessions(g.id, key);
    const warnAt = Number(g.warnAt) || 4;
    if(v.complete || v.remaining > warnAt) continue;
    for(const sid of (g.studentIds || [])){
      const rows = payments.dueMonths(sid, g);
      const cur = rows.find(r => r.month === key);
      if(!cur || cur.rem <= 0) continue;
      const s = repo.get('users', sid); if(!s) continue;
      const arrears = round2(rows.filter(r => r.month !== key && r.rem > 0).reduce((x, r) => x + r.rem, 0));
      out.push({ student: s, group: g, cycle: key, rem: cur.rem, paid: cur.paid, fee: cur.fee, arrears, total: round2(cur.rem + arrears), remaining: v.remaining, warnAt });
    }
  }
  return out.sort((a, b) => b.total - a.total);
}
export function sendDemand(rows, { channel = 'app' } = {}){
  const user = auth.getCurrentUser();
  requireCap(user, 'paymentRecord');
  let n = 0;
  for(const r of rows){
    const text = 'تذكير بمستحق مجموعة ' + r.group.name + ' — الدورة ' + r.cycle + ': ' + r.rem + ' ج' + (r.arrears ? ' + متأخرات ' + r.arrears + ' ج (الإجمالي ' + r.total + ' ج)' : '') + '. فاضل ' + r.remaining + ' حصص على نهاية الدورة.';
    if(channel === 'app'){
      const d = notify.pushOncePerUser('demand-' + r.group.id + '-' + r.cycle + '-' + r.student.id, r.student.id, { title: '💰 مطالبة الشهرية', message: text, type: 'warning', priority: 'high', meta: { event: 'payment:reminder', refId: r.group.id, groupId: r.group.id, section: 'home' } });
      if(d) n++;
    } else {
      const ph = String(r.student.parentPhone || r.student.phone || '').replace(/\D/g, '');
      if(ph.length >= 11){ n++; }
    }
  }
  markRun('demand');
  try { auth.auditLog('fee-demand', 'platform', { n, channel }); } catch {}
  return n;
}

/* ---------------- queries ---------------- */
export function list({ center = null, status = null, user = auth.getCurrentUser() } = {}){
  const scope = new Set(groupsInScope(user).map(g => g.center).filter(Boolean));
  return repo.list('settlements')
    .filter(s => user?.role === 'admin' || scope.has(s.center))
    .filter(s => !center || s.center === center)
    .filter(s => !status || s.status === status)
    .sort((a, b) => String(b.to).localeCompare(String(a.to)) || (b.at || 0) - (a.at || 0));
}
export function get(id){ return repo.get('settlements', id); }
export function lastClosed(center){
  return repo.list('settlements').filter(s => s.center === center && s.status === 'closed')
    .sort((a, b) => String(b.to).localeCompare(String(a.to)))[0] || null;
}
export function nextWindow(center, chosenTo){
  const last = lastClosed(center);
  return { from: last ? dayAfter(last.to) : todayISO(), to: chosenTo || todayISO(), isFirst: !last };
}
export function carriedDebt(center){
  return round2(repo.list('settlements').filter(s => s.center === center && s.status === 'closed' && Number(s.debt) > 0).reduce((sum, s) => sum + Number(s.debt || 0), 0));
}
export function debtLines(center){
  return repo.list('settlements').filter(s => s.center === center && s.status === 'closed' && Number(s.debt) > 0)
    .sort((a, b) => String(a.to).localeCompare(String(b.to)))
    .map(s => ({ id: s.id, to: s.to, debt: Number(s.debt), kind: s.kind }));
}
function carriedUnpaid(center, gid){
  const last = lastClosed(center);
  return Number((last?.lines || []).find(l => l.gid === gid)?.unpaidUnreg || 0);
}

/* ---------------- preview ---------------- */
export function preview({ center, from, to, groupIds = null, user = auth.getCurrentUser() } = {}){
  if(!center) throw new Error('اختار السنتر');
  if(!from || !to) throw new Error('حدد التاريخ من ولحد');
  if(from > to) throw new Error('تاريخ البداية بعد النهاية');
  const cDoc = getCenterByName(center);
  let groups = groupsInScope(user).filter(g => (g.center || '') === center);
  if(groupIds?.length) groups = groups.filter(g => groupIds.includes(g.id));
  const lines = groups.map(g => {
    const fee = payments.feeOf(g);
    const sharePer = Number(g.centerShare) || (cDoc ? shareOf(cDoc, g.stage) : 0);
    const ratio = fee > 0 ? sharePer / fee : 0;
    const expected = Number(g.expectedStudents) || 0;
    const registered = (g.studentIds || []).length;
    const reg = payments.registeredCollectedIn(g.id, from, to);
    const unreg = payments.unregisteredCollectedIn(g.id, from, to);
    const collected = round2(reg.amount + unreg.amount);
    const share = round2(collected * ratio);
    const students = (g.studentIds || []).map(sid => {
      const s = repo.get('users', sid);
      const key = cycles.openRangeOf(g).key;
      const rows = payments.dueMonths(sid, g);
      const cur = rows.find(r => r.month === key) || { fee, paid: 0, rem: fee };
      const arrears = round2(rows.filter(r => r.month !== key && r.rem > 0).reduce((x, r) => x + r.rem, 0));
      return { id: sid, name: s?.name || 'طالب', code: s?.code || '', fee: cur.fee, paid: cur.paid, rem: cur.rem, arrears, state: cur.rem === 0 ? 'paid' : cur.paid > 0 ? 'partial' : 'unpaid' };
    });
    return {
      gid: g.id, name: g.name, grade: g.grade || '', fee, sharePer, expected, registered,
      unregistered: Math.max(0, expected - registered),
      paidRegCount: reg.paidCount, paidRegAmount: round2(reg.amount),
      paidUnregCount: unreg.paidCount, paidUnregAmount: round2(unreg.amount),
      unpaidUnreg: unreg.unpaidCount, carriedUnpaidUnreg: carriedUnpaid(center, g.id),
      unpaidRegistered: students.filter(s => s.state !== 'paid').length,
      collected, share, due: round2(collected - share),
      arrearsTotal: round2(students.reduce((x, s) => x + s.arrears, 0)), students, cycle: cycles.openRangeOf(g).key
    };
  });
  const sum = k => round2(lines.reduce((x, l) => x + (Number(l[k]) || 0), 0));
  const total = sum('collected'), share = sum('share');
  const teacherDue = round2(total - share);
  const debt = carriedDebt(center);
  return {
    center, from, to, lines,
    registeredCollected: sum('paidRegAmount'), unregisteredCollected: sum('paidUnregAmount'),
    total, centerShare: share, teacherDue, carriedDebt: debt, debtLines: debtLines(center),
    totalDue: round2(teacherDue + debt),
    expectedTotal: sum('expected'), registeredTotal: sum('registered'), unregisteredTotal: sum('unregistered'),
    paidRegCount: sum('paidRegCount'), paidUnregCount: sum('paidUnregCount'),
    unpaidUnreg: sum('unpaidUnreg'), unpaidRegistered: sum('unpaidRegistered'), arrearsTotal: sum('arrearsTotal')
  };
}

/* ---------------- create / close ---------------- */
export function create(data){
  const user = auth.getCurrentUser();
  requireCap(user, 'settlementManage');
  const p = preview({ ...data, user });
  for(const l of p.lines) assertGroupScope(user, l.gid);
  const id = uid('st_');
  const doc = { id, kind: 'normal', center: p.center, from: p.from, to: p.to, groupIds: p.lines.map(l => l.gid), lines: p.lines, registeredCollected: p.registeredCollected, unregisteredCollected: p.unregisteredCollected, total: p.total, centerShare: p.centerShare, teacherDue: p.teacherDue, carriedDebt: p.carriedDebt, totalDue: p.totalDue, received: 0, debt: p.totalDue, status: 'open', note: String(data.note || ''), by: user.id, byName: user.name, at: Date.now() };
  repo.set('settlements', id, doc);
  auth.auditLog('settlement-create', id, { center: p.center, totalDue: p.totalDue });
  EventBus.publish('ledger:refresh', { settlement: id });
  return doc;
}
export function close(id, { received, note = '' } = {}){
  const user = auth.getCurrentUser();
  requireCap(user, 'settlementManage');
  const s = repo.get('settlements', id);
  if(!s) throw new Error('التسوية مش موجودة');
  if(s.status === 'closed') throw new Error('التسوية مقفولة — مفيش تعديل بأثر رجعي');
  const rec = round2(Math.max(0, Number(received) || 0));
  const debt = round2(Math.max(0, Number(s.totalDue) - rec));
  const saved = repo.set('settlements', id, { ...s, received: rec, debt, status: 'closed', closeNote: note, closedBy: user.id, closedAt: Date.now() });
  const lid = 'll_' + Date.now().toString(36);
  repo.set('ledgerLog', lid, { id: lid, action: 'settlement', text: 'تسوية ' + s.center + ' (' + s.from + ' → ' + s.to + ')', amount: rec, groupId: null, groupName: s.center, by: user.id, byName: user.name, date: s.to, at: Date.now() });
  auth.auditLog('settlement-close', id, { received: rec, debt });
  markRun('settle');
  EventBus.publish('ledger:refresh', { settlement: id });
  return saved;
}
export function reopen(id){
  const user = auth.getCurrentUser();
  if(user?.role !== 'admin') throw new Error('فتح تسوية مقفولة للأدمن بس 🚫');
  const s = repo.get('settlements', id);
  if(!s) throw new Error('مش موجودة');
  const saved = repo.set('settlements', id, { ...s, status: 'open', reopenedBy: user.id, reopenedAt: Date.now() });
  auth.auditLog('settlement-reopen', id, {});
  EventBus.publish('ledger:refresh', { settlement: id });
  return saved;
}
export function remove(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'settlementManage');
  const s = repo.get('settlements', id);
  if(!s) throw new Error('مش موجودة');
  if(s.status === 'closed' && user.role !== 'admin') throw new Error('المقفولة الأدمن بس يمسحها');
  repo.remove('settlements', id);
  EventBus.publish('ledger:refresh', { settlement: id, removed: true });
  return true;
}
export function preSystem({ center, taken = 0, owed = 0, date, note = '' }){
  const user = auth.getCurrentUser();
  requireCap(user, 'settlementManage');
  if(!center) throw new Error('اختار السنتر');
  const t = round2(Math.max(0, Number(taken) || 0));
  const o = round2(Math.max(0, Number(owed) || 0));
  if(!t && !o) throw new Error('اكتب مبلغ مستلم أو دين');
  const d = date || todayISO();
  const id = uid('st_pre_');
  const doc = { id, kind: PRE_SYSTEM, center, from: d, to: d, groupIds: [], lines: [], registeredCollected: 0, unregisteredCollected: 0, total: t, centerShare: 0, teacherDue: t, carriedDebt: 0, totalDue: round2(t + o), received: t, debt: o, status: 'closed', note: note || 'تسوية قبل السيستم', by: user.id, byName: user.name, closedBy: user.id, closedAt: Date.now(), at: Date.now() };
  repo.set('settlements', id, doc);
  const lid = 'll_' + Date.now().toString(36);
  repo.set('ledgerLog', lid, { id: lid, action: 'settlement-pre', text: 'قبل السيستم — ' + center, amount: t, groupId: null, groupName: center, by: user.id, byName: user.name, date: d, at: Date.now() });
  auth.auditLog('settlement-pre-system', id, { taken: t, owed: o });
  EventBus.publish('ledger:refresh', { settlement: id });
  return doc;
}
export function payDebt(id, amount){
  const user = auth.getCurrentUser();
  requireCap(user, 'settlementManage');
  const s = repo.get('settlements', id);
  if(!s) throw new Error('مش موجودة');
  const pay = round2(Math.min(Number(s.debt) || 0, Math.max(0, Number(amount) || 0)));
  if(!pay) throw new Error('اكتب مبلغ موجب');
  const saved = repo.set('settlements', id, { ...s, received: round2(Number(s.received) + pay), debt: round2(Number(s.debt) - pay), debtPaidAt: Date.now() });
  const lid = 'll_' + Date.now().toString(36);
  repo.set('ledgerLog', lid, { id: lid, action: 'settlement-debt-pay', text: 'سداد دين تسوية ' + s.to + ' — ' + s.center, amount: pay, groupName: s.center, by: user.id, byName: user.name, date: todayISO(), at: Date.now() });
  EventBus.publish('ledger:refresh', { settlement: id });
  return saved;
}

/* ---------------- printable tally ---------------- */
export function tallyHTML({ center, from, to, lines, title = 'كشف جرد' }){
  const brand = window.EduFlow?.brand || {};
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const body = lines.map(l => `
    <h2>${esc(l.name)} <small>${esc(l.grade)} · متوقع ${l.expected} · مسجلين ${l.registered} · غير مسجلين ${l.unregistered}</small></h2>
    <table><thead><tr><th>الاسم</th><th>الشهرية</th><th>المدفوع</th><th>المتبقي</th><th>متأخرات سابقة</th><th class="ck">دفع ✔</th></tr></thead>
    <tbody>${l.students.map(s => `<tr class="${s.state}"><td>${esc(s.name)}<small>${esc(s.code)}</small></td><td>${s.fee}</td><td>${s.paid}</td><td>${s.rem}</td><td>${s.arrears || '—'}</td><td class="ck"><span class="box"></span></td></tr>`).join('') || '<tr><td colspan="6">مفيش طلاب مسجلين</td></tr>'}</tbody></table>
    <div class="unreg">غير مسجلين: دفع <b>${l.paidUnregCount}</b> · لسه <b>${l.unpaidUnreg}</b> · محصّل منهم <b>${l.paidUnregAmount}</b> ج
      <span class="boxes">${Array.from({ length: Math.min(40, l.unregistered) }, () => '<span class="box"></span>').join('')}</span></div>
    <div class="sum">محصّل <b>${l.collected}</b> · حق السنتر <b>${l.share}</b> · <b class="due">حق الأستاذ ${l.due}</b> ج</div>`).join('');
  const total = lines.reduce((a, l) => ({ c: a.c + l.collected, s: a.s + l.share, d: a.d + l.due }), { c: 0, s: 0, d: 0 });
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Cairo,Tahoma,sans-serif;padding:18px;color:#111}
h1{font-size:19px;margin-bottom:3px}.sub{font-size:11.5px;color:#555;margin-bottom:14px}
h2{font-size:14px;margin:16px 0 6px;padding-bottom:4px;border-bottom:2px solid #4f46e5}h2 small{font-weight:600;color:#666;font-size:10.5px}
table{width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:6px}
th{background:#eef2ff;padding:6px;border:1px solid #cbd5e1;font-size:10.5px}
td{padding:6px;border:1px solid #cbd5e1}td small{display:block;color:#777;font-size:9.5px}
tr.paid td{background:#f0fdf4}tr.partial td{background:#fffbeb}
.ck{width:52px;text-align:center}.box{display:inline-block;width:15px;height:15px;border:1.6px solid #333;border-radius:3px}
.unreg{font-size:11px;background:#f8fafc;border:1px dashed #94a3b8;padding:6px 9px;margin-bottom:5px}
.boxes{display:inline-flex;gap:3px;flex-wrap:wrap;margin-inline-start:8px;vertical-align:middle}
.sum{font-size:11.5px;text-align:end;margin-bottom:8px}.due{color:#15803d}
.tot{margin-top:16px;padding:10px;border:2px solid #4f46e5;border-radius:8px;font-size:13px;font-weight:800;display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px}
.sign{margin-top:26px;display:flex;gap:40px;font-size:11px;color:#555}.sign div{flex:1;border-top:1px solid #999;padding-top:5px;text-align:center}
@media print{@page{margin:10mm}h2{break-after:avoid}tr{break-inside:avoid}}</style></head><body>
<h1>🧾 ${esc(title)} — ${esc(center)}</h1>
<div class="sub">${esc(brand.name || 'EduFlow')} · الفترة ${esc(from)} → ${esc(to)} · طُبع ${new Date().toLocaleDateString('ar-EG')}</div>
${body}
<div class="tot"><span>إجمالي محصّل: ${total.c} ج</span><span>حق السنتر: ${total.s} ج</span><span class="due">حق الأستاذ: ${total.d} ج</span></div>
<div class="sign"><div>توقيع الأسست</div><div>توقيع السنتر</div></div>
<script>window.onload=()=>setTimeout(()=>window.print(),350)<\/script></body></html>`;
}