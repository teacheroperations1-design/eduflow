// Daily Firestore budget. FIX: bulk ops were charged twice (guard + adapter) — now once.
import { EventBus } from './bus.js';

const KEY='eduflow_fs_budget';
const LIMITS={
  reads:{ soft:35000, hard:45000, free:50000 },
  writes:{ soft:12000, hard:16000, free:20000 },
  deletes:{ soft:12000, hard:16000, free:20000 }
};
const day=()=>new Date().toISOString().slice(0,10);
let mem=null, warned={ reads:false, writes:false, deletes:false };
function load(){
  if(mem&&mem.day===day()) return mem;
  try{ const v=JSON.parse(localStorage.getItem(KEY)||'null');
    mem=(v&&v.day===day())?v:{ day:day(), reads:0, writes:0, deletes:0, blocked:0 }; }
  catch{ mem={ day:day(), reads:0, writes:0, deletes:0, blocked:0 }; }
  warned={ reads:false, writes:false, deletes:false };
  return mem;
}
function save(){ try{ localStorage.setItem(KEY,JSON.stringify(load())); }catch{} }
export function limits(){ return LIMITS; }
export function stats(){
  const b=load(), pct=k=>Math.round(b[k]*100/LIMITS[k].free);
  return { day:b.day, reads:b.reads, writes:b.writes, deletes:b.deletes, blocked:b.blocked,
    readPct:pct('reads'), writePct:pct('writes'), deletePct:pct('deletes'),
    remaining:{ reads:Math.max(0,LIMITS.reads.hard-b.reads), writes:Math.max(0,LIMITS.writes.hard-b.writes), deletes:Math.max(0,LIMITS.deletes.hard-b.deletes) },
    exhausted:b.reads>=LIMITS.reads.hard };
}
export function can(kind,n=1){ const b=load(),l=LIMITS[kind]; return !l?true:b[kind]+n<=l.hard; }
export function charge(kind,n=1){
  const b=load(), l=LIMITS[kind];
  if(!l||n<=0) return;
  b[kind]+=n; save();
  if(!warned[kind]&&b[kind]>=l.soft){ warned[kind]=true; EventBus.publish('budget:warn',{ kind, used:b[kind], soft:l.soft, free:l.free }); }
  if(b[kind]>=l.hard) EventBus.publish('budget:exhausted',{ kind, used:b[kind] });
  EventBus.publish('budget:changed',stats());
}
export function spend(kind,n=1){
  if(can(kind,n)){ charge(kind,n); return true; }
  const b=load(); b.blocked++; save();
  EventBus.publish('budget:blocked',{ kind, n });
  return false;
}
export function resetToday(){ mem={ day:day(), reads:0, writes:0, deletes:0, blocked:0 }; save(); EventBus.publish('budget:changed',stats()); }
/**
 * Thin guard: only gates single-doc ops and reads. Bulk ops charge INSIDE the adapter
 * so we don't double-count. `list/count/ids` reconcile the real doc count after the call.
 */
export function guardAdapter(a){
  if(!a||a.__budgeted) return a;
  const out={ ...a, __budgeted:true };
  if(a.get) out.get=async(...args)=>{ if(!spend('reads',1)) throw new Error('⛔ حد القراءات النهارده'); return a.get(...args); };
  if(a.set) out.set=async(...args)=>{ if(!spend('writes',1)) throw new Error('⛔ حد الكتابات'); return a.set(...args); };
  if(a.remove) out.remove=async(...args)=>{ if(!spend('deletes',1)) throw new Error('⛔ حد الحذف'); return a.remove(...args); };
  if(a.list) out.list=async(col)=>{
    if(!can('reads',1)) throw new Error('⛔ حد القراءات النهارده');
    const rows=await a.list(col);
    charge('reads',Math.max(1,rows.length));
    return rows;
  };
  if(a.refresh) out.refresh=async(col)=>{
    if(!can('reads',1)) throw new Error('⛔ حد القراءات النهارده');
    const rows=await a.refresh(col);
    charge('reads',Math.max(1,rows.length));
    return rows;
  };
  if(a.count) out.count=async(col)=>{ if(!can('reads',1)) throw new Error('⛔ حد القراءات'); const n=await a.count(col); charge('reads',Math.max(1,n)); return n; };
  if(a.ids) out.ids=async(col)=>{ if(!can('reads',1)) throw new Error('⛔ حد القراءات'); const ids=await a.ids(col); charge('reads',Math.max(1,ids.length)); return ids; };
  if(a.dump) out.dump=async(...args)=>{ if(!spend('reads',50)) throw new Error('⛔ حد القراءات'); return a.dump(...args); };
  // bulk: adapter charges itself — guard only pre-checks capacity
  if(a.bulkSet) out.bulkSet=async(col,docs)=>{
    const n=Object.keys(docs||{}).length;
    if(!can('writes',n)) throw new Error('⛔ حد الكتابات — محتاج '+n);
    return a.bulkSet(col,docs);
  };
  if(a.bulkRemove) out.bulkRemove=async(col,ids)=>{
    const n=(ids||[]).length;
    if(!can('deletes',n)) throw new Error('⛔ حد الحذف');
    return a.bulkRemove(col,ids);
  };
  if(a.wipeCollection) out.wipeCollection=async(col,cb)=>{
    if(!can('deletes',50)) throw new Error('⛔ حد الحذف');
    const before=stats().deletes;
    const r=await a.wipeCollection(col,cb);
    charge('deletes',Math.max(0,stats().deletes-before));
    return r;
  };
  if(a.wipeCollections) out.wipeCollections=async(cols,cb)=>{
    if(!can('deletes',50)) throw new Error('⛔ حد الحذف');
    return a.wipeCollections(cols,cb);
  };
  if(a.wipeAll) out.wipeAll=async(opts)=>{ if(!can('deletes',50)) throw new Error('⛔ حد الحذف'); return a.wipeAll(opts); };
  if(a.ping) out.ping=async()=>{ if(!spend('reads',1)) throw new Error('⛔ حد القراءات'); return a.ping(); };
  return out;
}
export default { stats, can, charge, spend, limits, guardAdapter, resetToday };