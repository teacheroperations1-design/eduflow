// SSO — one-time capability handoff. No server, no Cloud Functions, no Blaze.
// EduFlow writes a short-lived random-coded document; the sibling platform reads it once,
// marks it used, and provisions/logs in the same person. Payload has NO password.
import { repo } from './repo.js';
import { EventBus } from './bus.js';
import { auth } from './auth.js';

const COL = 'ssoHandoffs';
const DEFAULT = {
  enabled: false,
  ttlSec: 90,
  platforms: {
    learn: { name: 'حصتك', url: '', enabled: false, path: 'sso' },
    ketabi: { name: 'كتابي', url: '', enabled: false, path: 'sso' }
  }
};
const meta = () => repo.get('meta', 'platform') || { id: 'platform' };
export function eco(){
  const e = meta().ecosystem || {};
  return {
    ...DEFAULT, ...e,
    platforms: {
      learn: { ...DEFAULT.platforms.learn, ...(e.platforms?.learn || {}) },
      ketabi: { ...DEFAULT.platforms.ketabi, ...(e.platforms?.ketabi || {}) }
    }
  };
}
export function saveEco(patch){
  const u = auth.getCurrentUser();
  if(u?.role !== 'admin') throw new Error('إعدادات الربط للأدمن بس 🚫');
  const cur = eco();
  const next = {
    ...cur, ...patch,
    ttlSec: Math.min(600, Math.max(30, Number(patch.ttlSec ?? cur.ttlSec) || 90)),
    platforms: {
      learn: { ...cur.platforms.learn, ...(patch.platforms?.learn || {}) },
      ketabi: { ...cur.platforms.ketabi, ...(patch.platforms?.ketabi || {}) }
    }
  };
  for(const k of ['learn', 'ketabi']){
    const url = String(next.platforms[k].url || '').trim().replace(/\/+$/, '');
    if(url && !/^https?:\/\//i.test(url)) throw new Error('رابط ' + next.platforms[k].name + ' لازم يبدأ بـ https://');
    next.platforms[k].url = url;
  }
  repo.set('meta', 'platform', { ...meta(), ecosystem: next });
  try { auth.auditLog('ecosystem-settings', 'platform', { enabled: next.enabled }); } catch {}
  EventBus.publish('notify:policy', { ecosystem: true });
  return next;
}
function randomCode(bytes = 24){
  const a = new Uint8Array(bytes);
  (crypto || window.crypto).getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}
/** Public payload the sibling platform needs to provision the account. NO password. */
export function payloadFor(student, extra = {}){
  const groups = repo.query('groups', g => (g.studentIds || []).includes(student.id));
  return {
    uid: student.id,
    code: student.code || '',
    legacyCode: student.legacyCode || '',
    name: student.name || '',
    email: student.email || '',
    phone: student.phone || '',
    parentPhone: student.parentPhone || '',
    parentName: student.parentName || '',
    grade: student.grade || '',
    stage: student.stage || '',
    school: student.school || '',
    address: student.address || '',
    photoUrl: student.photoUrl || '',
    centers: [...new Set(groups.map(g => g.center).filter(Boolean))],
    teachers: [...new Set(groups.map(g => repo.get('users', g.teacherId)?.name).filter(Boolean))],
    groups: groups.map(g => ({ id: g.id, name: g.name, center: g.center || '', grade: g.grade || '' })),
    source: 'eduflow',
    ...extra
  };
}
/** Create a one-time handoff and return the URL to open on the sibling platform. */
export function makeHandoff(student, target = 'ketabi', extra = {}){
  const cfg = eco();
  const p = cfg.platforms[target];
  if(!p) throw new Error('منصة مش معروفة');
  if(!cfg.enabled) throw new Error('الربط مقفول — فعّله من إعدادات المنظومة');
  if(!p.enabled || !p.url) throw new Error('منصة «' + p.name + '» مش متظبطة (رابط + تفعيل)');
  if(!student) throw new Error('الطالب مش موجود');
  purgeHandoffs();
  const id = randomCode();
  const now = Date.now();
  const doc = {
    id, target, uid: student.id, code: student.code || '',
    payload: payloadFor(student, extra),
    createdAt: now, exp: now + cfg.ttlSec * 1000,
    used: false, usedAt: null, by: auth.getCurrentUser()?.id || null, at: now
  };
  repo.set(COL, id, doc);
  try { auth.auditLog('sso-handoff', student.id, { target }); } catch {}
  EventBus.publish('notify:policy', { handoff: id });
  const url = p.url + '/' + String(p.path || 'sso').replace(/^\/+/, '') + '?h=' + id;
  return { id, url, exp: doc.exp, target, name: p.name };
}
export function openHandoff(student, target = 'ketabi', extra = {}){
  const h = makeHandoff(student, target, extra);
  window.open(h.url, '_blank', 'noopener');
  return h;
}
/** Consumed by the receiving platform (or by EduFlow when it is the receiver). */
export function consumeHandoff(code, { target = null } = {}){
  const id = String(code || '').trim();
  if(!id) throw new Error('مفيش كود تسليم');
  const h = repo.get(COL, id);
  if(!h) throw new Error('كود التسليم مش موجود أو اتستخدم قبل كده');
  if(h.used) throw new Error('كود التسليم اتستخدم قبل كده');
  if(Date.now() > h.exp){ repo.remove(COL, id); throw new Error('كود التسليم انتهت صلاحيته — اطلب رابط جديد'); }
  if(target && h.target !== target) throw new Error('كود التسليم ده لمنصة تانية');
  repo.set(COL, id, { ...h, used: true, usedAt: Date.now() });
  try { auth.auditLog('sso-consume', h.uid, { target: h.target }); } catch {}
  EventBus.publish('notify:policy', { consumed: id });
  return h.payload;
}
export function listHandoffs(limit = 40){
  return repo.list(COL).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, limit)
    .map(h => ({ ...h, expired: Date.now() > h.exp, student: repo.get('users', h.uid) }));
}
export function purgeHandoffs(){
  const now = Date.now();
  let n = 0;
  for(const h of repo.list(COL)) if(h.used || now > h.exp + 60000){ repo.remove(COL, h.id); n++; }
  return n;
}
/** Receiver helper for OUR pages: /sso?h=... → log the student in locally. */
export function acceptIncoming(){
  const code = new URLSearchParams(location.search).get('h');
  if(!code) return null;
  const payload = consumeHandoff(code);
  const local = repo.get('users', payload.uid) || repo.query('users', u => u.role === 'student' && String(u.code || '').toUpperCase() === String(payload.code || '').toUpperCase())[0];
  if(local){ try { auth.quickLogin(local.id); } catch {} return { payload, student: local }; }
  return { payload, student: null };
}
export function status(){
  const cfg = eco();
  return {
    enabled: cfg.enabled, ttlSec: cfg.ttlSec,
    platforms: Object.entries(cfg.platforms).map(([key, p]) => ({ key, ...p, ready: !!(cfg.enabled && p.enabled && p.url) })),
    pending: repo.list(COL).filter(h => !h.used && Date.now() <= h.exp).length,
    total: repo.list(COL).length
  };
}
export const RECEIVER_SNIPPET = `// ===== الصق ده في صفحة /sso في المنصة التانية (كتابي / حصتك) =====
// بيقرأ كود التسليم من رابط EduFlow، يتحقق منه، ويعمل/يدخّل الحساب.
// محتاج Firebase config بتاع EduFlow (نفس المشروع) للقراءة lần واحدة.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore, doc, getDoc, updateDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const EDUFLOW_CFG = { /* الصق firebaseConfig بتاع EduFlow هنا */ };
const app = initializeApp(EDUFLOW_CFG, 'eduflow-sso');
const db = getFirestore(app);

export async function receiveHandoff(){
  const code = new URLSearchParams(location.search).get('h');
  if(!code) throw new Error('مفيش كود تسليم في الرابط');
  const ref = doc(db, 'ssoHandoffs', code);
  const snap = await getDoc(ref);
  if(!snap.exists()) throw new Error('الكود مش موجود أو اتستخدم');
  const h = snap.data();
  if(h.used) throw new Error('الكود اتستخدم قبل كده');
  if(Date.now() > h.exp) throw new Error('الكود انتهى — اطلب رابط جديد');
  await updateDoc(ref, { used: true, usedAt: Date.now() });
  return h.payload;   // { uid, code, name, email, phone, parentPhone, grade, stage, centers, teachers, groups, ... }
}

// الاستعمال:
// const p = await receiveHandoff();
// await provisionLocalAccount(p);   // اعمل/حدّث الحساب في منصتك بالبيانات دي
// location.replace('/checkout');    // أو الصفحة اللي عاوزها
`;