// Operations — briefing, follow-ups, automation rules with run-log + dry preview + manual run,
// platform settings, and a real date-range report engine (collection/attendance/exams/points).
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { applyBranding } from '../core/init.js';
import { SeedManager } from '../core/seed.js';
import { requireCap } from './permissions.js';
import { groupsInScope, studentsInScope, assertGroupScope, studentsOfGroup } from './assignments.js';
import { timeFor, isCancelled } from './schedule-overrides.js';
import { toMin, fmt12 } from './schedule.js';
import * as cycles from './cycles.js';
import * as money from './money.js';
import * as payments from './payments.js';
import * as attendance from './attendance.js';
import * as notify from './notify.js';
import * as wa from './whatsapp.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
export const todayISO = () => iso(new Date());

export const DEFAULT_AUTO_RULES = {
  digest: { enabled: true, hour: 9 },
  sessionReminder: { enabled: false, minutesBefore: 60 },
  paymentReminder: { enabled: false, day: 1, onlyWarnPassed: true }
};
export function getAutoRules(){
  const meta = repo.get('meta', 'platform') || {};
  const r = meta.autoRules || {};
  return {
    digest: { ...DEFAULT_AUTO_RULES.digest, ...(r.digest || {}) },
    sessionReminder: { ...DEFAULT_AUTO_RULES.sessionReminder, ...(r.sessionReminder || {}) },
    paymentReminder: { ...DEFAULT_AUTO_RULES.paymentReminder, ...(r.paymentReminder || {}) }
  };
}
export function saveAutoRules(patch){
  const user = auth.getCurrentUser();
  requireCap(user, 'platformSettings');
  const meta = repo.get('meta', 'platform') || { id: 'platform' };
  const cur = getAutoRules();
  const next = {
    digest: { enabled: !!patch.digest?.enabled, hour: Math.min(23, Math.max(0, Number(patch.digest?.hour ?? cur.digest.hour) || 0)) },
    sessionReminder: { enabled: !!patch.sessionReminder?.enabled, minutesBefore: Math.min(240, Math.max(5, Number(patch.sessionReminder?.minutesBefore ?? cur.sessionReminder.minutesBefore) || 60)) },
    paymentReminder: { enabled: !!patch.paymentReminder?.enabled, day: Math.min(28, Math.max(1, Number(patch.paymentReminder?.day ?? cur.paymentReminder.day) || 1)), onlyWarnPassed: patch.paymentReminder?.onlyWarnPassed !== undefined ? !!patch.paymentReminder.onlyWarnPassed : cur.paymentReminder.onlyWarnPassed }
  };
  repo.set('meta', 'platform', { ...meta, autoRules: next });
  auth.auditLog('auto-rules', 'platform', next);
  EventBus.publish('notify:policy', { autoRules: true });
  return next;
}
/* ---------- run log (stored inside ledgerLog, no new collection) ---------- */
export function logAutoRun(rule, { ok = true, targets = 0, text = '', manual = false } = {}){
  const user = auth.getCurrentUser();
  const id = uid('ar_');
  const doc = { id, action: 'auto-run', rule, ok, targets, manual, text: text || rule, date: todayISO(), by: user?.id || null, byName: user?.name || 'النظام', at: Date.now() };
  repo.set('ledgerLog', id, doc);
  EventBus.publish('ledger:refresh', { autoRun: id });
  return doc;
}
export function autoLog(limit = 30){
  return repo.list('ledgerLog').filter(l => l.action === 'auto-run').sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, limit);
}
/** Who would receive this rule right now — no sending. */
export function previewRule(rule, user = auth.getCurrentUser()){
  const groups = groupsInScope(user);
  if(rule === 'digest'){
    const staff = repo.query('users', u => u.active !== false && ['admin', 'assistant', 'teacher'].includes(u.role) && (u.role === 'admin' || groups.some(g => g.teacherId === (u.role === 'assistant' ? u.teacherId : u.id))));
    return { count: staff.length, sample: staff.slice(0, 6).map(u => u.name), label: 'بريفينج للموظفين' };
  }
  if(rule === 'sessionReminder'){
    const r = getAutoRules().sessionReminder;
    const d = todayISO(); const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
    const hits = [];
    for(const g of groups){
      const t = timeFor(g, d); if(!t || isCancelled(d, g.id)) continue;
      const diff = toMin(t) - nowMin;
      if(diff > 0 && diff <= r.minutesBefore) hits.push({ g, diff });
    }
    const ids = new Set(); hits.forEach(h => (h.g.studentIds || []).forEach(s => ids.add(s)));
    return { count: ids.size, sample: hits.slice(0, 6).map(h => h.g.name + ' بعد ' + h.diff + ' د'), label: 'تذكير قبل الحصة' };
  }
  const r = getAutoRules().paymentReminder;
  const rows = r.onlyWarnPassed ? payments.warnPassedUnpaid(groups) : payments.lateStudents(groups);
  return { count: rows.length, sample: rows.slice(0, 6).map(x => x.student.name + ' · ' + x.rem + ' ج'), label: 'تذكير الدفعات' };
}
export function runRuleNow(rule, user = auth.getCurrentUser()){
  requireCap(user, 'platformSettings');
  const groups = groupsInScope(user);
  if(rule === 'digest'){
    const b = briefing(user);
    const p = b.pending;
    const parts = ['حصص النهاردة: ' + b.today.length, 'محصّل اليوم: ' + b.collectedToday + ' ج', 'متأخرات: ' + b.arrears + ' ج'];
    const pend = [];
    if(p.attendance) pend.push(p.attendance + ' حضور');
    if(p.settle) pend.push(p.settle + ' تسوية');
    if(p.requests) pend.push(p.requests + ' تسجيل');
    if(p.disputes) pend.push(p.disputes + ' اعتراض');
    if(p.store) pend.push(p.store + ' استبدال');
    if(pend.length) parts.push('مستني: ' + pend.join(' · '));
    const doc = notify.push({ targetUserId: user.id, title: '📊 بريفينج دلوقتي', message: parts.join(' — '), type: 'info', meta: { event: 'digest:daily', section: 'ops', url: 'pages/assistant.html#ops' } });
    logAutoRun('digest', { ok: !!doc, targets: 1, text: 'بريفينج يدوي لموظف واحد', manual: true });
    return { ok: !!doc, targets: 1, message: doc ? 'وصلك البريفينج في الجرس 📊' : 'السياسة مانعة الإشعار ده لدورك' };
  }
  if(rule === 'sessionReminder'){
    const pv = previewRule('sessionReminder', user);
    const r = getAutoRules().sessionReminder;
    const d = todayISO(); const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
    let n = 0;
    for(const g of groups){
      const t = timeFor(g, d); if(!t || isCancelled(d, g.id)) continue;
      const diff = toMin(t) - nowMin;
      if(diff <= 0 || diff > r.minutesBefore) continue;
      for(const sid of (g.studentIds || [])){
        const doc = notify.pushOnce('sess-manual-' + g.id + '-' + d + '-' + sid, { targetUserId: sid, title: '⏰ حصتك قربت!', message: g.name + ' النهاردة ' + t + ' — يلا جهّز نفسك 🎒', type: 'warning', meta: { event: 'session:reminder', refId: g.id, section: 'home' } });
        if(doc) n++;
      }
    }
    logAutoRun('sessionReminder', { ok: true, targets: n, text: 'تذكير حصص يدوي — ' + n + ' طالب', manual: true });
    return { ok: true, targets: n, message: n ? 'ات بعت تذكير لـ ' + n + ' طالب ⏰' : 'مفيش حصص في نافذة التذكير دلوقتي (' + pv.count + ' متوقع)' };
  }
  const queued = wa.autoQueueOverdue(groups);
  logAutoRun('paymentReminder', { ok: true, targets: queued, text: 'تذكير دفعات يدوي — ' + queued + ' رسالة في الطابور', manual: true });
  return { ok: true, targets: queued, message: queued ? 'اتحطّ ' + queued + ' رسالة في طابور الواتساب 📦' : 'مفيش متأخرين بعد الإنذار دلوقتي' };
}

/* ---------- platform settings ---------- */
export function getPlatformSettings(){ return repo.get('meta', 'platform') || { id: 'platform' }; }
export function savePlatformSettings(patch){
  const user = auth.getCurrentUser();
  requireCap(user, 'platformSettings');
  const meta = getPlatformSettings();
  const next = { ...meta, ...patch, id: 'platform', branding: { ...(meta.branding || {}), ...(patch.branding || {}) } };
  if(next.branding.supportPhone) next.supportPhone = next.branding.supportPhone;
  if(next.branding.name) next.name = next.branding.name;
  if(next.branding.company) next.company = next.branding.company;
  repo.set('meta', 'platform', next);
  auth.auditLog('platform-settings', 'platform', Object.keys(patch));
  EventBus.publish('notify:policy', { platform: true });
  return next;
}
export async function setDemoAccounts(enabled){
  const user = auth.getCurrentUser();
  requireCap(user, 'platformSettings');
  savePlatformSettings({ enableDemoAccounts: !!enabled });
  if(enabled){ const seeder = new SeedManager(repo); await seeder.seedIfNeeded(); }
  EventBus.publish('users:changed', { demo: !!enabled });
  return getPlatformSettings().enableDemoAccounts;
}
export async function applyAdapter(cfg){
  const user = auth.getCurrentUser();
  requireCap(user, 'platformSettings');
  if(cfg.kind === 'rest' && !cfg.baseUrl) throw new Error('لازم Base URL للـ REST');
  if(cfg.kind === 'firebase' && (!cfg.projectId || !cfg.apiKey)) throw new Error('لازم Project ID و API Key لـ Firebase');
  const res = await repo.useAdapter(cfg);
  auth.auditLog('adapter-change', 'platform', res);
  EventBus.publish('seed:added', { adapter: res.kind });
  return res;
}

/* ---------- sessions & briefing ---------- */
export function todaySessions(user = auth.getCurrentUser()){
  const date = todayISO();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return groupsInScope(user).map(g => {
    const t = timeFor(g, date);
    if(!t) return null;
    const start = toMin(t);
    const cancelled = isCancelled(date, g.id);
    const status = cancelled ? 'cancelled' : nowMin < start ? 'upcoming' : nowMin <= start + (Number(g.duration) || 60) ? 'live' : 'done';
    return { group: g, date, time: t, timeLabel: fmt12(t), start, status, students: (g.studentIds || []).length, fee: Number(g.monthlyFee) || 0 };
  }).filter(Boolean).sort((a, b) => a.start - b.start);
}
export function nextSession(user = auth.getCurrentUser()){
  const date = todayISO();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const upcoming = todaySessions(user).filter(s => s.status === 'upcoming' && s.start >= nowMin);
  if(upcoming.length) return { ...upcoming[0], inMin: upcoming[0].start - nowMin };
  for(let i = 1; i <= 7; i++){
    const d = new Date(now); d.setDate(d.getDate() + i);
    const ds = iso(d);
    for(const g of groupsInScope(user)){
      const t = timeFor(g, ds);
      if(t) return { group: g, date: ds, time: t, timeLabel: fmt12(t), start: toMin(t), status: 'upcoming', inMin: i * 1440 + toMin(t) - nowMin, students: (g.studentIds || []).length, fee: Number(g.monthlyFee) || 0 };
    }
  }
  return null;
}
export function briefing(user = auth.getCurrentUser()){
  const groups = groupsInScope(user);
  const gids = new Set(groups.map(g => g.id));
  const date = todayISO();
  const ym = date.slice(0, 7);
  const pendingAtt = repo.list('attendance').filter(a => a.status === 'pending' && gids.has(a.groupId)).length;
  const pendingReq = repo.list('requests').filter(r => r.status === 'pending').length;
  const pendingDisputes = repo.list('disputes').filter(d => d.status === 'pending' && (gids.has(d.groupId) || d.type === 'group')).length;
  const pendingLeader = repo.list('leaderPayments').filter(p => p.status === 'pending' && gids.has(p.groupId)).length;
  const pendingBarcode = repo.list('barcodeRequests').filter(b => b.status === 'pending').length;
  const pendingStore = repo.list('storeOrders').filter(o => o.status === 'pending').length;
  const collectedToday = repo.list('payments').filter(p => p.date === date && gids.has(p.groupId)).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const ov = money.overview(groups, ym);
  const settle = groups.reduce((s, g) => s + cycles.pendingSessionDates(g).length, 0);
  return {
    date, groups: groups.length, students: studentsInScope(user).length,
    collectedToday, collectedMonth: ov.collected, arrears: ov.arrears, expected: ov.expected,
    today: todaySessions(user), next: nextSession(user),
    pending: { attendance: pendingAtt, requests: pendingReq, disputes: pendingDisputes, leaderPayments: pendingLeader, barcode: pendingBarcode, store: pendingStore, settle },
    pendingTotal: pendingAtt + pendingReq + pendingDisputes + pendingLeader + pendingBarcode + pendingStore
  };
}

/* ---------- follow-ups ---------- */
export function listFollowUps(user = auth.getCurrentUser(), status){
  const gids = new Set(groupsInScope(user).map(g => g.id));
  return repo.list('followUps')
    .filter(f => (user?.role === 'admin' || gids.has(f.groupId)) && (!status || f.status === status))
    .sort((a, b) => (a.dueAt || a.at || 0) - (b.dueAt || b.at || 0));
}
export function addFollowUp({ studentId, groupId, note, dueAt }){
  const user = auth.getCurrentUser();
  requireCap(user, 'opsFollowUp');
  assertGroupScope(user, groupId);
  if(!String(note || '').trim()) throw new Error('اكتب الملاحظة');
  const id = uid('fu_');
  const doc = { id, studentId: studentId || null, groupId, note: String(note).trim(), dueAt: dueAt || null, status: 'open', by: user.id, at: Date.now() };
  repo.set('followUps', id, doc);
  EventBus.publish('requests:changed', { followUp: id });
  return doc;
}
export function setFollowUpStatus(id, status){
  const user = auth.getCurrentUser();
  requireCap(user, 'opsFollowUp');
  const f = repo.get('followUps', id);
  if(!f) throw new Error('المتابعة مش موجودة');
  const saved = repo.set('followUps', id, { ...f, status, doneAt: status === 'done' ? Date.now() : null });
  EventBus.publish('requests:changed', { followUp: id });
  return saved;
}
export function removeFollowUp(id){
  requireCap(auth.getCurrentUser(), 'opsFollowUp');
  repo.remove('followUps', id);
  EventBus.publish('requests:changed', { followUp: id, removed: true });
  return true;
}

/* ---------- date-range reporting ---------- */
export function rangeReport({ from, to, user = auth.getCurrentUser() } = {}){
  const groups = groupsInScope(user);
  const gids = new Set(groups.map(g => g.id));
  const a = from || iso(new Date(Date.now() - 29 * 86400000));
  const b = to || todayISO();
  const inRange = ds => ds >= a && ds <= b;
  const pays = repo.list('payments').filter(p => gids.has(p.groupId) && inRange(String(p.date || '')));
  const collected = round2(pays.reduce((s, p) => s + (Number(p.amount) || 0), 0));
  const share = round2(pays.reduce((s, p) => s + payments.centerShareAmt(repo.get('groups', p.groupId), p.amount), 0));
  const expenses = round2(repo.list('ledgerLog').filter(l => l.action === 'expense' && inRange(String(l.date || '')) && (!l.groupId || gids.has(l.groupId))).reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const atts = repo.list('attendance').filter(x => x.status === 'approved' && gids.has(x.groupId) && inRange(String(x.date || '')));
  let present = 0, total = 0;
  for(const x of atts) for(const r of (x.records || [])){ total++; if(r.status !== 'absent') present++; }
  const attempts = repo.list('examAttempts').filter(x => x.refType !== 'practice' && x.status === 'released' && gids.has(x.groupId) && inRange(iso(new Date(x.at))));
  const pointsRows = repo.list('manualPoints').filter(p => p.points > 0 && inRange(iso(new Date(p.at))) && studentsInScope(user).some(s => s.id === p.studentId));
  const arrears = [];
  for(const g of groups) for(const sid of (g.studentIds || [])){
    const s = repo.get('users', sid); if(!s) continue;
    const rem = round2(payments.dueMonths(sid, g).filter(m => m.overdue).reduce((x, m) => x + m.rem, 0));
    if(rem > 0) arrears.push({ student: s, group: g, rem });
  }
  arrears.sort((x, y) => y.rem - x.rem);
  const perGroup = groups.map(g => {
    const gp = pays.filter(p => p.groupId === g.id);
    const ga = atts.filter(x => x.groupId === g.id);
    let p2 = 0, t2 = 0;
    for(const x of ga) for(const r of (x.records || [])){ t2++; if(r.status !== 'absent') p2++; }
    const gCollected = round2(gp.reduce((s, p) => s + (Number(p.amount) || 0), 0));
    const fee = payments.feeOf(g);
    const exp = Number(g.expectedStudents || 0);
    return {
      group: g, name: g.name, teacher: repo.get('users', g.teacherId)?.name || '—', center: g.center || '',
      students: (g.studentIds || []).length, expected: exp, fee,
      monthTarget: round2(exp * fee), collected: gCollected, payments: gp.length,
      share: round2(gp.reduce((s, p) => s + payments.centerShareAmt(g, p.amount), 0)),
      sessions: ga.length, attendancePct: t2 ? Math.round(p2 * 100 / t2) : 0,
      exams: attempts.filter(x => x.groupId === g.id).length
    };
  }).sort((x, y) => y.collected - x.collected);
  return {
    from: a, to: b, days: Math.max(1, Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 86400000) + 1),
    groups: groups.length, students: studentsInScope(user).length,
    collected, share, net: round2(collected - share), expenses, balance: round2(collected - share - expenses),
    paymentsCount: pays.length, sessions: atts.length, attendancePct: total ? Math.round(present * 100 / total) : 0,
    exams: attempts.length, examAvg: attempts.length ? Math.round(attempts.reduce((s, x) => s + (x.pct || 0), 0) / attempts.length) : 0,
    pointsGiven: pointsRows.reduce((s, p) => s + p.points, 0),
    arrearsTotal: round2(arrears.reduce((s, x) => s + x.rem, 0)), arrears, perGroup,
    monthTarget: round2(groups.reduce((s, g) => s + (Number(g.expectedStudents || 0) * payments.feeOf(g)), 0))
  };
}
export function dailySeries({ from, to, user = auth.getCurrentUser() } = {}){
  const a = from || iso(new Date(Date.now() - 29 * 86400000));
  const b = to || todayISO();
  const gids = new Set(groupsInScope(user).map(g => g.id));
  const pays = repo.list('payments').filter(p => gids.has(p.groupId));
  const out = [];
  const start = new Date(a + 'T12:00');
  const end = new Date(b + 'T12:00');
  for(let d = new Date(start), guard = 0; d <= end && guard < 120; d.setDate(d.getDate() + 1), guard++){
    const ds = iso(d);
    out.push({ date: ds, label: ds.slice(8) + '/' + ds.slice(5, 7), total: round2(pays.filter(p => String(p.date || '') === ds).reduce((s, p) => s + (Number(p.amount) || 0), 0)) });
  }
  return out;
}
export { applyBranding };