// Data rescue — /pages/rescue.html
// Fixes the "everything is empty after deploy" case: a NEW ORIGIN has an empty IndexedDB
// and no localStorage, so the app falls back to local mode. This tool connects to Firebase
// using the config baked into the code, pulls every document down, and pins the connection.
import { FIREBASE_CONFIG, PROJECT_LABEL, ALL_COLLECTIONS, LEGACY_COLLECTIONS, CONSOLE_URL } from '../core/firebase-config.js';
import { createAdapter } from '../adapters/firebase-adapter.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const ADAPTER_KEY = 'eduflow_adapter', CFG_KEY = 'eduflow_adapter_cfg';
const IDB_NAME = 'eduflow_db', IDB_STORE = 'docs';
const LOCAL_ONLY = new Set(['auditLog','notifyDedup','notifyReads','printLog','composerLog','followUps']);

const S = { adapter:null, connected:false, ping:null, remote:null, local:null, busy:false, prog:0, progText:'', log:[], pulled:0 };

function say(t, tone=''){ S.log.unshift({ t, tone, at:Date.now() }); if(S.log.length > 60) S.log.pop(); }
function openIdb(){
  return new Promise((res, rej) => {
    const r = indexedDB.open(IDB_NAME, 1);
    r.onupgradeneeded = () => { const d = r.result; if(!d.objectStoreNames.contains(IDB_STORE)) d.createObjectStore(IDB_STORE, { keyPath:'key' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function readLocal(){
  try {
    const db = await openIdb();
    const rows = await new Promise(res => {
      const t = db.transaction(IDB_STORE,'readonly').objectStore(IDB_STORE).getAll();
      t.onsuccess = () => res(t.result || []); t.onerror = () => res([]);
    });
    const by = {};
    for(const r of rows){ if(!r?.col) continue; by[r.col] = (by[r.col] || 0) + 1; }
    return { total: rows.length, by };
  } catch { return { total:0, by:{} }; }
}
async function writeLocal(col, id, doc){
  const db = await openIdb();
  return new Promise(res => {
    try {
      const t = db.transaction(IDB_STORE,'readwrite').objectStore(IDB_STORE).put({ key: col + '::' + id, col, id, doc });
      t.onsuccess = () => res(true); t.onerror = () => res(false);
    } catch { res(false); }
  });
}

const CSS = `
.rs{--ink:#04051a;--pane:#0e1332;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);
 --txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--magenta:#ec4899;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 max-width:960px;margin:0 auto;padding:22px 17px 70px;display:flex;flex-direction:column;gap:16px;
 font-family:'Cairo',system-ui,sans-serif;color:var(--txt)}
.rs *{box-sizing:border-box}
.rs ::-webkit-scrollbar{width:10px}
.rs ::-webkit-scrollbar-track{background:rgba(124,109,242,.07);border-radius:99px;margin:4px}
.rs ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
@keyframes rsIn{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@keyframes rsSpin{to{transform:rotate(360deg)}}
@keyframes rsFlow{0%{background-position:0 0}100%{background-position:32px 0}}
@keyframes rsBeat{0%,100%{box-shadow:0 0 0 0 rgba(52,211,153,.5)}70%{box-shadow:0 0 0 15px rgba(52,211,153,0)}}
.rs-a{animation:rsIn .48s cubic-bezier(.2,.85,.3,1) both}
.rs-top{display:flex;align-items:center;gap:14px;padding:16px 20px;border-radius:19px;
 background:linear-gradient(135deg,rgba(239,68,68,.18),rgba(245,158,11,.08));border:1px solid rgba(248,113,113,.34)}
.rs-top img{width:46px;height:46px;border-radius:14px;background:#fff;padding:6px;flex:none}
.rs-top .tx{flex:1;min-width:0}
.rs-top h1{font-size:19px;font-weight:900;margin:0 0 3px}
.rs-top p{font-size:11.5px;color:var(--txt2);margin:0;line-height:1.75}
.rs-top a{padding:9px 15px;border-radius:11px;border:1px solid var(--line2);background:rgba(9,13,36,.6);color:var(--txt2);font-size:11.5px;font-weight:800;text-decoration:none;flex:none;transition:.18s}
.rs-top a:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.rs-why{display:flex;gap:14px;padding:16px 18px;border-radius:16px;background:linear-gradient(120deg,rgba(124,109,242,.14),rgba(34,211,238,.06));border:1px solid rgba(124,109,242,.28)}
.rs-why .ic{font-size:27px;flex:none}
.rs-why .tx{flex:1;min-width:0}
.rs-why b{display:block;font-size:15px;font-weight:900;margin-bottom:6px}
.rs-why p{font-size:12.5px;line-height:1.95;color:var(--txt2);margin:0}
.rs-why p+p{margin-top:7px}
.rs-why em{font-style:normal;color:var(--iris2);font-weight:800}
.rs-why code{font-family:'Poppins',monospace;font-size:10.5px;background:rgba(148,163,184,.14);padding:2px 7px;border-radius:6px;color:var(--cyan);word-break:break-all}
.rs-hero{position:relative;overflow:hidden;border-radius:22px;padding:23px;border:1px solid transparent;box-shadow:0 22px 58px rgba(3,5,20,.55)}
.rs-hero.bad{background:linear-gradient(140deg,rgba(239,68,68,.2),rgba(9,14,34,.93) 62%);border-color:rgba(248,113,113,.42)}
.rs-hero.good{background:linear-gradient(140deg,rgba(16,185,129,.22),rgba(9,14,34,.93) 62%);border-color:rgba(52,211,153,.45)}
.rs-hero.warn{background:linear-gradient(140deg,rgba(245,158,11,.2),rgba(9,14,34,.93) 62%);border-color:rgba(251,191,36,.42)}
.rs-hr{position:relative;display:flex;align-items:center;gap:19px;flex-wrap:wrap}
.rs-orb{width:84px;height:84px;border-radius:25px;display:grid;place-items:center;font-size:37px;flex:none;border:2px solid rgba(255,255,255,.25)}
.rs-hero.bad .rs-orb{background:linear-gradient(145deg,var(--rose2),#b91c1c)}
.rs-hero.good .rs-orb{background:linear-gradient(145deg,var(--jade2),var(--jade));animation:rsBeat 2.4s infinite}
.rs-hero.warn .rs-orb{background:linear-gradient(145deg,var(--amber2),var(--amber))}
.rs-ht{flex:1;min-width:210px}
.rs-ey{font-size:11px;font-weight:800;letter-spacing:.6px;opacity:.85;text-transform:uppercase}
.rs-ht h2{font-size:clamp(19px,3.3vw,27px);font-weight:900;margin:5px 0 7px;line-height:1.25}
.rs-ht p{font-size:12.5px;line-height:1.9;color:var(--txt2);margin:0}
.rs-hs{display:flex;gap:9px;flex-wrap:wrap}
.rs-hst{background:rgba(4,7,26,.55);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:12px 15px;text-align:center;min-width:92px}
.rs-hst b{display:block;font-family:'Poppins',monospace;font-size:22px;font-weight:800;line-height:1.1}
.rs-hero.good .rs-hst b{color:var(--jade2)}
.rs-hero.bad .rs-hst b{color:var(--rose2)}
.rs-hero.warn .rs-hst b{color:var(--amber2)}
.rs-hst span{font-size:10px;color:var(--mute);font-weight:700}
.rs-card{background:linear-gradient(150deg,rgba(14,19,50,.9),rgba(9,14,34,.75));border:1px solid var(--line);border-radius:19px;padding:19px;display:flex;flex-direction:column;gap:14px;position:relative;overflow:hidden;backdrop-filter:blur(12px)}
.rs-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--iris),var(--iris2))}
.rs-card.jade::before{background:linear-gradient(180deg,var(--jade2),var(--jade))}
.rs-card.rose{border-color:rgba(248,113,113,.35);background:linear-gradient(150deg,rgba(239,68,68,.08),rgba(9,14,34,.86))}
.rs-card.rose::before{background:linear-gradient(180deg,var(--rose2),var(--rose))}
.rs-card.amber::before{background:linear-gradient(180deg,var(--amber2),var(--amber))}
.rs-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.rs-ch b{flex:1;min-width:145px;font-size:15.5px;font-weight:900}
.rs-step{width:32px;height:32px;border-radius:11px;display:grid;place-items:center;font-family:'Poppins',monospace;font-size:14px;font-weight:800;flex:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;box-shadow:0 6px 18px rgba(92,79,214,.34)}
.rs-step.done{background:linear-gradient(135deg,var(--jade2),var(--jade))}
.rs-pill{font-size:9.5px;font-weight:800;padding:4px 11px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.rs-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.rs-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.rs-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.rs-pill.mute{background:rgba(148,163,184,.14);color:var(--mute)}
.rs-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.rs-note b{color:var(--iris2)}
.rs-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.rs-note.jade b{color:var(--jade2)}
.rs-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.rs-note.amber b{color:var(--amber2)}
.rs-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}.rs-note.rose b{color:var(--rose2)}
.rs-note code{font-family:'Poppins',monospace;font-size:10.5px;background:rgba(148,163,184,.14);padding:2px 7px;border-radius:6px;color:var(--cyan);word-break:break-all}
.rs-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(116px,1fr));gap:10px}
.rs-k{background:rgba(4,7,26,.62);border:1px solid var(--line2);border-radius:15px;padding:15px 11px;text-align:center;transition:transform .2s}
.rs-k:hover{transform:translateY(-3px)}
.rs-k i{font-style:normal;font-size:20px;display:block}
.rs-k b{display:block;font-family:'Poppins',monospace;font-size:24px;font-weight:800;color:var(--iris2);margin-top:5px;line-height:1.1}
.rs-k.jade b{color:var(--jade2)}.rs-k.amber b{color:var(--amber2)}.rs-k.rose b{color:var(--rose2)}
.rs-k span{display:block;font-size:10px;color:var(--mute);font-weight:700;margin-top:4px}
.rs-line{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:10px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.rs-line:last-child{border:none}
.rs-line span{color:var(--mute);font-weight:700}
.rs-line b{font-family:'Poppins',monospace;font-weight:800;word-break:break-all}
.rs-acts{display:flex;gap:9px;flex-wrap:wrap}
.rs-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:150px;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:14px 20px;border-radius:14px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:13px;font-weight:900;cursor:pointer;text-decoration:none!important;transition:transform .2s cubic-bezier(.2,.85,.3,1),box-shadow .2s;box-shadow:0 9px 26px rgba(92,79,214,.36)}
.rs-btn .sh{position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.28),transparent 70%);transform:translateX(-130%);transition:transform .65s cubic-bezier(.2,.85,.3,1);pointer-events:none}
.rs-btn:hover .sh{transform:translateX(130%)}
.rs-btn:hover{transform:translateY(-3px);box-shadow:0 17px 40px rgba(92,79,214,.52)}
.rs-btn:active{transform:translateY(0) scale(.985)}
.rs-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 9px 26px rgba(5,150,105,.36)}
.rs-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706)}
.rs-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.rs-btn.gh{background:rgba(9,13,36,.75);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.rs-btn.gh:hover{border-color:rgba(167,139,250,.5);color:var(--iris2);background:rgba(124,109,242,.1)}
.rs-btn.sm{padding:9px 14px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.rs-btn:disabled{opacity:.42;pointer-events:none;filter:grayscale(.5)}
.rs-bar{height:12px;border-radius:99px;background:rgba(150,164,190,.16);overflow:hidden}
.rs-bar i{display:block;height:100%;border-radius:99px;background:repeating-linear-gradient(90deg,var(--jade2) 0 13px,rgba(52,211,153,.35) 13px 32px);background-size:32px 100%;animation:rsFlow .9s linear infinite;transition:width .3s}
.rs-spin{width:16px;height:16px;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:rsSpin .7s linear infinite;flex:none}
.rs-cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,180px),1fr));gap:8px;max-height:300px;overflow-y:auto;padding-inline-end:4px}
.rs-col{display:flex;align-items:center;gap:8px;padding:9px 11px;border:1px solid var(--line2);border-radius:10px;background:rgba(4,7,26,.5);font-size:11px}
.rs-col .n{flex:1;min-width:0;font-family:'Poppins',monospace;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rs-col .c{font-family:'Poppins',monospace;font-weight:800}
.rs-log{max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding-inline-end:4px}
.rs-lr{display:flex;gap:9px;padding:8px 11px;border-radius:9px;background:rgba(4,7,26,.5);border:1px solid var(--line2);font-size:11px;line-height:1.65}
.rs-lr.ok{border-inline-start:3px solid var(--jade2)}
.rs-lr.bad{border-inline-start:3px solid var(--rose2)}
.rs-lr.warn{border-inline-start:3px solid var(--amber2)}
.rs-lr .t{font-family:'Poppins',monospace;font-size:9.5px;color:var(--mute);flex:none}
.rs-empty{text-align:center;padding:28px;color:var(--mute);font-size:13px}
.rs-in{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line2);background:rgba(4,7,26,.6);color:var(--txt);font-family:inherit;font-size:14px;font-weight:700}
.rs-in:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
@media (max-width:600px){.rs{padding:15px 12px 56px}.rs-kpis{grid-template-columns:repeat(2,1fr)}.rs-hero{padding:18px}
 .rs-orb{width:64px;height:64px;font-size:28px}.rs-hs{width:100%}.rs-hst{flex:1;min-width:0;padding:10px 8px}.rs-btn{flex:1 1 100%}.rs-btn.sm{flex:0 0 auto}}
`;
function css(){ if(document.getElementById('rsCss')) return; const s=document.createElement('style'); s.id='rsCss'; s.textContent=CSS; document.head.appendChild(s); }
const root = () => document.getElementById('rsRoot');
window._pageReady = true;

boot();
async function boot(){
  css();
  S.local = await readLocal();
  paint();
}
function paint(){
  const origin = location.origin;
  const forced = String(localStorage.getItem(ADAPTER_KEY) || '(فاضي)');
  const remoteTotal = S.remote ? Object.values(S.remote).reduce((a,b)=>a+b,0) : null;
  const localTotal = S.local?.total || 0;
  const healthy = S.connected && localTotal > 0 && remoteTotal !== null && localTotal >= remoteTotal * 0.9;
  const tone = healthy ? 'good' : S.connected ? 'warn' : 'bad';
  const title = healthy ? 'البيانات موجودة والاتصال شغال ✅'
    : S.connected && remoteTotal ? 'متصل — بس بياناتك المحلية فاضية'
    : S.connected ? 'متصل — السيرفر فاضي كمان'
    : 'لسه مش متصل بالسيرفر';
  const desc = healthy ? 'كل حاجة تمام. تقدر تفتح لوحة الأدمن وتشتغل عادي.'
    : S.connected && remoteTotal ? 'السيرفر فيه '+fmt(remoteTotal)+' مستند بس جهازك فيه '+fmt(localTotal)+'. اضغط «اسحب كل البيانات» عشان تنزلهم هنا.'
    : S.connected ? 'السيرفر مفيهوش بيانات. لو بياناتك على جهاز تاني، ارفعها منه الأول بصفحة النقل.'
    : 'اضغط «اتصل بالسيرفر» — الإعدادات محفوظة في الكود فمش محتاج تكتب حاجة.';

  root().innerHTML = `<div class="rs">
    <div class="rs-top rs-a">
      <img src="../icon.svg" alt="">
      <div class="tx"><h1>🚑 إنقاذ البيانات</h1><p>المنصة منشورة بس البيانات مش ظاهرة؟ دي الصفحة تصلحها</p></div>
      <a href="admin.html">↩ الأدمن</a>
    </div>

    <div class="rs-why rs-a">
      <span class="ic">💡</span>
      <div class="tx"><b>ليه حصلت المشكلة؟</b>
        <p>البيانات المحلية بتتخزن في <em>IndexedDB</em> وهي <em>مرتبطة بالدومين</em>. لما كنت على <code>127.0.0.1:5503</code> كانت البيانات هناك. لما نشرت على <code>${esc(origin)}</code> المتصفح فتح قاعدة <em>فاضية تماماً</em> للدومين الجديد.</p>
        <p>وكمان مفتاح الاتصال في <em>localStorage</em> مرتبط بالدومين — فالدومين الجديد مالوش مفتاح ورجع للوضع المحلي. <strong>الحل: نتصل بالسيرفر ونسحب البيانات هنا.</strong></p>
      </div>
    </div>

    <div class="rs-hero ${tone} rs-a">
      <div class="rs-hr">
        <div class="rs-orb">${healthy?'✅':S.connected?'⚠️':'⛔'}</div>
        <div class="rs-ht">
          <div class="rs-ey">${healthy?'سليم':S.connected?'محتاج سحب':'مقطع'}</div>
          <h2>${title}</h2><p>${desc}</p>
        </div>
        <div class="rs-hs">
          <div class="rs-hst"><b>${fmt(localTotal)}</b><span>على جهازك</span></div>
          <div class="rs-hst"><b>${remoteTotal===null?'—':fmt(remoteTotal)}</b><span>السيرفر</span></div>
          <div class="rs-hst"><b>${S.connected?'🟢':'⚪'}</b><span>${S.connected?(S.ping?.ms||0)+'ms':'مقطوع'}</span></div>
        </div>
      </div>
    </div>

    ${S.busy?`<div class="rs-card amber rs-a"><div class="rs-ch"><span class="rs-spin"></span><b>${esc(S.progText||'جاري التنفيذ…')}</b><span class="rs-pill amber">${S.prog}%</span></div>
      <div class="rs-bar"><i style="width:${S.prog}%"></i></div></div>`:''}

    <div class="rs-card ${S.connected?'jade':''} rs-a">
      <div class="rs-ch"><span class="rs-step ${S.connected?'done':''}">${S.connected?'✓':'1'}</span><b>اتصل بالسيرفر</b>
        <span class="rs-pill ${S.connected?'jade':'mute'}">${S.connected?'متصل':'مش متصل'}</span></div>
      <div class="rs-line"><span>المشروع</span><b>${esc(PROJECT_LABEL)}</b></div>
      <div class="rs-line"><span>الدومين الحالي</span><b>${esc(origin)}</b></div>
      <div class="rs-line"><span>مفتاح الوضع المحفوظ</span><b>${esc(forced)}</b></div>
      ${S.ping&&!S.ping.ok?`<div class="rs-note rose">⛔ ${esc(S.ping.error||'فشل')}</div>`:''}
      <div class="rs-acts">
        <button class="rs-btn jade" data-connect ${S.busy?'disabled':''}><span class="sh"></span>${S.connected?'🔄 إعادة الاتصال':'☁️ اتصل بالسيرفر'}</button>
        <button class="rs-btn gh" data-count ${S.connected&&!S.busy?'':'disabled'}>🔢 عدّ اللي على السيرفر</button>
        <a class="rs-btn gh" href="${CONSOLE_URL}" target="_blank" rel="noopener">🔗 Console</a>
      </div>
      <div class="rs-note amber">⚠️ لو الاتصال فشل بـ <code>permission</code> يبقى القواعد مقفولة. افتح Console → Firestore → Rules وخليها مفتوحة مؤقتاً للتجربة.</div>
    </div>

    <div class="rs-card jade rs-a">
      <div class="rs-ch"><span class="rs-step ${S.pulled?'done':''}">${S.pulled?'✓':'2'}</span><b>اسحب البيانات على الجهاز ده</b>
        <span class="rs-pill ${remoteTotal?'jade':'mute'}">${remoteTotal===null?'اضغط عدّ الأول':fmt(remoteTotal)+' مستند'}</span></div>
      <div class="rs-note jade">بينزّل <b>كل</b> المستندات من Firestore ويكتبها في IndexedDB بتاعة الدومين الحالي. بعد السحب كل الحسابات والطلاب والمجموعات هتظهر فوراً.</div>
      <div class="rs-acts">
        <button class="rs-btn jade" data-pull ${S.connected&&remoteTotal&&!S.busy?'':'disabled'}><span class="sh"></span>📥 اسحب كل البيانات</button>
        <button class="rs-btn gh" data-reload-local>🔄 إعادة قراءة المحلي</button>
      </div>
    </div>

    <div class="rs-card rs-a">
      <div class="rs-ch"><span class="rs-step ${S.pinned?'done':''}">${S.pinned?'✓':'3'}</span><b>ثبّت الاتصال للدومين ده</b>
        <span class="rs-pill ${S.pinned?'jade':'amber'}">${S.pinned?'مثبّت':'لسه'}</span></div>
      <div class="rs-note">بيكتب مفتاح الاتصال في localStorage بتاع <b>${esc(origin)}</b> عشان كل صفحة تفتحها تتصل بالسيرفر تلقائياً. من غير الخطوة دي هترجع محلي تاني.</div>
      <div class="rs-acts">
        <button class="rs-btn" data-pin><span class="sh"></span>📌 ثبّت الاتصال</button>
        <a class="rs-btn jade" href="admin.html">🛡️ افتح لوحة الأدمن</a>
        <a class="rs-btn gh" href="login.html">🔑 صفحة الدخول</a>
      </div>
    </div>

    ${S.remote?`<div class="rs-card rs-a"><div class="rs-ch"><b>📊 مقارنة كولكشن بكولكشن</b>
      <span class="rs-pill jade">${Object.entries(S.remote).filter(([c,n])=>n>0&&(S.local?.by?.[c]||0)>=n).length} مطابق</span>
      <span class="rs-pill amber">${Object.entries(S.remote).filter(([c,n])=>n>(S.local?.by?.[c]||0)).length} ناقص</span></div>
      <div class="rs-cols">${Object.entries(S.remote).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]).map(([c,n])=>{
        const l = S.local?.by?.[c] || 0;
        const ok = l >= n;
        return `<div class="rs-col"><span class="n" title="${esc(c)}">${esc(c)}</span><span class="c" style="color:${ok?'var(--jade2)':'var(--amber2)'}">${fmt(l)} / ${fmt(n)}</span></div>`;
      }).join('')}</div>
      <div class="rs-note">الأرقام بصيغة <b>محلي / سيرفر</b>. الأخضر مطابق · البرتقالي ناقص ويحتاج سحب.</div></div>`:''}

    ${S.log.length?`<div class="rs-card rs-a"><div class="rs-ch"><b>🧾 سجل العمليات</b><button class="rs-btn gh sm" data-clear>مسح</button></div>
      <div class="rs-log">${S.log.map(l=>`<div class="rs-lr ${l.tone}"><span class="t">${new Date(l.at).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</span><span style="flex:1">${esc(l.t)}</span></div>`).join('')}</div></div>`:''}
  </div>`;
  bind();
}
function bind(){
  const q = s => root().querySelector(s);
  q('[data-clear]')?.addEventListener('click', () => { S.log = []; paint(); });
  q('[data-reload-local]')?.addEventListener('click', async () => { S.local = await readLocal(); say('المحلي: '+fmt(S.local.total)+' مستند','ok'); paint(); });

  q('[data-connect]')?.addEventListener('click', async () => {
    S.busy = true; S.progText = 'بيتصل بـ'+PROJECT_LABEL+'…'; S.prog = 30; paint();
    try {
      S.adapter = await createAdapter(FIREBASE_CONFIG);
      S.ping = await S.adapter.ping();
      S.connected = true;
      say('اتصل بـ'+PROJECT_LABEL+' ✅ ('+S.ping.ms+'ms)','ok');
      S.progText = 'بيعُدّ اللي على السيرفر…'; S.prog = 60; paint();
      const cols = [...new Set([...ALL_COLLECTIONS, ...LEGACY_COLLECTIONS])];
      S.remote = await S.adapter.counts(cols);
      const t = Object.values(S.remote).reduce((a,b)=>a+b,0);
      say('السيرفر فيه '+fmt(t)+' مستند في '+Object.values(S.remote).filter(n=>n>0).length+' كولكشن', t?'ok':'warn');
    } catch(e){
      S.connected = false; S.ping = { ok:false, error:e.message };
      say('فشل الاتصال: '+e.message,'bad');
    }
    S.busy = false; S.prog = 100; paint();
  });

  q('[data-count]')?.addEventListener('click', async () => {
    if(!S.adapter) return;
    S.busy = true; S.progText = 'بيعُدّ…'; S.prog = 20; paint();
    try {
      const cols = [...new Set([...ALL_COLLECTIONS, ...LEGACY_COLLECTIONS])];
      S.remote = await S.adapter.counts(cols);
      say('السيرفر: '+fmt(Object.values(S.remote).reduce((a,b)=>a+b,0))+' مستند','ok');
    } catch(e){ say('فشل: '+e.message,'bad'); }
    S.busy = false; paint();
  });

  q('[data-pull]')?.addEventListener('click', () => ask('📥 سحب كل البيانات',
    'هيتم تنزيل <b>'+fmt(Object.values(S.remote||{}).reduce((a,b)=>a+b,0))+'</b> مستند من السيرفر وكتابتهم على الجهاز ده.<br><br>البيانات المحلية الحالية هتتكتب فوقها لو نفس الـid.',
    'اسحب', async () => {
      S.busy = true; S.prog = 0; paint();
      try {
        const cols = Object.entries(S.remote || {}).filter(([,n]) => n > 0).map(([c]) => c);
        let done = 0, written = 0;
        for(const c of cols){
          S.progText = 'بينزّل '+c+'…'; paint();
          const rows = await S.adapter.list(c);
          for(const d of rows){
            const id = d.id;
            if(!id) continue;
            await writeLocal(c, id, d);
            written++;
          }
          done++;
          S.prog = Math.round(done * 100 / cols.length); paint();
        }
        S.pulled = written;
        S.local = await readLocal();
        say('اتسحب '+fmt(written)+' مستند على الجهاز ده ✅','ok');
        // pin automatically so the next page connects
        try {
          localStorage.setItem(ADAPTER_KEY, 'firebase');
          localStorage.setItem(CFG_KEY, JSON.stringify({ kind:'firebase', ...FIREBASE_CONFIG }));
          S.pinned = true;
          say('اتثبّت الاتصال للدومين ده 📌','ok');
        } catch {}
      } catch(e){ say('فشل السحب: '+e.message,'bad'); }
      S.busy = false; S.prog = 100; paint();
    }));

  q('[data-pin]')?.addEventListener('click', () => {
    try {
      localStorage.setItem(ADAPTER_KEY, 'firebase');
      localStorage.setItem(CFG_KEY, JSON.stringify({ kind:'firebase', ...FIREBASE_CONFIG }));
      S.pinned = true;
      say('اتثبّت الاتصال — أي صفحة هتفتحها هتتصل بالسيرفر ✅','ok');
    } catch(e){ say('فشل التثبيت: '+e.message,'bad'); }
    paint();
  });
}
function ask(title, html, word, run){
  const w = document.createElement('div');
  w.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(4,7,20,.85);backdrop-filter:blur(9px);display:grid;place-items:center;padding:18px';
  w.innerHTML = `<div class="rs" style="max-width:520px;width:100%;padding:0"><div class="rs-card jade rs-a">
    <div class="rs-ch"><b>${title}</b></div><div class="rs-note jade">${html}</div>
    <div><label style="font-size:11.5px;font-weight:800;color:var(--mute);display:block;margin-bottom:6px">اكتب «${word}» للتأكيد</label>
      <input class="rs-in" id="rsAsk" placeholder="${word}" autocomplete="off"></div>
    <div class="rs-acts"><button class="rs-btn gh" data-x>إلغاء</button><button class="rs-btn jade" data-ok disabled>${word}</button></div>
  </div></div>`;
  document.body.appendChild(w);
  const i = w.querySelector('#rsAsk'), ok = w.querySelector('[data-ok]');
  i.oninput = () => { ok.disabled = i.value.trim() !== word; };
  i.onkeydown = e => { if(e.key === 'Enter' && !ok.disabled) ok.click(); };
  w.querySelector('[data-x]').onclick = () => w.remove();
  ok.onclick = () => { w.remove(); run(); };
  setTimeout(() => i.focus(), 80);
}