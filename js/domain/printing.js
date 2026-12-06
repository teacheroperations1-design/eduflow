// Print domain — student QR card data (checkin?code=), print filters, printLog tracking.
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { rootPath } from '../core/paths.js';
import { studentsInScope, groupsInScope } from './assignments.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const norm = s => String(s ?? '').toLowerCase().replace(/[\s\-.]/g, '');

export function checkinUrl(code){
  return new URL(rootPath() + 'pages/checkin.html?code=' + encodeURIComponent(code || ''), location.href).href;
}
export function cardFor(student){
  const meta = repo.get('meta', 'platform') || {};
  const b = meta.branding || {};
  return {
    id: student.id, name: student.name, code: student.code || '',
    grade: student.grade || '', phone: student.phone || '',
    parentPhone: student.parentPhone || '', parentName: student.parentName || '',
    qrUrl: checkinUrl(student.code),
    logoUrl: b.logoUrl || '', brandName: b.name || 'EduFlow', company: b.company || 'Habbash Group'
  };
}
export function lastPrint(sid){
  return repo.query('printLog', p => p.studentId === sid).sort((a, b) => (b.at || 0) - (a.at || 0))[0] || null;
}
export function listCards({ groupId, printed, q } = {}, user = auth.getCurrentUser()){
  let students = studentsInScope(user);
  if(groupId){
    const ids = new Set(repo.get('groups', groupId)?.studentIds || []);
    students = students.filter(s => ids.has(s.id));
  }
  const k = norm(q);
  if(k) students = students.filter(s => norm(s.name).includes(k) || norm(s.code).includes(k) || String(s.phone || '').includes(k));
  return students
    .map(s => ({ student: s, card: cardFor(s), printed: !!lastPrint(s.id), lastPrint: lastPrint(s.id) }))
    .filter(r => printed === undefined || r.printed === !!printed)
    .sort((a, b) => a.student.name.localeCompare(b.student.name, 'ar'));
}
export function markPrinted(sid, by){
  const user = auth.getCurrentUser();
  const id = uid('pl_');
  const doc = { id, studentId: sid, by: by || user?.id || null, at: Date.now() };
  repo.set('printLog', id, doc);
  return doc;
}
export function markManyPrinted(sids, by){
  return (sids || []).map(sid => markPrinted(sid, by));
}
export function printStats(user = auth.getCurrentUser()){
  const students = studentsInScope(user);
  const printedIds = new Set(repo.list('printLog').map(p => p.studentId));
  const printed = students.filter(s => printedIds.has(s.id)).length;
  return { total: students.length, printed, remaining: students.length - printed };
}
export function printableGroups(user = auth.getCurrentUser()){
  return groupsInScope(user).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}