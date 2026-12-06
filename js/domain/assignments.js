// Scope + enrollments + transfer. Enrolling AUTO-LINKS the student to the group's teacher
// (teacherId + teacherIds[]) and raises the group's total capacity.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import * as notify from './notify.js';

const digits = s => String(s ?? '').replace(/\D/g, '');
const last10 = s => digits(s).slice(-10);

export function getAssignment(userId){
  const u = repo.get('users', userId);
  if(!u) return null;
  if(u.role === 'assistant') return u.teacherId || null;
  if(u.role === 'teacher') return u.id;
  return null;
}
export function childrenOf(user){
  if(!user || user.role !== 'parent') return [];
  const p = last10(user.phone);
  return repo.query('users', u => u.role === 'student' && (u.parentId === user.id || (p.length >= 10 && last10(u.parentPhone) === p)));
}
export function groupsInScope(user){
  if(!user) return [];
  const all = repo.list('groups');
  switch(user.role){
    case 'admin': return all;
    case 'assistant': { const t = getAssignment(user.id); return t ? all.filter(g => g.teacherId === t) : []; }
    case 'teacher': return all.filter(g => g.teacherId === user.id);
    case 'student': return all.filter(g => (g.studentIds || []).includes(user.id));
    case 'parent': { const ids = new Set(childrenOf(user).map(k => k.id)); return all.filter(g => (g.studentIds || []).some(s => ids.has(s))); }
    default: return [];
  }
}
export function studentsOfGroup(gid){
  const g = repo.get('groups', gid);
  return g ? (g.studentIds || []).map(id => repo.get('users', id)).filter(Boolean) : [];
}
export function groupsOfStudent(sid){ return repo.query('groups', g => (g.studentIds || []).includes(sid)); }
export function studentsInScope(user){
  if(!user) return [];
  if(user.role === 'admin') return repo.query('users', u => u.role === 'student');
  if(user.role === 'student') return [user];
  if(user.role === 'parent') return childrenOf(user);
  const ids = new Set();
  for(const g of groupsInScope(user)) for(const s of (g.studentIds || [])) ids.add(s);
  return [...ids].map(id => repo.get('users', id)).filter(u => u && u.role === 'student');
}
export function enrollMapFor(user){
  const groups = groupsInScope(user); const map = {};
  for(const g of groups) for(const sid of (g.studentIds || [])) (map[sid] = map[sid] || []).push(g.id);
  return { map, groups };
}
export function assertGroupScope(user, gid){
  if(!user) throw new Error('لازم تسجّل دخول الأول');
  if(user.role === 'admin') return true;
  if(!groupsInScope(user).some(g => g.id === gid)) throw new Error('المجموعة دي برّه نطاقك 🚫');
  return true;
}
/** Recompute a student's teacher links from ALL his groups. */
export function syncStudentTeachers(sid){
  const s = repo.get('users', sid);
  if(!s || s.role !== 'student') return null;
  const gs = groupsOfStudent(sid);
  const tids = [...new Set(gs.map(g => g.teacherId).filter(Boolean))];
  const primary = tids[0] || null;
  const centers = [...new Set(gs.map(g => g.center).filter(Boolean))];
  const same = JSON.stringify(s.teacherIds || []) === JSON.stringify(tids) && (s.teacherId || null) === primary;
  if(same) return s;
  const next = repo.set('users', sid, { ...s, teacherId: primary, teacherIds: tids, centers, updatedAt: Date.now() });
  EventBus.publish('users:changed', { id: sid, teachers: tids });
  return next;
}
function raiseExpected(g){
  const real = (g.studentIds || []).length;
  const exp = Number(g.expectedStudents) || 0;
  if(real <= exp) return g;
  return repo.set('groups', g.id, { ...g, expectedStudents: real, capacity: real, updatedAt: Date.now() });
}
export function enrollStudent(sid, gid, { source = 'manual' } = {}){
  const user = auth.getCurrentUser();
  requireCap(user, 'enrollStudent');
  assertGroupScope(user, gid);
  const g = repo.get('groups', gid); const s = repo.get('users', sid);
  if(!g || !s) throw new Error('الطالب أو المجموعة مش موجودين');
  const ids = [...(g.studentIds || [])];
  if(!ids.includes(sid)) ids.push(sid);
  let updated = repo.set('groups', gid, { ...g, studentIds: ids, updatedAt: Date.now() });
  updated = raiseExpected(updated);
  const enId = 'en_' + sid + '_' + gid;
  repo.set('enrollments', enId, { id: enId, studentId: sid, groupId: gid, teacherId: g.teacherId, status: 'active', enrolledAt: Date.now(), source });
  syncStudentTeachers(sid);
  try { auth.auditLog('enroll', sid, { groupId: gid, teacherId: g.teacherId, source }); } catch {}
  EventBus.publish('assignment:changed', { studentId: sid, groupId: gid });
  EventBus.publish('groups:changed', { groupId: gid });
  return updated;
}
export function unenrollStudent(sid, gid){
  const user = auth.getCurrentUser();
  requireCap(user, 'unenrollStudent');
  assertGroupScope(user, gid);
  const g = repo.get('groups', gid);
  if(!g) throw new Error('المجموعة مش موجودة');
  const ids = (g.studentIds || []).filter(x => x !== sid);
  const patch = { ...g, studentIds: ids, updatedAt: Date.now() };
  if(g.leaderId === sid) patch.leaderId = null;
  const updated = repo.set('groups', gid, patch);
  const enId = 'en_' + sid + '_' + gid;
  const en = repo.get('enrollments', enId);
  if(en) repo.set('enrollments', enId, { ...en, status: 'removed', removedAt: Date.now() });
  syncStudentTeachers(sid);
  try { auth.auditLog('unenroll', sid, { groupId: gid }); } catch {}
  EventBus.publish('assignment:changed', { studentId: sid, groupId: gid });
  EventBus.publish('groups:changed', { groupId: gid });
  return updated;
}
export function transferStudent(sid, fromGid, toGid, { note = '' } = {}){
  const user = auth.getCurrentUser();
  requireCap(user, 'studentTransfer');
  if(fromGid === toGid) throw new Error('اختار مجموعة مختلفة');
  assertGroupScope(user, fromGid); assertGroupScope(user, toGid);
  const from = repo.get('groups', fromGid), to = repo.get('groups', toGid), s = repo.get('users', sid);
  if(!from || !to || !s) throw new Error('بيانات ناقصة');
  if(!(from.studentIds || []).includes(sid)) throw new Error('الطالب مش في المجموعة الأولى');
  const dues = repo.query('payments', p => p.studentId === sid && p.groupId === fromGid).length;
  unenrollStudent(sid, fromGid);
  enrollStudent(sid, toGid, { source: 'transfer' });
  const tid = 'tr_' + Date.now().toString(36);
  repo.set('ledgerLog', tid, { id: tid, action: 'transfer', text: 'نقل ' + s.name + ' من ' + from.name + ' إلى ' + to.name + (note ? ' — ' + note : '') + (dues ? ' (عليه ' + dues + ' دفعة في القديمة)' : ''), amount: 0, groupId: toGid, groupName: to.name, by: user.id, byName: user.name, at: Date.now() });
  try { auth.auditLog('student-transfer', sid, { from: fromGid, to: toGid, note }); } catch {}
  notify.push({ targetUserId: sid, title: '🔀 اتنقلت لمجموعة تانية', message: 'من ' + from.name + ' إلى ' + to.name + (note ? ' — ' + note : '') + '. لو في غلط ابعت اعتراض.', type: 'info', priority: 'high', meta: { event: 'group:changed', refId: toGid, section: 'home' } });
  EventBus.publish('ledger:refresh', { groupId: toGid });
  return { from, to, student: repo.get('users', sid) };
}