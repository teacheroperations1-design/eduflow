// Barcode reprint requests — student/parent asks, staff approves/rejects (D-033 shape).
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { childrenOf, groupsOfStudent } from './assignments.js';
import * as notify from './notify.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function createBarcodeRequest({ studentId, groupId = null, reason = '' }){
  const user = auth.getCurrentUser();
  if(!user) throw new Error('لازم تسجّل دخول الأول');
  let sid = studentId;
  if(user.role === 'student') sid = user.id;
  if(user.role === 'parent'){
    const kids = childrenOf(user).map(k => k.id);
    if(!kids.includes(sid)) throw new Error('الطالب ده مش من أبنائك 🚫');
  }
  const student = repo.get('users', sid);
  if(!student || student.role !== 'student') throw new Error('الطالب مش موجود');
  if(repo.query('barcodeRequests', r => r.studentId === sid && r.status === 'pending').length)
    throw new Error('في طلب باركود مستني بالفعل ⏳');
  const id = uid('bq_');
  const doc = {
    id, studentId: sid, studentName: student.name,
    groupId: groupId || groupsOfStudent(sid)[0]?.id || null,
    reason: String(reason || '').trim(), status: 'pending', by: user.id, at: Date.now()
  };
  repo.set('barcodeRequests', id, doc);
  EventBus.publish('barcode:changed', { id });
  notify.push({
    targetRole: 'assistant', title: '🏷️ طلب باركود جديد',
    message: student.name + ' عايز كارنيه/باركود جديد' + (doc.reason ? ' — ' + doc.reason : ''),
    type: 'info', meta: { event: 'barcode:new', refId: id, section: 'barcode', url: 'pages/assistant.html#barcode' }
  });
  return doc;
}

export function listBarcodeRequests(status, user = auth.getCurrentUser()){
  let list = repo.list('barcodeRequests');
  if(user?.role === 'student') list = list.filter(r => r.studentId === user.id);
  else if(user?.role === 'parent'){
    const ids = new Set(childrenOf(user).map(k => k.id));
    list = list.filter(r => ids.has(r.studentId));
  } else if(user?.role === 'assistant' || user?.role === 'teacher'){
    const t = user.role === 'assistant' ? repo.get('users', user.id)?.teacherId : user.id;
    const gids = new Set(repo.query('groups', g => g.teacherId === t).map(g => g.id));
    list = list.filter(r => !r.groupId || gids.has(r.groupId));
  }
  if(status) list = list.filter(r => r.status === status);
  return list.sort((a, b) => (b.at || 0) - (a.at || 0));
}

export function approveBarcodeRequest(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'barcodeApprove');
  const r = repo.get('barcodeRequests', id);
  if(!r) throw new Error('الطلب مش موجود');
  if(r.status !== 'pending') throw new Error('الطلب ده اتحسم بالفعل');
  const saved = repo.set('barcodeRequests', id, { ...r, status: 'approved', resolvedBy: user.id, resolvedAt: Date.now() });
  auth.auditLog('barcode-approve', id, { studentId: r.studentId });
  EventBus.publish('barcode:changed', { id, approved: true });
  notify.push({ targetUserId: r.studentId, title: '🏷️ طلب الباركود اتقبل', message: 'هيتطبع كارنيه جديد — استلمه من الإدارة', type: 'success', meta: { event: 'barcode:new', refId: id, section: 'home' } });
  return saved;
}

export function rejectBarcodeRequest(id, reason = ''){
  const user = auth.getCurrentUser();
  requireCap(user, 'barcodeReject');
  const r = repo.get('barcodeRequests', id);
  if(!r) throw new Error('الطلب مش موجود');
  const saved = repo.set('barcodeRequests', id, { ...r, status: 'rejected', reason, resolvedBy: user.id, resolvedAt: Date.now() });
  EventBus.publish('barcode:changed', { id, rejected: true });
  notify.push({ targetUserId: r.studentId, title: '⛔ طلب الباركود اترفض', message: reason || 'راجع الإدارة', type: 'warning', meta: { event: 'barcode:new', refId: id, section: 'home' } });
  return saved;
}