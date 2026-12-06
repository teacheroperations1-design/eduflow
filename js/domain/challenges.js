// Challenges — solo game + inter-group battles (standings by points/attendance/exams, settle rewards).
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { groupsInScope, studentsOfGroup } from './assignments.js';
import * as points from './points.js';
import * as notify from './notify.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const dayOf = t => { const d = new Date(t || Date.now()); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

export function list(gids = []){ const set = new Set(gids || []); return repo.list('challenges').filter(c => c.kind !== 'battle' && (!c.groupId || set.has(c.groupId))).sort((a, b) => (b.at || 0) - (a.at || 0)); }
export function save(ch){
  const user = auth.getCurrentUser(); requireCap(user, 'challengeSave');
  const title = String(ch.title || '').trim(); if(!title) throw new Error('اكتب عنوان التحدي');
  const questions = (ch.questions || []).map(q => ({ text: String(q.text || '').trim(), options: (q.options || []).slice(0, 4).map(String), answer: Number(q.answer) }));
  if(!questions.length) throw new Error('ضيف سؤال واحد على الأقل');
  for(const q of questions) if(!q.text || q.options.length !== 4 || !(q.answer >= 0 && q.answer <= 3)) throw new Error('كل سؤال: نص + 4 اختيارات + إجابة');
  const id = ch.id || uid('ch_'); const prev = repo.get('challenges', id);
  const doc = { ...prev, ...ch, id, title, emoji: ch.emoji || '🎯', groupId: ch.groupId || null, timePerQ: Number(ch.timePerQ) || 20, lives: Number(ch.lives) || 3, reward: Number(ch.reward) || 10, questions, at: prev?.at || Date.now() };
  repo.set('challenges', id, doc); EventBus.publish('challenges:changed', { id }); return doc;
}
export function remove(id){ requireCap(auth.getCurrentUser(), 'challengeRemove'); repo.remove('challenges', id); EventBus.publish('challenges:changed', { id, removed: true }); return true; }
export function attempt(ch, sid, { correct = 0, total = 0, timeSec = 0, combo = 0 } = {}){
  const c = typeof ch === 'string' ? repo.get('challenges', ch) : ch; if(!c) throw new Error('التحدي مش موجود');
  const today = dayOf(); const played = repo.query('challengeAttempts', a => a.challengeId === c.id && a.studentId === sid && dayOf(a.at) === today).length > 0;
  const perfect = total > 0 && correct === total; const score = correct * 10 + combo * 5; let awarded = 0;
  if(!played){ const res = points.addManualPoints(sid, (Number(c.reward) || 10) + (perfect ? 5 : 0), 'تحدي: ' + c.title + (perfect ? ' (علامة كاملة 🌟)' : ''), null, null, 'challenge:' + c.id + ':' + sid + ':' + today); awarded = res.granted || 0; }
  const doc = { id: uid('ca_'), challengeId: c.id, studentId: sid, correct, total, timeSec, combo, score, awarded, at: Date.now() };
  repo.set('challengeAttempts', doc.id, doc); EventBus.publish('challenges:changed', { attempt: doc.id });
  if(perfect && awarded) notify.push({ targetUserId: sid, title: '🌟 علامة كاملة!', message: 'خلّصت «' + c.title + '» من غير غلطة +' + awarded, type: 'success', meta: { event: 'challenge:won', refId: doc.id, section: 'challenges' } });
  return { attempt: doc, awarded, skipped: played, perfect };
}
export function leaderboard(chId){
  const rows = repo.query('challengeAttempts', a => a.challengeId === chId); const best = new Map();
  for(const a of rows){ const p = best.get(a.studentId); if(!p || a.score > p.score || (a.score === p.score && a.timeSec < p.timeSec)) best.set(a.studentId, a); }
  return [...best.values()].map(a => ({ student: repo.get('users', a.studentId), attempt: a })).filter(r => r.student).sort((x, y) => y.attempt.score - x.attempt.score || x.attempt.timeSec - y.attempt.timeSec);
}

/* ---------- inter-group battles ---------- */
export function listBattles(user = auth.getCurrentUser()){
  const gids = new Set(groupsInScope(user).map(g => g.id));
  return repo.list('challenges').filter(c => c.kind === 'battle' && (user.role === 'admin' || gids.has(c.groupA) || gids.has(c.groupB))).sort((a, b) => (b.at || 0) - (a.at || 0));
}
export function createBattle({ name, groupA, groupB, reward = 50, from, to, basis = 'points' }){
  const user = auth.getCurrentUser(); requireCap(user, 'challengeSave');
  if(!groupA || !groupB || groupA === groupB) throw new Error('اختار مجموعتين مختلفتين');
  const a = repo.get('groups', groupA), b = repo.get('groups', groupB);
  if(!a || !b) throw new Error('مجموعة مش موجودة');
  if(user.role !== 'admin'){ const gids = new Set(groupsInScope(user).map(g => g.id)); if(!gids.has(groupA) || !gids.has(groupB)) throw new Error('المجموعات برّه نطاقك 🚫'); }
  const id = uid('bt_');
  const doc = { id, kind: 'battle', name: String(name || '').trim() || ('معركة ' + a.name + ' × ' + b.name), groupA, groupB, reward: Number(reward) || 50, from: from || dayOf(), to: to || dayOf(Date.now() + 7 * 86400000), basis, status: 'running', at: Date.now(), by: user.id };
  repo.set('challenges', id, doc);
  EventBus.publish('challenges:changed', { battle: id });
  for(const g of [a, b]) for(const s of studentsOfGroup(g.id)) notify.push({ targetUserId: s.id, title: '⚔️ معركة جديدة!', message: doc.name + ' — جايبوا أعلى نقاط تفوزوا بـ' + doc.reward + ' نقطة لكل طالب 🏆', type: 'warning', meta: { event: 'challenge:won', refId: id, section: 'challenges' } });
  return doc;
}
export function battleScore(gid, basis, from, to){
  const ids = new Set((repo.get('groups', gid)?.studentIds || []));
  const inRange = t => { const d = dayOf(t); return d >= from && d <= to; };
  if(basis === 'attendance'){ let n = 0; for(const a of repo.list('attendance')) if(a.groupId === gid && a.status === 'approved' && inRange(new Date(a.date + 'T12:00').getTime())) n += (a.records || []).filter(r => ids.has(r.studentId) && (r.status === 'present' || r.status === 'late')).length; return n; }
  if(basis === 'exams'){ let n = 0; for(const a of repo.list('examAttempts')) if(ids.has(a.studentId) && inRange(a.at)) n += (a.pct || 0); return n; }
  let n = 0; for(const p of repo.list('manualPoints')) if(ids.has(p.studentId) && p.points > 0 && inRange(p.at)) n += p.points; return n;
}
export function battleStandings(id){
  const b = repo.get('challenges', id); if(!b || b.kind !== 'battle') return null;
  const a = battleScore(b.groupA, b.basis, b.from, b.to), bb = battleScore(b.groupB, b.basis, b.from, b.to);
  return { battle: b, a, b: bb, leader: a === bb ? null : (a > bb ? b.groupA : b.groupB) };
}
export function settleBattle(id){
  const user = auth.getCurrentUser(); requireCap(user, 'challengeSave');
  const b = repo.get('challenges', id); if(!b || b.kind !== 'battle') throw new Error('المعركة مش موجودة');
  if(b.status === 'settled') throw new Error('اتحسمت بالفعل');
  const st = battleStandings(id);
  if(!st.leader){ repo.set('challenges', id, { ...b, status: 'settled', draw: true, settledBy: user.id, settledAt: Date.now() }); EventBus.publish('challenges:changed', { battle: id }); return { draw: true }; }
  const winGroup = repo.get('groups', st.leader);
  for(const s of studentsOfGroup(st.leader)) points.addManualPoints(s.id, b.reward, '🏆 فوز بمعركة ' + b.name, user.id, winGroup.teacherId, 'battle:' + id + ':' + s.id);
  repo.set('challenges', id, { ...b, status: 'settled', winner: st.leader, settledBy: user.id, settledAt: Date.now() });
  EventBus.publish('challenges:changed', { battle: id });
  return { winner: st.leader, reward: b.reward };
}
export function removeBattle(id){ requireCap(auth.getCurrentUser(), 'challengeRemove'); repo.remove('challenges', id); EventBus.publish('challenges:changed', { battle: id, removed: true }); return true; }