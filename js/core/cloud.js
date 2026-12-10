// Cloud layer — TRUTH comes from a forced network probe, never from the index doc.
// Two-way sync: empty device pulls; populated device with an genuinely empty cloud pushes.
import { repo } from './repo.js';
import { EventBus } from './bus.js';
import { FIREBASE_CONFIG, ALL_COLLECTIONS } from './firebase-config.js';
import * as budget from './budget.js';
import * as idx from './cloud-index.js';

export const ADAPTER_KEY='eduflow_adapter', CFG_KEY='eduflow_adapter_cfg';
const LEADER_KEY='eduflow_poll_leader', ENSURED_KEY='eduflow_cloud_ensured';
const POLL_MS=300000;
const LOCAL_MODES=new Set(['local','ls','idb','indexeddb','memory','']);
export const LOCAL_ONLY=new Set(['auditLog','notifyDedup','notifyReads','printLog','composerLog','followUps']);
export const CORE_COLS=['users','groups','centers','meta','cycles','enrollments'];
export const PULL_COLS=[...new Set([...CORE_COLS,...ALL_COLLECTIONS])].filter(c=>!LOCAL_ONLY.has(c));
export const PUSH_COLS=[...ALL_COLLECTIONS].filter(c=>!LOCAL_ONLY.has(c));

const peer=Math.random().toString(36).slice(2,9);
const S={ adapter:null, guarded:null, conf:null, ping:null, connecting:null, remote:null, local:null,
  probe:null, lastPull:0, lastPush:0, ensured:false, ensuring:null, listeners:new Set(), pollTimer:0, lastError:null };
const emit=()=>S.listeners.forEach(f=>{ try{ f(snapshot()); }catch{} });
export function watch(fn){ S.listeners.add(fn); try{ fn(snapshot()); }catch{} return ()=>S.listeners.delete(fn); }
export function mode(){ try{ return String(repo.mode||'idb').toLowerCase(); }catch{ return 'idb'; } }
export function storedKind(){ try{ return String(localStorage.getItem(ADAPTER_KEY)||'').toLowerCase(); }catch{ return ''; } }
export function isPinned(){ const k=storedKind(); return !!k&&!LOCAL_MODES.has(k); }
export function isRemote(){ return !LOCAL_MODES.has(mode())||isPinned(); }
export function config(){ let s={}; try{ s=JSON.parse(localStorage.getItem(CFG_KEY)||'{}'); }catch{} return { ...FIREBASE_CONFIG, ...(s.projectId?s:{}) }; }
export function localCounts(){
  const by={}; let total=0;
  for(const c of ALL_COLLECTIONS){ let n=0; try{ n=repo.list(c).length; }catch{} if(n){ by[c]=n; total+=n; } }
  S.local={ by, total }; return S.local;
}
function localDocs(col){
  const out={};
  try{ for(const d of repo.list(col)){ if(!d?.id) continue; const c={ ...d }; delete c.__id; out[String(d.id)]=c; } }catch{}
  return out;
}
/** FORCED network read of the core collections. This is the only emptiness test. */
export async function probeRemote(){
  const a=await connect();
  const out={ users:0, groups:0, centers:0, at:Date.now(), ok:false };
  try{
    const u=a.refresh?await a.refresh('users'):await a.list('users');
    out.users=u.length;
    const g=a.refresh?await a.refresh('groups'):await a.list('groups');
    out.groups=g.length;
    const c=a.refresh?await a.refresh('centers'):await a.list('centers');
    out.centers=c.length;
    out.ok=true;
    S.lastError=null;
  }catch(e){ out.error=String(e?.message||e); S.lastError=out.error; }
  S.probe=out; emit();
  return out;
}
export async function sources(){
  const l=localCounts();
  let mirror={ cols:0, docs:0 };
  try{ const a=await connect(); mirror=await a.mirrorStats?.()||mirror; }catch{}
  return { localTotal:l.total, localCols:Object.keys(l.by).length, localBy:l.by,
    adapterMirror:mirror, probe:S.probe, remoteHint:S.remote,
    remoteHintVerified:idx.isVerified(idx.cached()),
    mode:mode(), pinned:isPinned(), connected:!!S.ping?.ok, lastError:S.lastError,
    lastPush:S.lastPush, lastPull:S.lastPull, budget:budget.stats() };
}
export function snapshot(){
  const local=S.local||localCounts();
  const remote=S.remote||{};
  const rows=[];
  const cols=[...new Set([...Object.keys(local.by||{}),...Object.keys(remote),...ALL_COLLECTIONS])];
  for(const c of cols){
    const l=local.by?.[c]||0, r=remote[c]??null;
    if(!l&&(r===null||r===0)) continue;
    rows.push({ col:c, local:l, remote:r, localOnly:LOCAL_ONLY.has(c), core:CORE_COLS.includes(c),
      state:LOCAL_ONLY.has(c)?'local':r===null?'unknown':l>=r?'synced':l>0?'partial':'missing' });
  }
  rows.sort((a,b)=>(b.remote||0)-(a.remote||0)||b.local-a.local);
  const tracked=rows.filter(r=>!r.localOnly&&r.remote!==null);
  const probeTotal=S.probe?S.probe.users+S.probe.groups+S.probe.centers:null;
  return { connected:!!S.ping?.ok, ping:S.ping, project:(S.conf||config()).projectId,
    mode:mode(), pinned:isPinned(), remote:isRemote(), localTotal:local.total,
    remoteTotal:idx.isVerified(idx.cached())?Object.values(remote).reduce((a,b)=>a+b,0):null,
    probe:S.probe, probeTotal, rows,
    synced:tracked.filter(r=>r.state==='synced').length, partial:tracked.filter(r=>r.state==='partial').length,
    missing:tracked.filter(r=>r.state==='missing').length, tracked:tracked.length,
    health:tracked.length?Math.round(tracked.filter(r=>r.state==='synced').length*100/tracked.length):0,
    lastPull:S.lastPull, lastPush:S.lastPush, online:navigator.onLine!==false,
    lastError:S.lastError, budget:budget.stats() };
}
export async function connect(force=false){
  if(S.ping?.ok&&S.guarded&&!force) return S.guarded;
  if(S.connecting) return S.connecting;
  S.connecting=(async()=>{
    const m=await import('../adapters/firebase-adapter.js');
    const make=m.createAdapter||m.default||m.create;
    if(typeof make!=='function') throw new Error('الأدابتر مش متاح');
    S.conf=config();
    S.adapter=await make(S.conf);
    S.guarded=budget.guardAdapter(S.adapter);
    S.ping=await S.guarded.ping();
    S.lastError=null;
    idx.installIndex();
    emit();
    return S.guarded;
  })();
  try{ return await S.connecting; }
  catch(e){ S.ping={ ok:false, error:String(e?.message||e) }; S.lastError=String(e?.message||e); emit(); throw e; }
  finally{ S.connecting=null; }
}
export function pin(kind='firebase'){ try{ localStorage.setItem(ADAPTER_KEY,kind); localStorage.setItem(CFG_KEY,JSON.stringify({ kind, ...config() })); }catch{} emit(); return true; }
export function unpin(){ try{ localStorage.setItem(ADAPTER_KEY,'local'); localStorage.setItem(CFG_KEY,'{}'); }catch{} emit(); return true; }
/** Counts for the UI. `full:true` forces a verified network rebuild. */
export async function countRemote({ full=false, onProgress }={}){
  const a=await connect();
  if(full){
    const doc=await idx.rebuild(a,{ onProgress:(d,t,c,n)=>onProgress?.({ phase:'count', done:d, total:t, col:c, docs:n }), force:true });
    S.remote=idx.countsMap(doc); localCounts(); emit(); return S.remote;
  }
  const hint=await idx.read(a);
  S.remote=idx.countsMap(hint);
  localCounts(); emit();
  onProgress?.({ phase:'count', done:1, total:1, col:'cloudIndex', docs:hint?.total||0 });
  return S.remote;
}
export async function pull({ cols=null, onProgress, remoteCounts=null }={}){
  const a=await connect();
  const counts=remoteCounts||S.remote||{};
  const all=(cols||PULL_COLS).filter(c=>!LOCAL_ONLY.has(c));
  let targets=all.filter(c=>(counts[c]||0)>0);
  if(!targets.length) targets=all;   // hint unreliable → try everything
  const totalDocs=targets.reduce((s,c)=>s+(counts[c]||0),0);
  const t0=performance.now();
  let written=0, done=0, i=0;
  await Promise.all(Array.from({ length:Math.min(4,targets.length) }, async()=>{
    while(i<targets.length){
      const c=targets[i++];
      let rows=[];
      try{ rows=a.refresh?await a.refresh(c):await a.list(c); }catch(e){ S.lastError=String(e?.message||e); }
      for(const d of rows){ if(!d?.id) continue; try{ repo.set(c,d.id,d); written++; }catch{} }
      done++;
      const el=(performance.now()-t0)/1000, speed=el>0?written/el:0;
      onProgress?.({ phase:'pull', done, total:targets.length, col:c, written, totalDocs,
        skipped:all.length-targets.length, speed:Math.round(speed), eta:speed>0?Math.ceil(Math.max(0,totalDocs-written)/speed):null });
    }
  }));
  S.lastPull=Date.now();
  try{ localStorage.setItem(ENSURED_KEY,String(Date.now())); }catch{}
  pin(); localCounts(); emit();
  for(const ev of ['users:changed','groups:changed','centers:changed','assignment:changed','cycle:changed','ledger:refresh','settings:changed','images:changed','seed:added','sync:remote']) EventBus.publish(ev,{ pulled:written });
  onProgress?.({ phase:'done', done:targets.length, total:targets.length, written, totalDocs, speed:0, eta:0 });
  return written;
}
/** PUSH — reads repo, writes to Firestore, then VERIFIES with a forced network read. */
export async function push({ cols=null, onProgress, verify=true }={}){
  const a=await connect();
  const list=(cols||PUSH_COLS).filter(c=>!LOCAL_ONLY.has(c));
  const payload=[]; let totalDocs=0;
  for(const c of list){ const docs=localDocs(c); const n=Object.keys(docs).length; if(n){ payload.push({ col:c, docs, n }); totalDocs+=n; } }
  if(!payload.length) throw new Error('مفيش بيانات محلية للرفع — الجهاز ده فاضي');
  if(!budget.can('writes',totalDocs)) throw new Error(`⛔ محتاج ${totalDocs} كتابة — المتبقي ${budget.stats().remaining.writes}`);
  const t0=performance.now();
  let written=0, done=0; const failed=[];
  for(const item of payload){
    onProgress?.({ phase:'push', done, total:payload.length, col:item.col, written, totalDocs, speed:0, eta:null });
    try{ const n=await a.bulkSet(item.col,item.docs); written+=n||item.n; }
    catch(e){
      let ok=0;
      for(const [id,doc] of Object.entries(item.docs)){ try{ await a.set(item.col,id,doc); ok++; }catch{} }
      written+=ok;
      if(ok<item.n) failed.push({ col:item.col, missing:item.n-ok, error:String(e?.message||e) });
    }
    done++;
    const el=(performance.now()-t0)/1000, speed=el>0?written/el:0;
    onProgress?.({ phase:'push', done, total:payload.length, col:item.col, written, totalDocs,
      speed:Math.round(speed), eta:speed>0?Math.ceil(Math.max(0,totalDocs-written)/speed):null });
  }
  S.lastPush=Date.now(); pin();
  // ── VERIFY against the network, not the mirror ──
  let verified=null;
  if(verify){
    try{
      const u=a.refresh?await a.refresh('users'):await a.list('users');
      const localUsers=(S.local?.by?.users)||localCounts().by.users||0;
      verified={ users:u.length, expected:localUsers, ok:u.length>0 };
      if(!u.length) failed.push({ col:'users', error:'الرفع انتهى بس السيرفر لسه فاضي — القواعد بترفض الكتابة' });
      else if(localUsers&&u.length<localUsers) failed.push({ col:'users', missing:localUsers-u.length, error:'ناقص '+String(localUsers-u.length)+' حساب' });
    }catch(e){ failed.push({ col:'verify', error:String(e?.message||e) }); }
  }
  try{ const doc=await idx.rebuild(a,{ force:true }); S.remote=idx.countsMap(doc); }catch{}
  localCounts(); emit();
  S.lastError=failed.length?failed.map(f=>f.col+': '+(f.error||('ناقص '+f.missing))).join(' · '):null;
  onProgress?.({ phase:'done', done:payload.length, total:payload.length, written, totalDocs, speed:0, eta:0 });
  EventBus.publish('sync:remote',{ pushed:written });
  if(failed.length) throw new Error('اترفع '+written+' بس فيه مشاكل: '+S.lastError);
  return written;
}
/** TWO-WAY auto sync driven by the real probe. */
export async function autoEnsure({ force=false, onProgress, autoPush=true }={}){
  if(S.ensured&&!force) return { skipped:true };
  if(S.ensuring) return S.ensuring;
  S.ensuring=(async()=>{
    localCounts();
    const explicitLocal=LOCAL_MODES.has(storedKind())&&storedKind()!=='';
    if(explicitLocal&&!force){ S.ensured=true; return { skipped:true, reason:'local-by-choice' }; }
    const localTotal=S.local.total, haveUsers=(S.local.by?.users||0)>0;
    try{
      onProgress?.({ phase:'connect', done:0, total:1 });
      await connect(force);
      const p=await probeRemote();
      if(!p.ok) throw new Error(p.error||'الفحص فشل');
      const cloudHasData=p.users>0||p.groups>0;
      if(!haveUsers&&cloudHasData){
        const written=await pull({ onProgress });
        S.ensured=true; return { pulled:written, probe:p };
      }
      if(localTotal>0&&!cloudHasData&&autoPush){
        onProgress?.({ phase:'push', done:0, total:1, written:0, totalDocs:localTotal });
        try{ const written=await push({ onProgress }); S.ensured=true; return { pushed:written, local:localTotal, probe:p }; }
        catch(e){ S.ensured=true; return { pushFailed:String(e?.message||e), local:localTotal, probe:p }; }
      }
      if(localTotal>0&&cloudHasData){
        if(!isPinned()) pin();
        countRemote({ full:false }).catch(()=>{});
        S.ensured=true; return { skipped:true, reason:'both-populated', local:localTotal, probe:p };
      }
      S.ensured=true; return { empty:true, local:0, probe:p };
    }catch(e){
      S.lastError=String(e?.message||e); S.ensured=true;
      return { error:S.lastError, local:localTotal };
    }
  })();
  try{ return await S.ensuring; } finally{ S.ensuring=null; emit(); }
}
export function resetEnsure(){ S.ensured=false; idx.invalidateCache(); try{ localStorage.removeItem(ENSURED_KEY); }catch{} }
function claimLeader(){
  const now=Date.now();
  try{ const cur=JSON.parse(localStorage.getItem(LEADER_KEY)||'null');
    if(cur&&cur.id!==peer&&now-cur.at<70000) return false;
    localStorage.setItem(LEADER_KEY,JSON.stringify({ id:peer, at:now })); return true; }catch{ return true; }
}
export function startKeepAlive(ms=POLL_MS){
  clearInterval(S.pollTimer);
  const tick=async()=>{
    if(document.hidden||navigator.onLine===false) return;
    if(!claimLeader()) return;
    if(budget.stats().readPct>=80) return;
    try{ await connect(); await countRemote(); }catch{}
  };
  S.pollTimer=setInterval(tick,Math.max(120000,ms));
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) setTimeout(tick,3000); });
  addEventListener('online',()=>setTimeout(tick,2000));
}
export function refreshAll(){ idx.invalidateCache(); countRemote({ full:true }).catch(()=>{}); }
export async function diagnose(){
  const out=[], b=budget.stats();
  out.push({ ok:navigator.onLine!==false, label:'النت', detail:navigator.onLine!==false?'متصل':'أوفلاين' });
  const c=config();
  out.push({ ok:!!(c.projectId&&c.apiKey), label:'إعدادات المشروع', detail:c.projectId||'ناقصة' });
  try{ await connect(true); out.push({ ok:true, label:'الاتصال', detail:(S.ping?.ms||0)+'ms' }); }
  catch(e){ out.push({ ok:false, label:'الاتصال', detail:String(e?.message||e) }); }
  const l=localCounts();
  out.push({ ok:l.total>0, label:'البيانات المحلية (repo)', detail:l.total+' مستند · users: '+(l.by.users||0) });
  const p=await probeRemote().catch(()=>null);
  out.push({ ok:(p?.users||0)>0, label:'🔍 فحص الشبكة الحقيقي', detail:p?.ok?('users: '+p.users+' · groups: '+p.groups+' · centers: '+p.centers):('فشل: '+(p?.error||'')) });
  const hint=idx.cached();
  out.push({ ok:idx.isVerified(hint), label:'العدّاد', detail:(hint?.total||0)+' مستند · '+(idx.isVerified(hint)?'موثّق ✅':'غير موثّق ⚠️ (مش دليل)') });
  try{
    const a=await connect();
    await a.set('meta','_probe',{ id:'_probe', at:Date.now() });
    const back=a.refresh?await a.refresh('meta'):await a.list('meta');
    const found=back.some(d=>d.id==='_probe');
    await a.remove('meta','_probe');
    out.push({ ok:found, label:'اختبار كتابة + قراءة شبكة', detail:found?'الكتابة وصلت السيرفر فعلاً ✅':'⛔ الكتابة بتبان ناجحة بس مش بتوصل — القواعد' });
  }catch(e){
    const denied=/permission|insufficient/i.test(String(e?.message||''));
    out.push({ ok:false, label:'اختبار كتابة', detail:denied?'⛔ القواعد بترفض الكتابة':String(e?.message||e) });
  }
  out.push({ ok:b.writePct<80, label:'ميزانية الكتابات', detail:b.writes+' / '+budget.limits().writes.free });
  out.push({ ok:isPinned(), label:'تثبيت الوضع', detail:isPinned()?'مثبّت':'مش مثبّت' });
  if(S.lastError) out.push({ ok:false, label:'آخر خطأ', detail:S.lastError });
  return out;
}
export default { connect, probeRemote, countRemote, pull, push, autoEnsure, snapshot, watch, sources, diagnose, startKeepAlive };