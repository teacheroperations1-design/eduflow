// Cloud layer — parallel, progress-reporting, cached. Guarantees every page talks to Firestore.
// Speed: count + pull run in bounded parallel batches and skip empty collections entirely.
import { repo } from './repo.js';
import { EventBus } from './bus.js';
import { FIREBASE_CONFIG, ALL_COLLECTIONS, LEGACY_COLLECTIONS } from './firebase-config.js';

export const ADAPTER_KEY = 'eduflow_adapter';
export const CFG_KEY = 'eduflow_adapter_cfg';
const ENSURED_KEY = 'eduflow_cloud_ensured';
const PULL_TTL = 45000;
const LOCAL_MODES = new Set(['local', 'ls', 'idb', 'indexeddb', 'memory', '']);
export const LOCAL_ONLY = new Set(['auditLog', 'notifyDedup', 'notifyReads', 'printLog', 'composerLog', 'followUps']);
export const CORE_COLS = ['users', 'groups', 'centers', 'meta', 'cycles', 'enrollments'];
export const PULL_COLS = [...new Set([...CORE_COLS, ...ALL_COLLECTIONS])].filter(c => !LOCAL_ONLY.has(c));

const S = { adapter:null, conf:null, ping:null, connecting:null, remote:null, local:null,
  lastPull:0, lastPush:0, ensured:false, ensuring:null, listeners:new Set() };
const emit = () => S.listeners.forEach(f => { try { f(snapshot()); } catch {} });
export function watch(fn){ S.listeners.add(fn); try { fn(snapshot()); } catch {} return () => S.listeners.delete(fn); }

export function mode(){ try { return String(repo.mode || 'idb').toLowerCase(); } catch { return 'idb'; } }
export function storedKind(){ try { return String(localStorage.getItem(ADAPTER_KEY) || '').toLowerCase(); } catch { return ''; } }
export function isPinned(){ const k = storedKind(); return !!k && !LOCAL_MODES.has(k); }
export function isRemote(){ return !LOCAL_MODES.has(mode()) || isPinned(); }
export function config(){
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch {}
  return { ...FIREBASE_CONFIG, ...(saved.projectId ? saved : {}) };
}
export function localCounts(){
  const by = {}; let total = 0;
  try { const d = repo.dump(); for(const c of Object.keys(d)){ const n = Object.keys(d[c]||{}).length; by[c]=n; total+=n; } }
  catch { for(const c of ALL_COLLECTIONS){ try { const n = repo.list(c).length; by[c]=n; total+=n; } catch {} } }
  S.local = { by, total };
  return S.local;
}
export function snapshot(){
  const local = S.local || localCounts(), remote = S.remote, rows = [];
  const cols = [...new Set([...Object.keys(local.by||{}), ...Object.keys(remote||{}), ...ALL_COLLECTIONS])];
  for(const c of cols){
    const l = local.by?.[c] || 0, r = remote?.[c] ?? null;
    if(!l && (r === null || r === 0)) continue;
    rows.push({ col:c, local:l, remote:r, localOnly:LOCAL_ONLY.has(c), core:CORE_COLS.includes(c),
      state: LOCAL_ONLY.has(c) ? 'local' : r === null ? 'unknown' : l >= r ? 'synced' : l > 0 ? 'partial' : 'missing' });
  }
  rows.sort((a,b) => (b.remote||0)-(a.remote||0) || b.local-a.local);
  const tracked = rows.filter(r => !r.localOnly && r.remote !== null);
  return { connected:!!S.ping?.ok, ping:S.ping, project:(S.conf||config()).projectId,
    mode:mode(), pinned:isPinned(), remote:isRemote(), localTotal:local.total,
    remoteTotal: remote ? Object.values(remote).reduce((a,b)=>a+b,0) : null, rows,
    synced:tracked.filter(r=>r.state==='synced').length, partial:tracked.filter(r=>r.state==='partial').length,
    missing:tracked.filter(r=>r.state==='missing').length, tracked:tracked.length,
    health: tracked.length ? Math.round(tracked.filter(r=>r.state==='synced').length*100/tracked.length) : 0,
    lastPull:S.lastPull, lastPush:S.lastPush, online:navigator.onLine !== false };
}

/* ── bounded parallel runner ── */
async function pool(items, limit, worker){
  const out = new Array(items.length);
  let i = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while(i < items.length){
      const idx = i++;
      try { out[idx] = await worker(items[idx], idx); } catch { out[idx] = null; }
    }
  });
  await Promise.all(runners);
  return out;
}

/* ── connection ── */
export async function connect(force = false){
  if(S.ping?.ok && S.adapter && !force) return S.adapter;
  if(S.connecting) return S.connecting;
  S.connecting = (async () => {
    const m = await import('../adapters/firebase-adapter.js');
    const make = m.createAdapter || m.default || m.create;
    if(typeof make !== 'function') throw new Error('الأدابتر مش متاح');
    S.conf = config();
    S.adapter = await make(S.conf);
    S.ping = await S.adapter.ping();
    emit();
    return S.adapter;
  })();
  try { return await S.connecting; }
  catch(e){ S.ping = { ok:false, error:String(e?.message||e) }; emit(); throw e; }
  finally { S.connecting = null; }
}
export function pin(kind = 'firebase'){
  try { localStorage.setItem(ADAPTER_KEY, kind); localStorage.setItem(CFG_KEY, JSON.stringify({ kind, ...config() })); } catch {}
  emit(); return true;
}
export function unpin(){ try { localStorage.setItem(ADAPTER_KEY,'local'); localStorage.setItem(CFG_KEY,'{}'); } catch {} emit(); return true; }

/* ── parallel count ── */
export async function countRemote({ includeLegacy = false, onProgress } = {}){
  const a = await connect();
  const cols = includeLegacy ? [...new Set([...ALL_COLLECTIONS, ...LEGACY_COLLECTIONS])] : ALL_COLLECTIONS;
  const out = {}; let done = 0;
  await pool(cols, 10, async c => {
    let n = 0;
    try { n = await a.count(c); } catch { n = 0; }
    out[c] = n; done++;
    onProgress?.({ phase:'count', done, total:cols.length, col:c, docs:Object.values(out).reduce((x,y)=>x+y,0) });
  });
  S.remote = out; localCounts(); emit();
  return out;
}

/* ── parallel pull, skips empty collections ── */
export async function pull({ cols = null, onProgress, wipeLocal = false, remoteCounts = null } = {}){
  const a = await connect();
  if(wipeLocal){ try { repo.clear(); } catch {} }
  let counts = remoteCounts || S.remote;
  if(!counts){ counts = await countRemote({ onProgress }); }
  const all = (cols || PULL_COLS).filter(c => !LOCAL_ONLY.has(c));
  const targets = all.filter(c => (counts[c] || 0) > 0);
  const skipped = all.length - targets.length;
  const totalDocs = targets.reduce((s,c) => s + (counts[c]||0), 0);
  if(!targets.length){
    S.lastPull = Date.now(); pin(); localCounts(); emit();
    onProgress?.({ phase:'done', done:0, total:0, written:0, skipped, speed:0, eta:0 });
    return 0;
  }
  const t0 = performance.now();
  let written = 0, done = 0;
  await pool(targets, 6, async c => {
    let rows = [];
    try { rows = await a.list(c); } catch { rows = []; }
    for(const d of rows){ if(!d?.id) continue; try { repo.set(c, d.id, d); written++; } catch {} }
    done++;
    const el = (performance.now() - t0) / 1000;
    const speed = el > 0 ? written / el : 0;
    const left = Math.max(0, totalDocs - written);
    onProgress?.({ phase:'pull', done, total:targets.length, col:c, written, totalDocs,
      skipped, speed:Math.round(speed), eta: speed > 0 ? Math.ceil(left/speed) : null });
  });
  S.lastPull = Date.now();
  try { localStorage.setItem(ENSURED_KEY, String(Date.now())); } catch {}
  pin(); localCounts();
  S.remote = counts; emit();
  for(const ev of ['users:changed','groups:changed','centers:changed','assignment:changed','cycle:changed','ledger:refresh','settings:changed','images:changed','seed:added','sync:remote']) EventBus.publish(ev, { pulled:written });
  onProgress?.({ phase:'done', done:targets.length, total:targets.length, written, totalDocs, skipped,
    speed:Math.round(written/Math.max(0.001,(performance.now()-t0)/1000)), eta:0 });
  return written;
}

/* ── parallel push ── */
export async function push({ cols = null, onProgress } = {}){
  const a = await connect();
  const dump = repo.dump();
  const list = (cols || Object.keys(dump)).filter(c => !LOCAL_ONLY.has(c) && Object.keys(dump[c]||{}).length);
  const totalDocs = list.reduce((s,c) => s + Object.keys(dump[c]).length, 0);
  const t0 = performance.now();
  let written = 0, done = 0;
  await pool(list, 4, async c => {
    const docs = dump[c];
    try { written += await a.bulkSet(c, docs); }
    catch { for(const id of Object.keys(docs)){ try { await a.set(c, id, docs[id]); written++; } catch {} } }
    done++;
    const el = (performance.now()-t0)/1000, speed = el>0 ? written/el : 0;
    onProgress?.({ phase:'push', done, total:list.length, col:c, written, totalDocs,
      speed:Math.round(speed), eta: speed>0 ? Math.ceil(Math.max(0,totalDocs-written)/speed) : null });
  });
  S.lastPush = Date.now(); pin(); localCounts();
  try { S.remote = await countRemote(); } catch {}
  emit();
  onProgress?.({ phase:'done', done:list.length, total:list.length, written, totalDocs, speed:0, eta:0 });
  return written;
}

/* ── the guarantee, with progress ── */
export async function autoEnsure({ force = false, onProgress } = {}){
  if(S.ensured && !force) return { skipped:true };
  if(S.ensuring) return S.ensuring;
  S.ensuring = (async () => {
    localCounts();
    const explicitLocal = LOCAL_MODES.has(storedKind()) && storedKind() !== '';
    if(explicitLocal && !force){ S.ensured = true; return { skipped:true, reason:'local-by-choice' }; }
    const haveUsers = (S.local.by?.users || 0) > 0;
    const haveCore = CORE_COLS.some(c => (S.local.by?.[c] || 0) > 0);
    if(haveUsers && haveCore && !force){
      if(!isPinned()) pin();
      S.ensured = true;
      connect().then(() => countRemote()).catch(()=>{});
      return { skipped:true, reason:'already-populated', pinned:isPinned() };
    }
    const fresh = Date.now() - Number(localStorage.getItem(ENSURED_KEY) || 0) < PULL_TTL;
    if(fresh && haveUsers && !force){ S.ensured = true; return { skipped:true, reason:'recent-pull' }; }
    try {
      onProgress?.({ phase:'connect', done:0, total:1 });
      await connect(true);
      onProgress?.({ phase:'count', done:0, total:ALL_COLLECTIONS.length });
      const remote = await countRemote({ onProgress });
      const total = Object.values(remote).reduce((a,b)=>a+b,0);
      if(!total){ S.ensured = true; return { empty:true, remote:0 }; }
      const written = await pull({ onProgress, remoteCounts:remote });
      S.ensured = true;
      return { pulled:written, remote:total };
    } catch(e){ S.ensured = true; return { error:String(e?.message||e) }; }
  })();
  try { return await S.ensuring; } finally { S.ensuring = null; emit(); }
}
export function resetEnsure(){ S.ensured = false; try { localStorage.removeItem(ENSURED_KEY); } catch {} }

let keepTimer = 0;
export function startKeepAlive(ms = 120000){
  clearInterval(keepTimer);
  keepTimer = setInterval(async () => {
    if(document.hidden || navigator.onLine === false) return;
    try { await connect(); await countRemote(); } catch {}
  }, ms);
  addEventListener('online', () => { connect().then(() => countRemote()).catch(()=>{}); });
  document.addEventListener('visibilitychange', () => { if(!document.hidden) connect().then(() => countRemote()).catch(()=>{}); });
}
export async function diagnose(){
  const out = [];
  out.push({ ok:navigator.onLine !== false, label:'النت', detail:navigator.onLine !== false ? 'متصل' : 'أوفلاين' });
  const c = config();
  out.push({ ok:!!(c.projectId && c.apiKey), label:'إعدادات المشروع', detail:c.projectId || 'ناقصة' });
  try { await connect(true); out.push({ ok:true, label:'الاتصال بـFirestore', detail:(S.ping?.ms||0)+'ms' }); }
  catch(e){ out.push({ ok:false, label:'الاتصال بـFirestore', detail:String(e?.message||e) }); }
  try { const a = await connect(); const rows = await a.list('users'); out.push({ ok:true, label:'قراءة الحسابات', detail:rows.length+' حساب — القواعد تسمح' }); }
  catch(e){ const d = /permission|insufficient/i.test(String(e?.message||'')); out.push({ ok:false, label:'قراءة الحسابات', detail:d ? 'القواعد مقفولة — افتحها مؤقتاً' : String(e?.message||e) }); }
  out.push({ ok:isPinned(), label:'تثبيت الوضع', detail:isPinned() ? 'مثبّت على '+storedKind() : 'مش مثبّت' });
  const l = localCounts();
  out.push({ ok:l.total > 0, label:'البيانات المحلية', detail:l.total+' مستند' });
  return out;
}