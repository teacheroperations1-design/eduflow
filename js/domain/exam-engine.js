// Exam engine — per-question OR whole-exam timing, mcq/multi/tf/short/ESSAY, instant vs approval
// release, essay grading + regrade, individual/bulk release with targeted notifications,
// rankings (group / grade-wide), and monthly practice (full or errors-only, zero points).
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { groupsOfStudent, groupsInScope, studentsOfGroup } from './assignments.js';
import * as points from './points.js';
import * as notify from './notify.js';

export const MAX_VIOLATIONS = 3;
export const QTYPES = { mcq: 'اختيار واحد', multi: 'اختيارات متعددة', tf: 'صح / غلط', short: 'إجابة قصيرة', essay: 'مقالي' };
const key = (eid, sid) => 'ef_exam_' + eid + '_' + sid;
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const round = n => Math.round((Number(n) || 0) * 100) / 100;

function hash(str){ let h = 2166136261; for(let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed){ let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shuffled(arr, rand){ const a = [...arr]; for(let i = a.length - 1; i > 0; i--){ const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function getExam(id){ return repo.get('exams', id); }
export function timingOf(exam){
  const t = exam?.timing || {};
  const mode = t.mode === 'perQuestion' ? 'perQuestion' : 'total';
  return { mode, totalMin: Math.max(1, Number(t.totalMin ?? exam?.duration) || 30), perQuestionSec: Math.max(5, Number(t.perQuestionSec) || 45) };
}
export function questionSec(exam, q){ const t = timingOf(exam); return t.mode === 'perQuestion' ? Math.max(5, Number(q?.sec) || t.perQuestionSec) : 0; }
export const releaseOf = exam => exam?.release === 'approval' ? 'approval' : 'instant';
export const isObjective = q => q.type !== 'essay';
const maxOf = exam => (exam.questions || []).reduce((s, q) => s + (Number(q.points) || 1), 0) || Number(exam.points) || 1;

export function listForStudent(sid){
  const gids = new Set(groupsOfStudent(sid).map(g => g.id));
  const mine = repo.query('examAttempts', a => a.studentId === sid && a.refType !== 'practice');
  return repo.list('exams')
    .filter(e => e.published && e.kind === 'online' && gids.has(e.groupId))
    .map(exam => {
      const rows = mine.filter(a => a.refId === exam.id);
      const released = rows.filter(a => a.status === 'released');
      const bestPct = released.length ? Math.max(...released.map(a => a.pct || 0)) : null;
      return { exam, attempts: rows.length, bestPct, passed: released.some(a => (a.pct || 0) >= (exam.passPct ?? 75)), canStart: !!exam.allowRetry || rows.length === 0 };
    })
    .sort((a, b) => (b.exam.at || 0) - (a.exam.at || 0));
}
export function loadSession(eid, sid){ try { return JSON.parse(localStorage.getItem(key(eid, sid)) || 'null'); } catch { return null; } }
export function saveSession(s){ if(!s || s.submitted) return; try { localStorage.setItem(key(s.examId, s.sid), JSON.stringify(s)); } catch {} }
export function clearSession(eid, sid){ try { localStorage.removeItem(key(eid, sid)); } catch {} }

export function startSession(exam, sid){
  const e = typeof exam === 'string' ? getExam(exam) : exam;
  if(!e) throw new Error('الامتحان مش موجود');
  if(!e.published) throw new Error('الامتحان ده لسه مش منشور');
  if(e.kind !== 'practice'){
    const gids = new Set(groupsOfStudent(sid).map(g => g.id));
    if(!gids.has(e.groupId)) throw new Error('الامتحان ده مش لمجموعاتك 🚫');
    const done = repo.query('examAttempts', a => a.studentId === sid && a.refId === e.id && a.refType !== 'practice');
    if(done.length && !e.allowRetry) throw new Error('الامتحان ده مرة واحدة بس — سلّمت قبل كده ✅');
  } else if(e.ownerSid && e.ownerSid !== sid) throw new Error('الامتحان التدريبي ده مش بتاعك 🚫');
  const prev = loadSession(e.id, sid);
  if(prev && !prev.submitted) return { session: prev, resumed: true };
  const rand = rng(hash(e.id + '::' + sid));
  const questions = e.questions || [];
  const order = e.shuffle === false ? questions.map(q => q.id) : shuffled(questions.map(q => q.id), rand);
  const optionOrder = {};
  for(const q of questions) if(Array.isArray(q.options)) optionOrder[q.id] = shuffled(q.options.map((_, i) => i), rand);
  const t = timingOf(e);
  const session = {
    examId: e.id, sid, order, optionOrder, answers: {}, flags: {}, times: {}, locked: {}, current: 0,
    violations: 0, events: [], startedAt: Date.now(),
    timingMode: t.mode, perQSec: t.perQuestionSec,
    qStartedAt: Date.now(),
    deadline: t.mode === 'total' ? Date.now() + t.totalMin * 60000 : 0,
    practice: e.kind === 'practice' ? (e.practiceMode || 'full') : null,
    submitted: false
  };
  saveSession(session);
  return { session, resumed: false };
}
export function answer(session, qid, value){ if(!session || session.submitted || session.locked?.[qid]) return session; session.answers[qid] = value; saveSession(session); return session; }
export function flag(session, qid){ if(!session || session.submitted) return session; session.flags[qid] = !session.flags[qid]; saveSession(session); return session; }
export function goto(session, i){ if(!session) return session; session.current = Math.max(0, Math.min(session.order.length - 1, i)); session.qStartedAt = Date.now(); saveSession(session); return session; }
/** One tick. Returns autoAdvance (per-question time out) or autoSubmitted (whole-exam time out). */
export function tickQ(session, qid, sec = 1){
  if(!session || session.submitted) return { session };
  session.times[qid] = (session.times[qid] || 0) + sec;
  const exam = getExam(session.examId);
  if(session.timingMode === 'total'){
    if(Date.now() > session.deadline){ const attempt = submit(session, exam, { auto: true, reason: 'انتهى وقت الامتحان ⏱️' }); return { session, autoSubmitted: true, attempt }; }
  } else {
    const q = (exam?.questions || []).find(x => x.id === qid);
    const limit = questionSec(exam, q);
    if((session.times[qid] || 0) >= limit){
      session.locked = { ...(session.locked || {}), [qid]: true };
      const idx = session.order.indexOf(qid);
      if(idx >= session.order.length - 1){ const attempt = submit(session, exam, { auto: true, reason: 'انتهى وقت آخر سؤال ⏱️' }); return { session, autoSubmitted: true, attempt }; }
      session.current = idx + 1; session.qStartedAt = Date.now(); saveSession(session);
      return { session, autoAdvance: true, timedOut: qid };
    }
  }
  saveSession(session);
  return { session };
}
export function violation(session, reason){
  if(!session || session.submitted) return { count: session?.violations || 0 };
  session.violations = (session.violations || 0) + 1;
  session.events.push({ t: 'violation', reason: reason || '', at: Date.now() });
  if(session.violations >= MAX_VIOLATIONS){ const attempt = submit(session, getExam(session.examId), { auto: true, reason: 'تجاوز حد المخالفات (' + MAX_VIOLATIONS + ')' }); return { count: session.violations, autoSubmitted: true, attempt }; }
  saveSession(session);
  return { count: session.violations, autoSubmitted: false };
}
function isCorrect(q, given){
  if(given === undefined || given === null || given === '') return false;
  if(q.type === 'multi'){ const want = [...(q.answers || [])].map(Number).sort((a, b) => a - b); const got = [...(Array.isArray(given) ? given : [])].map(Number).sort((a, b) => a - b); return want.length === got.length && want.every((v, i) => v === got[i]); }
  if(q.type === 'short'){ const acc = Array.isArray(q.answers) ? q.answers : [q.answer]; return acc.some(a => norm(a) === norm(given)); }
  if(q.type === 'tf'){ const m = v => (String(v) === 'true' || v === true || v === 1 || v === '1') ? 'true' : 'false'; return m(given) === m(q.answer); }
  return Number(given) === Number(q.answer);
}
export function submit(session, exam, { auto = false, reason = '' } = {}){
  const e = exam || getExam(session.examId);
  if(!e) throw new Error('الامتحان مش موجود');
  if(session.submitted) throw new Error('الامتحان اتسلّم بالفعل');
  const questions = e.questions || [];
  const perQuestion = []; let autoScore = 0, max = 0, timeSpentSec = 0, essayCount = 0;
  for(const q of questions){
    const pts = Number(q.points) || 1; max += pts;
    const given = session.answers[q.id];
    const timeSec = session.times[q.id] || 0; timeSpentSec += timeSec;
    if(q.type === 'essay'){ essayCount++; perQuestion.push({ qid: q.id, text: q.text, type: 'essay', needsGrading: true, given: given ?? '', timeSec, points: 0, max: pts, correct: null }); continue; }
    const correct = isCorrect(q, given);
    if(correct) autoScore += pts;
    perQuestion.push({ qid: q.id, text: q.text, type: q.type, correct, given: given ?? null, timeSec, points: correct ? pts : 0, max: pts, needsGrading: false });
  }
  if(!max) max = Number(e.points) || 1;
  const practice = e.kind === 'practice';
  const release = releaseOf(e);
  const objectivePct = Math.round(autoScore * 100 / max);
  const status = practice ? 'released' : essayCount ? 'grading' : (release === 'instant' ? 'released' : 'submitted');
  const attempt = {
    id: uid('ea_'), studentId: session.sid, refType: practice ? 'practice' : 'exam', refId: e.id,
    examTitle: e.title, groupId: e.groupId, kind: e.kind === 'offline' ? 'offline' : 'online',
    practiceMode: session.practice || null,
    autoScore: round(autoScore), manualScore: 0, score: round(autoScore), max, pct: objectivePct,
    essayCount, essayGraded: 0, perQuestion, timeSpentSec,
    violations: session.violations || 0, events: session.events || [],
    autoSubmitted: !!auto, ...(auto ? { autoReason: reason } : {}),
    release, status, released: status === 'released',
    ...(status === 'released' ? { releasedAt: Date.now() } : {}),
    at: Date.now()
  };
  repo.set('examAttempts', attempt.id, attempt);
  session.submitted = true; clearSession(e.id, session.sid);
  if(status === 'released') finalizeRelease(attempt, e, { silent: practice });
  else if(status === 'grading'){
    notify.push({ targetUserId: session.sid, title: '📝 تم التسليم — جزء مقالي قيد التصحيح', message: e.title + ': درجتك في الأسئلة الموضوعية ' + objectivePct + '%، والمقالي هتوصلك أول ما تتصحح.', type: 'info', meta: { event: 'exam:graded', refId: attempt.id, section: 'grades', url: 'pages/student.html#grades' } });
    notifyStaff(e, attempt, '🖊️ مقالي مستني التصحيح');
  } else {
    notify.push({ targetUserId: session.sid, title: '📥 تم تسليم الامتحان', message: e.title + ' اتسلّم ✅ الدرجة هتظهر بعد اعتماد الإدارة.', type: 'success', meta: { event: 'exam:graded', refId: attempt.id, section: 'grades', url: 'pages/student.html#grades' } });
    notifyStaff(e, attempt, '📥 تسليم مستني الاعتماد');
  }
  if(auto) notifyStaff(e, attempt, '🚨 تسليم تلقائي');
  auth.auditLog('exam-submit', attempt.id, { examId: e.id, pct: attempt.pct, auto, status });
  EventBus.publish('grades:approved', { attemptId: attempt.id, examId: e.id });
  EventBus.publish('content:changed', { examId: e.id });
  return attempt;
}
function notifyStaff(e, attempt, title){
  const g = repo.get('groups', e.groupId);
  const student = repo.get('users', attempt.studentId);
  const targets = repo.query('users', u => u.active !== false && ((u.role === 'assistant' && u.teacherId === g?.teacherId) || (u.role === 'teacher' && u.id === g?.teacherId)));
  for(const t of targets) notify.push({ targetUserId: t.id, title, message: (student?.name || 'طالب') + ' — ' + e.title, type: attempt.autoSubmitted ? 'danger' : 'info', meta: { event: 'exam:graded', refId: attempt.id, section: 'content', url: 'pages/assistant.html#content' } });
}
function finalizeRelease(attempt, e, { silent = false } = {}){
  const passPct = e?.passPct ?? 75;
  const practice = attempt.refType === 'practice';
  if(!practice && (attempt.pct || 0) >= passPct){
    const reward = Number(e?.reward?.pass ?? 5);
    if(reward > 0) points.addManualPoints(attempt.studentId, reward, 'نجاح في امتحان: ' + (e?.title || attempt.examTitle), null, repo.get('groups', attempt.groupId)?.teacherId, 'exam:' + attempt.refId + ':' + attempt.studentId);
  }
  if(!silent) notify.push({ targetUserId: attempt.studentId, title: (attempt.pct || 0) >= passPct ? '🎉 نتيجتك جاهزة — ناجح' : '📊 نتيجتك جاهزة', message: attempt.examTitle + ' — ' + attempt.pct + '% (' + attempt.score + ' من ' + attempt.max + ')', type: (attempt.pct || 0) >= passPct ? 'success' : 'warning', priority: 'high', meta: { event: 'exam:graded', refId: attempt.id, section: 'grades', url: 'pages/student.html#grades' } });
  EventBus.publish('grades:approved', { attemptId: attempt.id, released: true });
}
/** Grade / regrade one essay answer. Teacher & assistant only (scoped by their groups). */
export function gradeEssay(attemptId, qid, score, feedback = ''){
  const user = auth.getCurrentUser(); requireCap(user, 'gradeRecord');
  const a = repo.get('examAttempts', attemptId); if(!a) throw new Error('المحاولة مش موجودة');
  if(user.role !== 'admin' && !groupsInScope(user).some(g => g.id === a.groupId)) throw new Error('المحاولة برّه نطاقك 🚫');
  const e = getExam(a.refId);
  const pq = (a.perQuestion || []).find(x => x.qid === qid);
  if(!pq || pq.type !== 'essay') throw new Error('السؤال ده مش مقالي');
  const val = Math.max(0, Math.min(Number(pq.max) || 1, Number(score) || 0));
  pq.essayScore = val; pq.points = val; pq.feedback = String(feedback || ''); pq.needsGrading = false; pq.correct = val >= (Number(pq.max) || 1) * 0.5; pq.gradedBy = user.id; pq.gradedAt = Date.now();
  const manualScore = round((a.perQuestion || []).filter(x => x.type === 'essay').reduce((s, x) => s + (Number(x.essayScore) || 0), 0));
  const essayGraded = (a.perQuestion || []).filter(x => x.type === 'essay' && !x.needsGrading).length;
  const score2 = round((Number(a.autoScore) || 0) + manualScore);
  const next = { ...a, manualScore, essayGraded, score: score2, pct: Math.round(score2 * 100 / (a.max || 1)), gradedBy: user.id, gradedAt: Date.now() };
  if(essayGraded >= (a.essayCount || 0)) next.status = a.release === 'instant' ? 'released' : 'graded';
  if(next.status === 'released' && !a.released){ next.released = true; next.releasedAt = Date.now(); }
  const saved = repo.set('examAttempts', attemptId, next);
  auth.auditLog('essay-grade', attemptId, { qid, score: val });
  if(next.status === 'released' && !a.released) finalizeRelease(saved, e);
  else notify.push({ targetUserId: a.studentId, title: '🖊️ اتصحح سؤال مقالي', message: a.examTitle + ' — أخدت ' + val + ' من ' + pq.max + (feedback ? ' · ملاحظة: ' + feedback : ''), type: 'info', meta: { event: 'exam:graded', refId: attemptId, section: 'grades' } });
  EventBus.publish('grades:approved', { attemptId });
  EventBus.publish('content:changed', { examId: a.refId });
  return saved;
}
export function releaseAttempt(id, { message = '' } = {}){
  const user = auth.getCurrentUser(); requireCap(user, 'gradeRecord');
  const a = repo.get('examAttempts', id); if(!a) throw new Error('المحاولة مش موجودة');
  if(user.role !== 'admin' && !groupsInScope(user).some(g => g.id === a.groupId)) throw new Error('برّه نطاقك 🚫');
  if((a.essayCount || 0) > (a.essayGraded || 0)) throw new Error('لسه فيه مقالي متصححش — صححه الأول');
  const e = getExam(a.refId);
  const saved = repo.set('examAttempts', id, { ...a, status: 'released', released: true, releasedAt: Date.now(), releasedBy: user.id });
  finalizeRelease(saved, e);
  if(message) notify.push({ targetUserId: a.studentId, title: '📣 رسالة من الإدارة عن نتيجتك', message, type: 'info', priority: 'high', meta: { event: 'exam:graded', refId: id, section: 'grades' } });
  return saved;
}
export function releaseAttempts(ids, { message = '' } = {}){
  let ok = 0, skipped = 0;
  for(const id of ids){ try { releaseAttempt(id, { message }); ok++; } catch { skipped++; } }
  return { ok, skipped };
}
export function submissionsFor({ examId = null, status = null, user = auth.getCurrentUser() } = {}){
  const gids = user.role === 'admin' ? null : new Set(groupsInScope(user).map(g => g.id));
  return repo.list('examAttempts')
    .filter(a => a.refType !== 'practice')
    .filter(a => !examId || a.refId === examId)
    .filter(a => !gids || gids.has(a.groupId))
    .filter(a => !status || a.status === status)
    .sort((a, b) => (b.at || 0) - (a.at || 0));
}
export function essayQueue(user = auth.getCurrentUser()){
  return submissionsFor({ user }).filter(a => (a.essayCount || 0) > (a.essayGraded || 0));
}
/** Rankings: one group, a whole grade across every center, or one exam. Released attempts only. */
export function rankings({ groupId = null, grade = null, examId = null, user = auth.getCurrentUser() } = {}){
  const scoped = user.role === 'admin' ? repo.list('groups') : groupsInScope(user);
  let gids = new Set(scoped.map(g => g.id));
  if(groupId) gids = new Set([groupId]);
  if(grade) gids = new Set(scoped.filter(g => g.grade === grade).map(g => g.id));
  const rows = repo.list('examAttempts')
    .filter(a => a.refType !== 'practice' && a.status === 'released' && gids.has(a.groupId))
    .filter(a => !examId || a.refId === examId);
  const best = new Map();
  for(const a of rows){
    const k = examId ? a.studentId : a.studentId;
    const prev = best.get(k);
    if(!prev || (a.pct || 0) > (prev.pct || 0)) best.set(k, a);
  }
  return [...best.values()].map(a => ({ student: repo.get('users', a.studentId), group: repo.get('groups', a.groupId), attempt: a }))
    .filter(r => r.student)
    .sort((x, y) => (y.attempt.pct || 0) - (x.attempt.pct || 0) || (x.attempt.timeSpentSec || 0) - (y.attempt.timeSpentSec || 0));
}
export function gradesInScope(user = auth.getCurrentUser()){
  const gs = user.role === 'admin' ? repo.list('groups') : groupsInScope(user);
  return [...new Set(gs.map(g => g.grade).filter(Boolean))];
}
/** Monthly practice exam: full (all past questions, ordered) or errors-only. No points, no ranking. */
export function buildPractice(sid, { mode = 'full', month = null } = {}){
  const gids = new Set(groupsOfStudent(sid).map(g => g.id));
  const ym = month || new Date().toISOString().slice(0, 7);
  const past = repo.query('examAttempts', a => a.studentId === sid && a.refType !== 'practice' && a.status === 'released' && gids.has(a.groupId) && new Date(a.at).toISOString().slice(0, 7) === ym)
    .sort((a, b) => (a.at || 0) - (b.at || 0));
  if(!past.length) throw new Error('مفيش امتحانات متصححة في الشهر ده لسه — حل امتحان الأول');
  const questions = []; const seen = new Set();
  for(const a of past){
    const e = getExam(a.refId); if(!e) continue;
    for(const pq of (a.perQuestion || [])){
      if(mode === 'errors' && pq.correct !== false) continue;
      const q = (e.questions || []).find(x => x.id === pq.qid);
      if(!q) continue;
      const sig = norm(q.text) + '|' + q.type;
      if(seen.has(sig)) continue;
      seen.add(sig);
      questions.push({ ...q, id: 'pq' + questions.length + '_' + Math.random().toString(36).slice(2, 6) });
    }
  }
  if(!questions.length) throw new Error(mode === 'errors' ? '🎉 مفيش أخطاء في الشهر ده — كل إجاباتك كانت صح!' : 'مفيش أسئلة متاحة للتدريب');
  const id = uid('px_');
  const exam = {
    id, kind: 'practice', practiceMode: mode, ownerSid: sid,
    title: mode === 'errors' ? 'تدريب على أخطاء ' + ym : 'امتحان شامل — ' + ym,
    groupId: [...gids][0] || null, shuffle: mode !== 'full',
    timing: { mode: 'total', totalMin: Math.max(10, Math.min(90, questions.length * 2)), perQuestionSec: 45 },
    release: 'instant', passPct: 75, reward: { pass: 0 }, allowRetry: true, published: true,
    points: questions.reduce((s, q) => s + (Number(q.points) || 1), 0),
    questions, at: Date.now(), sourceAttempts: past.map(a => a.id)
  };
  repo.set('exams', id, exam);
  return exam;
}
export function practiceHistory(sid){
  return repo.query('examAttempts', a => a.studentId === sid && a.refType === 'practice').sort((a, b) => (b.at || 0) - (a.at || 0));
}
/** Full solved review — only for released attempts. */
export function reviewOf(attemptId){
  const a = repo.get('examAttempts', attemptId); if(!a) return null;
  if(a.status !== 'released') return null;
  const e = getExam(a.refId);
  return { attempt: a, exam: e, items: (a.perQuestion || []).map(pq => ({ ...pq, question: (e?.questions || []).find(q => q.id === pq.qid) || null })) };
}
export function statsFor(sid){
  const rows = repo.query('examAttempts', a => a.studentId === sid && a.refType !== 'practice' && a.status === 'released');
  const n = rows.length;
  return { attempts: n, avgPct: n ? Math.round(rows.reduce((s, a) => s + (a.pct || 0), 0) / n) : 0, best: n ? Math.max(...rows.map(a => a.pct || 0)) : 0, passed: rows.filter(a => (a.pct || 0) >= 75).length, violations: rows.reduce((s, a) => s + (a.violations || 0), 0), timeSpentSec: rows.reduce((s, a) => s + (a.timeSpentSec || 0), 0), pending: repo.query('examAttempts', a => a.studentId === sid && a.status !== 'released').length };
}
export function recordOfflineGrade({ examId, studentId, score, max, note = '' }){
  const user = auth.getCurrentUser(); requireCap(user, 'gradeRecord');
  const e = getExam(examId); if(!e) throw new Error('الامتحان مش موجود');
  if(user.role !== 'admin' && !groupsInScope(user).some(g => g.id === e.groupId)) throw new Error('برّه نطاقك 🚫');
  const m = Number(max) || Number(e.points) || 100; const s = Number(score);
  if(!(s >= 0) || s > m) throw new Error('الدرجة لازم بين 0 و ' + m);
  const pct = Math.round(s * 100 / m);
  const id = uid('ea_');
  const doc = { id, studentId, refType: 'exam', refId: examId, examTitle: e.title, groupId: e.groupId, kind: 'offline', autoScore: s, manualScore: 0, score: s, max: m, pct, perQuestion: [], essayCount: 0, essayGraded: 0, timeSpentSec: 0, violations: 0, events: [], release: 'instant', status: 'released', released: true, releasedAt: Date.now(), note, by: user.id, at: Date.now() };
  repo.set('examAttempts', id, doc);
  finalizeRelease(doc, e);
  EventBus.publish('content:changed', { examId });
  return doc;
}
export function studentsForExam(examId){ const e = getExam(examId); return e ? studentsOfGroup(e.groupId) : []; }