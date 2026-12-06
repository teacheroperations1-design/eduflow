// Centers — shares per stage + geofence. Restores withinCenter and every legacy alias so
// attendance.js and any older caller keep working.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import * as geo from './geo.js';

export const DEFAULT_SHARE = { 'ابتدائي': 25, 'إعدادي': 25, 'ثانوي': 30 };
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;

export function listCenters(){ return repo.list('centers').sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')); }
export function activeCenters(){ return listCenters().filter(c => c.active !== false); }
export function getCenter(id){ return repo.get('centers', id); }
export function getCenterByName(name){
  const k = String(name || '').trim();
  return listCenters().find(c => c.name === k) || null;
}
export function shareOf(center, stage){
  const c = typeof center === 'string' ? getCenterByName(center) : center;
  if(!c) return DEFAULT_SHARE[stage] ?? 25;
  const v = Number((c.shareByStage || {})[stage]);
  return Number.isFinite(v) && v > 0 ? v : num(c.shareDefault, DEFAULT_SHARE[stage] ?? 25);
}
export function saveCenter(data){
  const user = auth.getCurrentUser();
  requireCap(user, 'centerSave');
  const name = String(data.name || '').trim();
  if(!name) throw new Error('اكتب اسم السنتر');
  const existing = data.id ? repo.get('centers', data.id) : getCenterByName(name);
  if(!data.id && existing) throw new Error('في سنتر بنفس الاسم');
  const id = existing?.id || uid('ct_');
  const prev = existing || {};
  const doc = {
    ...prev, id, name,
    manager: String(data.manager ?? prev.manager ?? '').trim(),
    phone: String(data.phone ?? prev.phone ?? '').trim(),
    address: String(data.address ?? prev.address ?? '').trim(),
    whatsappLink: String(data.whatsappLink ?? prev.whatsappLink ?? '').trim(),
    notes: String(data.notes ?? prev.notes ?? '').trim(),
    active: data.active !== undefined ? !!data.active : prev.active !== false,
    shareDefault: Math.max(0, num(data.shareDefault, num(prev.shareDefault, 25))),
    shareByStage: { ...(prev.shareByStage || {}), ...(data.shareByStage || {}) },
    updatedAt: Date.now(), createdAt: prev.createdAt || Date.now()
  };
  if(prev.geo) doc.geo = prev.geo;
  repo.set('centers', id, doc);
  try { auth.auditLog(existing ? 'center-update' : 'center-create', id, { name }); } catch {}
  EventBus.publish('centers:changed', { centerId: id });
  return doc;
}
export function removeCenter(id){
  const user = auth.getCurrentUser();
  requireCap(user, 'centerRemove');
  const c = repo.get('centers', id);
  if(!c) throw new Error('السنتر مش موجود');
  const used = repo.query('groups', g => g.center === c.name).length;
  if(used) throw new Error('السنتر عليه ' + used + ' مجموعة — شيلها أو انقلها الأول');
  repo.remove('centers', id);
  try { auth.auditLog('center-remove', id, { name: c.name }); } catch {}
  EventBus.publish('centers:changed', { centerId: id, removed: true });
  return true;
}
export function applyDefaultShares(){
  const user = auth.getCurrentUser();
  requireCap(user, 'centerSave');
  let n = 0;
  for(const c of listCenters()){
    const has = num(c.shareDefault) > 0 || Object.values(c.shareByStage || {}).some(v => num(v) > 0);
    if(has) continue;
    repo.set('centers', c.id, { ...c, shareDefault: DEFAULT_SHARE['ثانوي'], shareByStage: { ...DEFAULT_SHARE }, updatedAt: Date.now() });
    n++;
  }
  if(n){ EventBus.publish('centers:changed', { defaults: n }); try { auth.auditLog('default-shares', 'platform', { count: n }); } catch {} }
  return n;
}
export function recomputeCenterFees(centerName){
  const user = auth.getCurrentUser();
  requireCap(user, 'recomputeCenterFees');
  const c = getCenterByName(centerName);
  if(!c) throw new Error('السنتر مش موجود');
  let n = 0;
  for(const g of repo.query('groups', x => x.center === c.name)){
    const share = shareOf(c, g.stage);
    if(num(g.centerShare) === share) continue;
    repo.set('groups', g.id, { ...g, centerShare: share, updatedAt: Date.now() });
    n++;
  }
  if(n){ EventBus.publish('groups:changed', { center: c.name }); try { auth.auditLog('recompute-fees', c.id, { count: n }); } catch {} }
  return n;
}

/* ---------------- geofence ---------------- */
export const geoConfig = geo.config;
export const saveGeoConfig = geo.saveConfig;
export const centerGeo = geo.centerGeo;
export const setCenterGeo = geo.setCenterGeo;
export const clearCenterGeo = geo.clearCenterGeo;
export const centersWithGeo = geo.centersWithGeo;
export const geoStats = geo.geoStats;
export const checkInsWithGeo = geo.checkInsWithGeo;
export const repeatOutside = geo.repeatOutside;
export const geoPosition = geo.getPosition;
export const geoPermission = geo.permissionState;
export const geoWarmup = geo.warmup;
export const geoForget = geo.forgetPermission;
export const geoMapLink = geo.mapLink;
export const GEO_STATUS_AR = geo.STATUS_AR;
export const centerDistance = geo.distanceM;

/**
 * withinCenter — never blocks attendance. `ok` is true unless the platform explicitly
 * enforces blocking AND the student is clearly outside with good accuracy.
 */
export function withinCenter(centerName, pos){
  const v = geo.verify(centerName, pos);
  const cfg = geo.config();
  const hard = !!cfg.blockOutside && v.status === 'outside';
  return {
    ...v,
    ok: !hard,
    inside: v.status === 'inside',
    outside: v.status === 'outside',
    enforced: hard,
    checked: v.status === 'inside' || v.status === 'outside' || v.status === 'fuzzy',
    label: (geo.STATUS_AR[v.status] || ['⚪', v.status])[1]
  };
}
export const isWithinCenter = withinCenter;
export const checkCenterGeo = withinCenter;
export function centerGeoOf(name){ return centerGeo(name); }