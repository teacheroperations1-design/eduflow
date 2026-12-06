// Groups — expectedStudents is the TOTAL capacity (registered + unregistered).
// Unregistered headcount is derived. If real registrations exceed it, it auto-raises.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { groupsInScope, assertGroupScope, getAssignment, enrollStudent, unenrollStudent } from './assignments.js';
import { getCenterByName, shareOf } from './centers.js';
import { DAYS, schedulesOf } from './schedule.js';
import { plannedInMonth } from './schedule-overrides.js';
import { assignLeader } from './leaders.js';
import * as cycles from './cycles.js';
import * as payments from './payments.js';
import { nowYM } from './money.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clean = s => String(s ?? '').trim();

export function listGroups(user = auth.getCurrentUser()){ return groupsInScope(user).sort((a, b) => clean(a.name).localeCompare(clean(b.name), 'ar')); }
export function getGroup(id){ return repo.get('groups', id); }
export function slotsFor(duration){ return Number(duration) === 120 ? 1 : 2; }
export function sessionsFor(duration){ return Number(duration) === 120 ? 4 : 8; }
export const unregisteredCount = g => Math.max(0, (Number(g?.expectedStudents) || 0) - ((g?.studentIds || []).length));
export function buildSchedules(duration, slots = [], prev = []){
  const n = slotsFor(duration);
  const base = slots[0] || prev[0] || { day: 'Saturday', time: '16:00' };
  const out = [{ day: base.day || 'Saturday', time: base.time || '16:00' }];
  if(n === 2){
    const i = DAYS.findIndex(d => d.en === out[0].day);
    const second = slots[1] || prev[1];
    const day = second?.day && second.day !== out[0].day ? second.day : DAYS[(Math.max(0, i) + 3) % 7].en;
    out.push({ day, time: second?.time || out[0].time });
  }
  return out;
}
export function feeBreakdown(g){
  const fee = Number(g?.monthlyFee) || 0;
  const share = Number(g?.centerShare) || 0;
  return { fee, centerShare: share, teacherNet: Math.max(0, fee - share) };
}
export function saveGroup(data){
  const user = auth.getCurrentUser();
  requireCap(user, 'groupSave');
  const id = data.id || uid('g_');
  const prev = repo.get('groups', id);
  if(prev) assertGroupScope(user, id);
  const name = clean(data.name ?? prev?.name);
  if(name.length < 3) throw new Error('اكتب اسم المجموعة (3 أحرف على الأقل)');
  const center = clean(data.center ?? prev?.center);
  if(!center) throw new Error('اختار السنتر');
  const centerDoc = getCenterByName(center);
  if(!centerDoc) throw new Error('السنتر ده مش موجود — ضيفه الأول');
  const grade = clean(data.grade ?? prev?.grade);
  if(!grade) throw new Error('اختار الصف الدراسي');
  const stage = clean(data.stage ?? prev?.stage) || (grade.includes('ابتدائي') ? 'ابتدائي' : grade.includes('إعدادي') ? 'إعدادي' : 'ثانوي');
  const fee = Number(data.monthlyFee ?? prev?.monthlyFee);
  if(!(fee > 0)) throw new Error('اكتب الشهرية (أكبر من صفر)');
  const duration = Number(data.duration ?? prev?.duration) === 120 ? 120 : 60;
  let teacherId = prev?.teacherId || data.teacherId;
  if(user.role === 'assistant') teacherId = getAssignment(user.id);
  else if(user.role === 'teacher') teacherId = user.id;
  if(!teacherId) throw new Error('مفيش أستاذ مرتبط بالحساب ده');
  const rawSlots = Array.isArray(data.schedules) ? data.schedules.filter(s => s && s.day && s.time) : [];
  const schedules = buildSchedules(duration, rawSlots, prev ? schedulesOf(prev) : []);
  const link = clean(data.whatsappLink ?? prev?.whatsappLink);
  if(link && !/^https?:\/\/(chat\.whatsapp\.com|whatsapp\.com)\//i.test(link)) throw new Error('حط رابط جروب واتساب صحيح 🔗');
  const studentIds = prev?.studentIds || [];
  // TOTAL capacity: never below the real registered count
  const asked = Number(data.expectedStudents ?? prev?.expectedStudents ?? 0) || 0;
  const expected = Math.max(asked, studentIds.length);
  let leaderId = data.leaderId !== undefined ? data.leaderId : (prev?.leaderId || null);
  if(leaderId && !studentIds.includes(leaderId)) leaderId = null;
  const doc = {
    ...prev, id, name, teacherId, center, centerShare: shareOf(centerDoc, stage),
    stage, grade, monthlyFee: fee, feeMode: data.feeMode ?? prev?.feeMode ?? 'total',
    duration, sessionsPerMonth: sessionsFor(duration),
    expectedStudents: expected, capacity: expected,
    warnAt: Number(data.warnAt ?? prev?.warnAt) > 0 ? Number(data.warnAt ?? prev?.warnAt) : 4,
    whatsappLink: link, schedules, day: schedules[0].day, time: schedules[0].time,
    studentIds, leaderId,
    frozen: data.frozen !== undefined ? !!data.frozen : !!prev?.frozen,
    freezeReason: data.freezeReason ?? prev?.freezeReason ?? '',
    createdAt: prev?.createdAt || Date.now(), updatedAt: Date.now()
  };
  const saved = repo.set('groups', id, doc);
  cycles.normalizeCycles(saved);
  auth.auditLog(prev ? 'group-update' : 'group-create', id, { name });
  EventBus.publish('groups:changed', { groupId: id });
  EventBus.publish('schedule:changed', { groupId: id });
  EventBus.publish('cycle:changed', { groupId: id });
  return saved;
}
export function createGroup(data){ return saveGroup({ ...data, id: undefined }); }
export function updateGroup(id, patch = {}){
  const prev = repo.get('groups', id);
  if(!prev) throw new Error('المجموعة مش موجودة');
  return saveGroup({ ...prev, ...patch, id });
}
/** Raise total capacity when real registrations pass it. Called after every enroll. */
export function syncExpected(id){
  const g = repo.get('groups', id);
  if(!g) return null;
  const real = (g.studentIds || []).length;
  const exp = Number(g.expectedStudents) || 0;
  if(real <= exp) return g;
  const saved = repo.set('groups', id, { ...g, expectedStudents: real, capacity: real, updatedAt: Date.now() });
  EventBus.publish('groups:changed', { groupId: id, expectedRaised: real });
  return saved;
}
export function moveSlot(id, slotIndex, day, time){
  const g = repo.get('groups', id);
  if(!g) throw new Error('المجموعة مش موجودة');
  const slots = schedulesOf(g);
  if(!slots[slotIndex]) throw new Error('الموعد مش موجود');
  if(!DAYS.some(d => d.en === day)) throw new Error('يوم مش صحيح');
  if(!/^\d{2}:\d{2}$/.test(String(time || ''))) throw new Error('وقت مش صحيح');
  const next = slots.map((s, i) => i === slotIndex ? { day, time } : { ...s });
  if(next.length === 2 && next[0].day === next[1].day && next[0].time === next[1].time) throw new Error('الموعدين لازم يختلفوا');
  return updateGroup(id, { schedules: next });
}
export function setWhatsAppLink(id, link){ return updateGroup(id, { whatsappLink: String(link || '').trim() }); }
export function removeGroup(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'groupRemove');
  assertGroupScope(user, id);
  const g = repo.get('groups', id);
  if(!g) throw new Error('المجموعة مش موجودة');
  const pays = repo.query('payments', p => p.groupId === id);
  if(pays.length) throw new Error('عليها ' + pays.length + ' دفعة — جمّدها بدل المسح 🚫');
  if(repo.query('attendance', a => a.groupId === id).length) throw new Error('عليها سجل حضور — جمّدها 🚫');
  if(repo.query('examAttempts', a => a.groupId === id).length) throw new Error('عليها محاولات امتحانات 🚫');
  repo.query('enrollments', e => e.groupId === id).forEach(e => repo.remove('enrollments', e.id));
  repo.query('classPosts', p => p.groupId === id).forEach(p => repo.remove('classPosts', p.id));
  repo.query('videos', v => v.groupId === id).forEach(v => repo.remove('videos', v.id));
  repo.query('materials', m => m.groupId === id).forEach(m => repo.remove('materials', m.id));
  repo.query('exams', e => e.groupId === id).forEach(e => repo.remove('exams', e.id));
  repo.remove('cycles', id);
  repo.remove('groups', id);
  auth.auditLog('group-delete', id, { name: g.name });
  EventBus.publish('groups:changed', { groupId: id, removed: true });
  EventBus.publish('assignment:changed', { groupId: id });
  EventBus.publish('cycle:changed', { groupId: id });
  return true;
}
export function setFrozen(id, frozen, reason = ''){ return cycles.setGroupFrozen(id, frozen, reason); }
export function setLeader(id, sid){ return assignLeader(id, sid); }
export function addStudents(gid, sids = []){
  let n = 0;
  for(const sid of sids){ enrollStudent(sid, gid, { source: 'group-hub' }); n++; }
  syncExpected(gid);
  return n;
}
export function removeStudent(gid, sid){ return unenrollStudent(sid, gid); }
export function groupStats(gid){
  const g = repo.get('groups', gid);
  if(!g) return null;
  const ym = nowYM();
  const open = cycles.openRangeOf(g);
  const sess = cycles.groupSessions(gid, open.key);
  const collected = repo.query('payments', p => p.groupId === gid && String(p.date || '').startsWith(ym)).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  let arrears = 0;
  for(const sid of (g.studentIds || [])) for(const m of payments.dueMonths(sid, g)) if(m.overdue) arrears += m.rem;
  const registered = (g.studentIds || []).length;
  const expected = Number(g.expectedStudents) || 0;
  return {
    students: registered, registered, expected, unregistered: unregisteredCount(g),
    capacity: expected, cycle: open.key, held: sess.done, required: sess.required, remaining: sess.remaining,
    planned: plannedInMonth(g, ym), collected, arrears,
    warn: sess.remaining <= (Number(g.warnAt) || 4) && !sess.complete,
    settle: cycles.pendingSessionDates(g).length,
    breakdown: feeBreakdown(g)
  };
}