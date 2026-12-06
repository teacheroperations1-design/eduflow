// Registration requests — group-link signup, already-registered detection, approve/reject.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { createUsersService, findExistingByPhone } from './users.js';
import { enrollStudent } from './assignments.js';
import * as notify from './notify.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const digits = s => String(s ?? '').replace(/\D/g, '');
const last10 = s => digits(s).slice(-10);
const validPhone = p => /^01[0125][0-9]{8}$/.test(String(p || '').trim());

export function createRegRequest(data){
  const name = String(data.name || '').trim();
  if(name.length < 3) throw new Error('اكتب اسمك ثلاثي');
  if(!validPhone(data.phone)) throw new Error('موبايلك مش مصري صحيح (01xxxxxxxxx)');
  if(data.parentPhone && !validPhone(data.parentPhone)) throw new Error('موبايل ولي الأمر مش صحيح');
  if(!String(data.grade || '').trim()) throw new Error('اختار الصف');
  const existing = findExistingByPhone(data.phone);
  if(existing) return { request: null, already: existing };
  if(repo.query('requests', r => r.status === 'pending' && last10(r.phone) === last10(data.phone)).length) throw new Error('في طلب بنفس الرقم مستني المراجعة ⏳');
  const id = uid('rq_');
  const doc = { id, type: 'student', name, phone: String(data.phone).trim(), parentPhone: String(data.parentPhone || '').trim(), parentName: String(data.parentName || '').trim(), grade: data.grade, center: String(data.center || '').trim(), note: String(data.note || '').trim(), groupId: data.groupId || null, status: 'pending', at: Date.now() };
  repo.set('requests', id, doc);
  EventBus.publish('requests:changed', { id });
  notify.push({ targetRole: 'assistant', title: '📝 طلب تسجيل جديد', message: name + ' — ' + data.grade + (doc.groupId ? ' (مجموعة محددة)' : ''), type: 'info', meta: { event: 'request:new', refId: id, section: 'requests', url: 'pages/assistant.html#requests' } });
  return { request: doc, already: null };
}
export function listRegRequests(status){ return repo.list('requests').filter(r => !status || r.status === status).sort((a, b) => (b.at || 0) - (a.at || 0)); }
export function approveRegRequest(id){
  const user = auth.getCurrentUser(); requireCap(user, 'requestApprove');
  const r = repo.get('requests', id); if(!r) throw new Error('الطلب مش موجود'); if(r.status !== 'pending') throw new Error('الطلب اتحسم بالفعل');
  const svc = createUsersService();
  const { student, siblings } = svc.createStudent({ name: r.name, phone: r.phone, parentPhone: r.parentPhone, parentName: r.parentName, grade: r.grade, school: r.school || '', address: r.address || '' });
  if(r.groupId) enrollStudent(student.id, r.groupId, { source: 'request' });
  const saved = repo.set('requests', id, { ...r, status: 'approved', studentId: student.id, studentCode: student.code, resolvedBy: user.id, resolvedAt: Date.now() });
  EventBus.publish('requests:changed', { id, approved: true });
  notify.push({ targetRole: 'assistant', title: '✅ طلب اتقبل', message: r.name + ' بقى طالب — ' + student.code, type: 'success', meta: { event: 'request:resolved', refId: id, section: 'requests' } });
  return { request: saved, student, siblings };
}
export function rejectRegRequest(id, reason = ''){
  const user = auth.getCurrentUser(); requireCap(user, 'requestReject');
  const r = repo.get('requests', id); if(!r) throw new Error('الطلب مش موجود');
  const saved = repo.set('requests', id, { ...r, status: 'rejected', reason, resolvedBy: user.id, resolvedAt: Date.now() });
  EventBus.publish('requests:changed', { id, rejected: true });
  return saved;
}