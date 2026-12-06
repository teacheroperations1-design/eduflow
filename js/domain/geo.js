// Geofencing — admin defines each center's coordinates + radius. Student check-ins are enriched
// with distance automatically. Denying GPS never blocks attendance; it just skips the feature.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';

const POS_KEY = 'eduflow_geo_pos';
const PERM_KEY = 'eduflow_geo_perm';
const DEFAULT_RADIUS = 100;
let cached = null, warming = null, installed = false;

const meta = () => repo.get('meta', 'platform') || { id: 'platform' };
const saveMeta = p => repo.set('meta', 'platform', { ...meta(), ...p });

/* ---------------- config ---------------- */
const DEFAULT_CFG = { enabled: false, defaultRadius: DEFAULT_RADIUS, maxAccuracyM: 150, blockOutside: false };
export function config(){ return { ...DEFAULT_CFG, ...(meta().geo || {}) }; }
export function saveConfig(patch){
  const u = auth.getCurrentUser();
  if(u?.role !== 'admin') throw new Error('إعدادات الموقع للأدمن بس 🚫');
  const cur = config();
  const next = {
    ...cur, ...patch,
    defaultRadius: Math.min(2000, Math.max(30, Number(patch.defaultRadius ?? cur.defaultRadius) || DEFAULT_RADIUS)),
    maxAccuracyM: Math.min(1000, Math.max(20, Number(patch.maxAccuracyM ?? cur.maxAccuracyM) || 150))
  };
  saveMeta({ geo: next });
  try { auth.auditLog('geo-config', 'platform', next); } catch {}
  EventBus.publish('settings:changed', { geo: true });
  return next;
}
/** Per-center geofence. Admin-only writer. */
export function centerGeo(center){
  const c = typeof center === 'string' ? findCenter(center) : center;
  const g = c?.geo || null;
  const cfg = config();
  if(!g || !Number.isFinite(Number(g.lat)) || !Number.isFinite(Number(g.lng))) return { set: false, enabled: false, radiusM: cfg.defaultRadius };
  return { set: true, lat: Number(g.lat), lng: Number(g.lng), radiusM: Math.max(30, Number(g.radiusM) || cfg.defaultRadius), enabled: g.enabled !== false, by: g.by, at: g.at };
}
export function setCenterGeo(centerId, { lat, lng, radiusM, enabled = true }){
  const u = auth.getCurrentUser();
  if(u?.role !== 'admin') throw new Error('تحديد موقع السنتر للأدمن بس 🚫');
  const c = repo.get('centers', centerId);
  if(!c) throw new Error('السنتر مش موجود');
  const la = Number(lat), ln = Number(lng);
  if(!Number.isFinite(la) || la < -90 || la > 90) throw new Error('خط العرض غير صحيح');
  if(!Number.isFinite(ln) || ln < -180 || ln > 180) throw new Error('خط الطول غير صحيح');
  const r = Math.min(2000, Math.max(30, Number(radiusM) || config().defaultRadius));
  const geo = { lat: la, lng: ln, radiusM: r, enabled: !!enabled, by: u.id, at: Date.now() };
  repo.set('centers', centerId, { ...c, geo, updatedAt: Date.now() });
  try { auth.auditLog('center-geo', centerId, geo); } catch {}
  EventBus.publish('centers:changed', { centerId, geo: true });
  return geo;
}
export function clearCenterGeo(centerId){
  const u = auth.getCurrentUser();
  if(u?.role !== 'admin') throw new Error('للأدمن بس 🚫');
  const c = repo.get('centers', centerId);
  if(!c) return null;
  const next = { ...c, updatedAt: Date.now() };
  delete next.geo;
  repo.set('centers', centerId, next);
  EventBus.publish('centers:changed', { centerId, geo: false });
  return true;
}
function findCenter(name){
  const k = String(name || '').trim();
  return repo.list('centers').find(c => c.name === k) || null;
}
export function centersWithGeo(){
  return repo.list('centers').map(c => ({ center: c, geo: centerGeo(c) }));
}

/* ---------------- math ---------------- */
export function distanceM(a, b){
  if(!a || !b) return null;
  const R = 6371000, rad = d => d * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat/2)**2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng/2)**2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(s))));
}

/* ---------------- device position ---------------- */
export function permissionState(){
  try { return localStorage.getItem(PERM_KEY) || 'unknown'; } catch { return 'unknown'; }
}
function setPerm(v){ try { localStorage.setItem(PERM_KEY, v); } catch {} }
export function cachedPosition(){
  if(cached) return cached;
  try {
    const raw = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
    if(raw && Date.now() - raw.at < 10 * 60000){ cached = raw; return raw; }
  } catch {}
  return null;
}
function store(pos){
  cached = pos;
  try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch {}
  return pos;
}
export function getPosition({ timeout = 9000, highAccuracy = true } = {}){
  if(!('geolocation' in navigator)) return Promise.reject(Object.assign(new Error('الجهاز مش بيدعم تحديد الموقع'), { code: 'unsupported' }));
  if(permissionState() === 'denied') return Promise.reject(Object.assign(new Error('إذن الموقع مرفوض'), { code: 'denied' }));
  return new Promise((res, rej) => {
    navigator.geolocation.getCurrentPosition(
      p => { setPerm('granted'); res(store({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy || 0), at: Date.now() })); },
      e => {
        const code = e.code === 1 ? 'denied' : e.code === 2 ? 'unavailable' : 'timeout';
        if(code === 'denied') setPerm('denied');
        rej(Object.assign(new Error(code === 'denied' ? 'إذن الموقع مرفوض' : code === 'timeout' ? 'انتهت مهلة تحديد الموقع' : 'الموقع مش متاح دلوقتي'), { code }));
      },
      { enableHighAccuracy: highAccuracy, timeout, maximumAge: 60000 }
    );
  });
}
/** Ask once, quietly. Never blocks anything. */
export function warmup(){
  if(warming) return warming;
  const cfg = config();
  if(!cfg.enabled || permissionState() === 'denied' || !('geolocation' in navigator)) return Promise.resolve(null);
  warming = getPosition({ timeout: 8000 }).catch(() => null).finally(() => { warming = null; });
  return warming;
}
export function forgetPermission(){
  setPerm('unknown'); cached = null;
  try { localStorage.removeItem(POS_KEY); } catch {}
  return warmup();
}

/* ---------------- verification ---------------- */
/**
 * status: off | unset | denied | unavailable | inside | outside | fuzzy
 * fuzzy = accuracy worse than the radius, so we don't blame the student.
 */
export function verify(centerName, pos = cachedPosition()){
  const cfg = config();
  if(!cfg.enabled) return { status: 'off' };
  const g = centerGeo(centerName);
  if(!g.set || !g.enabled) return { status: 'unset' };
  if(permissionState() === 'denied') return { status: 'denied', radiusM: g.radiusM };
  if(!pos) return { status: 'unavailable', radiusM: g.radiusM };
  const d = distanceM(pos, g);
  const acc = Number(pos.accuracy) || 0;
  const inside = d <= g.radiusM;
  const fuzzy = !inside && acc > Math.max(cfg.maxAccuracyM, g.radiusM);
  return {
    status: fuzzy ? 'fuzzy' : inside ? 'inside' : 'outside',
    distance: d, accuracy: acc, radiusM: g.radiusM,
    lat: pos.lat, lng: pos.lng, at: pos.at,
    center: { lat: g.lat, lng: g.lng }
  };
}
export const STATUS_AR = {
  off: ['⚪', 'الميزة مقفولة'],
  unset: ['⚪', 'السنتر بدون موقع'],
  denied: ['🚫', 'رفض إذن الموقع'],
  unavailable: ['📡', 'الموقع مش متاح'],
  fuzzy: ['🌫️', 'دقة ضعيفة'],
  inside: ['✅', 'جوه السنتر'],
  outside: ['⚠️', 'من برّه السنتر']
};

/* ---------------- automatic enrichment of every check-in ---------------- */
/** Wraps repo.set for `checkIns` only — no domain file needs editing. */
export function initGeoWatch(){
  if(installed || typeof repo.set !== 'function') return;
  installed = true;
  const original = repo.set.bind(repo);
  repo.set = function(col, id, doc){
    if(col === 'checkIns' && doc && !doc.geo){
      try {
        const g = repo.get('groups', doc.groupId);
        const v = verify(g?.center || '');
        doc = { ...doc, geo: v.status === 'off' || v.status === 'unset' ? { status: v.status } : v };
      } catch {}
    }
    return original(col, id, doc);
  };
  warmup();
  EventBus.subscribe('settings:changed', () => warmup());
}

/* ---------------- reporting (assistant decides, admin sees numbers) ---------------- */
export function checkInsWithGeo({ date = null, from = null, to = null, groupId = null, status = null } = {}){
  let rows = repo.list('checkIns');
  if(date) rows = rows.filter(r => r.date === date);
  if(from) rows = rows.filter(r => String(r.date) >= from);
  if(to) rows = rows.filter(r => String(r.date) <= to);
  if(groupId) rows = rows.filter(r => r.groupId === groupId);
  rows = rows.map(r => {
    const st = r.geo?.status || 'off';
    return { ...r, status: st, student: repo.get('users', r.studentId), group: repo.get('groups', r.groupId) };
  });
  if(status) rows = rows.filter(r => r.status === status);
  return rows.sort((a, b) => (b.at || 0) - (a.at || 0));
}
export function geoStats({ from = null, to = null, groupId = null } = {}){
  const rows = checkInsWithGeo({ from, to, groupId });
  const by = s => rows.filter(r => r.status === s).length;
  const outside = rows.filter(r => r.status === 'outside');
  const far = outside.filter(r => (r.geo?.distance || 0) > 500);
  return {
    total: rows.length,
    inside: by('inside'), outside: outside.length, fuzzy: by('fuzzy'),
    denied: by('denied'), unavailable: by('unavailable'), unset: by('unset'), off: by('off'),
    far: far.length,
    worst: outside.slice().sort((a, b) => (b.geo?.distance || 0) - (a.geo?.distance || 0)).slice(0, 20),
    pctInside: rows.length ? Math.round(by('inside') * 100 / rows.length) : 0
  };
}
/** Repeat offenders — students who checked in from outside more than once. */
export function repeatOutside({ days = 30, min = 2 } = {}){
  const cut = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const rows = checkInsWithGeo({ from: cut, status: 'outside' });
  const map = new Map();
  for(const r of rows){
    const k = r.studentId;
    if(!map.has(k)) map.set(k, { student: r.student, count: 0, maxDistance: 0, dates: [] });
    const e = map.get(k);
    e.count++;
    e.maxDistance = Math.max(e.maxDistance, r.geo?.distance || 0);
    e.dates.push(r.date);
  }
  return [...map.values()].filter(e => e.count >= min).sort((a, b) => b.count - a.count);
}
export function mapLink(lat, lng){ return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`; }