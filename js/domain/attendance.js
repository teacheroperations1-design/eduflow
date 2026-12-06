// Attendance — present/absent ONLY (no "late"). Percentages everywhere, per-record source (via/at/by),
// ±15min window, optional geofence via browser geolocation (no maps API), self check-in.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { assertGroupScope, studentsOfGroup, groupsOfStudent, groupsInScope } from './assignments.js';
import { toMin, durationOf } from './schedule.js';
import { timeFor, isCancelled } from './schedule-overrides.js';
import { withinCenter, centerGeo, getCenterByName } from './centers.js';
import * as points from './points.js';
import * as notify from './notify.js';

const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const today = () => iso(new Date());
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const attId = (gid, date) => 'att_' + gid + '_' + date;
export const VIA = { door: '🚪 باركود الباب', self: '📱 حضّر نفسه', leader: '👑 الليدر', teacher: '🧑‍🏫 الأستاذ', assistant: '🛠️ الأسست', admin: '🛡️ الأدمن', manual: '✍️ يدوي', dispute: '⚖️ اعتراض', settle: '🌙 تسوية' };
const norm = s => s === 'absent' ? 'absent' : 'present';

export function geoSettings(){
  const m = repo.get('meta', 'platform') || {};
  return { enabled: !!m.geo?.enabled, toleranceM: Math.max(0, Number(m.geo?.toleranceM ?? 30)) };
}
export function sessionWindow(gid, date){
  const g = repo.get('groups', gid); if(!g) return null;
  const time = timeFor(g, date); if(!time) return null;
  const t = toMin(time);
  return { groupId: gid, date, time, start: t - 15, end: t + 15, duration: durationOf(g), center: g.center || '' };
}
export function doorOpen(gid, date){ const w = sessionWindow(gid, date); if(!w) return false; const n = nowMin(); return n >= w.start && n <= w.end; }
export function windowState(gid, date){
  const w = sessionWindow(gid, date); if(!w) return { state: 'none' };
  const n = nowMin();
  if(n < w.start) return { state: 'before', win: w, minsTo: w.start - n };
  if(n <= w.end) return { state: 'open', win: w, minsLeft: w.end - n };
  return { state: 'closed', win: w };
}
export function readPosition({ timeout = 12000 } = {}){
  return new Promise(res => {
    if(!navigator.geolocation) return res({ error: 'المتصفح مش بيدعم تحديد الموقع' });
    navigator.geolocation.getCurrentPosition(
      p => res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy || 0), at: Date.now() }),
      e => res({ error: e.code === 1 ? 'لازم تسمح بتحديد الموقع عشان تحضّر نفسك' : 'مش قادرين نحدد موقعك دلوقتي' }),
      { enableHighAccuracy: true, timeout, maximumAge: 15000 });
  });
}
function geoGate(group, position){
  const cfg = geoSettings();
  if(!cfg.enabled) return { ok: true, skipped: true };
  if(!centerGeo(getCenterByName(group.center))) return { ok: false, message: 'السنتر مش محدد الموقع — الحضور من باركود الباب أو الإدارة بس.' };
  if(!position || position.error) return { ok: false, message: position?.error || 'محتاجين موقعك عشان نتأكد إنك في السنتر.' };
  const r = withinCenter(group.center, position, cfg.toleranceM);
  if(!r.ok) return { ok: false, message: `انت برّه نطاق السنتر (${r.distance} م والمسموح ${r.radius} م).` };
  return { ok: true, distance: r.distance, radius: r.radius, accuracy: position.accuracy };
}
export function markCheckIn({ studentId, groupId, date, method = 'qr', position = null, by = null }){
  const d = date || today(); const win = sessionWindow(groupId, d);
  if(!win) throw new Error('مفيش حصة للمجموعة دي النهاردة (أو ملغية) 🚫');
  const g = repo.get('groups', groupId);
  if(!(g.studentIds || []).includes(studentId)) throw new Error('الطالب مش في المجموعة دي');
  const n = nowMin();
  if(n < win.start || n > win.end) throw new Error('نافذة التشيك-إن مقفولة — بتفتح ' + win.time + ' ±15 دقيقة ⏰');
  const gate = geoGate(g, position);
  if(!gate.ok){ const e = new Error(gate.message); e.geo = gate; throw e; }
  const id = 'ci_' + studentId + '_' + groupId + '_' + d;
  const prev = repo.get('checkIns', id); if(prev) return prev;
  const doc = { id, studentId, groupId, date: d, at: Date.now(), method, via: method === 'self' ? 'self' : 'door', by: by || studentId, status: 'pending', source: 'qr', geo: gate.skipped ? null : { distance: gate.distance, radius: gate.radius, accuracy: gate.accuracy || null } };
  repo.set('checkIns', id, doc);
  EventBus.publish('attendance:checkin', doc);
  notify.pushOnce('ci-' + groupId + '-' + d, { targetRole: 'assistant', title: '📸 تشيك-إن جديد', message: (repo.get('users', studentId)?.name || 'طالب') + ' — ' + g.name, type: 'attendance', meta: { event: 'attendance:checkin', refId: id, section: 'attendance', url: 'pages/assistant.html#attendance' } });
  return doc;
}
export async function selfCheckIn({ studentId, groupId }){
  const cfg = geoSettings(); const g = repo.get('groups', groupId);
  let position = null;
  if(cfg.enabled && centerGeo(getCenterByName(g?.center))) position = await readPosition();
  return markCheckIn({ studentId, groupId, method: 'self', position });
}
export function resolveDoorCode(code){
  const k = String(code || '').trim().toUpperCase(); if(!k) return null;
  return repo.query('users', u => u.role === 'student' && String(u.code || '').toUpperCase() === k)[0] || null;
}
export function listCheckIns({ groupId, date } = {}){ return repo.list('checkIns').filter(c => (!groupId || c.groupId === groupId) && (!date || c.date === date)); }
export function attendanceFor(gid, date){ return repo.get('attendance', attId(gid, date)) || repo.list('attendance').find(a => a.groupId === gid && a.date === date) || null; }
export function rosterDetail(gid, date){
  const g = repo.get('groups', gid); if(!g) return [];
  const d = date || today();
  const att = attendanceFor(gid, d);
  const ins = new Map(listCheckIns({ groupId: gid, date: d }).map(c => [c.studentId, c]));
  const recs = new Map((att?.records || []).map(r => [r.studentId, r]));
  return studentsOfGroup(gid).map(s => {
    const ci = ins.get(s.id), r = recs.get(s.id);
    return { student: s, status: norm(r?.status || 'present'), via: r?.via || ci?.via || null, at: r?.at || ci?.at || null, by: r?.by || ci?.by || null, checkIn: ci || null, geo: ci?.geo || null };
  });
}
export function buildAttendanceFromCheckIns(gid, date){
  const user = auth.getCurrentUser(); requireCap(user, 'attendanceBuild'); assertGroupScope(user, gid);
  const g = repo.get('groups', gid); if(!g) throw new Error('المجموعة مش موجودة');
  const d = date || today();
  const insMap = new Map(listCheckIns({ groupId: gid, date: d }).map(c => [c.studentId, c]));
  const records = studentsOfGroup(gid).map(s => ({ studentId: s.id, status: insMap.has(s.id) ? 'present' : 'absent' }));
  const prev = attendanceFor(gid, d); const id = prev?.id || attId(gid, d);
  const now = Date.now();
  const doc = { id, groupId: gid, groupName: g.name, date: d, records: records.map(r => { const ci = insMap.get(r.studentId); return { ...r, via: ci ? ci.via : user.role, at: ci ? ci.at : now, by: ci ? ci.by : user.id }; }), status: 'pending', source: 'checkin', submittedBy: user.id, updatedAt: now };
  repo.set('attendance', id, doc);
  EventBus.publish('attendance:pending', doc);
  notify.pushOnce('att-pending-' + id, { targetRole: 'assistant', title: '📸 رصد مستني الاعتماد', message: g.name + ' — ' + d, type: 'attendance', meta: { event: 'attendance:pending', refId: id, section: 'attendance', url: 'pages/assistant.html#attendance' } });
  return doc;
}
export function listPending(user = auth.getCurrentUser()){
  return repo.list('attendance').filter(a => a.status === 'pending')
    .filter(a => !user || user.role === 'admin' || user.role === 'assistant' || repo.get('groups', a.groupId)?.teacherId === (user.role === 'assistant' ? repo.get('users', user.id)?.teacherId : user.id))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
function awardAndStreak(att){
  const rules = points.getRules();
  for(const r of (att.records || [])){
    if(norm(r.status) === 'present') points.addManualPoints(r.studentId, rules.attendance, 'حضور حصة ' + att.date + ' — ' + att.groupName, att.approvedBy || att.submittedBy || null, repo.get('groups', att.groupId)?.teacherId || null, 'att:' + att.id + ':' + r.studentId);
    const u = repo.get('users', r.studentId);
    if(u) repo.set('users', r.studentId, { ...u, streaks: { ...(u.streaks || {}), attendance: studentStreak(r.studentId) } });
  }
}
export function approveAttendance(id, by){
  const user = auth.getCurrentUser(); requireCap(user, 'attendanceApprove');
  const att = repo.get('attendance', id); if(!att) throw new Error('الرصد مش موجود'); assertGroupScope(user, att.groupId);
  const saved = repo.set('attendance', id, { ...att, records: (att.records || []).map(r => ({ ...r, status: norm(r.status) })), status: 'approved', approvedBy: by || user.id, rejectReason: null, updatedAt: Date.now() });
  awardAndStreak(saved);
  EventBus.publish('attendance:pending', { id, approved: true }); EventBus.publish('ledger:refresh', { groupId: att.groupId });
  notify.pushOnce('att-ok-' + id, { targetRole: 'student', title: '✅ الحضور اتاعتمد', message: att.groupName + ' — ' + att.date, type: 'attendance', meta: { event: 'attendance:approved', refId: id, section: 'home' } });
  return saved;
}
export function rejectAttendance(id, reason, by){
  const user = auth.getCurrentUser(); requireCap(user, 'attendanceReject');
  const att = repo.get('attendance', id); if(!att) throw new Error('الرصد مش موجود'); assertGroupScope(user, att.groupId);
  const saved = repo.set('attendance', id, { ...att, status: 'rejected', rejectReason: reason || '', approvedBy: by || user.id, updatedAt: Date.now() });
  EventBus.publish('attendance:pending', { id, rejected: true });
  return saved;
}
export function saveManualAttendance({ groupId, date, records, by, source = 'manual', status = 'approved', via = null }){
  const user = auth.getCurrentUser(); requireCap(user, 'attendanceManual'); assertGroupScope(user, groupId);
  const g = repo.get('groups', groupId); if(!g) throw new Error('المجموعة مش موجودة');
  const d = date || today(); const st = status === 'pending' ? 'pending' : 'approved';
  const src = ['manual', 'teacher', 'settle', 'leader'].includes(source) ? source : 'manual';
  const prev = attendanceFor(groupId, d); const id = prev?.id || attId(groupId, d);
  const clean = (records || []).map(r => ({ studentId: r.studentId, status: norm(r.status) }));
  if(!clean.length) throw new Error('لازم ترصد طالب واحد على الأقل');
  const insMap = new Map(listCheckIns({ groupId, date: d }).map(c => [c.studentId, c]));
  const prevMap = new Map((prev?.records || []).map(r => [r.studentId, r]));
  const now = Date.now();
  const stamped = clean.map(r => {
    const ci = insMap.get(r.studentId), old = prevMap.get(r.studentId);
    const keep = old && norm(old.status) === r.status;
    return { studentId: r.studentId, status: r.status, via: ci ? ci.via : (keep ? old.via : (via || user.role)), at: ci ? ci.at : (keep ? old.at : now), by: ci ? ci.by : (keep ? old.by : (by || user.id)) };
  });
  const doc = { id, groupId, groupName: g.name, date: d, records: stamped, status: st, source: src, submittedBy: by || user.id, ...(st === 'approved' ? { approvedBy: by || user.id } : {}), updatedAt: now };
  repo.set('attendance', id, doc);
  if(st === 'approved') awardAndStreak(doc);
  else notify.pushOnce('att-pending-' + id, { targetRole: 'assistant', title: '🧑‍🏫 رصد مستني الاعتماد', message: g.name + ' — ' + d, type: 'attendance', meta: { event: 'attendance:pending', refId: id, section: 'attendance', url: 'pages/assistant.html#attendance' } });
  EventBus.publish('attendance:pending', { id, manual: st === 'approved', pending: st === 'pending' });
  EventBus.publish('ledger:refresh', { groupId });
  return doc;
}
export function todayRoster(user = auth.getCurrentUser()){
  const d = today();
  return groupsInScope(user).map(g => {
    const t = timeFor(g, d); if(!t) return null;
    return { group: g, date: d, time: t, cancelled: isCancelled(d, g.id), attendance: attendanceFor(g.id, d), students: studentsOfGroup(g.id), checkins: listCheckIns({ groupId: g.id, date: d }), detail: rosterDetail(g.id, d) };
  }).filter(Boolean).sort((a, b) => toMin(a.time) - toMin(b.time));
}
export function studentStreak(sid){
  const gids = new Set(groupsOfStudent(sid).map(g => g.id));
  const rows = repo.list('attendance').filter(a => a.status === 'approved' && gids.has(a.groupId)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  let streak = 0;
  for(const a of rows){ const r = (a.records || []).find(x => x.studentId === sid); if(!r) continue; if(norm(r.status) === 'present') streak++; else break; }
  return streak;
}
/** Percentage-first stats. counts kept internally for the ratio only. */
export function studentMonthStats(sid, ym){
  const d = new Date(); const month = ym || (d.getFullYear() + '-' + pad(d.getMonth() + 1));
  const gids = new Set(groupsOfStudent(sid).map(g => g.id));
  let present = 0, sessions = 0;
  for(const a of repo.list('attendance')){ if(a.status !== 'approved' || !gids.has(a.groupId) || !String(a.date).startsWith(month)) continue; const r = (a.records || []).find(x => x.studentId === sid); if(!r) continue; sessions++; if(norm(r.status) === 'present') present++; }
  return { present, absent: sessions - present, sessions, pct: sessions ? Math.round(present * 100 / sessions) : 0 };
}
export function studentAllStats(sid){
  const gids = new Set(groupsOfStudent(sid).map(g => g.id));
  let present = 0, sessions = 0;
  for(const a of repo.list('attendance')){ if(a.status !== 'approved' || !gids.has(a.groupId)) continue; const r = (a.records || []).find(x => x.studentId === sid); if(!r) continue; sessions++; if(norm(r.status) === 'present') present++; }
  return { present, absent: sessions - present, sessions, pct: sessions ? Math.round(present * 100 / sessions) : 0 };
}
export function studentMonthDays(sid, ym){
  const d = new Date(); const month = ym || (d.getFullYear() + '-' + pad(d.getMonth() + 1));
  const [y, m] = month.split('-').map(Number); const days = new Date(y, m, 0).getDate();
  const gids = new Set(groupsOfStudent(sid).map(g => g.id)); const byDate = {};
  for(const a of repo.list('attendance')){ if(a.status !== 'approved' || !gids.has(a.groupId) || !String(a.date).startsWith(month)) continue; const r = (a.records || []).find(x => x.studentId === sid); if(r) byDate[a.date] = { status: norm(r.status), group: a.groupName, via: r.via || null, at: r.at || null }; }
  return Array.from({ length: days }, (_, i) => { const date = month + '-' + pad(i + 1); return { date, day: i + 1, ...(byDate[date] || { status: 'none' }) }; });
}
export function studentLog(sid, limit = 40){
  const gids = new Set(groupsOfStudent(sid).map(g => g.id));
  return repo.list('attendance').filter(a => gids.has(a.groupId)).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, limit)
    .map(a => { const r = (a.records || []).find(x => x.studentId === sid); return { date: a.date, group: a.groupName, groupId: a.groupId, approved: a.status === 'approved', status: norm(r?.status || 'present'), recorded: !!r, via: r?.via || null, at: r?.at || null }; });
}
export function groupMonthStats(gid, ym){
  const d = new Date(); const month = ym || (d.getFullYear() + '-' + pad(d.getMonth() + 1));
  const rows = repo.list('attendance').filter(a => a.groupId === gid && a.status === 'approved' && String(a.date).startsWith(month));
  let present = 0, total = 0;
  for(const a of rows) for(const r of (a.records || [])){ total++; if(norm(r.status) === 'present') present++; }
  return { sessions: rows.length, present, absent: total - present, pct: total ? Math.round(present * 100 / total) : 0 };
}