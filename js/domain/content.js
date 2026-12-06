// Content — exams (create/publish/offline grades), class posts, videos (incl. TikTok), materials (no points).
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { assertGroupScope, groupsInScope, studentsOfGroup } from './assignments.js';
import * as notify from './notify.js';
import * as wa from './whatsapp.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

/* ---------- exams ---------- */
export function listExams({ groupId, kind, published } = {}){
  return repo.list('exams')
    .filter(e => (!groupId || e.groupId === groupId) && (!kind || e.kind === kind) && (published === undefined || !!e.published === !!published))
    .sort((a, b) => (b.at || 0) - (a.at || 0));
}
export function saveExam(exam){
  const user = auth.getCurrentUser();
  requireCap(user, 'examSave');
  assertGroupScope(user, exam.groupId);
  const title = String(exam.title || '').trim();
  if(!title) throw new Error('اكتب عنوان الامتحان');
  if(!exam.groupId) throw new Error('اختار المجموعة');
  const kind = exam.kind === 'offline' ? 'offline' : 'online';
  const questions = exam.questions || [];
  if(kind === 'online' && !questions.length) throw new Error('الامتحان الأونلاين محتاج سؤال واحد على الأقل');
  const id = exam.id || uid('ex_');
  const prev = repo.get('exams', id);
  const doc = {
    ...prev, ...exam, id, title, kind,
    points: Number(exam.points) || questions.reduce((s, q) => s + (Number(q.points) || 1), 0) || 10,
    duration: Number(exam.duration) || 30,
    passPct: Number(exam.passPct ?? 75),
    reward: { pass: Number(exam.reward?.pass ?? 5) },
    questions, published: !!exam.published,
    allowRetry: !!exam.allowRetry,
    at: prev?.at || Date.now()
  };
  repo.set('exams', id, doc);
  auth.auditLog('exam-save', id, { title, kind });
  EventBus.publish('content:changed', { examId: id });
  return doc;
}
export function setExamPublished(id, published){
  const user = auth.getCurrentUser();
  requireCap(user, 'examPublish');
  const e = repo.get('exams', id);
  if(!e) throw new Error('الامتحان مش موجود');
  assertGroupScope(user, e.groupId);
  const saved = repo.set('exams', id, { ...e, published: !!published });
  EventBus.publish('content:changed', { examId: id });
  if(published && e.kind === 'online'){
    for(const s of studentsOfGroup(e.groupId)){
      notify.push({ targetUserId: s.id, title: '📝 امتحان جديد: ' + e.title, message: 'المدة ' + e.duration + ' دقيقة — ابدأ لما تكون جاهز', type: 'exam', meta: { event: 'exam:published', refId: id, section: 'exams', url: 'pages/exam-taker.html?exam=' + id } });
    }
    if(wa && requireCap) { /* wa queue optional below */ }
    wa.waPushTargets(e.groupId, 'students', '📝 امتحان جديد في {group}: ' + e.title + ' — ادخل المنصة وابدأ');
  }
  return saved;
}
export function removeExam(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'examRemove');
  const e = repo.get('exams', id);
  if(!e) throw new Error('الامتحان مش موجود');
  const attempts = repo.query('examAttempts', a => a.refId === id);
  if(attempts.length) throw new Error('في ' + attempts.length + ' محاولة على الامتحان ده — مينفعش يتمسح 🚫');
  repo.remove('exams', id);
  EventBus.publish('content:changed', { examId: id, removed: true });
  return true;
}
export function recordGrade({ examId, studentId, score, max, perQuestion = [], note = '', by }){
  const user = auth.getCurrentUser();
  requireCap(user, 'gradeRecord');
  const e = repo.get('exams', examId);
  if(!e) throw new Error('الامتحان مش موجود');
  assertGroupScope(user, e.groupId);
  const s = Number(score), m = Number(max) || Number(e.points) || 100;
  if(!(s >= 0) || s > m) throw new Error('الدرجة لازم تكون بين 0 و ' + m);
  const pct = Math.round(s * 100 / m);
  const id = uid('ea_');
  const doc = {
    id, studentId, refType: 'exam', refId: examId, examTitle: e.title,
    groupId: e.groupId, kind: 'offline', score: s, max: m, pct,
    perQuestion, timeSpentSec: 0, violations: 0, events: [],
    autoSubmitted: false, status: 'graded', note, by: by || user.id, at: Date.now()
  };
  repo.set('examAttempts', id, doc);
  auth.auditLog('grade-record', id, { examId, studentId, pct });
  EventBus.publish('grades:approved', { attemptId: id, examId });
  EventBus.publish('content:changed', { examId });
  notify.push({ targetUserId: studentId, title: '📝 درجة جديدة: ' + e.title, message: 'جبت ' + s + ' من ' + m + ' (' + pct + '%)', type: pct >= (e.passPct ?? 75) ? 'success' : 'info', meta: { event: 'exam:graded', refId: id, section: 'grades', url: 'pages/student.html#grades' } });
  return doc;
}

/* ---------- posts ---------- */
export function listPosts({ groupId } = {}){
  return repo.list('classPosts')
    .filter(p => !groupId || p.groupId === groupId)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.at || 0) - (a.at || 0));
}
export function savePost({ groupId, title, summary = '', homeworkText = '', boardImages = [], sessionDate }){
  const user = auth.getCurrentUser();
  requireCap(user, 'postPublish');
  assertGroupScope(user, groupId);
  const g = repo.get('groups', groupId);
  if(!g) throw new Error('المجموعة مش موجودة');
  if(!String(title || '').trim()) throw new Error('اكتب عنوان البوست');
  const id = uid('cp_');
  const d = sessionDate || iso(new Date());
  const doc = { id, groupId, groupName: g.name, title: String(title).trim(), summary, homeworkText, boardImages: (boardImages || []).slice(0, 8), byLeader: false, sessionDate: d, date: d, by: user.id, at: Date.now() };
  repo.set('classPosts', id, doc);
  EventBus.publish('content:changed', { post: id });
  wa.notifyGroup(groupId, { title: '📋 بوست جديد: ' + doc.title, message: summary || 'اتنشر بوست الحصة', url: 'pages/student.html#posts' });
  return doc;
}
export function removePost(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'postRemove');
  repo.remove('classPosts', id);
  EventBus.publish('content:changed', { post: id, removed: true });
  return true;
}

/* ---------- videos & materials ---------- */
const PLATFORMS = ['youtube', 'facebook', 'tiktok', 'drive', 'link'];
export function listVideos({ groupId } = {}){
  return repo.list('videos').filter(v => !groupId || v.groupId === groupId).sort((a, b) => (b.at || 0) - (a.at || 0));
}
export function saveVideo(v){
  const user = auth.getCurrentUser();
  requireCap(user, 'videoSave');
  assertGroupScope(user, v.groupId);
  if(!String(v.title || '').trim()) throw new Error('اكتب عنوان الفيديو');
  if(!String(v.url || '').trim()) throw new Error('حط رابط الفيديو');
  if(!PLATFORMS.includes(v.platform)) throw new Error('المنصة لازم تكون: ' + PLATFORMS.join(' / '));
  const id = v.id || uid('vd_');
  const doc = { ...repo.get('videos', id), ...v, id, at: repo.get('videos', id)?.at || Date.now() };
  repo.set('videos', id, doc);
  EventBus.publish('content:changed', { video: id });
  return doc;
}
export function removeVideo(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'videoRemove');
  repo.remove('videos', id);
  EventBus.publish('content:changed', { video: id, removed: true });
  return true;
}
export function listMaterials({ groupId } = {}){
  return repo.list('materials').filter(m => !groupId || m.groupId === groupId).sort((a, b) => (b.at || 0) - (a.at || 0));
}
export function saveMaterial(m){
  const user = auth.getCurrentUser();
  requireCap(user, 'materialSave');
  assertGroupScope(user, m.groupId);
  if(!String(m.title || '').trim()) throw new Error('اكتب عنوان المادة');
  if(!String(m.url || '').trim()) throw new Error('حط رابط المادة');
  if(!['pdf', 'sheet', 'link', 'quiz'].includes(m.type)) throw new Error('نوع المادة: pdf / sheet / link / quiz');
  const id = m.id || uid('mt_');
  const doc = { ...repo.get('materials', id), ...m, id, at: repo.get('materials', id)?.at || Date.now() }; // no points field
  repo.set('materials', id, doc);
  EventBus.publish('content:changed', { material: id });
  return doc;
}
export function removeMaterial(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'materialRemove');
  repo.remove('materials', id);
  EventBus.publish('content:changed', { material: id, removed: true });
  return true;
}

export function scopedGroupIds(user = auth.getCurrentUser()){
  return groupsInScope(user).map(g => g.id);
}