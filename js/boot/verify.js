// Final verification — /pages/verify.html
// Exact local↔server diff per collection, one-tap repair, connection pinning, security and launch checks.
import { repo } from '../core/repo.js';
import { FIREBASE_CONFIG, PROJECT_LABEL, CONSOLE_URL, RULES_URL, AUTH_URL, ALL_COLLECTIONS, LEGACY_COLLECTIONS, LOCAL_ONLY, CRITICAL, RULES_OPEN, RULES_SAFE } from '../core/firebase-config.js';
import { createAdapter } from '../adapters/firebase-adapter.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const ADAPTER_KEY = 'eduflow_adapter';
const CFG_KEY = 'eduflow_adapter_cfg';
const LOCAL_MODES = new Set(['local','ls','idb','indexeddb','memory','']);
const IDB_NAME = 'eduflow_db', IDB_STORE = 'docs';

const S = {
  local: null, adapter: null, connected: false, ping: null,
  diff: null, extra: null, scanned: false, busy: false, prog: 0, progText: '',
  tab: 'sync', log: [], rulesState: 'unknown'
};

function openLocal(){
  return new Promise((res, rej) => {
    const r = indexedDB.open(IDB_NAME, 1);
    r.onupgradeneeded = () => { const d = r.result; if(!d.objectStoreNames.contains(IDB_STORE)) d.createObjectStore(IDB_STORE, { keyPath:'key' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function readLocal(){
  try {
    const db = await openLocal();
    const rows = await new Promise(res => {
      const t = db.transaction(IDB_STORE,'readonly').objectStore(IDB_STORE).getAll();
      t.onsuccess = () => res(t.result || []); t.onerror = () => res([]);
    });
    const dump = {};
    for(const r of rows){ if(!r?.col || !r?.doc) continue; (dump[r.col] = dump[r.col] || {})[r.id || r.doc.id] = r.doc; }
    return dump;
  } catch { try { return repo.dump(); } catch { return {}; } }
}
const totalOf = d => Object.values(d || {}).reduce((s,m)=>s+Object.keys(m||{}).length,0);
const colsOf = d => Object.keys(d || {}).filter(c=>Object.keys(d[c]||{}).length);
const storedKind = () => String(localStorage.getItem(ADAPTER_KEY) || '').toLowerCase();
const repoMode = () => { try { return String(repo.mode || 'idb').toLowerCase(); } catch { return 'idb'; } };
const pinned = () => storedKind() === 'firebase' || storedKind() === 'rest';
function say(t, tone=''){ S.log.unshift({ t, tone, at: Date.now() }); if(S.log.length > 80) S.log.pop(); }

const CSS = `
.vf{--ink:#04071a;--pane:#0c1430;--line:rgba(139,148,255,.17);--line2:rgba(148,163,184,.12);
 --txt:#eef2ff;--txt2:#c2cbe4;--mute:#8592b4;--iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;--sky:#3b82f6;
 max-width:1000px;margin:0 auto;padding:20px 16px 80px;display:flex;flex-direction:column;gap:16px;
 font-family:'Cairo',system-ui,sans-serif;color:var(--txt)}
.vf *{box-sizing:border-box}
.vf ::-webkit-scrollbar{width:10px;height:10px}
.vf ::-webkit-scrollbar-track{background:rgba(124,109,242,.07);border-radius:99px;margin:3px}
.vf ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.vf ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--iris2),var(--cyan));background-clip:padding-box}
@keyframes vfIn{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes vfGlow{0%,100%{box-shadow:0 0 0 0 rgba(52,211,153,.45)}70%{box-shadow:0 0 0 16px rgba(52,211,153,0)}}
@keyframes vfSpin{to{transform:rotate(360deg)}}
@keyframes vfSweep{0%{background-position:0 0}100%{background-position:32px 0}}
.vf-a{animation:vfIn .5s cubic-bezier(.2,.85,.3,1) both}
.vf-top{display:flex;align-items:center;gap:14px;padding:16px 20px;border-radius:19px;
 background:linear-gradient(135deg,rgba(124,109,242,.22),rgba(34,211,238,.07));border:1px solid rgba(124,109,242,.32)}
.vf-top img{width:46px;height:46px;border-radius:13px;background:#fff;padding:5px;flex:none}
.vf-top .tx{flex:1;min-width:0}
.vf-top h1{font-size:20px;font-weight:900;margin:0 0 3px}
.vf-top p{font-size:11.5px;color:var(--txt2);margin:0;line-height:1.75}
/* verdict */
.vf-verdict{position:relative;overflow:hidden;border-radius:24px;padding:26px;border:1px solid transparent;box-shadow:0 24px 64px rgba(3,7,24,.55)}
.vf-verdict.good{background:linear-gradient(140deg,rgba(16,185,129,.24),rgba(10,16,38,.92) 62%);border-color:rgba(52,211,153,.45)}
.vf-verdict.warn{background:linear-gradient(140deg,rgba(245,158,11,.22),rgba(10,16,38,.92) 62%);border-color:rgba(251,191,36,.45)}
.vf-verdict.bad{background:linear-gradient(140deg,rgba(239,68,68,.22),rgba(10,16,38,.92) 62%);border-color:rgba(248,113,113,.45)}
.vf-verdict::before{content:"";position:absolute;inset:0;opacity:.13;pointer-events:none;background-image:radial-gradient(rgba(255,255,255,.55) 1px,transparent 1px);background-size:22px 22px}
.vf-vr{position:relative;display:flex;align-items:center;gap:22px;flex-wrap:wrap}
.vf-ring{width:118px;height:118px;border-radius:50%;display:grid;place-items:center;position:relative;flex:none}
.vf-ring::after{content:"";position:absolute;inset:13px;border-radius:50%;background:rgba(6,10,26,.92)}
.vf-ring b{position:relative;z-index:1;font-family:'Poppins',monospace;font-size:31px;font-weight:800;line-height:1}
.vf-ring small{position:relative;z-index:1;font-size:9.5px;color:var(--mute);display:block;text-align:center;margin-top:2px}
.vf-vt{flex:1;min-width:230px}
.vf-vt h2{font-size:clamp(20px,3.6vw,29px);font-weight:900;margin:0 0 8px;line-height:1.25}
.vf-vt p{font-size:13px;line-height:1.9;color:var(--txt2);margin:0}
.vf-vt .tags{display:flex;gap:7px;flex-wrap:wrap;margin-top:11px}
/* tabs */
.vf-tabs{display:flex;gap:7px;overflow-x:auto;padding-bottom:5px;scrollbar-width:none}
.vf-tabs::-webkit-scrollbar{display:none}
.vf-tab{flex:none;display:inline-flex;align-items:center;gap:7px;padding:11px 18px;border-radius:99px;
 border:1px solid var(--line2);background:rgba(10,16,38,.72);color:var(--txt2);font-family:inherit;font-size:12.5px;font-weight:800;
 cursor:pointer;white-space:nowrap;transition:transform .18s,border-color .18s,background .18s,color .18s}
.vf-tab:hover{transform:translateY(-2px);border-color:rgba(167,139,250,.5);color:var(--iris2)}
.vf-tab.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent;box-shadow:0 8px 22px rgba(92,79,214,.4)}
.vf-tab i{font-style:normal;font-size:15px}
.vf-tab .bdg{font-family:'Poppins',monospace;font-size:9.5px;padding:2px 7px;border-radius:99px;background:rgba(0,0,0,.28)}
/* cards */
.vf-card{background:linear-gradient(150deg,rgba(12,20,48,.9),rgba(10,16,38,.75));border:1px solid var(--line);
 border-radius:19px;padding:19px;display:flex;flex-direction:column;gap:14px;position:relative;overflow:hidden;backdrop-filter:blur(12px)}
.vf-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--iris),var(--iris2))}
.vf-card.jade::before{background:linear-gradient(180deg,var(--jade2),var(--jade))}
.vf-card.amber::before{background:linear-gradient(180deg,var(--amber2),var(--amber))}
.vf-card.rose{border-color:rgba(248,113,113,.35);background:linear-gradient(150deg,rgba(239,68,68,.08),rgba(10,16,38,.86))}
.vf-card.rose::before{background:linear-gradient(180deg,var(--rose2),var(--rose))}
.vf-card.sky::before{background:linear-gradient(180deg,#60a5fa,var(--sky))}
.vf-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.vf-ch b{flex:1;min-width:150px;font-size:15.5px;font-weight:900}
.vf-pill{font-size:9.5px;font-weight:800;padding:4px 11px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.vf-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.vf-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.vf-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.vf-pill.mute{background:rgba(148,163,184,.14);color:var(--mute)}
.vf-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.vf-note b{color:var(--iris2)}
.vf-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.vf-note.jade b{color:var(--jade2)}
.vf-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.vf-note.amber b{color:var(--amber2)}
.vf-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}.vf-note.rose b{color:var(--rose2)}
.vf-note code{font-family:'Poppins',monospace;font-size:10.5px;background:rgba(148,163,184,.14);padding:2px 7px;border-radius:6px;color:var(--cyan);word-break:break-all}
/* kpis */
.vf-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}
.vf-k{background:rgba(4,7,26,.62);border:1px solid var(--line2);border-radius:15px;padding:15px 11px;text-align:center;transition:transform .2s}
.vf-k:hover{transform:translateY(-3px)}
.vf-k i{font-style:normal;font-size:20px;display:block}
.vf-k b{display:block;font-family:'Poppins',monospace;font-size:25px;font-weight:800;color:var(--iris2);margin-top:5px;line-height:1.1}
.vf-k.jade b{color:var(--jade2)}.vf-k.amber b{color:var(--amber2)}.vf-k.rose b{color:var(--rose2)}
.vf-k span{display:block;font-size:10px;color:var(--mute);font-weight:700;margin-top:4px;line-height:1.4}
/* buttons */
.vf-acts{display:flex;gap:9px;flex-wrap:wrap}
.vf-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:155px;display:inline-flex;align-items:center;justify-content:center;gap:7px;
 padding:14px 20px;border-radius:13px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;
 font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;text-decoration:none!important;
 transition:transform .18s cubic-bezier(.2,.85,.3,1),box-shadow .18s;box-shadow:0 7px 20px rgba(92,79,214,.3)}
.vf-btn::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 32%,rgba(255,255,255,.24),transparent 68%);transform:translateX(-130%);transition:transform .6s cubic-bezier(.2,.85,.3,1);pointer-events:none}
.vf-btn:hover::after{transform:translateX(130%)}
.vf-btn:hover{transform:translateY(-3px);box-shadow:0 14px 32px rgba(92,79,214,.45)}
.vf-btn:active{transform:translateY(0) scale(.98)}
.vf-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 7px 20px rgba(5,150,105,.32)}
.vf-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706);box-shadow:0 7px 20px rgba(217,119,6,.32)}
.vf-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c);box-shadow:0 7px 20px rgba(185,28,28,.32)}
.vf-btn.gh{background:rgba(10,16,38,.78);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.vf-btn.gh:hover{border-color:rgba(167,139,250,.55);color:var(--iris2);background:rgba(124,109,242,.1)}
.vf-btn.sm{padding:9px 14px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.vf-btn:disabled{opacity:.4;pointer-events:none;filter:grayscale(.5)}
/* diff table */
.vf-tbl{border:1px solid var(--line);border-radius:15px;overflow:auto;max-height:440px;background:rgba(4,7,26,.55);scrollbar-width:thin;scrollbar-color:var(--iris) rgba(124,109,242,.08)}
.vf-tbl table{width:100%;border-collapse:collapse;font-size:12px;min-width:560px}
.vf-tbl th{background:linear-gradient(180deg,rgba(124,109,242,.22),rgba(124,109,242,.08));padding:12px 11px;text-align:start;
 font-size:10px;font-weight:800;position:sticky;top:0;z-index:2;white-space:nowrap}
.vf-tbl td{padding:10px 11px;border-top:1px solid var(--line2);font-family:'Poppins',monospace}
.vf-tbl td.n{font-family:'Cairo',sans-serif;font-weight:700}
.vf-tbl tr.ok td{background:rgba(16,185,129,.05)}
.vf-tbl tr.miss td{background:rgba(245,158,11,.07)}
.vf-tbl tr.extra td{background:rgba(239,68,68,.06)}
.vf-tbl tr:hover td{filter:brightness(1.18)}
.vf-bar{height:11px;border-radius:99px;background:rgba(148,163,184,.16);overflow:hidden}
.vf-bar i{display:block;height:100%;border-radius:99px;background:repeating-linear-gradient(90deg,var(--jade2) 0 14px,rgba(52,211,153,.4) 14px 32px);background-size:32px 100%;animation:vfSweep .9s linear infinite;transition:width .3s}
/* checklist */
.vf-check{display:flex;align-items:flex-start;gap:12px;padding:14px;border:1px solid var(--line2);border-radius:14px;background:rgba(4,7,26,.5);transition:.18s}
.vf-check:hover{border-color:rgba(167,139,250,.4)}
.vf-check.ok{border-color:rgba(52,211,153,.35);background:rgba(16,185,129,.06)}
.vf-check.warn{border-color:rgba(251,191,36,.35);background:rgba(245,158,11,.06)}
.vf-check.bad{border-color:rgba(248,113,113,.35);background:rgba(239,68,68,.06)}
.vf-check .mk{font-size:19px;flex:none;line-height:1.3}
.vf-check .tx{flex:1;min-width:0}
.vf-check b{display:block;font-size:13px;font-weight:800;margin-bottom:4px}
.vf-check small{display:block;font-size:11px;color:var(--mute);line-height:1.85}
.vf-check .go{flex:none;align-self:center}
.vf-line{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:9px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.vf-line:last-child{border:none}
.vf-line span{color:var(--mute);font-weight:700}
.vf-line b{font-family:'Poppins',monospace;font-weight:800;word-break:break-all}
.vf-code{width:100%;min-height:180px;font-family:'Poppins',monospace;font-size:10.5px;line-height:1.65;direction:ltr;text-align:left;
 background:rgba(4,7,26,.72);border:1px solid var(--line2);border-radius:13px;padding:13px;color:var(--txt2);resize:vertical}
.vf-log{max-height:250px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding-inline-end:4px}
.vf-lr{display:flex;gap:9px;padding:8px 11px;border-radius:9px;background:rgba(4,7,26,.5);border:1px solid var(--line2);font-size:11px;line-height:1.65}
.vf-lr.ok{border-inline-start:3px solid var(--jade2)}
.vf-lr.bad{border-inline-start:3px solid var(--rose2)}
.vf-lr.warn{border-inline-start:3px solid var(--amber2)}
.vf-lr .t{font-family:'Poppins',monospace;font-size:9.5px;color:var(--mute);flex:none}
.vf-in{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line2);background:rgba(4,7,26,.6);color:var(--txt);font-family:inherit;font-size:14px;font-weight:700}
.vf-in:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.vf-spin{display:inline-block;width:15px;height:15px;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:vfSpin .7s linear infinite}
.vf-empty{text-align:center;padding:30px;color:var(--mute);font-size:13px}
.vf-empty i{font-style:normal;font-size:38px;display:block;margin-bottom:10px}
@media (max-width:640px){.vf{padding:14px 11px 64px}.vf-kpis{grid-template-columns:repeat(2,1fr)}.vf-btn{flex:1 1 100%}.vf-btn.sm{flex:0 0 auto}
 .vf-verdict{padding:19px}.vf-ring{width:92px;height:92px}.vf-ring b{font-size:24px}.vf-tbl{max-height:none}}
`;
function css(){ if(document.getElementById('vfCss')) return; const s=document.createElement('style'); s.id='vfCss'; s.textContent=CSS; document.head.appendChild(s); }
const root = () => document.getElementById('vfRoot');
window._pageReady = true;

boot();
async function boot(){
  css();
  S.local = await readLocal();
  paint();
}
/* ---------- verdict ---------- */
function verdict(){
  const items = [];
  const localTotal = totalOf(S.local);
  items.push({ ok: localTotal > 0, w:true, label:'بيانات محلية', detail: localTotal ? fmt(localTotal)+' مستند على الجهاز' : 'مفيش بيانات محلية!' });
  items.push({ ok: S.connected, w:true, label:'الاتصال بالسيرفر', detail: S.connected ? 'متصل بـ'+PROJECT_LABEL+(S.ping?' · '+S.ping.ms+'ms':'') : 'مش متصل — اضغط اتصل' });
  const missing = S.diff ? S.diff.reduce((s,d)=>s+d.missing.length,0) : null;
  const extra = S.diff ? S.diff.reduce((s,d)=>s+d.extra.length,0) : null;
  items.push({ ok: missing === 0, w: missing !== null, label:'كل البيانات على السيرفر', detail: missing===null?'اضغط «فحص شامل»':missing?fmt(missing)+' مستند ناقص':'كل حاجة مرفوعة ✅' });
  items.push({ ok: extra === 0, w: extra !== null, label:'مفيش قديم متبقّي', detail: extra===null?'اضغط «فحص شامل»':extra?fmt(extra)+' مستند زيادة على السيرفر':'السيرفر نضيف ✅' });
  items.push({ ok: pinned(), w:true, label:'وضع الاتصال مثبّت', detail: pinned()?'Firebase مثبّت — أي جهاز هيتصل':'⚠️ الوضع '+repoMode()+' — المنصة لسه بتقرا محلي! ثبّت Firebase' });
  items.push({ ok: S.rulesState === 'safe', w: S.rulesState !== 'unknown', label:'القواعد آمنة', detail: S.rulesState==='safe'?'القواعد مقفولة ✅':S.rulesState==='open'?'⛔ القواعد مفتوحة — أي حد يقرا بياناتك!':'اضغط «افحص القواعد»' });
  const critMiss = S.diff ? S.diff.filter(d=>CRITICAL.includes(d.col) && d.missing.length).length : 0;
  items.push({ ok: critMiss === 0, w: S.scanned, label:'الكولكشنز الحرجة', detail: !S.scanned?'لسه':critMiss?critMiss+' كولكشن حرج ناقص':'users · groups · attendance · payments كلهم مرفوعين ✅' });
  const known = items.filter(i=>i.w);
  const good = known.filter(i=>i.ok).length;
  const pct = known.length ? Math.round(good*100/known.length) : 0;
  const blockers = known.filter(i=>!i.ok);
  const tone = !blockers.length ? 'good' : blockers.some(i=>i.label.includes('القواعد')||i.label.includes('حرجة')||i.label.includes('مثبّت')) ? 'bad' : 'warn';
  return { items, pct, tone, blockers, good, total: known.length };
}
function paint(){
  const V = verdict();
  const localTotal = totalOf(S.local);
  const serverTotal = S.diff ? S.diff.reduce((s,d)=>s+d.server,0) : null;
  const missing = S.diff ? S.diff.reduce((s,d)=>s+d.missing.length,0) : null;
  const extra = S.diff ? S.diff.reduce((s,d)=>s+d.extra.length,0) : null;
  const color = V.tone==='good'?'#34d399':V.tone==='warn'?'#fbbf24':'#f87171';
  const title = V.tone==='good' ? 'المنصة جاهزة للنشر 🚀' : V.tone==='bad' ? 'فيه '+V.blockers.length+' حاجة لازم تتصلح' : 'قربت — فاضل '+V.blockers.length+' خطوة';
  const tabs = [['sync','🔄','المزامنة',missing!==null&&missing?missing:null],['conn','🔌','الاتصال',pinned()?null:'!'],['sec','🔒','الأمان',S.rulesState==='open'?'!':null],['launch','🚀','النشر',null],['log','🧾','السجل',null]];

  root().innerHTML = `<div class="vf">
    <div class="vf-top vf-a">
      <img src="../icon.svg" alt="">
      <div class="tx"><h1>✅ التحقق النهائي</h1><p>مقارنة دقيقة مستند بمستند بين جهازك والسيرفر + كل اللي فاضل للنشر</p></div>
      <a class="vf-btn gh sm" href="online.html">🌐 صفحة النقل</a>
      <a class="vf-btn gh sm" href="admin.html">↩ الأدمن</a>
    </div>

    <div class="vf-verdict ${V.tone} vf-a">
      <div class="vf-vr">
        <div class="vf-ring" style="background:conic-gradient(${color} ${V.pct}%,rgba(148,163,184,.16) 0)">
          <b style="color:${color}">${V.pct}%</b><small>جاهزية</small>
        </div>
        <div class="vf-vt">
          <h2>${title}</h2>
          <p>${V.blockers.length ? 'اللي فاضل: ' + V.blockers.map(b=>esc(b.label)).join(' · ') : 'كل الفحوص عدّت. تقدر تنشر وتخلي الطلاب يمسحوا الباركود من موبايلاتهم.'}</p>
          <div class="tags">
            <span class="vf-pill jade">${V.good}/${V.total} فحص ناجح</span>
            <span class="vf-pill">${fmt(localTotal)} محلي</span>
            ${serverTotal!==null?`<span class="vf-pill ${serverTotal===localTotal?'jade':'amber'}">${fmt(serverTotal)} سيرفر</span>`:''}
            ${S.connected?`<span class="vf-pill jade">متصل ${S.ping?S.ping.ms+'ms':''}</span>`:'<span class="vf-pill rose">مش متصل</span>'}
          </div>
        </div>
      </div>
    </div>

    ${S.busy?`<div class="vf-card amber vf-a"><div class="vf-ch"><b><span class="vf-spin"></span> ${esc(S.progText||'جاري التنفيذ…')}</b><span class="vf-pill amber">${S.prog}%</span></div>
      <div class="vf-bar"><i style="width:${S.prog}%"></i></div></div>`:''}

    <div class="vf-tabs">${tabs.map(([k,i,l,b])=>`<button class="vf-tab ${S.tab===k?'on':''}" data-tab="${k}"><i>${i}</i>${l}${b?`<span class="bdg">${b}</span>`:''}</button>`).join('')}</div>
    <div id="vfBody"></div>
  </div>`;
  const body = root().querySelector('#vfBody');
  if(S.tab==='sync') syncTab(body);
  else if(S.tab==='conn') connTab(body);
  else if(S.tab==='sec') secTab(body);
  else if(S.tab==='launch') launchTab(body, V);
  else logTab(body);
  root().querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ S.tab=b.dataset.tab; paint(); });
}
/* ---------- SYNC ---------- */
function syncTab(body){
  const localCols = colsOf(S.local);
  const localTotal = totalOf(S.local);
  body.innerHTML = `<div class="vf" style="padding:0;max-width:none;gap:14px">
    <div class="vf-card vf-a">
      <div class="vf-ch"><b>🔍 الفحص الشامل</b><span class="vf-pill ${S.scanned?'jade':'mute'}">${S.scanned?'اتعمل':'لسه'}</span></div>
      <div class="vf-note">بيقارن <b>كل مستند بالـID</b> بين جهازك والسيرفر — مش بس الأعداد. بيطلع الناقص والزيادة بالظبط ويصلحهم بضغطة.</div>
      <div class="vf-kpis">
        <div class="vf-k jade"><i>💻</i><b>${fmt(localTotal)}</b><span>محلي</span></div>
        <div class="vf-k"><i>☁️</i><b>${S.diff?fmt(S.diff.reduce((s,d)=>s+d.server,0)):'—'}</b><span>سيرفر</span></div>
        <div class="vf-k ${S.diff&&S.diff.some(d=>d.missing.length)?'amber':'jade'}"><i>📤</i><b>${S.diff?fmt(S.diff.reduce((s,d)=>s+d.missing.length,0)):'—'}</b><span>ناقص</span></div>
        <div class="vf-k ${S.diff&&S.diff.some(d=>d.extra.length)?'rose':'jade'}"><i>🗑️</i><b>${S.diff?fmt(S.diff.reduce((s,d)=>s+d.extra.length,0)):'—'}</b><span>زيادة</span></div>
      </div>
      <div class="vf-acts">
        <button class="vf-btn" data-scan ${S.busy?'disabled':''}>🔍 فحص شامل دلوقتي</button>
        <button class="vf-btn jade" data-fix-missing ${S.connected&&S.diff&&S.diff.some(d=>d.missing.length)&&!S.busy?'':'disabled'}>📤 ارفع الناقص</button>
        <button class="vf-btn rose" data-fix-extra ${S.connected&&S.diff&&S.diff.some(d=>d.extra.length)&&!S.busy?'':'disabled'}>🗑️ امسح الزيادة</button>
      </div>
    </div>

    ${S.diff?`<div class="vf-card vf-a"><div class="vf-ch"><b>📊 المقارنة كولكشن بكولكشن</b>
      <span class="vf-pill jade">${S.diff.filter(d=>d.missing.length===0&&d.extra.length===0).length} مطابق</span>
      <span class="vf-pill amber">${S.diff.filter(d=>d.missing.length).length} ناقص</span>
      <span class="vf-pill rose">${S.diff.filter(d=>d.extra.length).length} زيادة</span></div>
      <div class="vf-tbl"><table><thead><tr><th>الكولكشن</th><th>محلي</th><th>سيرفر</th><th>ناقص</th><th>زيادة</th><th>الحالة</th></tr></thead>
        <tbody>${S.diff.sort((a,b)=>(b.missing.length+b.extra.length)-(a.missing.length+a.extra.length)||b.local-a.local).map(d=>{
          const st = d.missing.length&&d.extra.length?'extra':d.missing.length?'miss':d.extra.length?'extra':'ok';
          const label = d.localOnly?'💾 محلي的设计':!d.local&&!d.server?'—':d.missing.length?'📤 ناقص':d.extra.length?'🗑️ زيادة':'✅ مطابق';
          return `<tr class="${d.localOnly?'':st}"><td class="n">${esc(d.col)}${CRITICAL.includes(d.col)?' <span class="vf-pill rose" style="font-size:8px">حرج</span>':''}</td>
            <td>${fmt(d.local)}</td><td>${fmt(d.server)}</td>
            <td style="color:${d.missing.length?'#fbbf24':'#8592b4'}">${d.missing.length?fmt(d.missing.length):'0'}</td>
            <td style="color:${d.extra.length?'#f87171':'#8592b4'}">${d.extra.length?fmt(d.extra.length):'0'}</td>
            <td class="n">${d.localOnly?'💾 محلي':label}</td></tr>`;
        }).join('')}</tbody></table></div>
      <div class="vf-note">💾 <b>محلي بالتصميم</b> = ${LOCAL_ONLY.map(esc).join(' · ')} — دي مش بتتزامن أصلاً فمش مشكلة إنها ناقصة على السيرفر.</div>
    </div>`:`<div class="vf-card vf-a"><div class="vf-empty"><i>🔍</i>اضغط «فحص شامل» عشان تشوف المقارنة التفصيلية</div></div>`}

    <div class="vf-card sky vf-a"><div class="vf-ch"><b>💻 بياناتك المحلية</b><span class="vf-pill jade">${localCols.length} كولكشن</span></div>
      <div class="vf-tbl" style="max-height:260px"><table><thead><tr><th>الكولكشن</th><th>عدد</th><th>حرج؟</th></tr></thead>
        <tbody>${localCols.sort((a,b)=>Object.keys(S.local[b]).length-Object.keys(S.local[a]).length).map(c=>`<tr><td class="n">${esc(c)}</td><td>${fmt(Object.keys(S.local[c]).length)}</td><td class="n">${CRITICAL.includes(c)?'<span class="vf-pill rose">حرج</span>':LOCAL_ONLY.includes(c)?'<span class="vf-pill mute">محلي</span>':'—'}</td></tr>`).join('')}</tbody></table></div>
      <div class="vf-acts"><button class="vf-btn gh sm" data-reload>🔄 إعادة قراءة</button><button class="vf-btn gh sm" data-dl>⬇️ نسخة احتياطية</button></div>
    </div>
  </div>`;
  body.querySelector('[data-reload]').onclick = async ()=>{ S.local = await readLocal(); say('اتقرأ المحلي: '+fmt(totalOf(S.local)),'ok'); paint(); };
  body.querySelector('[data-dl]').onclick = ()=>{
    const u = URL.createObjectURL(new Blob([JSON.stringify(S.local,null,2)],{type:'application/json'}));
    const a = document.createElement('a'); a.href=u; a.download='eduflow-backup-'+new Date().toISOString().slice(0,10)+'.json'; a.click();
    setTimeout(()=>URL.revokeObjectURL(u),1500); say('اتنزّلت نسخة','ok'); paint();
  };
  body.querySelector('[data-scan]').onclick = () => runScan();
  body.querySelector('[data-fix-missing]')?.addEventListener('click', () => fixMissing());
  body.querySelector('[data-fix-extra]')?.addEventListener('click', () => fixExtra());
}
async function ensureAdapter(){
  if(S.adapter && S.connected) return S.adapter;
  S.adapter = await createAdapter(FIREBASE_CONFIG);
  S.ping = await S.adapter.ping();
  S.connected = true;
  return S.adapter;
}
async function runScan(){
  S.busy=true; S.progText='بيتصل…'; S.prog=5; paint();
  try {
    const a = await ensureAdapter();
    say('اتصل بـ'+PROJECT_LABEL+' ('+S.ping.ms+'ms)','ok');
    const cols = [...new Set([...colsOf(S.local), ...ALL_COLLECTIONS, ...LEGACY_COLLECTIONS])];
    const diff = [];
    for(let i=0;i<cols.length;i++){
      const c = cols[i];
      S.progText='بيقارن '+c+'…'; S.prog = 5 + Math.round((i+1)*90/cols.length);
      if(i%5===0) paint();
      let serverIds = [];
      try { serverIds = await a.ids(c); } catch {}
      const localIds = Object.keys(S.local[c] || {});
      const sSet = new Set(serverIds), lSet = new Set(localIds);
      diff.push({
        col: c, local: localIds.length, server: serverIds.length,
        missing: localIds.filter(id=>!sSet.has(id)),
        extra: serverIds.filter(id=>!lSet.has(id)),
        localOnly: LOCAL_ONLY.includes(c)
      });
    }
    // real gaps exclude local-only collections
    S.diff = diff;
    S.scanned = true;
    const m = diff.filter(d=>!d.localOnly).reduce((s,d)=>s+d.missing.length,0);
    const e = diff.reduce((s,d)=>s+d.extra.length,0);
    say(m||e ? '⚠️ ناقص '+fmt(m)+' · زيادة '+fmt(e) : '✅ كل حاجة مطابقة تماماً', m||e?'warn':'ok');
  } catch(err){ say('فشل الفحص: '+err.message,'bad'); }
  S.busy=false; S.prog=100; paint();
}
function fixMissing(){
  const targets = S.diff.filter(d=>!d.localOnly && d.missing.length);
  const n = targets.reduce((s,d)=>s+d.missing.length,0);
  ask('📤 رفع الناقص', `هيترفع <b>${fmt(n)}</b> مستند ناقص في <b>${targets.length}</b> كولكشن. اللي موجود مش هيتلمس.`, 'ارفع', async ()=>{
    S.busy=true; S.prog=0; paint();
    try {
      const a = await ensureAdapter();
      let done=0;
      for(let i=0;i<targets.length;i++){
        const d = targets[i];
        S.progText='بيرفع '+d.col+'…'; paint();
        const docs = {};
        for(const id of d.missing) if(S.local[d.col]?.[id]) docs[id] = S.local[d.col][id];
        await a.bulkSet(d.col, docs);
        done += Object.keys(docs).length;
        S.prog = Math.round((i+1)*100/targets.length); paint();
      }
      say('اترفع '+fmt(done)+' مستند ناقص ✅','ok');
      await runScan();
    } catch(e){ say('فشل: '+e.message,'bad'); S.busy=false; paint(); }
  });
}
function fixExtra(){
  const targets = S.diff.filter(d=>d.extra.length);
  const n = targets.reduce((s,d)=>s+d.extra.length,0);
  ask('🗑️ مسح الزيادة', `هيتمسح <b>${fmt(n)}</b> مستند موجود على السيرفر ومش موجود على جهازك — دي بقايا القديم. <b>بياناتك المحلية مش بتتلمس.</b>`, 'امسح', async ()=>{
    S.busy=true; S.prog=0; paint();
    try {
      const a = await ensureAdapter();
      let done=0;
      for(let i=0;i<targets.length;i++){
        const d = targets[i];
        S.progText='بيمسح '+d.col+'…'; paint();
        await a.bulkRemove(d.col, d.extra);
        done += d.extra.length;
        S.prog = Math.round((i+1)*100/targets.length); paint();
      }
      say('اتمسح '+fmt(done)+' مستند زيادة 🗑️','ok');
      await runScan();
    } catch(e){ say('فشل: '+e.message,'bad'); S.busy=false; paint(); }
  });
}
/* ---------- CONNECTION ---------- */
function connTab(body){
  const mode = repoMode(), kind = storedKind();
  body.innerHTML = `<div class="vf" style="padding:0;max-width:none;gap:14px">
    <div class="vf-card ${pinned()?'jade':'rose'} vf-a">
      <div class="vf-ch"><b>🔌 وضع الاتصال</b><span class="vf-pill ${pinned()?'jade':'rose'}">${pinned()?'مثبّت ✅':'مش مثبّت ⚠️'}</span></div>
      <div class="vf-note ${pinned()?'jade':'rose'}">
        ${pinned()
          ? '<b>تمام.</b> أي صفحة هتفتحها هتتصل بـFirebase. الطلاب من موبايلاتهم هيشوفوا البيانات.'
          : '<b>⛔ دي أهم مشكلة دلوقتي.</b> إنت رفعت البيانات على السيرفر بس المنصة نفسها لسه بتقرا وتكتب <b>محلي</b> (repo.mode = '+esc(mode)+'). يعني لو طالب فتح من موبايله هيلقى المنصة فاضية. اضغط «ثبّت Firebase» عشان تحلها.'}
      </div>
      <div class="vf-line"><span>repo.mode الفعلي</span><b>${esc(mode)}</b></div>
      <div class="vf-line"><span>المفتاح المحفوظ</span><b>${esc(kind||'(فاضي)')}</b></div>
      <div class="vf-line"><span>projectId</span><b>${esc(FIREBASE_CONFIG.projectId)}</b></div>
      <div class="vf-line"><span>حالة الاتصال</span><b style="color:${S.connected?'#34d399':'#f87171'}">${S.connected?'متصل · '+(S.ping?.ms||0)+'ms':'مش متصل'}</b></div>
      <div class="vf-acts">
        <button class="vf-btn jade" data-pin>📌 ثبّت Firebase دلوقتي</button>
        <button class="vf-btn gh" data-test>🧪 اختبر الاتصال</button>
        <button class="vf-btn amber" data-unpin>💾 رجّع محلي</button>
      </div>
      <div class="vf-note">التثبيت بيكتب مفتاح في المتصفح وبيعيد التحميل. بعد التثبيت <b>المنصة كلها</b> هتقرا وتكتب على السيرفر.</div>
    </div>
    <div class="vf-card sky vf-a"><div class="vf-ch"><b>📱 اختبار حقيقي</b></div>
      <div class="vf-note">افتح الرابط ده من <b>موبايل الطالب</b> (مش من جهازك) وامسح الباركود أو اكتب الكود. لو ظهر اسمه يبقى كل حاجة تمام.</div>
      <div class="vf-acts">
        <a class="vf-btn gh" href="../student-qr.html" target="_blank" rel="noopener">🔗 بوابة الباركود</a>
        <a class="vf-btn gh" href="go.html" target="_blank" rel="noopener">🎓 بوابة الكود</a>
        <a class="vf-btn gh" href="login.html" target="_blank" rel="noopener">🔑 صفحة الدخول</a>
      </div>
    </div>
  </div>`;
  body.querySelector('[data-test]').onclick = async ()=>{
    S.busy=true; S.progText='بيختبر…'; S.prog=40; paint();
    try { const a = await createAdapter(FIREBASE_CONFIG); S.ping = await a.ping(); S.adapter=a; S.connected=true; say('الاتصال شغال ✅ '+S.ping.ms+'ms','ok'); }
    catch(e){ S.connected=false; say('فشل: '+e.message,'bad'); }
    S.busy=false; paint();
  };
  body.querySelector('[data-pin]').onclick = ()=>ask('📌 تثبيت Firebase','المنصة هتقرا وتكتب على السيرفر. <b>بياناتك المحلية مش بتروح.</b> الصفحة هتعيد التحميل.','ثبّت',async ()=>{
    try {
      localStorage.setItem(ADAPTER_KEY,'firebase');
      localStorage.setItem(CFG_KEY, JSON.stringify({ kind:'firebase', ...FIREBASE_CONFIG }));
      say('اتثبّت Firebase — بيعيد التحميل…','ok'); paint();
      setTimeout(()=>location.reload(),800);
    } catch(e){ say('فشل: '+e.message,'bad'); paint(); }
  });
  body.querySelector('[data-unpin]').onclick = ()=>ask('💾 الرجوع محلي','الرفع بيقف والبيانات المحلية تفضل زي ما هي.','محلي',async ()=>{
    try{ localStorage.setItem(ADAPTER_KEY,'local'); localStorage.setItem(CFG_KEY,'{}'); say('اتحوّل محلي','warn'); paint(); setTimeout(()=>location.reload(),800); }
    catch(e){ say('فشل: '+e.message,'bad'); paint(); }
  });
}
/* ---------- SECURITY ---------- */
function secTab(body){
  body.innerHTML = `<div class="vf" style="padding:0;max-width:none;gap:14px">
    <div class="vf-card ${S.rulesState==='safe'?'jade':S.rulesState==='open'?'rose':'amber'} vf-a">
      <div class="vf-ch"><b>🔒 حالة القواعد</b><span class="vf-pill ${S.rulesState==='safe'?'jade':S.rulesState==='open'?'rose':'amber'}">${S.rulesState==='safe'?'آمنة ✅':S.rulesState==='open'?'مفتوحة ⛔':'مش مفحوصة'}</span></div>
      <div class="vf-note ${S.rulesState==='safe'?'jade':S.rulesState==='open'?'rose':'amber'}">
        ${S.rulesState==='safe'?'القواعد بترفض القراءة بدون تسجيل دخول — بياناتك محمية.'
          :S.rulesState==='open'?'<b>⛔ خطر حقيقي.</b> أي حد يعرف projectId يقدر يسحب كل الطلاب والباسوردات. لازم تغيّر القواعد قبل النشر.'
          :'اضغط «افحص القواعد» — بيحاول يقرا بدون تسجيل دخول. لو نجح يبقى مفتوحة.'}
      </div>
      <div class="vf-acts">
        <button class="vf-btn" data-probe>🔍 افحص القواعد</button>
        <a class="vf-btn gh" href="${RULES_URL}" target="_blank" rel="noopener">🔗 صفحة القواعد</a>
        <a class="vf-btn gh" href="${AUTH_URL}" target="_blank" rel="noopener">🔑 تفعيل Auth</a>
      </div>
    </div>
    <div class="vf-card jade vf-a"><div class="vf-ch"><b>✅ القواعد الآمنة — الصقها بعد ما تخلص نقل</b><button class="vf-btn jade sm" data-copy-safe>📋 نسخ</button></div>
      <div class="vf-note jade">محتاج تفعيل <b>Authentication → Email/Password</b> الأول. بعدها أي قراءة بدون دخول تترفض.</div>
      <textarea class="vf-code" readonly style="min-height:240px">${esc(RULES_SAFE)}</textarea></div>
    <div class="vf-card amber vf-a"><div class="vf-ch"><b>⚠️ القواعد المفتوحة — للنقل بس</b><button class="vf-btn amber sm" data-copy-open>📋 نسخ</button></div>
      <div class="vf-note amber">استخدمها وقت الرفع والمسح فقط، وبعدها رجّع الآمنة فوراً.</div>
      <textarea class="vf-code" readonly style="min-height:120px">${esc(RULES_OPEN)}</textarea></div>
    <div class="vf-card rose vf-a"><div class="vf-ch"><b>🔐 الباسوردات</b></div>
      <div class="vf-note rose">حقل <code>password</code> في مستند المستخدم <b>نص صريح</b>. مع القواعد المفتوحة أي حد يقراه. الحل: Firebase Auth (يخلي الباسورد عند Google مش في المستند) أو تشفير الحقل.</div>
      <div class="vf-line"><span>حسابات بباسورد</span><b>${fmt(Object.values(S.local.users||{}).filter(u=>u.password).length)}</b></div>
      <div class="vf-line"><span>طلاب</span><b>${fmt(Object.values(S.local.users||{}).filter(u=>u.role==='student').length)}</b></div>
    </div>
  </div>`;
  body.querySelector('[data-probe]').onclick = async ()=>{
    S.busy=true; S.progText='بيفحص القواعد…'; S.prog=50; paint();
    try {
      const a = await createAdapter(FIREBASE_CONFIG);
      const rows = await a.list('users');
      S.rulesState = rows.length ? 'open' : 'safe';
      say(rows.length ? '⛔ القواعد مفتوحة — قدرت أقرا '+rows.length+' حساب بدون دخول' : '✅ القواعد مقفولة أو الكولكشن فاضي', rows.length?'bad':'ok');
    } catch(e){
      const denied = /permission|insufficient|missing/i.test(e.message||'');
      S.rulesState = denied ? 'safe' : 'unknown';
      say(denied?'✅ القواعد مقفولة — القراءة اترفضت':'مش قادر أحدد: '+e.message, denied?'ok':'warn');
    }
    S.busy=false; paint();
  };
  body.querySelector('[data-copy-safe]').onclick = async ()=>{ try{ await navigator.clipboard.writeText(RULES_SAFE); say('اتنسخت القواعد الآمنة','ok'); }catch{ say('النسخ مش متاح','bad'); } paint(); };
  body.querySelector('[data-copy-open]').onclick = async ()=>{ try{ await navigator.clipboard.writeText(RULES_OPEN); say('اتنسخت القواعد المفتوحة','ok'); }catch{ say('النسخ مش متاح','bad'); } paint(); };
}
/* ---------- LAUNCH ---------- */
function launchTab(body, V){
  const students = Object.values(S.local.users||{}).filter(u=>u.role==='student');
  const withCode = students.filter(u=>u.code).length;
  const legacy = students.filter(u=>u.legacyCode).length;
  const groups = Object.values(S.local.groups||{});
  const noStudents = groups.filter(g=>!(g.studentIds||[]).length).length;
  const centers = Object.values(S.local.centers||{});
  const noShare = centers.filter(c=>!(Number(c.shareDefault)>0)&&!Object.values(c.shareByStage||{}).some(v=>Number(v)>0)).length;
  body.innerHTML = `<div class="vf" style="padding:0;max-width:none;gap:14px">
    <div class="vf-card vf-a"><div class="vf-ch"><b>📋 الفحوص النهائية</b><span class="vf-pill ${V.tone==='good'?'jade':'amber'}">${V.good}/${V.total}</span></div>
      ${V.items.map(i=>`<div class="vf-check ${!i.w?'':i.ok?'ok':'warn'}">
        <span class="mk">${!i.w?'⚪':i.ok?'✅':'⚠️'}</span>
        <div class="tx"><b>${esc(i.label)}</b><small>${esc(i.detail)}</small></div></div>`).join('')}
    </div>
    <div class="vf-card sky vf-a"><div class="vf-ch"><b>📊 جودة البيانات</b></div>
      <div class="vf-line"><span>طلاب</span><b>${fmt(students.length)}</b></div>
      <div class="vf-line"><span>طلاب بكود</span><b style="color:${withCode===students.length?'#34d399':'#fbbf24'}">${fmt(withCode)} / ${fmt(students.length)}</b></div>
      <div class="vf-line"><span>طلاب بكود قديم (باركود مطبوع)</span><b>${fmt(legacy)}</b></div>
      <div class="vf-line"><span>مجموعات</span><b>${fmt(groups.length)}</b></div>
      <div class="vf-line"><span>مجموعات فاضية</span><b style="color:${noStudents?'#fbbf24':'#34d399'}">${fmt(noStudents)}</b></div>
      <div class="vf-line"><span>سناتر</span><b>${fmt(centers.length)}</b></div>
      <div class="vf-line"><span>سناتر بدون حق محدد</span><b style="color:${noShare?'#fbbf24':'#34d399'}">${fmt(noShare)}</b></div>
    </div>
    <div class="vf-card jade vf-a"><div class="vf-ch"><b>🚀 خطوات النشر</b></div>
      <div class="vf-check ok"><span class="mk">1️⃣</span><div class="tx"><b>ارفع الملفات على GitHub</b><small>نفس الريبو بتاع المنصة القديمة أو ريبو جديد. Vercel هياخدها تلقائياً.</small></div></div>
      <div class="vf-check ok"><span class="mk">2️⃣</span><div class="tx"><b>Vercel بيتصل بنفس Firebase</b><small>الإعدادات في الكود — مفيش متغيرات بيئة محتاجة تظبيط.</small></div></div>
      <div class="vf-check warn"><span class="mk">3️⃣</span><div class="tx"><b>فعّل Firebase Auth وغيّر القواعد</b><small>Authentication → Email/Password → Enable. بعدها الصق القواعد الآمنة.</small></div><div class="go"><a class="vf-btn gh sm" href="${AUTH_URL}" target="_blank" rel="noopener">🔑</a></div></div>
      <div class="vf-check warn"><span class="mk">4️⃣</span><div class="tx"><b>ضيف الدومين في Authorized domains</b><small>Authentication → Settings → Authorized domains → ضيف دومين Vercel بتاعك.</small></div></div>
      <div class="vf-check ok"><span class="mk">5️⃣</span><div class="tx"><b>جرّب من موبايل حقيقي</b><small>امسح باركود طالب من موبايل — لازم يفتح صفحته.</small></div></div>
      <div class="vf-acts"><button class="vf-btn" data-report>⬇️ نزّل التقرير الكامل</button>
        <a class="vf-btn gh" href="${CONSOLE_URL}" target="_blank" rel="noopener">🔗 Firebase Console</a></div>
    </div>
  </div>`;
  body.querySelector('[data-report]').onclick = ()=>{
    const lines = [
      'EduFlow final verification — '+new Date().toLocaleString('ar-EG'),
      'Readiness: '+V.pct+'% ('+V.good+'/'+V.total+')',
      'Verdict: '+(V.tone==='good'?'READY':'NEEDS WORK'),
      '',
      '=== CHECKS ===',
      ...V.items.map(i=>(!i.w?'[ ] ':i.ok?'[✓] ':'[!] ')+i.label+' — '+i.detail),
      '',
      '=== LOCAL DATA ===',
      ...colsOf(S.local).map(c=>c+': '+Object.keys(S.local[c]).length),
      '',
      '=== DIFF ===',
      ...(S.diff||[]).map(d=>d.col+': local '+d.local+' / server '+d.server+' / missing '+d.missing.length+' / extra '+d.extra.length+(d.localOnly?' [local-only]':'')),
      '',
      '=== QUALITY ===',
      'students: '+students.length+' · withCode: '+withCode+' · legacy: '+legacy,
      'groups: '+groups.length+' · empty: '+noStudents,
      'centers: '+centers.length+' · noShare: '+noShare,
      '',
      '=== LOG ===',
      ...S.log.map(l=>new Date(l.at).toLocaleTimeString('ar-EG')+' '+l.t)
    ].join('\n');
    const u = URL.createObjectURL(new Blob([lines],{type:'text/plain;charset=utf-8'}));
    const a = document.createElement('a'); a.href=u; a.download='eduflow-verify.txt'; a.click();
    setTimeout(()=>URL.revokeObjectURL(u),1500); say('اتنزّل التقرير','ok'); paint();
  };
}
function logTab(body){
  body.innerHTML = `<div class="vf-card vf-a"><div class="vf-ch"><b>🧾 سجل العمليات</b><span class="vf-pill">${S.log.length}</span>
    <button class="vf-btn gh sm" data-clear>مسح</button></div>
    ${S.log.length?`<div class="vf-log">${S.log.map(l=>`<div class="vf-lr ${l.tone}"><span class="t">${new Date(l.at).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</span><span style="flex:1">${esc(l.t)}</span></div>`).join('')}</div>`
      :'<div class="vf-empty"><i>🧾</i>مفيش عمليات لسه</div>'}</div>`;
  body.querySelector('[data-clear]').onclick = ()=>{ S.log=[]; paint(); };
}
function ask(title, html, word, run){
  const w = document.createElement('div');
  w.style.cssText='position:fixed;inset:0;z-index:10000;background:rgba(4,7,20,.82);backdrop-filter:blur(9px);display:grid;place-items:center;padding:18px';
  w.innerHTML = `<div class="vf" style="max-width:540px;padding:0;width:100%">
    <div class="vf-card ${word==='امسح'?'rose':'jade'} vf-a">
      <div class="vf-ch"><b>${title}</b></div>
      <div class="vf-note ${word==='امسح'?'rose':'jade'}">${html}</div>
      <div><label style="font-size:11.5px;font-weight:800;color:var(--mute);display:block;margin-bottom:6px">اكتب «${word}» للتأكيد</label>
        <input class="vf-in" id="vfAskIn" placeholder="${word}" autocomplete="off"></div>
      <div class="vf-acts"><button class="vf-btn gh" data-x>إلغاء</button>
        <button class="vf-btn ${word==='امسح'?'rose':'jade'}" data-ok disabled>${word}</button></div>
    </div></div>`;
  document.body.appendChild(w);
  const inp = w.querySelector('#vfAskIn'), ok = w.querySelector('[data-ok]');
  inp.oninput = () => { ok.disabled = inp.value.trim() !== word; };
  inp.onkeydown = e => { if(e.key==='Enter' && !ok.disabled) ok.click(); };
  w.querySelector('[data-x]').onclick = () => w.remove();
  ok.onclick = () => { w.remove(); run(); };
  setTimeout(()=>inp.focus(),80);
}