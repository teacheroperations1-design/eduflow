// Performance + cost control. FIX: local-adapter exports a CLASS — calling it without
// `new` threw "Class constructor LocalAdapter cannot be invoked without 'new'".
import { repo } from './repo.js';
import { EventBus } from './bus.js';

const LOCAL_ONLY = new Set(['auditLog','notifyDedup','notifyReads','printLog','composerLog','followUps']);
export const isLocalOnly = col => LOCAL_ONLY.has(String(col||''));
export const localOnlyList = () => [...LOCAL_ONLY];

let installed=false, localInstalled=false;
let listCache=new Map(), getCache=new Map(), tickScheduled=false;
const writeStamp=new Map();
const stats={ reads:0, hits:0, writes:0, deduped:0, purged:0, localOps:0 };
let localAdapter=null;

/** Instantiate an adapter module whatever shape it exports: factory, class, or object. */
async function makeAdapter(mod){
  const cands = [mod?.createAdapter, mod?.create, mod?.default, mod?.adapter, mod?.LocalAdapter].filter(Boolean);
  for(const c of cands){
    if(typeof c === 'object' && typeof c.list === 'function') return c;
    if(typeof c !== 'function') continue;
    try { const a = await c(); if(a && typeof a.list === 'function') return a; } catch {}
    try { const a = await new c(); if(a && typeof a.list === 'function') return a; } catch {}
    try { const a = await c({}); if(a && typeof a.list === 'function') return a; } catch {}
    try { const a = await new c({}); if(a && typeof a.list === 'function') return a; } catch {}
  }
  return null;
}
function bumpTick(){
  if(tickScheduled) return;
  tickScheduled=true;
  queueMicrotask(()=>requestAnimationFrame(()=>{ listCache.clear(); getCache.clear(); tickScheduled=false; }));
}
export function invalidate(col=null){
  if(col){ listCache.delete(col); for(const k of [...getCache.keys()]) if(k.startsWith(col+'::')) getCache.delete(k); }
  else { listCache.clear(); getCache.clear(); }
}
export function perfStats(){
  const total=stats.reads+stats.hits;
  return { ...stats, hitRate: total?Math.round(stats.hits*100/total):0, cachedCols:listCache.size, localAdapter: !!localAdapter };
}
export async function initLocalOnly(){
  if(localInstalled) return;
  localInstalled=true;
  try {
    const m = await import('../adapters/local-adapter.js');
    localAdapter = await makeAdapter(m);
    if(localAdapter?.init) { try { await localAdapter.init(); } catch {} }
  } catch(e){ console.info('[localOnly] module load', e?.message); }
  if(!localAdapter) console.info('[localOnly] using in-memory fallback for device-local collections');

  const oList=repo.list.bind(repo), oGet=repo.get.bind(repo), oSet=repo.set.bind(repo), oRemove=repo.remove.bind(repo);
  const oQuery = typeof repo.query==='function' ? repo.query.bind(repo) : null;
  const mem=new Map();
  const bucket=col=>{ if(!mem.has(col)) mem.set(col,new Map()); return mem.get(col); };

  for(const col of LOCAL_ONLY){
    const b=bucket(col);
    try { const rows = localAdapter?.list ? await localAdapter.list(col) : []; for(const d of rows||[]) b.set(String(d.id), d); } catch {}
  }
  repo.list=function(col){
    if(isLocalOnly(col)){ stats.localOps++; return [...bucket(col).values()]; }
    bumpTick();
    if(listCache.has(col)){ stats.hits++; return listCache.get(col); }
    stats.reads++; const rows=oList(col); listCache.set(col,rows); return rows;
  };
  repo.get=function(col,id){
    if(isLocalOnly(col)){ stats.localOps++; return bucket(col).get(String(id))||null; }
    bumpTick();
    const key=col+'::'+id;
    if(getCache.has(key)){ stats.hits++; return getCache.get(key); }
    stats.reads++; const doc=oGet(col,id); getCache.set(key,doc); return doc;
  };
  repo.set=function(col,id,doc){
    if(isLocalOnly(col)){
      stats.localOps++;
      const rec={ ...(doc||{}), id };
      bucket(col).set(String(id),rec);
      try { localAdapter?.set?.(col,id,rec); } catch {}
      return rec;
    }
    const key=col+'::'+id, now=Date.now(), prev=writeStamp.get(key);
    if(prev && now-prev.at<250){ prev.n++; prev.at=now; stats.deduped++; } else writeStamp.set(key,{at:now,n:1});
    stats.writes++;
    const out=oSet(col,id,doc);
    getCache.set(key,doc); listCache.delete(col);
    return out;
  };
  repo.remove=function(col,id){
    if(isLocalOnly(col)){ stats.localOps++; bucket(col).delete(String(id)); try{ localAdapter?.remove?.(col,id); }catch{} return true; }
    const out=oRemove(col,id);
    getCache.delete(col+'::'+id); listCache.delete(col);
    return out;
  };
  if(oQuery) repo.query=function(col,fn){ const rows=repo.list(col); return typeof fn==='function'?rows.filter(fn):rows; };
  return true;
}
export function initPerf(){
  if(installed) return perfStats();
  installed=true;
  initLocalOnly().catch(e=>console.info('[perf]',e?.message));
  for(const ev of ['users:changed','groups:changed','centers:changed','assignment:changed','cycle:changed','ledger:refresh','payment:recorded','attendance:pending','attendance:checkin','points:added','store:changed','content:changed','notify:changed','settings:changed','sync:remote','images:changed','seed:added']){
    try { EventBus.subscribe(ev,()=>invalidate()); } catch {}
  }
  document.addEventListener('ef:section-change',()=>invalidate());
  return perfStats();
}
export function bulk(col,docs){
  if(typeof repo.bulkSet==='function') return repo.bulkSet(col,docs);
  Object.entries(docs||{}).forEach(([id,d])=>repo.set(col,id,d));
  return Object.keys(docs||{}).length;
}
const DAY=86400000;
export function autoPurge({ dedupDays=14, readDays=30, auditDays=120, notifDays=45 }={}){
  const cut=d=>Date.now()-d*DAY;
  let dedup=0,reads=0,audit=0,notif=0;
  try{
    for(const d of repo.list('notifyDedup')) if((d.at||0)<cut(dedupDays)){ repo.remove('notifyDedup',d.id); dedup++; }
    for(const d of repo.list('notifyReads')) if((d.at||0)<cut(readDays)){ repo.remove('notifyReads',d.id); reads++; }
    for(const d of repo.list('auditLog')) if((d.at||0)<cut(auditDays)){ repo.remove('auditLog',d.id); audit++; }
    for(const d of repo.list('notifications')) if((d.at||0)<cut(notifDays)&&(d.read||d.doneAt)){ repo.remove('notifications',d.id); notif++; }
  }catch{}
  const total=dedup+reads+audit+notif;
  stats.purged+=total;
  if(total){ invalidate(); EventBus.publish('notify:changed',{purged:total}); }
  return { dedup,reads,audit,notif,total };
}
const PURGE_KEY='eduflow_last_purge';
export function maybePurge(){
  try{
    const last=Number(localStorage.getItem(PURGE_KEY)||0);
    if(Date.now()-last<DAY) return null;
    const r=autoPurge();
    localStorage.setItem(PURGE_KEY,String(Date.now()));
    return r;
  }catch{ return null; }
}
export function resetStats(){ stats.reads=0; stats.hits=0; stats.writes=0; stats.deduped=0; stats.localOps=0; }