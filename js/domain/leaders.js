// Leaders — student leaders submit pending attendance, report payments, publish boards (+5 points).
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { assertGroupScope, studentsOfGroup } from './assignments.js';
import * as attendance from './attendance.js';
import * as points from './points.js';
import * as payments from './payments.js';
import * as notify from './notify.js';
import * as wa from './whatsapp.js';
import { logAct } from './cycles.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

export function isLeader(sid, gid){
  const gs = repo.list('groups').filter(g => g.leaderId === sid);
  return gid ? gs.some(g => g.id === gid) : gs.length > 0;
}
export function leaderGroups(sid){ return repo.list('groups').filter(g => g.leaderId === sid); }
function assertLeader(sid, gid){
  if(!isLeader(sid, gid)) throw new Error('مش ليدر المجموعة دي 🚫');
  return true;
}

export function assignLeader(gid, sid){
  const user = auth.getCurrentUser();
  requireCap(user, 'leaderAssign');
  assertGroupScope(user, gid);
  const g = repo.get('groups', gid);
  if(!g) throw new Error('المجموعة مش موجودة');
  if(sid && !(g.studentIds || []).includes(sid)) throw new Error('الليدر لازم يكون طالب في المجموعة');
  repo.set('groups', gid, { ...g, leaderId: sid || null, updatedAt: Date.now() });
  logAct('leader-assign', { groupId: gid, text: sid ? 'تعيين ليدر' : 'إلغاء الليدر' });
  EventBus.publish('leaders:changed', { groupId: gid, leaderId: sid || null });
  EventBus.publish('groups:changed', { groupId: gid });
  if(sid) notify.push({ targetUserId: sid, title: '👑 بقيت ليدر!', message: 'بقيت ليدر مجموعة ' + g.name + ' — تقدر ترصد الحضور وتنشر السبورة.', type: 'success', meta: { event: 'group:changed', refId: gid, section: 'leader' } });
  return repo.get('groups', gid);
}

export function listLeaders(){
  return repo.list('groups').filter(g => g.leaderId).map(g => ({ group: g, student: repo.get('users', g.leaderId) })).filter(r => r.student);
}

export function leaderAttendance({ groupId, date, records, byStudentId }){
  const sid = byStudentId || auth.getCurrentUser()?.id;
  assertLeader(sid, groupId);
  const g = repo.get('groups', groupId);
  const d = date || iso(new Date());
  const valid = new Set((g.studentIds || []));
  const clean = (records || []).filter(r => valid.has(r.studentId)).map(r => ({ studentId: r.studentId, status: r.status }));
  if(!clean.length) throw new Error('لازم ترصد طالب واحد على الأقل');
  const prev = attendance.attendanceFor(groupId, d);
  const id = prev?.id || ('att_' + groupId + '_' + d);
  const doc = {
    id, groupId, groupName: g.name, date: d, records: clean,
    status: 'pending', source: 'leader', submittedBy: sid, updatedAt: Date.now()
  };
  repo.set('attendance', id, doc);
  EventBus.publish('attendance:pending', doc);
  notify.pushOnce('lead-att-' + id, {
    targetRole: 'assistant', title: '👑 الليدر رصد الحضور',
    message: g.name + ' — ' + d + ' (مستني اعتمادك)',
    type: 'attendance', meta: { event: 'attendance:pending', refId: id, section: 'attendance', url: 'pages/assistant.html#attendance' }
  });
  return doc;
}

export function leaderReportPayment({ groupId, studentId, amount, note = '', byStudentId }){
  const sid = byStudentId || auth.getCurrentUser()?.id;
  assertLeader(sid, groupId);
  const amt = Number(amount);
  if(!(amt > 0)) throw new Error('اكتب مبلغ موجب');
  const g = repo.get('groups', groupId);
  const id = uid('lp_');
  const doc = { id, groupId, studentId, amount: amt, note, status: 'pending', reportedBy: sid, at: Date.now() };
  repo.set('leaderPayments', id, doc);
  EventBus.publish('leaders:changed', { payment: id });
  notify.push({
    targetRole: 'assistant', title: '💰 بلاغ دفعة من الليدر',
    message: (repo.get('users', studentId)?.name || 'طالب') + ' — ' + amt + ' ج — ' + g.name,
    type: 'payment', meta: { event: 'leader:payment', refId: id, section: 'leaders', url: 'pages/assistant.html#leaders' }
  });
  return doc;
}

export function listLeaderPayments(status){
  return repo.list('leaderPayments').filter(p => !status || p.status === status).sort((a, b) => (b.at || 0) - (a.at || 0));
}
export function approveLeaderPayment(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'leaderPaymentApprove');
  const lp = repo.get('leaderPayments', id);
  if(!lp) throw new Error('البلاغ مش موجود');
  if(lp.status !== 'pending') throw new Error('البلاغ ده اتحسم بالفعل');
  assertGroupScope(user, lp.groupId);
  const pay = payments.recordPayment({ studentId: lp.studentId, groupId: lp.groupId, amount: lp.amount, note: 'بلاغ ليدر: ' + (lp.note || ''), by: user.id });
  const saved = repo.set('leaderPayments', id, { ...lp, status: 'approved', resolvedBy: user.id, paymentId: pay.id, at: lp.at });
  EventBus.publish('leaders:changed', { payment: id, approved: true });
  notify.push({ targetUserId: lp.reportedBy, title: '✅ بلاغك اتقبل', message: 'اتسجلت الدفعة ' + lp.amount + ' ج — شكراً يا ليدر 👑', type: 'success', meta: { event: 'leader:payment', refId: id, section: 'leader' } });
  return saved;
}
export function rejectLeaderPayment(id, reason = ''){
  const user = auth.getCurrentUser();
  requireCap(user, 'leaderPaymentReject');
  const lp = repo.get('leaderPayments', id);
  if(!lp) throw new Error('البلاغ مش موجود');
  const saved = repo.set('leaderPayments', id, { ...lp, status: 'rejected', reason, resolvedBy: user.id });
  EventBus.publish('leaders:changed', { payment: id, rejected: true });
  notify.push({ targetUserId: lp.reportedBy, title: '⛔ بلاغك اترفض', message: reason || 'راجع الإدارة', type: 'warning', meta: { event: 'leader:payment', refId: id, section: 'leader' } });
  return saved;
}

export function publishBoard({ groupId, title, summary, homeworkText = '', boardImages = [], channel = 'portal', byStudentId }){
  const user = auth.getCurrentUser();
  const sid = byStudentId || user?.id;
  const g = repo.get('groups', groupId);
  if(!g) throw new Error('المجموعة مش موجودة');
  const byLeader = isLeader(sid, groupId);
  if(!byLeader) requireCap(user, 'postPublish');
  if(!String(title || '').trim()) throw new Error('اكتب عنوان السبورة');
  const id = uid('cp_');
  const d = iso(new Date());
  const doc = {
    id, groupId, groupName: g.name, title: String(title).trim(), summary: summary || '',
    homeworkText, boardImages: (boardImages || []).slice(0, 8), byLeader,
    sessionDate: d, date: d, by: sid, at: Date.now()
  };
  repo.set('classPosts', id, doc);
  if(byLeader) points.addManualPoints(sid, 5, 'نشر سبورة الحصة 👑', sid, g.teacherId, 'board:' + id);
  EventBus.publish('content:changed', { post: id });
  EventBus.publish('leaders:changed', { board: id });
  wa.notifyGroup(groupId, { title: '📋 سبورة جديدة: ' + doc.title, message: doc.summary || 'اتنشرت سبورة الحصة', url: 'pages/student.html#posts' });
  if(channel === 'whatsapp'){
    wa.waPushTargets(groupId, 'all', '📋 سبورة {group}\n' + doc.title + '\n' + (doc.summary || '') + (homeworkText ? '\nالواجب: ' + homeworkText : ''));
  }
  return doc;
}

export function studentsForLeader(sid, gid){
  assertLeader(sid, gid);
  return studentsOfGroup(gid);
}