// Online migration desk — /pages/online.html
// Three steps, live numbers: connect → wipe old server data → push local data. Nothing else.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { FIREBASE_CONFIG, PROJECT_LABEL, CONSOLE_URL, RULES_URL, RULES_OPEN, RULES_SAFE, ALL_COLLECTIONS, LEGACY_COLLECTIONS } from '../core/firebase-config.js';
import { createAdapter } from '../adapters/firebase-adapter.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const ADAPTER_KEY = 'eduflow_adapter';
const CFG_KEY = 'eduflow_adapter_cfg';
const IDB_NAME = 'eduflow_db', IDB_STORE = 'docs';

const S = { adapter:null, connected:false, ping:null, local:null, remote:null, busy:false, log:[], step:1, prog:0, progText:'' };

/* ---- read LOCAL data straight from IndexedDB, regardless of the active adapter ---- */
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
      const t = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).getAll();
      t.onsuccess = () => res(t.result || []);
      t.onerror = () => res([]);
    });
    const dump = {};
    for(const r of rows){
      if(!r?.col || !r?.doc) continue;
      (dump[r.col] = dump[r.col] || {})[r.id || r.doc.id] = r.doc;
    }
    return dump;
  } catch {
    // fallback: whatever repo currently holds
    try { return repo.dump(); } catch { return {}; }
  }
}
const totalOf = d => Object.values(d || {}).reduce((s, m) => s + Object.keys(m || {}).length, 0);
const colsOf = d => Object.keys(d || {}).filter(c => Object.keys(d[c] || {}).length);
function say(t, tone = ''){ S.log.unshift({ t, tone, at: Date.now() }); if(S.log.length > 60) S.log.pop(); }

const CSS = `
.mg{--ink:#05081a;--pane:#0d1530;--line:rgba(139,148,255,.16);--line2:rgba(148,163,184,.12);
 --txt:#eef2ff;--txt2:#c1cae4;--mute:#8492b3;--iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 max-width:940px;margin:0 auto;padding:20px 16px 70px;display:flex;flex-direction:column;gap:16px;
 font-family:'Cairo',system-ui,sans-serif;color:var(--txt)}
.mg *{box-sizing:border-box}
.mg ::-webkit-scrollbar{width:9px}
.mg ::-webkit-scrollbar-track{background:rgba(124,109,242,.07);border-radius:99px}
.mg ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px}
@keyframes mgIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes mgPulse{0%,100%{box-shadow:0 0 0 0 rgba(52,211,153,.5)}70%{box-shadow:0 0 0 14px rgba(52,211,153,0)}}
@keyframes mgSpin{to{transform:rotate(360deg)}}
.mg-a{animation:mgIn .45s cubic-bezier(.2,.85,.3,1) both}
.mg-top{display:flex;align-items:center;gap:13px;padding:16px 20px;border-radius:18px;
 background:linear-gradient(135deg,rgba(124,109,242,.2),rgba(34,211,238,.07));border:1px solid rgba(124,109,242,.3)}
.mg-top img{width:44px;height:44px;border-radius:12px;background:#fff;padding:5px;flex:none}
.mg-top .tx{flex:1;min-width:0}
.mg-top h1{font-size:19px;font-weight:900;margin:0 0 3px}
.mg-top p{font-size:11.5px;color:var(--txt2);margin:0;line-height:1.7}
.mg-steps{display:flex;gap:8px;flex-wrap:wrap}
.mg-st{flex:1;min-width:150px;display:flex;align-items:center;gap:10px;padding:13px 15px;border-radius:14px;
 background:rgba(13,21,48,.7);border:1px solid var(--line2);transition:.2s}
.mg-st.on{border-color:rgba(124,109,242,.55);background:rgba(124,109,242,.1)}
.mg-st.done{border-color:rgba(52,211,153,.5);background:rgba(16,185,129,.08)}
.mg-st .n{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-family:'Poppins',monospace;
 font-size:13px;font-weight:800;flex:none;background:rgba(148,163,184,.16);color:var(--mute)}
.mg-st.on .n{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff}
.mg-st.done .n{background:linear-gradient(135deg,var(--jade2),var(--jade));color:#fff}
.mg-st b{display:block;font-size:12.5px;font-weight:800}
.mg-st small{display:block;font-size:10px;color:var(--mute);margin-top:2px}
.mg-card{background:linear-gradient(150deg,rgba(13,21,48,.9),rgba(11,18,38,.75));border:1px solid var(--line);
 border-radius:18px;padding:19px;display:flex;flex-direction:column;gap:14px;position:relative;overflow:hidden}
.mg-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--iris),var(--iris2))}
.mg-card.jade::before{background:linear-gradient(180deg,var(--jade2),var(--jade))}
.mg-card.rose{border-color:rgba(248,113,113,.35);background:linear-gradient(150deg,rgba(239,68,68,.08),rgba(11,18,38,.85))}
.mg-card.rose::before{background:linear-gradient(180deg,var(--rose2),var(--rose))}
.mg-card.amber::before{background:linear-gradient(180deg,var(--amber2),var(--amber))}
.mg-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.mg-ch b{flex:1;min-width:150px;font-size:15.5px;font-weight:900}
.mg-pill{font-size:9.5px;font-weight:800;padding:4px 11px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.mg-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.mg-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.mg-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.mg-pill.mute{background:rgba(148,163,184,.14);color:var(--mute)}
.mg-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}
.mg-k{background:rgba(5,8,26,.6);border:1px solid var(--line2);border-radius:14px;padding:15px 11px;text-align:center}
.mg-k i{font-style:normal;font-size:20px;display:block}
.mg-k b{display:block;font-family:'Poppins',monospace;font-size:25px;font-weight:800;color:var(--iris2);margin-top:5px;line-height:1.1}
.mg-k.jade b{color:var(--jade2)}.mg-k.amber b{color:var(--amber2)}.mg-k.rose b{color:var(--rose2)}
.mg-k span{display:block;font-size:10px;color:var(--mute);font-weight:700;margin-top:4px}
.mg-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.mg-note b{color:var(--iris2)}
.mg-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.mg-note.jade b{color:var(--jade2)}
.mg-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.mg-note.amber b{color:var(--amber2)}
.mg-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}.mg-note.rose b{color:var(--rose2)}
.mg-note code{font-family:'Poppins',monospace;font-size:10.5px;background:rgba(148,163,184,.14);padding:2px 7px;border-radius:6px;color:var(--cyan)}
.mg-acts{display:flex;gap:9px;flex-wrap:wrap}
.mg-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:160px;display:inline-flex;align-items:center;justify-content:center;gap:7px;
 padding:14px 20px;border-radius:13px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;
 font-family:inherit;font-size:13px;font-weight:800;cursor:pointer;text-decoration:none!important;
 transition:transform .18s,box-shadow .18s;box-shadow:0 7px 20px rgba(92,79,214,.3)}
.mg-btn::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 32%,rgba(255,255,255,.24),transparent 68%);transform:translateX(-130%);transition:transform .6s;pointer-events:none}
.mg-btn:hover::after{transform:translateX(130%)}
.mg-btn:hover{transform:translateY(-3px);box-shadow:0 14px 32px rgba(92,79,214,.45)}
.mg-btn:active{transform:translateY(0) scale(.98)}
.mg-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 7px 20px rgba(5,150,105,.32)}
.mg-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c);box-shadow:0 7px 20px rgba(185,28,28,.32)}
.mg-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706)}
.mg-btn.gh{background:rgba(11,18,38,.75);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.mg-btn.gh:hover{border-color:rgba(167,139,250,.55);color:var(--iris2)}
.mg-btn.sm{padding:9px 14px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.mg-btn:disabled{opacity:.4;pointer-events:none;filter:grayscale(.5)}
.mg-line{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:9px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.mg-line:last-child{border:none}
.mg-line span{color:var(--mute);font-weight:700}
.mg-line b{font-family:'Poppins',monospace;font-weight:800}
.mg-bar{height:12px;border-radius:99px;background:rgba(148,163,184,.16);overflow:hidden}
.mg-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--jade2),var(--cyan));transition:width .35s}
.mg-cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,175px),1fr));gap:8px;max-height:280px;overflow-y:auto;padding-inline-end:4px}
.mg-col{display:flex;align-items:center;gap:8px;padding:9px 11px;border:1px solid var(--line2);border-radius:10px;background:rgba(5,8,26,.5);font-size:11px}
.mg-col .n{flex:1;min-width:0;font-family:'Poppins',monospace;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mg-col .c{font-family:'Poppins',monospace;font-weight:800;color:var(--amber2)}
.mg-log{max-height:230px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding-inline-end:4px}
.mg-lr{display:flex;gap:9px;padding:8px 11px;border-radius:9px;background:rgba(5,8,26,.5);border:1px solid var(--line2);font-size:11px;line-height:1.6}
.mg-lr.ok{border-inline-start:3px solid var(--jade2)}
.mg-lr.bad{border-inline-start:3px solid var(--rose2)}
.mg-lr.warn{border-inline-start:3px solid var(--amber2)}
.mg-lr .t{font-family:'Poppins',monospace;font-size:9.5px;color:var(--mute);flex:none}
.mg-code{width:100%;min-height:150px;font-family:'Poppins',monospace;font-size:10.5px;line-height:1.65;direction:ltr;text-align:left;
 background:rgba(5,8,26,.7);border:1px solid var(--line2);border-radius:12px;padding:13px;color:var(--txt2);resize:vertical}
.mg-in{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line2);background:rgba(5,8,26,.6);color:var(--txt);font-family:inherit;font-size:14px;font-weight:700}
.mg-in:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.mg-spin{display:inline-block;width:15px;height:15px;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:mgSpin .7s linear infinite}
.mg-empty{text-align:center;padding:24px;color:var(--mute);font-size:12.5px}
@media (max-width:640px){.mg{padding:14px 11px 60px}.mg-kpis{grid-template-columns:repeat(2,1fr)}.mg-btn{flex:1 1 100%}.mg-btn.sm{flex:0 0 auto}.mg-st{min-width:100%}}
`;
function css(){ if(document.getElementById('mgCss')) return; const s = document.createElement('style'); s.id='mgCss'; s.textContent=CSS; document.head.appendChild(s); }
const root = () => document.getElementById('mgRoot');
window._pageReady = true;

boot();
async function boot(){
  css();
  S.local = await readLocal();
  paint();
}
function paint(){
  const localTotal = totalOf(S.local);
  const localCols = colsOf(S.local);
  const remoteTotal = S.remote ? Object.values(S.remote).reduce((a,b)=>a+b,0) : null;
  const remoteCols = S.remote ? Object.entries(S.remote).filter(([,n])=>n>0) : [];
  root().innerHTML = `<div class="mg">
    <div class="mg-top mg-a">
      <img src="../icon.svg" alt="">
      <div class="tx"><h1>🌐 نقل المنصة أونلاين</h1>
        <p>تلات خطوات: اتصل بـFirebase → امسح كل القديم → ارفع بياناتك الجديدة بس</p></div>
      <a class="mg-btn gh sm" href="admin.html">↩ لوحة الأدمن</a>
    </div>

    <div class="mg-steps">
      <div class="mg-st ${S.connected?'done':S.step===1?'on':''}"><span class="n">${S.connected?'✓':'1'}</span><div><b>اتصل بـFirebase</b><small>${S.connected?'متصل · '+esc(PROJECT_LABEL):'مش متصل'}</small></div></div>
      <div class="mg-st ${S.step>2?'done':S.step===2?'on':''}"><span class="n">${S.step>2?'✓':'2'}</span><div><b>امسح القديم</b><small>${S.step>2?'اتمسح':'لسه'}</small></div></div>
      <div class="mg-st ${S.step>3?'done':S.step===3?'on':''}"><span class="n">${S.step>3?'✓':'3'}</span><div><b>ارفع الجديد</b><small>${S.step>3?'اترفع':'لسه'}</small></div></div>
    </div>

    <div class="mg-kpis">
      <div class="mg-k jade"><i>💻</i><b>${fmt(localTotal)}</b><span>مستند على جهازك</span></div>
      <div class="mg-k"><i>📚</i><b>${fmt(localCols.length)}</b><span>كولكشن محلي</span></div>
      <div class="mg-k ${remoteTotal?'amber':'mute'}"><i>☁️</i><b>${remoteTotal===null?'—':fmt(remoteTotal)}</b><span>على السيرفر</span></div>
      <div class="mg-k ${S.connected?'jade':'mute'}"><i>${S.connected?'🟢':'⚪'}</i><b>${S.connected?'متصل':'مقطوع'}</b><span>الحالة</span></div>
    </div>

    ${S.busy ? `<div class="mg-card amber mg-a"><div class="mg-ch"><b><span class="mg-spin"></span> ${esc(S.progText||'جاري التنفيذ…')}</b><span class="mg-pill amber">${S.prog}%</span></div>
      <div class="mg-bar"><i style="width:${S.prog}%"></i></div></div>` : ''}

    <!-- STEP 1 -->
    <div class="mg-card ${S.connected?'jade':''} mg-a">
      <div class="mg-ch"><b>1️⃣ الاتصال بالمشروع</b><span class="mg-pill ${S.connected?'jade':'mute'}">${S.connected?'متصل ✅':'مش متصل'}</span></div>
      <div class="mg-line"><span>projectId</span><b>${esc(FIREBASE_CONFIG.projectId)}</b></div>
      <div class="mg-line"><span>المنطقة</span><b>europe-west1</b></div>
      ${S.ping?`<div class="mg-note ${S.ping.ok?'jade':'rose'}">${S.ping.ok?'✅ الاستجابة <b>'+S.ping.ms+'ms</b>':'⛔ '+esc(S.ping.error||'فشل الاتصال')}</div>`:''}
      <div class="mg-note amber">⚠️ لازم القواعد تكون مفتوحة مؤقتاً عشان المسح والرفع يشتغلوا. افتح Console والصق القواعد المفتوحة، وبعد ما تخلص رجّعها للآمنة.</div>
      <div class="mg-acts">
        <button class="mg-btn jade" data-connect ${S.busy?'disabled':''}>${S.connected?'🔄 إعادة الاتصال':'☁️ اتصل دلوقتي'}</button>
        <a class="mg-btn gh" href="${RULES_URL}" target="_blank" rel="noopener">🔒 صفحة القواعد</a>
        <button class="mg-btn gh" data-copy-open>📋 نسخ القواعد المفتوحة</button>
      </div>
      <details style="margin-top:4px"><summary style="cursor:pointer;font-size:11.5px;color:var(--mute);font-weight:800">👁️ عرض القواعد المفتوحة</summary>
        <textarea class="mg-code" readonly style="margin-top:9px">${esc(RULES_OPEN)}</textarea></details>
    </div>

    <!-- LOCAL DATA -->
    <div class="mg-card mg-a">
      <div class="mg-ch"><b>💻 بياناتك المحلية — دي اللي هتترفع</b><span class="mg-pill jade">${fmt(localTotal)} مستند</span></div>
      ${localCols.length ? `<div class="mg-cols">${localCols.sort((a,b)=>Object.keys(S.local[b]).length-Object.keys(S.local[a]).length).map(c=>`<div class="mg-col"><span class="n" title="${esc(c)}">${esc(c)}</span><span class="c" style="color:var(--jade2)">${fmt(Object.keys(S.local[c]).length)}</span></div>`).join('')}</div>`
        : '<div class="mg-empty">مفيش بيانات محلية — تأكد إنك على الجهاز اللي فيه البيانات</div>'}
      <div class="mg-acts"><button class="mg-btn gh sm" data-reload-local>🔄 إعادة قراءة المحلي</button>
        <button class="mg-btn gh sm" data-dl-local>⬇️ نزّل نسخة احتياطية</button></div>
    </div>

    <!-- STEP 2 -->
    <div class="mg-card rose mg-a">
      <div class="mg-ch"><b>2️⃣ مسح كل القديم على السيرفر</b><span class="mg-pill rose">${remoteTotal?fmt(remoteTotal)+' مستند':'اضغط عدّ الأول'}</span></div>
      <div class="mg-note rose"><b>⛔ ده بيمسح كل حاجة على مشروع ${esc(PROJECT_LABEL)}</b> — بيانات المنصة القديمة وكل الكولكشنز. مش بيلمس بياناتك المحلية خالص. بعد المسح السيرفر يبقى فاضي تماماً وجاهز للجديد.</div>
      ${remoteCols.length?`<div class="mg-cols">${remoteCols.sort((a,b)=>b[1]-a[1]).map(([c,n])=>`<div class="mg-col"><span class="n" title="${esc(c)}">${esc(c)}</span><span class="c">${fmt(n)}</span></div>`).join('')}</div>`:''}
      <div class="mg-acts">
        <button class="mg-btn gh" data-count ${S.connected&&!S.busy?'':'disabled'}>🔢 عدّ اللي على السيرفر</button>
        <button class="mg-btn rose" data-wipe ${S.connected&&!S.busy?'':'disabled'}>🗑️ امسح كل القديم</button>
      </div>
      <div class="mg-note">بيمسح ${ALL_COLLECTIONS.length} كولكشن معروف + ${LEGACY_COLLECTIONS.length} كولكشن من المنصة القديمة. لو ظهرت كولكشن تانية في Console امسحها يدوي.</div>
    </div>

    <!-- STEP 3 -->
    <div class="mg-card jade mg-a">
      <div class="mg-ch"><b>3️⃣ رفع بياناتك الجديدة</b><span class="mg-pill jade">${fmt(localTotal)} مستند جاهز</span></div>
      <div class="mg-note jade">✅ هيترفع <b>اللي على جهازك بس</b> — ${fmt(localTotal)} مستند في ${localCols.length} كولكشن. بيستخدم batch (400 مستند لكل عملية) فالاستهلاك أقل بكتير من كتابة لكل مستند.</div>
      <div class="mg-acts">
        <button class="mg-btn jade" data-push ${S.connected&&!S.busy&&localTotal?'':'disabled'}>📤 ارفع الجديد للسيرفر</button>
        <button class="mg-btn gh" data-verify ${S.connected&&!S.busy?'':'disabled'}>🔍 قارن بعد الرفع</button>
      </div>
    </div>

    <!-- FINISH -->
    <div class="mg-card mg-a">
      <div class="mg-ch"><b>4️⃣ بعد ما تخلص</b></div>
      <div class="mg-line"><span>1. رجّع القواعد الآمنة</span><button class="mg-btn gh sm" data-copy-safe>📋 نسخ</button></div>
      <div class="mg-line"><span>2. ثبّت وضع الاتصال في المنصة</span><button class="mg-btn gh sm" data-pin>📌 ثبّت Firebase</button></div>
      <div class="mg-line"><span>3. جرّب من موبايل الطالب</span><a class="mg-btn gh sm" href="../student-qr.html" target="_blank" rel="noopener">🔗 افتح البوابة</a></div>
      <details><summary style="cursor:pointer;font-size:11.5px;color:var(--mute);font-weight:800">👁️ عرض القواعد الآمنة</summary>
        <textarea class="mg-code" readonly style="margin-top:9px;min-height:220px">${esc(RULES_SAFE)}</textarea></details>
    </div>

    ${S.log.length?`<div class="mg-card mg-a"><div class="mg-ch"><b>🧾 سجل العمليات</b><button class="mg-btn gh sm" data-clear-log>مسح</button></div>
      <div class="mg-log">${S.log.map(l=>`<div class="mg-lr ${l.tone}"><span class="t">${new Date(l.at).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</span><span style="flex:1">${esc(l.t)}</span></div>`).join('')}</div></div>`:''}
  </div>`;
  bind();
}
function bind(){
  const q = s => root().querySelector(s);
  const qa = s => root().querySelectorAll(s);

  q('[data-reload-local]')?.addEventListener('click', async ()=>{ S.local = await readLocal(); say('اتقرأ المحلي: '+fmt(totalOf(S.local))+' مستند','ok'); paint(); });
  q('[data-dl-local]')?.addEventListener('click', ()=>{
    const url = URL.createObjectURL(new Blob([JSON.stringify(S.local,null,2)],{type:'application/json'}));
    const a = document.createElement('a'); a.href=url; a.download='eduflow-local-'+new Date().toISOString().slice(0,10)+'.json'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500); say('اتنزّلت نسخة احتياطية','ok'); paint();
  });
  q('[data-copy-open]')?.addEventListener('click', async ()=>{ try{ await navigator.clipboard.writeText(RULES_OPEN); say('اتنسخت القواعد المفتوحة — الصقها في Console','ok'); }catch{ say('النسخ مش متاح','bad'); } paint(); });
  q('[data-copy-safe]')?.addEventListener('click', async ()=>{ try{ await navigator.clipboard.writeText(RULES_SAFE); say('اتنسخت القواعد الآمنة','ok'); }catch{ say('النسخ مش متاح','bad'); } paint(); });
  q('[data-clear-log]')?.addEventListener('click', ()=>{ S.log=[]; paint(); });

  q('[data-connect]')?.addEventListener('click', async ()=>{
    S.busy=true; S.progText='بيتصل بـ'+PROJECT_LABEL+'…'; S.prog=30; paint();
    try {
      S.adapter = await createAdapter(FIREBASE_CONFIG);
      S.ping = await S.adapter.ping();
      S.connected = true; S.step = Math.max(S.step,2);
      say('اتصل بـ'+PROJECT_LABEL+' ✅ ('+S.ping.ms+'ms)','ok');
    } catch(e){ S.ping={ok:false,error:e.message}; S.connected=false; say('فشل الاتصال: '+e.message,'bad'); }
    S.busy=false; S.prog=100; paint();
  });

  q('[data-count]')?.addEventListener('click', async ()=>{
    if(!S.adapter) return;
    S.busy=true; S.progText='بيعُدّ اللي على السيرفر…'; S.prog=10; paint();
    try {
      const cols = [...new Set([...ALL_COLLECTIONS, ...LEGACY_COLLECTIONS])];
      S.remote = {};
      for(let i=0;i<cols.length;i++){
        S.remote[cols[i]] = await S.adapter.count(cols[i]);
        S.prog = Math.round((i+1)*100/cols.length);
        if(i%8===0) paint();
      }
      const t = Object.values(S.remote).reduce((a,b)=>a+b,0);
      say('على السيرفر: '+fmt(t)+' مستند في '+Object.values(S.remote).filter(n=>n>0).length+' كولكشن', t?'warn':'ok');
    } catch(e){ say('فشل العدّ: '+e.message,'bad'); }
    S.busy=false; paint();
  });

  q('[data-wipe]')?.addEventListener('click', ()=>{
    const t = S.remote ? Object.values(S.remote).reduce((a,b)=>a+b,0) : 0;
    ask('🗑️ مسح كل القديم', `هيتمسح <b>كل</b> اللي على مشروع <b>${esc(PROJECT_LABEL)}</b>${t?' (<b>'+fmt(t)+'</b> مستند)':''}.<br><br><b>بياناتك المحلية مش بتتلمس.</b> السيرفر هيبقى فاضي تماماً.`, 'امسح', async ()=>{
      S.busy=true; S.progText='بيمسح القديم…'; S.prog=0; paint();
      try {
        const cols = [...new Set([...ALL_COLLECTIONS, ...LEGACY_COLLECTIONS])];
        let done=0, removed=0;
        const detail = await S.adapter.wipeCollections(cols, (col,n)=>{ S.progText='بيمسح '+col+' ('+fmt(n)+')…'; });
        for(const c of cols){ removed += detail[c]||0; done++; S.prog=Math.round(done*100/cols.length); if(done%6===0) paint(); }
        S.remote = await S.adapter.counts(cols);
        S.step = Math.max(S.step,3);
        say('اتمسح '+fmt(removed)+' مستند من السيرفر 🗑️','ok');
      } catch(e){ say('فشل المسح: '+e.message,'bad'); }
      S.busy=false; S.prog=100; paint();
    });
  });

  q('[data-push]')?.addEventListener('click', ()=>{
    const total = totalOf(S.local), cols = colsOf(S.local);
    ask('📤 رفع البيانات الجديدة', `هيترفع <b>${fmt(total)}</b> مستند في <b>${cols.length}</b> كولكشن من جهازك للسيرفر.<br><br>اللي على السيرفر دلوقتي: <b>${S.remote?fmt(Object.values(S.remote).reduce((a,b)=>a+b,0)):'غير معروف'}</b>.`, 'ارفع', async ()=>{
      S.busy=true; S.progText='بيرفع…'; S.prog=0; paint();
      try {
        let n=0;
        for(let i=0;i<cols.length;i++){
          const c = cols[i];
          S.progText='بيرفع '+c+'…'; paint();
          await S.adapter.bulkSet(c, S.local[c]);
          n += Object.keys(S.local[c]).length;
          S.prog = Math.round((i+1)*100/cols.length); paint();
        }
        S.remote = await S.adapter.counts([...new Set([...ALL_COLLECTIONS,...LEGACY_COLLECTIONS])]);
        S.step = 4;
        say('اترفع '+fmt(n)+' مستند ✅','ok');
      } catch(e){ say('فشل الرفع: '+e.message,'bad'); }
      S.busy=false; S.prog=100; paint();
    });
  });

  q('[data-verify]')?.addEventListener('click', async ()=>{
    if(!S.adapter) return;
    S.busy=true; S.progText='بيقارن…'; S.prog=20; paint();
    try {
      S.remote = await S.adapter.counts([...new Set([...ALL_COLLECTIONS,...LEGACY_COLLECTIONS])]);
      const diffs = [];
      for(const c of colsOf(S.local)){
        const l = Object.keys(S.local[c]).length, r = S.remote[c]||0;
        if(l!==r) diffs.push(c+': محلي '+l+' / سيرفر '+r);
      }
      say(diffs.length ? '⚠️ فروق: '+diffs.join(' · ') : '✅ كل حاجة مطابقة — المحلي = السيرفر', diffs.length?'warn':'ok');
    } catch(e){ say('فشل المقارنة: '+e.message,'bad'); }
    S.busy=false; paint();
  });

  q('[data-pin]')?.addEventListener('click', ()=>{
    try {
      localStorage.setItem(ADAPTER_KEY,'firebase');
      localStorage.setItem(CFG_KEY, JSON.stringify({ kind:'firebase', ...FIREBASE_CONFIG }));
      say('اتثبّت وضع Firebase — أي صفحة هتفتحها هتتصل بالسيرفر','ok');
    } catch(e){ say('فشل التثبيت: '+e.message,'bad'); }
    paint();
  });
}
/** Inline confirm — no modal dependency. */
function ask(title, html, word, run){
  const wrap = document.createElement('div');
  wrap.style.cssText='position:fixed;inset:0;z-index:10000;background:rgba(4,7,20,.8);backdrop-filter:blur(8px);display:grid;place-items:center;padding:18px';
  wrap.innerHTML = `<div class="mg" style="max-width:520px;padding:0;width:100%">
    <div class="mg-card ${word==='امسح'?'rose':'jade'} mg-a">
      <div class="mg-ch"><b>${title}</b></div>
      <div class="mg-note ${word==='امسح'?'rose':'jade'}">${html}</div>
      <div><label style="font-size:11.5px;font-weight:800;color:var(--mute);display:block;margin-bottom:6px">اكتب «${word}» للتأكيد</label>
        <input class="mg-in" id="mgAskIn" placeholder="${word}" autocomplete="off"></div>
      <div class="mg-acts"><button class="mg-btn gh" data-x>إلغاء</button>
        <button class="mg-btn ${word==='امسح'?'rose':'jade'}" data-ok disabled>${word==='امسح'?'🗑️':'📤'} ${word}</button></div>
    </div></div>`;
  document.body.appendChild(wrap);
  const inp = wrap.querySelector('#mgAskIn'), ok = wrap.querySelector('[data-ok]');
  inp.oninput = () => { ok.disabled = inp.value.trim() !== word; };
  inp.onkeydown = e => { if(e.key==='Enter' && !ok.disabled) ok.click(); };
  wrap.querySelector('[data-x]').onclick = () => wrap.remove();
  ok.onclick = () => { wrap.remove(); run(); };
  setTimeout(()=>inp.focus(),80);
}