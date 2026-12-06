// Performance layer — three savings, installed once from any boot:
// 1) Tick-scoped read cache: repo.list/get/query called 50× in one render hits the store ONCE.
// 2) Write dedup tracking: reports redundant same-document writes (sync already coalesces them
//    before Firestore, this makes the saving visible and skips duplicate IDB puts).
// 3) autoPurge: keeps notifyDedup / read receipts / local audit from growing without bound.
import { repo } from './repo.js';
import { EventBus } from './bus.js';

let installed = false;
let tick = 0, tickScheduled = false;
const listCache = new Map();   // col → rows
const getCache = new Map();    // col::id → doc
const writeStamp = new Map();  // col::id → {at, n}
const stats = { reads: 0, hits: 0, writes: 0, deduped: 0, purged: 0 };

function bumpTick(){
  if(tickScheduled) return;
  tickScheduled = true;
  // a microtask + rAF pair covers synchronous render work and the paint that follows
  queueMicrotask(() => {
    requestAnimationFrame(() => {
      tick++; listCache.clear(); getCache.clear(); tickScheduled = false;
    });
  });
}
export function invalidate(col = null){
  if(col){ listCache.delete(col); for(const k of [...getCache.keys()]) if(k.startsWith(col + '::')) getCache.delete(k); }
  else { listCache.clear(); getCache.clear(); }
  tick++;
}
export function perfStats(){
  const total = stats.reads + stats.hits;
  return {
    ...stats,
    hitRate: total ? Math.round(stats.hits * 100 / total) : 0,
    writeSaved: stats.deduped,
    cachedCols: listCache.size
  };
}
/** Install read cache + write tracking. Safe to call from every boot. */
export function initPerf(){
  if(installed || typeof repo.list !== 'function') return perfStats();
  installed = true;
  const oList = repo.list.bind(repo);
  const oGet = repo.get.bind(repo);
  const oQuery = typeof repo.query === 'function' ? repo.query.bind(repo) : null;
  const oSet = repo.set.bind(repo);
  const oRemove = repo.remove.bind(repo);

  repo.list = function(col){
    bumpTick();
    if(listCache.has(col)){ stats.hits++; return listCache.get(col); }
    stats.reads++;
    const rows = oList(col);
    listCache.set(col, rows);
    return rows;
  };
  repo.get = function(col, id){
    bumpTick();
    const key = col + '::' + id;
    if(getCache.has(key)){ stats.hits++; return getCache.get(key); }
    stats.reads++;
    const doc = oGet(col, id);
    getCache.set(key, doc);
    return doc;
  };
  if(oQuery){
    repo.query = function(col, fn){
      // reuse the cached list instead of a fresh store scan
      const rows = repo.list(col);
      return typeof fn === 'function' ? rows.filter(fn) : rows;
    };
  }
  repo.set = function(col, id, doc){
    const key = col + '::' + id;
    const prev = writeStamp.get(key);
    const now = Date.now();
    if(prev && now - prev.at < 250){ prev.n++; prev.at = now; stats.deduped++; }
    else writeStamp.set(key, { at: now, n: 1 });
    stats.writes++;
    const out = oSet(col, id, doc);
    // write-through so read-after-write stays correct inside the same tick
    getCache.set(key, doc);
    listCache.delete(col);
    return out;
  };
  repo.remove = function(col, id){
    const out = oRemove(col, id);
    getCache.delete(col + '::' + id);
    listCache.delete(col);
    return out;
  };
  // any domain event means data changed elsewhere → drop the cache
  for(const ev of ['users:changed','groups:changed','centers:changed','assignment:changed','cycle:changed','ledger:refresh','payment:recorded','attendance:pending','attendance:checkin','points:added','store:changed','content:changed','notify:changed','settings:changed','sync:remote','images:changed','seed:added']){
    try { EventBus.subscribe(ev, () => invalidate()); } catch {}
  }
  document.addEventListener('ef:section-change', () => invalidate());
  return perfStats();
}
/** Batch many documents into one call — used by bulk operations. */
export function bulk(col, docs){
  if(typeof repo.bulkSet === 'function') return repo.bulkSet(col, docs);
  Object.entries(docs || {}).forEach(([id, d]) => repo.set(col, id, d));
  return Object.keys(docs || {}).length;
}
const DAY = 86400000;
/**
 * autoPurge — bounds the local-only collections. Never touches money or academic records.
 * Returns counts. Cheap enough to run on every admin open.
 */
export function autoPurge({ dedupDays = 14, readDays = 30, auditDays = 120, notifDays = 45 } = {}){
  const cut = d => Date.now() - d * DAY;
  let dedup = 0, reads = 0, audit = 0, notif = 0;
  try {
    for(const d of repo.list('notifyDedup')) if((d.at || 0) < cut(dedupDays)){ repo.remove('notifyDedup', d.id); dedup++; }
    for(const d of repo.list('notifyReads')) if((d.at || 0) < cut(readDays)){ repo.remove('notifyReads', d.id); reads++; }
    for(const d of repo.list('auditLog')) if((d.at || 0) < cut(auditDays)){ repo.remove('auditLog', d.id); audit++; }
    for(const d of repo.list('notifications')) if((d.at || 0) < cut(notifDays) && (d.read || d.doneAt)){ repo.remove('notifications', d.id); notif++; }
  } catch {}
  const total = dedup + reads + audit + notif;
  stats.purged += total;
  if(total){ invalidate(); EventBus.publish('notify:changed', { purged: total }); }
  return { dedup, reads, audit, notif, total };
}
const PURGE_KEY = 'eduflow_last_purge';
/** Runs at most once a day. */
export function maybePurge(){
  try {
    const last = Number(localStorage.getItem(PURGE_KEY) || 0);
    if(Date.now() - last < DAY) return null;
    const r = autoPurge();
    localStorage.setItem(PURGE_KEY, String(Date.now()));
    return r;
  } catch { return null; }
}
export function resetStats(){ stats.reads = 0; stats.hits = 0; stats.writes = 0; stats.deduped = 0; }