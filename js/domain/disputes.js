// Disputes — attendance (LAST session only for students), payment, group faults, grades.
// Staff resolve from the objections desk; admin is read-only.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { groupsInScope, assertGroupScope } from './assignments.js';
import * as notify from './notify.js';
import * as attendance from './attendance.js';
import * as cycles from './cycles.js';
import * as payments from './payments.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const TYPES = {
  attendance: '📸 حضور',
  payment: '💵 دفعة',
  group: '⚠️ عطل في المجموعة',
  grade: '📊 درجة'
};
const KIND_LABEL = { schedule: 'المواعيد', fee: 'الشهرية', grade: 'الصف', center: 'السنتر', squares: 'عدد الحصص', other: 'أخرى' };
function teamLabel(g){ const t = repo.get('users', g?.teacherId); return t?.name ? 'تيم ' + t.name : 'تيم الأستاذ'; }
function staffIds(g){
  const out = [];
  if(g?.teacherId) out.push(g.teacherId);
  for(const u of repo.query('users', x => x.role === 'assistant' && x.active !== false && x.teacherId === g?.teacherId)) out.push(u.id);
  return [...new Set(out)];
}
function pushStaff(g, doc){
  const ids = staffIds(g);
  if(!ids.length) return;
  notify.pushToUsers(ids, {
    title: doc.type === 'attendance' ? '📸 اعتراض حضور جديد' : doc.type === 'payment' ? '💵 بلاغ دفعة جديد' : '⚠️ بلاغ عطل في مجموعة',
    message: (doc.studentName || '') + ' — ' + (g?.name || '') + (doc.date ? ' · ' + doc.date : '') + ' · ' + String(doc.reason || '').slice(0, 90),
    type: 'warning', priority: 'high',
    meta: { event: 'dispute:new', refId: doc.id, groupId: g?.id || null, section: 'objections', url: 'pages/assistant.html#objections' }
  });
}
function base({ studentId, groupId, type, date, reason, extra = {} }){
  const s = repo.get('users', studentId);
  const g = repo.get('groups', groupId);
  const id = uid('dp_');
  const doc = {
    id, studentId, studentName: s?.name || 'طالب', groupId, groupName: g?.name || '',
    type, typeLabel: TYPES[type] || type, date: date || iso(new Date()),
    reason: String(reason || '').trim(), status: 'pending',
    by: auth.getCurrentUser()?.id || studentId, byStudent: true,
    reply: '', resolvedBy: null, resolvedAt: null, at: Date.now(), ...extra
  };
  repo.set('disputes', id, doc);
  EventBus.publish('disputes:changed', { id, type });
  pushStaff(g, doc);
  try { auth.auditLog('dispute-create', id, { type, groupId }); } catch {}
  return doc;
}
/** Student may object to the LAST approved attendance record only. */
export function lastAttendanceDate(sid, gid){
  const rows = repo.query('attendance', a => a.groupId === gid && a.status === 'approved' && (a.records || []).some(r => r.studentId === sid));
  rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return rows[0]?.date || null;
}
export function canDisputeAttendance(sid, gid, date){
  const last = lastAttendanceDate(sid, gid);
  if(!last) return { ok: false, why: 'مفيش حصة مرصودة لسه' };
  if(date !== last) return { ok: false, why: 'الاعتراض على آخر حصة بس (' + last + ')' };
  const open = repo.query('disputes', d => d.studentId === sid && d.groupId === gid && d.type === 'attendance' && d.date === date && d.status === 'pending');
  if(open.length) return { ok: false, why: 'في اعتراض مفتوح على نفس الحصة' };
  return { ok: true, last };
}
export function createAttendanceDispute({ studentId, groupId, date, reason }){
  const me = auth.getCurrentUser();
  if(me?.role === 'parent') throw new Error('ولي الأمر للمتابعة بس — الاعتراض من حساب الطالب 🚫');
  if(!String(reason || '').trim()) throw new Error('اكتب سبب الاعتراض');
  const check = canDisputeAttendance(studentId, groupId, date);
  if(!check.ok) throw new Error(check.why);
  return base({ studentId, groupId, type: 'attendance', date, reason });
}
export function createPaymentDispute({ studentId, groupId, cycle, amount, date, to = 'center', note = '' }){
  const me = auth.getCurrentUser();
  if(me?.role === 'parent') throw new Error('ولي الأمر للمتابعة بس 🚫');
  const amt = Number(amount);
  if(!(amt > 0)) throw new Error('اكتب المبلغ اللي دفعته');
  const open = repo.query('disputes', d => d.studentId === studentId && d.groupId === groupId && d.type === 'payment' && d.status === 'pending' && d.cycle === cycle);
  if(open.length) throw new Error('في بلاغ دفعة مفتوح على نفس الدورة — استنى المراجعة');
  const toLabel = to === 'leader' ? 'الليدر' : to === 'online' ? 'أونلاين/تحويل' : 'السنتر';
  return base({ studentId, groupId, type: 'payment', date, reason: 'دفعت ' + amt + ' ج لـ' + toLabel + (note ? ' — ' + note : ''), extra: { cycle, amount: amt, paidTo: to, note } });
}
export function createGroupDispute({ studentId, groupId, kind = 'other', reason }){
  const me = auth.getCurrentUser();
  if(me?.role === 'parent') throw new Error('ولي الأمر للمتابعة بس 🚫');
  if(!String(reason || '').trim()) throw new Error('اكتب الغلطة');
  return base({ studentId, groupId, type: 'group', reason: '[' + (KIND_LABEL[kind] || kind) + '] ' + reason, extra: { kind } });
}
export function createDispute(data){
  const t = data.type || 'group';
  if(t === 'attendance') return createAttendanceDispute(data);
  if(t === 'payment') return createPaymentDispute(data);
  return base({ ...data, type: t });
}
export function listDisputes(user = auth.getCurrentUser(), { status = null, type = null, groupId = null } = {}){
  const scope = new Set(groupsInScope(user).map(g => g.id));
  const isStaff = ['admin', 'assistant', 'teacher'].includes(user?.role);
  return repo.list('disputes')
    .filter(d => isStaff ? (user.role === 'admin' || scope.has(d.groupId)) : d.studentId === user?.id)
    .filter(d => !status || d.status === status)
    .filter(d => !type || d.type === type)
    .filter(d => !groupId || d.groupId === groupId)
    .sort((a, b) => (b.at || 0) - (a.at || 0));
}
export function get(id){ return repo.get('disputes', id); }
export function counts(user){
  const all = listDisputes(user);
  return { total: all.length, pending: all.filter(d => d.status === 'pending').length, accepted: all.filter(d => d.status === 'accepted').length, rejected: all.filter(d => d.status === 'rejected').length };
}
/** Accept: applies the real fix (attendance mark / payment record) then notifies the student. */
export function acceptDispute(id, { reply = '', markPresent = true, recordPayment = true } = {}){
  const user = auth.getCurrentUser();
  requireCap(user, 'disputeResolve');
  const d = repo.get('disputes', id);
  if(!d) throw new Error('الاعتراض مش موجود');
  if(d.status !== 'pending') throw new Error('الاعتراض اتحسم قبل كده');
  assertGroupScope(user, d.groupId);
  const g = repo.get('groups', d.groupId);
  let applied = '';
  if(d.type === 'attendance' && markPresent){
    const att = attendance.attendanceFor(d.groupId, d.date);
    const records = att?.records?.length
      ? att.records.map(r => r.studentId === d.studentId ? { ...r, status: 'present', via: 'dispute', by: user.id, at: Date.now() } : r)
      : [{ studentId: d.studentId, status: 'present', via: 'dispute', by: user.id, at: Date.now() }];
    const doc = attendance.saveManualAttendance({ groupId: d.groupId, date: d.date, records, by: user.id, source: 'dispute', status: 'approved', via: 'dispute' });
    try { attendance.approveAttendance(doc.id, user.id); } catch {}
    try { cycles.stampDate(d.groupId, d.date, 'normal'); } catch {}
    applied = 'اتعدّل الحضور لحاضر ✅';
  } else if(d.type === 'payment' && recordPayment){
    payments.recordPayment({ studentId: d.studentId, groupId: d.groupId, cycle: d.cycle, amount: d.amount, date: d.date, note: 'اعتراض مقبول — ' + (d.note || d.paidTo || ''), by: user.id });
    applied = 'اتسجّلت الدفعة ' + d.amount + ' ج ✅';
  } else if(d.type === 'group'){
    applied = 'اتقبل البلاغ — صلّح بيانات المجموعة';
  }
  const saved = repo.set('disputes', id, { ...d, status: 'accepted', reply, applied, resolvedBy: user.id, resolvedByName: user.name, resolvedAt: Date.now() });
  notify.push({ targetUserId: d.studentId, title: '✅ اعتراضك اتقبل', message: (TYPES[d.type] || '') + ' — ' + (g?.name || '') + (applied ? ' · ' + applied : '') + (reply ? ' · ' + reply : ''), type: 'success', priority: 'high', meta: { event: 'dispute:resolved', refId: id, groupId: d.groupId, section: 'home' } });
  try { auth.auditLog('dispute-accept', id, { type: d.type, applied }); } catch {}
  EventBus.publish('disputes:changed', { id, resolved: true });
  EventBus.publish('attendance:pending', { groupId: d.groupId });
  EventBus.publish('ledger:refresh', { groupId: d.groupId });
  EventBus.publish('cycle:changed', { groupId: d.groupId });
  return saved;
}
export function rejectDispute(id, reply = ''){
  const user = auth.getCurrentUser();
  requireCap(user, 'disputeResolve');
  const d = repo.get('disputes', id);
  if(!d) throw new Error('الاعتراض مش موجود');
  if(d.status !== 'pending') throw new Error('الاعتراض اتحسم قبل كده');
  assertGroupScope(user, d.groupId);
  if(!String(reply || '').trim()) throw new Error('اكتب سبب الرفض عشان الطالب يفهم');
  const saved = repo.set('disputes', id, { ...d, status: 'rejected', reply, resolvedBy: user.id, resolvedByName: user.name, resolvedAt: Date.now() });
  notify.push({ targetUserId: d.studentId, title: '❌ اعتراضك اترفض', message: (TYPES[d.type] || '') + ' — ' + reply, type: 'warning', priority: 'high', meta: { event: 'dispute:resolved', refId: id, groupId: d.groupId, section: 'home' } });
  try { auth.auditLog('dispute-reject', id, { reply }); } catch {}
  EventBus.publish('disputes:changed', { id, resolved: true });
  return saved;
}
export function resolveDispute(id, status, reply = ''){ return status === 'accepted' ? acceptDispute(id, { reply }) : rejectDispute(id, reply); }
export function removeDispute(id){
  const user = auth.getCurrentUser();
  if(user?.role !== 'admin') throw new Error('للأدمن بس 🚫');
  repo.remove('disputes', id);
  EventBus.publish('disputes:changed', { id, removed: true });
  return true;
}