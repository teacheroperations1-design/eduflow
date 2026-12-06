// Payments — registered students by name, unregistered headcount by count+amount.
// Collection window queries feed the settlement engine. Partial payments count for their real amount.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { assertGroupScope } from './assignments.js';
import * as cycles from './cycles.js';
import * as notify from './notify.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
export const PRE_SYSTEM = 'pre-system';

export function feeOf(g){ return Number(g?.monthlyFee) || 0; }
export function effFee(student, g){ const c = Number(student?.customFee); return Number.isFinite(c) && c > 0 ? c : feeOf(g); }
export function centerShareAmt(g, amount){
  const fee = feeOf(g);
  if(!(fee > 0)) return 0;
  return round2((Number(amount) || 0) * (Number(g?.centerShare) || 0) / fee);
}
/** Every cycle from 1 → open, with paid / remaining / overdue flags for a registered student. */
export function dueMonths(sid, g){
  if(!g) return [];
  const student = repo.get('users', sid);
  const fee = effFee(student, g);
  const open = cycles.openRangeOf(g);
  const pays = repo.query('payments', p => p.studentId === sid && p.groupId === g.id && !p.unregistered);
  const legacy = repo.query('legacyDue', l => l.studentId === sid && l.groupId === g.id);
  const out = [];
  for(let n = 1; n <= open.n; n++){
    const month = cycles.cycKey(n);
    const sess = cycles.groupSessions(g.id, month);
    const paid = round2(pays.filter(p => p.cycle === month).reduce((s, p) => s + (Number(p.amount) || 0), 0));
    const legacyAmt = round2(legacy.filter(l => l.cycle === month).reduce((s, l) => s + (Number(l.amount) || 0), 0));
    const totalDue = round2(fee + legacyAmt);
    const rem = round2(Math.max(0, totalDue - paid));
    const isPast = n < open.n;
    out.push({ month, n, fee, legacy: legacyAmt, totalDue, paid, rem, isPast, complete: sess.complete, overdue: rem > 0 && (isPast || sess.complete) });
  }
  const pre = round2(legacy.filter(l => l.cycle === PRE_SYSTEM).reduce((s, l) => s + (Number(l.amount) || 0), 0));
  if(pre > 0){
    const paidPre = round2(pays.filter(p => p.cycle === PRE_SYSTEM).reduce((s, p) => s + (Number(p.amount) || 0), 0));
    const rem = round2(Math.max(0, pre - paidPre));
    out.unshift({ month: PRE_SYSTEM, n: 0, fee: 0, legacy: pre, totalDue: pre, paid: paidPre, rem, isPast: true, complete: true, overdue: rem > 0 });
  }
  return out;
}
/* ---------------- registered payments ---------------- */
export function recordPayment({ studentId, groupId, cycle, amount, note = '', date, by }){
  const user = auth.getCurrentUser();
  requireCap(user, 'paymentRecord');
  assertGroupScope(user, groupId);
  const g = repo.get('groups', groupId);
  const s = repo.get('users', studentId);
  if(!g || !s) throw new Error('الطالب أو المجموعة مش موجودين');
  const amt = round2(Number(amount));
  if(!(amt > 0)) throw new Error('اكتب مبلغ موجب');
  const id = uid('pm_');
  const doc = { id, studentId, groupId, cycle: cycle || cycles.openRangeOf(g).key, amount: amt, unregistered: false, date: date || cycles.isoToday(), note, by: by || user.id, byName: user.name, at: Date.now() };
  repo.set('payments', id, doc);
  cycles.logAct('payment', { groupId, amount: amt, text: 'دفعة ' + amt + ' ج — ' + s.name });
  auth.auditLog('payment-record', id, { studentId, amount: amt });
  EventBus.publish('payment:recorded', doc);
  EventBus.publish('ledger:refresh', { groupId });
  notify.push({ targetUserId: studentId, title: '💰 دفعتك اتسجلت', message: amt + ' ج عن ' + doc.cycle + ' — ' + g.name, type: 'success', meta: { event: 'payment:recorded', refId: id, section: 'home' } });
  return doc;
}
export function updatePayment(id, patch){
  const user = auth.getCurrentUser();
  requireCap(user, 'paymentEdit');
  const p = repo.get('payments', id);
  if(!p) throw new Error('الدفعة مش موجودة');
  assertGroupScope(user, p.groupId);
  const next = { ...p, ...patch, id, amount: round2(Number(patch.amount ?? p.amount)), editedBy: user.id, editedAt: Date.now() };
  if(!(next.amount > 0)) throw new Error('المبلغ لازم موجب');
  const saved = repo.set('payments', id, next);
  cycles.logAct('payment-edit', { groupId: p.groupId, amount: next.amount, text: 'تعديل دفعة' });
  EventBus.publish('payment:recorded', { ...saved, edited: true });
  EventBus.publish('ledger:refresh', { groupId: p.groupId });
  return saved;
}
export function removePayment(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'paymentRemove');
  const p = repo.get('payments', id);
  if(!p) throw new Error('الدفعة مش موجودة');
  assertGroupScope(user, p.groupId);
  repo.remove('payments', id);
  cycles.logAct('payment-remove', { groupId: p.groupId, amount: p.amount, text: 'حذف دفعة' });
  EventBus.publish('payment:recorded', { id, removed: true, groupId: p.groupId });
  EventBus.publish('ledger:refresh', { groupId: p.groupId });
  return true;
}
/* ---------------- unregistered headcount payments ---------------- */
/** count paid + amount + how many still unpaid. Names live in the center's paper ledger. */
export function recordUnregistered({ groupId, cycle, count, amount, unpaidCount = 0, note = '', date }){
  const user = auth.getCurrentUser();
  requireCap(user, 'paymentRecord');
  assertGroupScope(user, groupId);
  const g = repo.get('groups', groupId);
  if(!g) throw new Error('المجموعة مش موجودة');
  const c = Math.max(0, Math.floor(Number(count) || 0));
  const amt = round2(Number(amount) || 0);
  const un = Math.max(0, Math.floor(Number(unpaidCount) || 0));
  if(!c && !un) throw new Error('اكتب عدد اللي دفع أو عدد اللي لسه');
  if(c > 0 && !(amt > 0)) throw new Error('اكتب المبلغ المحصّل');
  const cap = Math.max(0, (Number(g.expectedStudents) || 0) - (g.studentIds || []).length);
  if(c + un > cap) throw new Error('العدد (' + (c + un) + ') أكبر من غير المسجلين المتاح (' + cap + ')');
  const id = uid('pmu_');
  const doc = { id, studentId: null, unregistered: true, groupId, cycle: cycle || cycles.openRangeOf(g).key, count: c, amount: amt, unpaidCount: un, date: date || cycles.isoToday(), note, by: user.id, byName: user.name, at: Date.now() };
  repo.set('payments', id, doc);
  cycles.logAct('payment-unreg', { groupId, amount: amt, text: c + ' غير مسجل دفعوا ' + amt + ' ج · لسه ' + un });
  auth.auditLog('payment-unregistered', id, { count: c, amount: amt, unpaidCount: un });
  EventBus.publish('payment:recorded', doc);
  EventBus.publish('ledger:refresh', { groupId });
  return doc;
}
export function updateUnregistered(id, patch){
  const user = auth.getCurrentUser();
  requireCap(user, 'paymentEdit');
  const p = repo.get('payments', id);
  if(!p || !p.unregistered) throw new Error('الدفعة مش موجودة');
  assertGroupScope(user, p.groupId);
  const next = { ...p, ...patch, id, count: Math.max(0, Math.floor(Number(patch.count ?? p.count) || 0)), amount: round2(Number(patch.amount ?? p.amount)), unpaidCount: Math.max(0, Math.floor(Number(patch.unpaidCount ?? p.unpaidCount) || 0)), editedBy: user.id, editedAt: Date.now() };
  const saved = repo.set('payments', id, next);
  EventBus.publish('payment:recorded', { ...saved, edited: true });
  EventBus.publish('ledger:refresh', { groupId: p.groupId });
  return saved;
}
/* ---------------- window queries (settlement engine) ---------------- */
const inWin = (d, from, to) => { const s = String(d || ''); return s >= from && s <= to; };
export function registeredCollectedIn(gid, from, to){
  const rows = repo.query('payments', p => p.groupId === gid && !p.unregistered && inWin(p.date, from, to));
  const byStudent = new Map();
  for(const p of rows) byStudent.set(p.studentId, (byStudent.get(p.studentId) || 0) + Number(p.amount || 0));
  return { amount: round2(rows.reduce((s, p) => s + Number(p.amount || 0), 0)), count: rows.length, paidCount: byStudent.size, rows };
}
export function unregisteredCollectedIn(gid, from, to){
  const rows = repo.query('payments', p => p.groupId === gid && p.unregistered && inWin(p.date, from, to));
  return {
    amount: round2(rows.reduce((s, p) => s + Number(p.amount || 0), 0)),
    paidCount: rows.reduce((s, p) => s + Number(p.count || 0), 0),
    unpaidCount: rows.reduce((s, p) => s + Number(p.unpaidCount || 0), 0),
    rows
  };
}
export function collectedIn(gid, from, to){
  return round2(registeredCollectedIn(gid, from, to).amount + unregisteredCollectedIn(gid, from, to).amount);
}
export function groupPayments(gid, { from, to } = {}){
  return repo.query('payments', p => p.groupId === gid && (!from || inWin(p.date, from, to))).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
/* ---------------- retro / virtual ---------------- */
export function addRetroDue({ studentId, groupId, cycle, preSystem = false, amount, note = '' }){
  const user = auth.getCurrentUser();
  requireCap(user, 'ledgerRetro');
  assertGroupScope(user, groupId);
  const amt = round2(Number(amount));
  if(!(amt > 0)) throw new Error('اكتب مبلغ موجب');
  const id = uid('lg_');
  const doc = { id, studentId, groupId, cycle: preSystem ? PRE_SYSTEM : (cycle || cycles.cycKey(1)), amount: amt, note, by: user.id, at: Date.now() };
  repo.set('legacyDue', id, doc);
  cycles.logAct('legacy-add', { groupId, amount: amt, text: 'مستحق رجعي ' + amt + ' ج' });
  EventBus.publish('ledger:refresh', { groupId });
  return doc;
}
export function removeLegacyDue(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'ledgerRetro');
  const l = repo.get('legacyDue', id);
  if(!l) throw new Error('مش موجود');
  repo.remove('legacyDue', id);
  cycles.logAct('legacy-remove', { groupId: l.groupId, amount: l.amount, text: 'حذف مستحق رجعي' });
  EventBus.publish('ledger:refresh', { groupId: l.groupId });
  return true;
}
export function addVirtualExpectedDue({ groupId, count, note = '' }){
  const user = auth.getCurrentUser();
  requireCap(user, 'ledgerSquare');
  assertGroupScope(user, groupId);
  const c = Math.max(1, Math.floor(Number(count) || 1));
  const g = repo.get('groups', groupId);
  const id = uid('vd_');
  const doc = { id, groupId, cycle: cycles.openRangeOf(g).key, count: c, note, at: Date.now() };
  repo.set('virtualDue', id, doc);
  EventBus.publish('ledger:refresh', { groupId });
  return doc;
}
/* ---------------- standing lists ---------------- */
export function teacherNet(gid, key){
  const g = repo.get('groups', gid);
  const rows = repo.query('payments', p => p.groupId === gid && p.cycle === key);
  const collected = round2(rows.reduce((s, p) => s + Number(p.amount || 0), 0));
  const share = centerShareAmt(g, collected);
  return { collected, share, net: round2(collected - share) };
}
export function lateStudents(groups){
  const out = [];
  for(const g of (groups || [])) for(const sid of (g.studentIds || [])){
    const s = repo.get('users', sid); if(!s) continue;
    for(const m of dueMonths(sid, g)) if(m.overdue) out.push({ student: s, group: g, cycle: m.month, rem: m.rem, paid: m.paid });
  }
  return out.sort((a, b) => b.rem - a.rem);
}
export function warnPassedUnpaid(groups){
  const out = [];
  for(const g of (groups || [])){
    const key = cycles.openRangeOf(g).key;
    const v = cycles.groupSessions(g.id, key);
    if(v.complete || v.remaining > (Number(g.warnAt) || 4)) continue;
    for(const sid of (g.studentIds || [])){
      const row = dueMonths(sid, g).find(r => r.month === key);
      if(row && row.rem > 0){ const s = repo.get('users', sid); if(s) out.push({ student: s, group: g, cycle: key, rem: row.rem, paid: row.paid }); }
    }
  }
  return out;
}