// Collection counters in ONE document. IMPORTANT: the index is a HINT, never proof.
// Only rebuild() — which reads every collection from the network — sets verified:true.
import { repo } from './repo.js';
import { EventBus } from './bus.js';
import * as budget from './budget.js';

const DOC_ID='cloudIndex', CACHE_KEY='eduflow_cloud_index', CACHE_TTL=120000;
let cache=null, cacheAt=0, flushTimer=0, pending={}, installed=false;

function readLocalCache(){ try{ const v=JSON.parse(localStorage.getItem(CACHE_KEY)||'null'); if(v?.cols) return v; }catch{} return null; }
function writeLocalCache(v){ try{ localStorage.setItem(CACHE_KEY,JSON.stringify(v)); }catch{} }
export function localIndex(){
  const cols={}; let total=0;
  for(const c of ['users','groups','centers','cycles','attendance','payments','meta','exams','classPosts','images']){
    try{ const n=repo.list(c).length; if(n){ cols[c]={n,at:Date.now()}; total+=n; } }catch{}
  }
  return { id:DOC_ID, cols, total, at:Date.now(), local:true, verified:false };
}
/** Cached hint. Costs at most 1 read per TTL. Never used to decide emptiness. */
export async function read(adapter,{ force=false }={}){
  const now=Date.now();
  if(!force&&cache&&now-cacheAt<CACHE_TTL) return cache;
  if(!force){ const lc=readLocalCache(); if(lc&&now-(lc.at||0)<CACHE_TTL){ cache=lc; cacheAt=now; return lc; } }
  if(!adapter?.get) return cache||readLocalCache()||localIndex();
  if(!budget.can('reads',1)) return cache||readLocalCache()||localIndex();
  try{
    const doc=await adapter.get('meta',DOC_ID);
    budget.charge('reads',1);
    if(doc?.cols){ cache=doc; cacheAt=now; writeLocalCache(doc); return doc; }
  }catch{}
  const fb=readLocalCache()||localIndex();
  cache=fb; cacheAt=now; return fb;
}
export function cached(){ return cache||readLocalCache(); }
export function countsMap(idx){
  const out={};
  for(const [c,v] of Object.entries(idx?.cols||{})) out[c]=Number(v?.n||v||0);
  return out;
}
export const isVerified = idx => !!idx?.verified;
export function bump(col,delta=1){
  pending[col]=(pending[col]||0)+delta;
  clearTimeout(flushTimer);
  flushTimer=setTimeout(()=>flush().catch(()=>{}),4000);
}
/** Optimistic hint write — explicitly marked unverified. */
export async function flush(adapter=null){
  const keys=Object.keys(pending);
  if(!keys.length) return false;
  const delta={ ...pending }; pending={};
  const base=cache||readLocalCache()||localIndex();
  const cols={ ...(base.cols||{}) };
  let total=0;
  for(const c of keys) cols[c]={ n:Math.max(0,Number(cols[c]?.n||0)+delta[c]), at:Date.now() };
  for(const v of Object.values(cols)) total+=Number(v?.n||0);
  const doc={ id:DOC_ID, cols, total, at:Date.now(), by:'client', verified:false };
  cache=doc; cacheAt=Date.now(); writeLocalCache(doc);
  try{ repo.set('meta',DOC_ID,doc); }catch{}
  if(adapter?.set&&budget.can('writes',1)){ try{ await adapter.set('meta',DOC_ID,doc); budget.charge('writes',1); }catch{} }
  EventBus.publish('cloudindex:changed',doc);
  return true;
}
export function installIndex(){
  if(installed) return;
  installed=true;
  const oSet=repo.set.bind(repo), oRemove=repo.remove.bind(repo);
  const tracked=c=>c&&c!=='meta'&&!['auditLog','notifyDedup','notifyReads','printLog','composerLog','followUps'].includes(c);
  repo.set=function(col,id,doc){
    const had=tracked(col)?!!repo.get(col,id):false;
    const out=oSet(col,id,doc);
    if(tracked(col)&&!had) bump(col,1);
    return out;
  };
  repo.remove=function(col,id){
    const had=tracked(col)?!!repo.get(col,id):false;
    const out=oRemove(col,id);
    if(tracked(col)&&had) bump(col,-1);
    return out;
  };
  addEventListener('beforeunload',()=>{ try{ flush(); }catch{} });
}
/** REAL scan — forces network reads, marks verified. This is the only source of truth. */
export async function rebuild(adapter,{ onProgress, force=true }={}){
  if(!adapter) throw new Error('مفيش اتصال');
  const { COLLECTIONS }=await import('./inventory.js');
  const cols={}; let total=0, done=0;
  for(const c of COLLECTIONS){
    let rows=[];
    try{ rows=force&&adapter.refresh?await adapter.refresh(c):await adapter.list(c); }catch{ rows=[]; }
    cols[c]={ n:rows.length, at:Date.now() };
    total+=rows.length; done++;
    onProgress?.(done,COLLECTIONS.length,c,total);
  }
  const doc={ id:DOC_ID, cols, total, at:Date.now(), by:'rebuild', verified:true };
  cache=doc; cacheAt=Date.now(); writeLocalCache(doc);
  try{ repo.set('meta',DOC_ID,doc); }catch{}
  if(budget.can('writes',1)){ try{ await adapter.set('meta',DOC_ID,doc); budget.charge('writes',1); }catch{} }
  EventBus.publish('cloudindex:changed',doc);
  return doc;
}
export function invalidateCache(){ cache=null; cacheAt=0; try{ localStorage.removeItem(CACHE_KEY); }catch{} }
export default { read, cached, countsMap, localIndex, bump, flush, installIndex, rebuild, isVerified, invalidateCache };