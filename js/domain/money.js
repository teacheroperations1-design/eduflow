// Financial aggregation. "العدد المتوقع" (expectedStudents) is the planning capacity of a group:
// expected revenue = (expectedStudents + virtual extra) × monthly fee, and the same headcount drives
// the center's expected share and the teacher's expected net. Actual students drive real potential.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import * as cycles from './cycles.js';
import * as payments from './payments.js';

const pad = n => String(n).padStart(2, '0');
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const dayOf = t => { const d = new Date(t || Date.now()); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

export function nowYM(){ const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }

export function perGroup(groups, ym = nowYM()){
  const ymStr = String(ym || nowYM());
  const allPays = repo.list('payments');
  const virtual = repo.list('virtualDue');
  return (groups || []).map(g => {
    const key = cycles.openRangeOf(g).key;
    const fee = payments.feeOf(g);
    const sharePer = Number(g.centerShare) || 0;
    const actualStudents = (g.studentIds || []).length;
    const expectedStudents = Number(g.expectedStudents ?? g.capacity ?? actualStudents) || 0;
    const virtualCount = virtual.filter(v => v.groupId === g.id && v.cycle === key).reduce((s, v) => s + (Number(v.count) || 0), 0);
    const plannedStudents = expectedStudents + virtualCount;

    const collected = round2(allPays.filter(p => p.groupId === g.id && String(p.date || '').startsWith(ymStr)).reduce((s, p) => s + (Number(p.amount) || 0), 0));
    const cycleCollected = round2(allPays.filter(p => p.groupId === g.id && p.cycle === key).reduce((s, p) => s + (Number(p.amount) || 0), 0));

    let arrears = 0;
    for(const sid of (g.studentIds || [])) for(const m of payments.dueMonths(sid, g)) if(m.overdue) arrears += m.rem;
    arrears = round2(arrears);

    const expected = round2(plannedStudents * fee);
    const expectedShare = round2(plannedStudents * sharePer);
    const expectedNet = round2(expected - expectedShare);
    const potential = round2(actualStudents * fee);
    const share = payments.centerShareAmt(g, collected);
    const net = round2(collected - share);
    const gap = round2(Math.max(0, expected - collected));
    const seatsLeft = Math.max(0, expectedStudents - actualStudents);

    return {
      id: g.id, name: g.name, group: g, cycle: key, fee, sharePer,
      students: actualStudents, actualStudents, expectedStudents, virtualCount, plannedStudents,
      capacity: expectedStudents, seatsLeft,
      fillRate: expectedStudents ? Math.round(actualStudents * 100 / expectedStudents) : 0,
      collectRate: expected ? Math.round(collected * 100 / expected) : 0,
      collected, cycleCollected, expected, expectedShare, expectedNet, potential, arrears, share, net, gap
    };
  });
}

export function overview(groups, ym = nowYM()){
  const rows = perGroup(groups, ym);
  const sum = k => round2(rows.reduce((s, r) => s + (Number(r[k]) || 0), 0));
  const expectedStudents = sum('expectedStudents'), actualStudents = sum('actualStudents'), plannedStudents = sum('plannedStudents');
  const expected = sum('expected'), collected = sum('collected');
  return {
    collected, arrears: sum('arrears'), expected, share: sum('share'), net: sum('net'),
    expectedShare: sum('expectedShare'), expectedNet: sum('expectedNet'), potential: sum('potential'),
    expectedStudents, actualStudents, plannedStudents, virtualCount: sum('virtualCount'),
    seatsLeft: sum('seatsLeft'), gap: round2(Math.max(0, expected - collected)),
    fillRate: expectedStudents ? Math.round(actualStudents * 100 / expectedStudents) : 0,
    collectRate: expected ? Math.round(collected * 100 / expected) : 0,
    cycle: cycles.cycKey(cycles.minOpenCycle(groups || []))
  };
}

/* ---------- expenses ---------- */
export function listExpenses(ym, groups = null){
  const gids = groups ? new Set(groups.map(g => g.id)) : null;
  return repo.list('ledgerLog')
    .filter(l => l.action === 'expense')
    .filter(l => !ym || String(l.date || dayOf(l.at)).startsWith(ym))
    .filter(l => !gids || !l.groupId || gids.has(l.groupId))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.at || 0) - (a.at || 0));
}
export function addExpense({ title, amount, date, note = '', groupId = null }){
  const user = auth.getCurrentUser();
  requireCap(user, 'ledgerExpense');
  const t = String(title || '').trim(); const amt = Number(amount);
  if(t.length < 2) throw new Error('اكتب اسم المصروف');
  if(!(amt > 0)) throw new Error('اكتب مبلغ موجب');
  const g = groupId ? repo.get('groups', groupId) : null;
  const id = uid('ex_');
  const doc = { id, action: 'expense', text: t, amount: round2(amt), date: date || cycles.isoToday(), note, groupId: g?.id || null, groupName: g?.name || '', by: user.id, byName: user.name, at: Date.now() };
  repo.set('ledgerLog', id, doc);
  auth.auditLog('expense-add', id, { amount: doc.amount, title: t });
  EventBus.publish('ledger:refresh', { expense: id });
  return doc;
}
export function removeExpense(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'ledgerExpense');
  const l = repo.get('ledgerLog', id);
  if(!l || l.action !== 'expense') throw new Error('المصروف مش موجود');
  repo.remove('ledgerLog', id);
  auth.auditLog('expense-remove', id, { amount: l.amount });
  EventBus.publish('ledger:refresh', { expense: id, removed: true });
  return true;
}
export function treasury(groups, ym = nowYM()){
  const ov = overview(groups, ym);
  const expenses = round2(listExpenses(ym, groups).reduce((s, e) => s + (Number(e.amount) || 0), 0));
  return { ...ov, expenses, balance: round2(ov.collected - ov.share - expenses), projectedBalance: round2(ov.expected - ov.expectedShare - expenses) };
}

/* ---------- movements & series ---------- */
export function movements({ groupId, center, ym, limit = 60 } = {}){
  return repo.list('ledgerLog')
    .filter(l => !groupId || l.groupId === groupId)
    .filter(l => !center || (l.groupId && repo.get('groups', l.groupId)?.center === center))
    .filter(l => !ym || String(l.date || dayOf(l.at)).startsWith(ym))
    .sort((a, b) => (b.at || 0) - (a.at || 0))
    .slice(0, limit);
}
export function monthlySeries(groups, count = 6){
  const gids = new Set((groups || []).map(g => g.id));
  const pays = repo.list('payments').filter(p => gids.has(p.groupId));
  const expected = overview(groups, nowYM()).expected;
  const out = []; const d = new Date();
  for(let i = count - 1; i >= 0; i--){
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const ym = m.getFullYear() + '-' + pad(m.getMonth() + 1);
    out.push({ ym, label: m.toLocaleDateString('ar-EG', { month: 'short' }), total: round2(pays.filter(p => String(p.date || '').startsWith(ym)).reduce((s, p) => s + (Number(p.amount) || 0), 0)), expected });
  }
  return out;
}
export function setExpectedStudents(groupId, count){
  const user = auth.getCurrentUser();
  requireCap(user, 'groupSave');
  const g = repo.get('groups', groupId);
  if(!g) throw new Error('المجموعة مش موجودة');
  const n = Math.max(0, Number(count) || 0);
  if(!n) throw new Error('العدد المتوقع لازم يكون أكبر من صفر');
  const saved = repo.set('groups', groupId, { ...g, expectedStudents: n, capacity: n, updatedAt: Date.now() });
  cycles.logAct('expected-set', { groupId, text: 'العدد المتوقع بقى ' + n + ' طالب' });
  EventBus.publish('groups:changed', { groupId });
  EventBus.publish('ledger:refresh', { groupId });
  return saved;
}