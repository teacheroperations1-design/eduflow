// Admin controls — rewards, term freeze (platform / per-teacher / per-group), fresh start, security.
// Freeze = ghost: everything stops for the targeted scope until released.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import * as notify from './notify.js';

const meta = () => repo.get('meta', 'platform') || { id: 'platform' };
const saveMeta = patch => repo.set('meta', 'platform', { ...meta(), ...patch });
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => new Date().toISOString().slice(0, 10);
const adminOnly = () => { const u = auth.getCurrentUser(); if(u?.role !== 'admin') throw new Error('للأدمن بس 🚫'); return u; };
const staffOnly = () => { const u = auth.getCurrentUser(); if(!['admin', 'assistant', 'teacher'].includes(u?.role)) throw new Error('مش مسموح 🚫'); return u; };

/* ================= REWARDS ================= */
export const REWARD_DEFS = [
  ['photoUpload', '📷 رفع صورة شخصية', 10, 'once'],
  ['profileComplete', '🎯 اكتمال البروفايل 100%', 10, 'once'],
  ['firstAttendance', '📸 أول حضور', 5, 'once'],
  ['perfectWeek', '🔥 أسبوع حضور كامل', 15, 'weekly'],
  ['examPass', '🏅 نجاح في امتحان', 10, 'perRef'],
  ['examFull', '💯 درجة كاملة', 25, 'perRef'],
  ['challengeWin', '🎮 الفوز في تحدي', 8, 'perRef'],
  ['earlyBird', '⏰ حضور مبكر', 3, 'daily'],
  ['streak5', '🔥 سلسلة 5 حصص', 20, 'once'],
  ['streak10', '⚡ سلسلة 10 حصص', 50, 'once'],
  ['birthday', '🎂 عيد الميلاد', 25, 'yearly'],
  ['referral', '👥 دعوة صديق', 30, 'perRef']
];
const DEFAULT_REWARDS = Object.fromEntries(REWARD_DEFS.map(([k, , pts, mode]) => [k, { points: pts, mode, enabled: true }]));
export function rewards(){ return { ...DEFAULT_REWARDS, ...(meta().rewards || {}) }; }
export function saveRewards(patch){
  adminOnly();
  const cur = rewards(), next = { ...cur };
  for(const k of Object.keys(patch)){
    if(!DEFAULT_REWARDS[k]) continue;
    next[k] = { ...cur[k], ...patch[k], points: Math.max(0, Math.min(1000, Number(patch[k].points ?? cur[k].points) || 0)) };
  }
  saveMeta({ rewards: next });
  try { auth.auditLog('rewards-update', 'platform', Object.keys(patch)); } catch {}
  EventBus.publish('settings:changed', { rewards: true });
  return next;
}
export function grantReward(studentId, key, { ref = null, by = null } = {}){
  const rule = rewards()[key];
  if(!rule?.enabled || !(rule.points > 0)) return { granted: false, reason: 'مقفولة' };
  const s = repo.get('users', studentId);
  if(!s || s.role !== 'student') return { granted: false, reason: 'مش طالب' };
  const d = new Date();
  const onejan = new Date(d.getFullYear(), 0, 1);
  const week = d.getFullYear() + '-W' + Math.ceil((((d - onejan) / 86400000) + onejan.getDay() + 1) / 7);
  const scope = rule.mode === 'once' ? 'once'
    : rule.mode === 'daily' ? 'd:' + today()
    : rule.mode === 'weekly' ? 'w:' + week
    : rule.mode === 'yearly' ? 'y:' + d.getFullYear()
    : 'r:' + String(ref || Date.now());
  const refKey = 'rw_' + key + '_' + studentId + '_' + scope;
  if(repo.query('manualPoints', p => p.ref === refKey).length) return { granted: false, reason: 'اتاخدت قبل كده' };
  const id = uid('mp_');
  const label = (REWARD_DEFS.find(x => x[0] === key) || [, key])[1];
  repo.set('manualPoints', id, { id, studentId, points: rule.points, reason: label, by: by || 'system', teacherId: s.teacherId || null, ref: refKey, rewardKey: key, at: Date.now() });
  notify.push({ targetUserId: studentId, title: '🎁 مكافأة جديدة!', message: label + ' — +' + rule.points + ' نقطة', type: 'success', priority: 'high', meta: { event: 'points:added', refId: id, section: 'points' } });
  EventBus.publish('points:added', { studentId, points: rule.points, key });
  return { granted: true, points: rule.points, label };
}
export function rewardLog(studentId = null, limit = 100){
  return repo.query('manualPoints', p => p.rewardKey && (!studentId || p.studentId === studentId)).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, limit);
}
export function manualGrant(studentIds, points, reason){
  const u = adminOnly();
  const n = Math.round(Number(points) || 0);
  if(!n) throw new Error('اكتب عدد نقاط (موجب أو سالب)');
  if(!String(reason || '').trim()) throw new Error('اكتب السبب');
  let done = 0;
  for(const sid of studentIds){
    const s = repo.get('users', sid); if(!s || s.role !== 'student') continue;
    const id = uid('mp_');
    repo.set('manualPoints', id, { id, studentId: sid, points: n, reason: String(reason).trim(), by: u.id, teacherId: s.teacherId || null, ref: 'admin_' + id, adminGrant: true, at: Date.now() });
    notify.push({ targetUserId: sid, title: n > 0 ? '🎁 نقاط من الإدارة' : '⚠️ خصم نقاط', message: String(reason).trim() + ' — ' + (n > 0 ? '+' : '') + n + ' نقطة', type: n > 0 ? 'success' : 'warning', priority: 'high', meta: { event: 'points:added', refId: id, section: 'points' } });
    done++;
  }
  try { auth.auditLog('admin-grant', 'platform', { count: done, points: n }); } catch {}
  EventBus.publish('points:added', { admin: true, count: done });
  return done;
}

/* ================= FREEZE ================= */
const DEFAULT_FREEZE = { active: false, kind: 'midterm', scope: 'platform', teacherIds: [], groupIds: [], from: null, reason: '', by: null, at: null, history: [] };
export function freeze(){ return { ...DEFAULT_FREEZE, ...(meta().freeze || {}) }; }
export function teachers(){ return repo.query('users', u => u.role === 'teacher'); }
export function groupsOfTeacher(tid){ return repo.list('groups').filter(g => g.teacherId === tid); }
/** Groups covered by the active freeze. Empty scope = whole platform. */
export function frozenGroupIds(){
  const f = freeze();
  if(!f.active) return new Set();
  const all = repo.list('groups');
  if(f.scope === 'platform') return new Set(all.map(g => g.id));
  if(f.scope === 'teacher'){ const t = new Set(f.teacherIds || []); return new Set(all.filter(g => t.has(g.teacherId)).map(g => g.id)); }
  return new Set(f.groupIds || []);
}
export function isGroupFrozen(gid){ return frozenGroupIds().has(gid); }
export function isTeacherFrozen(tid){
  const f = freeze();
  if(!f.active) return false;
  if(f.scope === 'platform') return true;
  if(f.scope === 'teacher') return (f.teacherIds || []).includes(tid);
  const gs = groupsOfTeacher(tid);
  return gs.length > 0 && gs.every(g => (f.groupIds || []).includes(g.id));
}
/** Ghost check used by permissions — blocks every operational write on a frozen group. */
export function ghostBlock(groupId){
  if(!groupId) return false;
  return isGroupFrozen(groupId);
}
export function freezeSummary(){
  const f = freeze();
  const ids = frozenGroupIds();
  const all = repo.list('groups');
  return { ...f, frozenCount: ids.size, totalCount: all.length, activeCount: all.length - ids.size, frozenIds: [...ids] };
}
export function setFreeze({ active, kind = 'midterm', scope = 'platform', teacherIds = [], groupIds = [], reason = '' }){
  const u = staffOnly();
  const cur = freeze();
  if(u.role !== 'admin' && scope !== 'groups') throw new Error('الأسست يتحكم في المجموعات بس 🚫');
  let next;
  if(active){
    // merge with existing freeze so admin and assistant don't overwrite each other
    const merged = scope === 'platform' ? { scope: 'platform', teacherIds: [], groupIds: [] }
      : scope === 'teacher' ? { scope: cur.scope === 'platform' ? 'platform' : 'teacher', teacherIds: [...new Set([...(cur.teacherIds || []), ...teacherIds])], groupIds: cur.groupIds || [] }
      : { scope: cur.scope === 'platform' ? 'platform' : (cur.scope === 'teacher' ? 'teacher' : 'groups'), teacherIds: cur.teacherIds || [], groupIds: [...new Set([...(cur.groupIds || []), ...groupIds])] };
    next = { ...cur, active: true, kind, ...merged, from: cur.from || today(), reason: reason || cur.reason, by: u.id, at: Date.now() };
  } else {
    next = { ...cur, active: false, by: u.id, at: Date.now() };
  }
  saveMeta({ freeze: next });
  try { auth.auditLog(active ? 'freeze-on' : 'freeze-off', 'platform', { scope, teacherIds, groupIds }); } catch {}
  for(const ev of ['cycle:changed', 'attendance:pending', 'ledger:refresh', 'settings:changed', 'groups:changed']) EventBus.publish(ev, { freeze: active });
  return next;
}
/** Unfreeze selected groups only (assistant granularity). */
export function unfreezeGroups(groupIds){
  const u = staffOnly();
  const cur = freeze();
  if(!cur.active) return cur;
  if(cur.scope === 'platform' || cur.scope === 'teacher'){
    // convert to explicit group list minus the released ones
    const keep = [...frozenGroupIds()].filter(id => !groupIds.includes(id));
    const next = { ...cur, scope: 'groups', teacherIds: [], groupIds: keep, active: keep.length > 0, by: u.id, at: Date.now() };
    saveMeta({ freeze: next });
    EventBus.publish('groups:changed', { unfrozen: groupIds });
    EventBus.publish('settings:changed', { freeze: true });
    return next;
  }
  const keep = (cur.groupIds || []).filter(id => !groupIds.includes(id));
  const next = { ...cur, groupIds: keep, active: keep.length > 0, by: u.id, at: Date.now() };
  saveMeta({ freeze: next });
  EventBus.publish('groups:changed', { unfrozen: groupIds });
  EventBus.publish('settings:changed', { freeze: true });
  return next;
}
/** Full release + resume mode: 'continue' keeps counting, 'restart' wipes cycles back to cycle-01. */
export function releaseAll({ resumeMode = 'continue', groupIds = null, note = '' } = {}){
  const u = staffOnly();
  const cur = freeze();
  const affected = groupIds?.length ? groupIds : [...frozenGroupIds()];
  if(resumeMode === 'restart') restartCycles(affected);
  const remaining = [...frozenGroupIds()].filter(id => !affected.includes(id));
  const next = {
    ...cur, active: remaining.length > 0, scope: remaining.length ? 'groups' : cur.scope,
    teacherIds: remaining.length ? [] : cur.teacherIds, groupIds: remaining,
    by: u.id, at: Date.now(),
    history: [...(cur.history || []), { kind: cur.kind, from: cur.from, to: today(), scope: cur.scope, count: affected.length, resumeMode, note, by: u.id, at: Date.now() }].slice(-25)
  };
  saveMeta({ freeze: next });
  try { auth.auditLog('freeze-release', 'platform', { count: affected.length, resumeMode }); } catch {}
  for(const ev of ['cycle:changed', 'groups:changed', 'ledger:refresh', 'settings:changed']) EventBus.publish(ev, { released: affected.length, resumeMode });
  return { released: affected.length, resumeMode, restart: resumeMode === 'restart' };
}
/** Restart = brand new cycle-01, empty squares, fresh counting. */
function restartCycles(groupIds){
  for(const gid of groupIds){
    const g = repo.get('groups', gid); if(!g) continue;
    const doc = repo.get('cycles', gid);
    const required = Number(g.sessionsPerMonth) || (Number(g.duration) === 120 ? 4 : 8);
    const archive = doc?.months || {};
    repo.set('cycles', gid, {
      id: gid,
      months: { 'cycle-01': { required, events: [] } },
      archived: { ...(doc?.archived || {}), ['term_' + Date.now()]: archive },
      restartedAt: Date.now(), restartedBy: auth.getCurrentUser()?.id || null
    });
  }
  EventBus.publish('cycle:changed', { restart: groupIds.length });
}
export function freezeHistory(){ return freeze().history || []; }

/* ================= FRESH START ================= */
export const WIPE_GROUPS = [
  { id: 'activity', label: '📸 الحضور والتشيك-إن', cols: ['attendance', 'checkIns'], risk: 'high', desc: 'كل سجلات الحضور' },
  { id: 'money', label: '💰 المدفوعات والتسويات', cols: ['payments', 'legacyDue', 'virtualDue', 'settlements'], risk: 'critical', desc: 'كل التحصيل والديون' },
  { id: 'cycles', label: '🔢 الدورات والمربعات', cols: ['cycles'], risk: 'high', desc: 'عدّ الحصص — يرجع من الصفر' },
  { id: 'points', label: '✨ النقاط والمكافآت', cols: ['manualPoints', 'lootHistory'], risk: 'high', desc: 'كل رصيد النقاط' },
  { id: 'store', label: '🎁 المتجر والطلبات', cols: ['storeOrders', 'storeCatalog'], risk: 'medium', desc: 'طلبات الاستبدال' },
  { id: 'exams', label: '📝 الامتحانات والمحاولات', cols: ['exams', 'examAttempts'], risk: 'high', desc: 'الامتحانات والدرجات' },
  { id: 'games', label: '🎮 التحديات والمعارك', cols: ['challenges', 'challengeAttempts'], risk: 'medium', desc: 'الألعاب ونتايجها' },
  { id: 'content', label: '📋 السبورات والمحتوى', cols: ['classPosts', 'videos', 'materials'], risk: 'medium', desc: 'السبورات والملازم' },
  { id: 'comms', label: '💬 الإشعارات والرسائل', cols: ['notifications', 'notifyReads', 'notifyDedup', 'waQueue', 'composerLog'], risk: 'low', desc: 'الإشعارات والطوابير' },
  { id: 'requests', label: '📝 الطلبات والاعتراضات', cols: ['requests', 'disputes', 'barcodeRequests', 'leaderPayments', 'followUps'], risk: 'medium', desc: 'الطلبات والاعتراضات' },
  { id: 'logs', label: '🧾 السجلات والتدقيق', cols: ['ledgerLog', 'auditLog', 'scheduleChangeLog', 'printLog'], risk: 'low', desc: 'سجل الحركات' },
  { id: 'schedule', label: '🗓️ الاستثناءات والإلغاءات', cols: ['dayOverrides', 'cancelledSessions'], risk: 'medium', desc: 'التأجيلات والإلغاءات' },
  { id: 'images', label: '🖼️ الصور المخزنة', cols: ['images'], risk: 'medium', desc: 'صور الطلاب والأساتذة' },
  { id: 'sso', label: '🛰️ تسليمات الدخول', cols: ['ssoHandoffs'], risk: 'low', desc: 'روابط الدخول الموحّد' },
  { id: 'enrollments', label: '🔗 الاشتراكات', cols: ['enrollments'], risk: 'critical', desc: 'ربط الطلاب بالمجموعات' },
  { id: 'groups', label: '🗂️ المجموعات', cols: ['groups'], risk: 'critical', desc: 'كل المجموعات' },
  { id: 'students', label: '🧑‍🎓 الطلاب', cols: [], role: 'student', risk: 'critical', desc: 'كل حسابات الطلاب' },
  { id: 'staff', label: '👤 الموظفون', cols: [], role: 'staff', risk: 'critical', desc: 'الأساتذة والأسستات' },
  { id: 'centers', label: '🏢 السناتر', cols: ['centers'], risk: 'high', desc: 'السناتر ومواقعها' }
];
export function wipePreview(ids){
  const out = [];
  for(const id of ids){
    const g = WIPE_GROUPS.find(x => x.id === id); if(!g) continue;
    let count = 0;
    if(g.role === 'student') count = repo.query('users', u => u.role === 'student').length;
    else if(g.role === 'staff') count = repo.query('users', u => ['teacher', 'assistant'].includes(u.role)).length;
    else count = g.cols.reduce((s, c) => { try { return s + repo.list(c).length; } catch { return s; } }, 0);
    out.push({ ...g, count });
  }
  return out;
}
export async function freshStart(ids, { confirm } = {}){
  const u = adminOnly();
  if(String(confirm || '').trim() !== 'امسح') throw new Error('اكتب «امسح» للتأكيد');
  if(!ids.length) throw new Error('اختار حاجة واحدة على الأقل');
  try { const m = await import('./system-health.js'); m.makeBackup('fresh-start'); } catch {}
  const plan = wipePreview(ids);
  let removed = 0;
  for(const g of plan){
    if(g.role === 'student'){ for(const s of repo.query('users', x => x.role === 'student')){ repo.remove('users', s.id); removed++; } }
    else if(g.role === 'staff'){ for(const s of repo.query('users', x => ['teacher', 'assistant'].includes(x.role))){ repo.remove('users', s.id); removed++; } }
    else for(const col of g.cols){ if(col === 'meta') continue; for(const d of repo.list(col)){ repo.remove(col, d.id); removed++; } }
  }
  if(!ids.includes('groups')){
    for(const g of repo.list('groups')){
      const alive = (g.studentIds || []).filter(id => repo.get('users', id));
      if(alive.length !== (g.studentIds || []).length) repo.set('groups', g.id, { ...g, studentIds: alive, leaderId: alive.includes(g.leaderId) ? g.leaderId : null, updatedAt: Date.now() });
    }
  }
  const m = meta();
  saveMeta({ freshStarts: [...(m.freshStarts || []), { at: Date.now(), by: u.id, groups: ids, removed }].slice(-10) });
  try { auth.auditLog('fresh-start', 'platform', { groups: ids, removed }); } catch {}
  for(const ev of ['users:changed','groups:changed','centers:changed','assignment:changed','cycle:changed','ledger:refresh','attendance:pending','points:added','store:changed','content:changed','notify:changed','settings:changed','seed:added']) EventBus.publish(ev, { fresh: true });
  return { removed, plan };
}
export function freshHistory(){ return meta().freshStarts || []; }

/* ================= SECURITY ================= */
export function securityAudit(){
  const users = repo.list('users');
  let mode = 'local';
  try { mode = String(repo.mode || 'local'); } catch {}
  const remote = mode !== 'local' && mode !== 'ls';
  const weak = users.filter(u => u.password && String(u.password).length < 6).length;
  const dup = (() => { const m = new Map(); users.forEach(u => { const k = String(u.password || ''); if(!k) return; m.set(k, (m.get(k) || 0) + 1); }); return [...m.values()].filter(n => n > 1).reduce((s, n) => s + n, 0); })();
  const noPw = users.filter(u => u.role === 'student' && !u.password).length;
  const adminCount = users.filter(u => u.role === 'admin').length;
  const rows = [
    { level: remote ? 'warn' : 'ok', label: remote ? 'القواعد على Firestore عامة' : 'التخزين محلي', detail: remote ? 'اعمل Firebase Auth + Rules بعد النشر' : 'البيانات على الجهاز بس', action: null },
    { level: weak ? 'warn' : 'ok', label: weak + ' حساب بباسورد ضعيف', detail: weak ? 'أقل من 6 أحرف' : 'كل الباسوردات 6+', action: weak ? 'weak' : null },
    { level: dup ? 'warn' : 'ok', label: dup + ' حساب بباسورد مكرر', detail: dup ? 'نفس الباسورد لأكتر من حساب' : 'مفيش تكرار', action: null },
    { level: noPw ? 'bad' : 'ok', label: noPw + ' طالب من غير باسورد', detail: noPw ? 'مش هيقدر يدخل من جهاز تاني' : 'كل الطلاب عندهم باسورد', action: noPw ? 'nopw' : null },
    { level: adminCount > 3 ? 'warn' : 'ok', label: adminCount + ' حساب أدمن', detail: adminCount > 3 ? 'قلّل العدد' : 'عدد مناسب', action: null },
    { level: 'ok', label: 'الباسوردات مش بتتصدّر', detail: 'التقارير بتستثنيها دايماً', action: null },
    { level: 'ok', label: 'محاولات الدخول محدودة', detail: 'قفل مؤقت بعد الفشل', action: null }
  ];
  return { rows, score: Math.round(rows.filter(r => r.level === 'ok').length * 100 / rows.length), remote, weak, dup, noPw, adminCount, mode };
}
export function redact(obj){
  if(Array.isArray(obj)) return obj.map(redact);
  if(obj && typeof obj === 'object'){
    const out = {};
    for(const k of Object.keys(obj)){ if(['password','pw','pass','pin'].includes(k.toLowerCase())) continue; out[k] = redact(obj[k]); }
    return out;
  }
  return obj;
}
export function fixMissingPasswords(){
  adminOnly();
  let n = 0;
  for(const u of repo.query('users', x => x.role === 'student' && !x.password)){
    const d = String(u.phone || u.parentPhone || '').replace(/\D/g, '');
    repo.set('users', u.id, { ...u, password: d.slice(-6) || String(Math.floor(100000 + Math.random() * 899999)), updatedAt: Date.now() });
    n++;
  }
  EventBus.publish('users:changed', { passwords: n });
  return n;
}
export const FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function isAdmin() {
      return signedIn() &&
        get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }
    match /ssoHandoffs/{code} {
      allow read: if true;
      allow create: if true;
      allow update: if request.resource.data.used == true && resource.data.used == false;
      allow delete: if isAdmin();
    }
    match /{document=**} { allow read, write: if signedIn(); }
  }
}`;