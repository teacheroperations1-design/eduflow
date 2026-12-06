// Performance + cost control.
// 1) Tick-scoped read cache.
// 2) LOCAL_ONLY enforcement: auditLog & friends ALWAYS use the local adapter — zero Firestore ops.
// 3) autoPurge keeps local collections bounded.
import { repo } from './repo.js';
import { EventBus } from './bus.js';

const LOCAL_ONLY = new Set(['auditLog','notifyDedup','notifyReads','printLog','composerLog','followUps']);
export const isLocalOnly = col => LOCAL_ONLY.has(String(col || ''));
export function localOnlyList(){ return [...LOCAL_ONLY]; }

let installed = false, localInstalled = false;
let listCache = new Map(), getCache = new Map(), tickScheduled = false;
const writeStamp = new Map();
const stats = { reads:0, hits:0, writes:0, deduped:0, purged:0, localOps:0 };
let localAdapter = null;

function bumpTick(){
  if(tickScheduled) return;
  tickScheduled = true;
  queueMicrotask(() => requestAnimationFrame(() => {
    listCache.clear(); getCache.clear(); tickScheduled = false;
  }));
}
export function invalidate(col = null){
  if(col){ listCache.delete(col); for(const k of [...getCache.keys()]) if(k.startsWith(col+'::')) getCache.delete(k); }
  else { listCache.clear(); getCache.clear(); }
}
export function perfStats(){
  const total = stats.reads + stats.hits;
  return { ...stats, hitRate: total ? Math.round(stats.hits*100/total) : 0, cachedCols: listCache.size };
}
/** Force LOCAL_ONLY collections through the local adapter, whatever the active mode is. */
export async function initLocalOnly(){
  if(localInstalled) return;
  localInstalled = true;
  try {
    const m = await import('../adapters/local-adapter.js');
    const make = m.createAdapter || m.default || m.create;
    localAdapter = typeof make === 'function' ? await make() : (m.adapter || m.default);
    if(localAdapter?.init) await localAdapter.init();
  } catch(e){ console.info('[localOnly] adapter unavailable — falling back to memory', e?.message); }

  const oList = repo.list.bind(repo);
  const oGet = repo.get.bind(repo);
  const oSet = repo.set.bind(repo);
  const oRemove = repo.remove.bind(repo);
  const mem = new Map();   // col → Map(id → doc)
  const bucket = col => { if(!mem.has(col)) mem.set(col, new Map()); return mem.get(col); };

  // hydrate from local adapter once
  for(const col of LOCAL_ONLY){
    try {
      const rows = localAdapter?.list ? await localAdapter.list(col) : [];
      const b = bucket(col);
      for(const d of rows || []) b.set(String(d.id), d);
    } catch { bucket(col); }
  }

  repo.list = function(col){
    if(isLocalOnly(col)){ stats.localOps++; return [...bucket(col).values()]; }
    bumpTick();
    if(listCache.has(col)){ stats.hits++; return listCache.get(col); }
    stats.reads++;
    const rows = oList(col);
    listCache.set(col, rows);
    return rows;
  };
  repo.get = function(col, id){
    if(isLocalOnly(col)){ stats.localOps++; return bucket(col).get(String(id)) || null; }
    bumpTick();
    const key = col+'::'+id;
    if(getCache.has(key)){ stats.hits++; return getCache.get(key); }
    stats.reads++;
    const doc = oGet(col, id);
    getCache.set(key, doc);
    return doc;
  };
  repo.set = function(col, id, doc){
    if(isLocalOnly(col)){
      stats.localOps++;
      const rec = { ...(doc||{}), id };
      bucket(col).set(String(id), rec);
      try { localAdapter?.set?.(col, id, rec); } catch {}
      return rec;
    }
    const key = col+'::'+id, now = Date.now(), prev = writeStamp.get(key);
    if(prev && now - prev.at < 250){ prev.n++; prev.at = now; stats.deduped++; }
    else writeStamp.set(key, { at: now, n: 1 });
    stats.writes++;
    const out = oSet(col, id, doc);
    getCache.set(key, doc);
    listCache.delete(col);
    return out;
  };
  repo.remove = function(col, id){
    if(isLocalOnly(col)){
      stats.localOps++;
      bucket(col).delete(String(id));
      try { localAdapter?.remove?.(col, id); } catch {}
      return true;
    }
    const out = oRemove(col, id);
    getCache.delete(col+'::'+id);
    listCache.delete(col);
    return out;
  };
  if(typeof repo.query === 'function'){
    const oQuery = repo.query.bind(repo);
    repo.query = function(col, fn){
      if(isLocalOnly(col)){ const rows = repo.list(col); return typeof fn === 'function' ? rows.filter(fn) : rows; }
      const rows = repo.list(col);
      return typeof fn === 'function' ? rows.filter(fn) : rows;
    };
  }
  return true;
}
export function initPerf(){
  if(installed) return perfStats();
  installed = true;
  initLocalOnly().catch(e => console.info('[perf]', e?.message));
  for(const ev of ['users:changed','groups:changed','centers:changed','assignment:changed','cycle:changed','ledger:refresh','payment:recorded','attendance:pending','attendance:checkin','points:added','store:changed','content:changed','notify:changed','settings:changed','sync:remote','images:changed','seed:added']){
    try { EventBus.subscribe(ev, () => invalidate()); } catch {}
  }
  document.addEventListener('ef:section-change', () => invalidate());
  return perfStats();
}
export function bulk(col, docs){
  if(typeof repo.bulkSet === 'function') return repo.bulkSet(col, docs);
  Object.entries(docs || {}).forEach(([id, d]) => repo.set(col, id, d));
  return Object.keys(docs || {}).length;
}
const DAY = 86400000;
export function autoPurge({ dedupDays = 14, readDays = 30, auditDays = 120, notifDays = 45 } = {}){
  const cut = d => Date.now() - d * DAY;
  let dedup=0, reads=0, audit=0, notif=0;
  try {
    for(const d of repo.list('notifyDedup')) if((d.at||0) < cut(dedupDays)){ repo.remove('notifyDedup', d.id); dedup++; }
    for(const d of repo.list('notifyReads')) if((d.at||0) < cut(readDays)){ repo.remove('notifyReads', d.id); reads++; }
    for(const d of repo.list('auditLog')) if((d.at||0) < cut(auditDays)){ repo.remove('auditLog', d.id); audit++; }
    for(const d of repo.list('notifications')) if((d.at||0) < cut(notifDays) && (d.read || d.doneAt)){ repo.remove('notifications', d.id); notif++; }
  } catch {}
  const total = dedup+reads+audit+notif;
  stats.purged += total;
  if(total){ invalidate(); EventBus.publish('notify:changed', { purged: total }); }
  return { dedup, reads, audit, notif, total };
}
const PURGE_KEY = 'eduflow_last_purge';
export function maybePurge(){
  try {
    const last = Number(localStorage.getItem(PURGE_KEY) || 0);
    if(Date.now() - last < DAY) return null;
    const r = autoPurge();
    localStorage.setItem(PURGE_KEY, String(Date.now()));
    return r;
  } catch { return null; }
}
export function resetStats(){ stats.reads=0; stats.hits=0; stats.writes=0; stats.deduped=0; stats.localOps=0; }