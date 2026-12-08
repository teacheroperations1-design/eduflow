// Migration desk — /pages/online.html · connect → wipe old → push local. Parallel + progress.
import { repo } from '../core/repo.js';
import { initCore, initDatabase } from '../core/init.js';
import * as cloud from '../core/cloud.js';
import { FIREBASE_CONFIG, PROJECT_LABEL, ALL_COLLECTIONS, LEGACY_COLLECTIONS, CONSOLE_URL, RULES_URL, RULES_OPEN, RULES_SAFE } from '../core/firebase-config.js';
import { createAdapter } from '../adapters/firebase-adapter.js';

const ICON = new URL('../../icon.svg', import.meta.url).href;
const PAGE = n => new URL('../../pages/' + n, import.meta.url).href;
const ROOT_PAGE = n => new URL('../../' + n, import.meta.url).href;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Number(n||0).toLocaleString('en-US');
const S = { snap:null, busy:false, prog:0, progText:'', log:[], step:1, wiped:false, pushed:false };
const say = (t,tone='') => { S.log.unshift({t,tone,at:Date.now()}); if(S.log.length>60) S.log.pop(); paint(); };

const CSS = `
.mg{--ink:#04051a;--pane:#0e1332;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);
 --txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--magenta:#ec4899;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 max-width:960px;margin:0 auto;padding:22px 17px 72px;display:flex;flex-direction:column;gap:16px;font-family:'Cairo',system-ui,sans-serif;color:var(--txt)}
.mg *{box-sizing:border-box}
.mg ::-webkit-scrollbar{width:10px}
.mg ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.mg ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
@keyframes mgIn{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@keyframes mgSpin{to{transform:rotate(360deg)}}
@keyframes mgFlow{0%{background-position:0 0}100%{background-position:34px 0}}
.mg-a{animation:mgIn .48s cubic-bezier(.2,.85,.3,1) both}
.mg-top{display:flex;align-items:center;gap:14px;padding:16px 20px;border-radius:19px;background:linear-gradient(135deg,rgba(124,109,242,.22),rgba(34,211,238,.08));border:1px solid rgba(167,139,250,.34);flex-wrap:wrap}
.mg-top img{width:46px;height:46px;border-radius:14px;background:#fff;padding:6px;flex:none}
.mg-top .tx{flex:1;min-width:180px}
.mg-top h1{font-size:19px;font-weight:900;margin:0 0 3px}
.mg-top p{font-size:11.5px;color:var(--txt2);margin:0;line-height:1.75}
.mg-top a{padding:9px 15px;border-radius:11px;border:1px solid var(--line2);background:rgba(9,13,36,.6);color:var(--txt2);font-size:11.5px;font-weight:800;text-decoration:none;transition:.18s}
.mg-top a:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.mg-steps{display:flex;gap:8px;flex-wrap:wrap}
.mg-st{flex:1;min-width:150px;display:flex;align-items:center;gap:10px;padding:13px 15px;border-radius:14px;background:rgba(9,13,36,.6);border:1px solid var(--line2)}
.mg-st.on{border-color:rgba(124,109,242,.55);background:rgba(124,109,242,.1)}
.mg-st.done{border-color:rgba(52,211,153,.5);background:rgba(16,185,129,.08)}
.mg-st .n{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-family:'Poppins',monospace;font-size:13px;font-weight:800;flex:none;background:rgba(150,164,190,.16);color:var(--mute)}
.mg-st.on .n{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff}
.mg-st.done .n{background:linear-gradient(135deg,var(--jade2),var(--jade));color:#fff}
.mg-st b{display:block;font-size:12.5px;font-weight:800}
.mg-st small{display:block;font-size:10px;color:var(--mute);margin-top:2px}
.mg-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px}
.mg-k{background:rgba(4,7,26,.6);border:1px solid var(--line2);border-radius:15px;padding:15px 11px;text-align:center}
.mg-k i{font-style:normal;font-size:20px;display:block}
.mg-k b{display:block;font-family:'Poppins',monospace;font-size:24px;font-weight:800;color:var(--iris2);margin-top:5px}
.mg-k.jade b{color:var(--jade2)}.mg-k.amber b{color:var(--amber2)}
.mg-k span{display:block;font-size:10px;color:var(--mute);font-weight:700;margin-top:4px}
.mg-card{background:linear-gradient(150deg,rgba(14,19,50,.9),rgba(9,13,36,.76));border:1px solid var(--line);border-radius:19px;padding:19px;display:flex;flex-direction:column;gap:14px;position:relative;overflow:hidden}
.mg-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--iris),var(--iris2))}
.mg-card.jade::before{background:linear-gradient(180deg,var(--jade2),var(--jade))}
.mg-card.rose{border-color:rgba(248,113,113,.35);background:linear-gradient(150deg,rgba(239,68,68,.08),rgba(9,13,36,.86))}
.mg-card.rose::before{background:linear-gradient(180deg,var(--rose2),var(--rose))}
.mg-card.amber::before{background:linear-gradient(180deg,var(--amber2),var(--amber))}
.mg-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.mg-ch b{flex:1;min-width:145px;font-size:15.5px;font-weight:900}
.mg-pill{font-size:9.5px;font-weight:800;padding:4px 11px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.mg-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.mg-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.mg-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.mg-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.mg-note b{color:var(--iris2)}
.mg-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.mg-note.jade b{color:var(--jade2)}
.mg-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.mg-note.amber b{color:var(--amber2)}
.mg-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}.mg-note.rose b{color:var(--rose2)}
.mg-line{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:10px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.mg-line:last-child{border:none}
.mg-line span{color:var(--mute);font-weight:700}
.mg-line b{font-family:'Poppins',monospace;font-weight:800}
.mg-acts{display:flex;gap:9px;flex-wrap:wrap}
.mg-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:150px;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:14px 20px;border-radius:14px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:13px;font-weight:900;cursor:pointer;text-decoration:none!important;transition:transform .2s,box-shadow .2s;box-shadow:0 9px 26px rgba(92,79,214,.36)}
.mg-btn .sh{position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.28),transparent 70%);transform:translateX(-130%);transition:transform .65s;pointer-events:none}
.mg-btn:hover .sh{transform:translateX(130%)}
.mg-btn:hover{transform:translateY(-3px);box-shadow:0 17px 40px rgba(92,79,214,.52)}
.mg-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669)}
.mg-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706)}
.mg-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.mg-btn.gh{background:rgba(9,13,36,.75);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.mg-btn.sm{padding:9px 14px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.mg-btn:disabled{opacity:.42;pointer-events:none}
.mg-bar{height:12px;border-radius:99px;background:rgba(150,164,190,.16);overflow:hidden}
.mg-bar i{display:block;height:100%;border-radius:99px;background:repeating-linear-gradient(90deg,var(--jade2) 0 13px,rgba(52,211,153,.35) 13px 32px);background-size:32px 100%;animation:mgFlow .9s linear infinite;transition:width .3s}
.mg-spin{width:16px;height:16px;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:mgSpin .7s linear infinite;flex:none}
.mg-cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,175px),1fr));gap:8px;max-height:290px;overflow-y:auto;padding-inline-end:4px}
.mg-col{display:flex;align-items:center;gap:8px;padding:9px 11px;border:1px solid var(--line2);border-radius:10px;background:rgba(4,7,26,.5);font-size:11px}
.mg-col .n{flex:1;min-width:0;font-family:'Poppins',monospace;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mg-col .c{font-family:'Poppins',monospace;font-weight:800}
.mg-log{max-height:230px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding-inline-end:4px}
.mg-lr{display:flex;gap:9px;padding:8px 11px;border-radius:9px;background:rgba(4,7,26,.5);border:1px solid var(--line2);font-size:11px;line-height:1.65}
.mg-lr.ok{border-inline-start:3px solid var(--jade2)}
.mg-lr.bad{border-inline-start:3px solid var(--rose2)}
.mg-lr.warn{border-inline-start:3px solid var(--amber2)}
.mg-lr .t{font-family:'Poppins',monospace;font-size:9.5px;color:var(--mute);flex:none}
.mg-code{width:100%;min-height:140px;font-family:'Poppins',monospace;font-size:10.5px;line-height:1.7;direction:ltr;text-align:left;background:rgba(4,7,26,.72);border:1px solid var(--line2);border-radius:13px;padding:13px;color:var(--txt2);resize:vertical}
.mg-in{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line2);background:rgba(4,7,26,.6);color:var(--txt);font-family:inherit;font-size:14px;font-weight:700}
.mg-in:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
@media (max-width:600px){.mg{padding:15px 12px 56px}.mg-kpis{grid-template-columns:repeat(2,1fr)}.mg-btn{flex:1 1 100%}.mg-btn.sm{flex:0 0 auto}.mg-st{min-width:100%}}
`;
function css(){ if(document.getElementById('mgCss')) return; const s=document.createElement('style'); s.id='mgCss'; s.textContent=CSS; document.head.appendChild(s); }
const root = () => document.getElementById('mgRoot');
window._pageReady = true;

boot();
async function boot(){
  css(); paint();
  try{ initCore(); await initDatabase(); }catch(e){ say('init: '+(e?.message||e),'warn'); }
  cloud.watch(s=>{ S.snap=s; if(!S.busy) paint(); });
  S.busy=true; S.progText='بيتصل…'; S.prog=10; paint();
  try{
    await cloud.connect(true);
    say('اتصل بـ'+PROJECT_LABEL+' ✅','ok');
    await cloud.countRemote({ onProgress:p=>{ S.progText='بيعُدّ '+p.col+'…'; S.prog=10+Math.round(p.done/p.total*80); if(p.done%8===0) paint(); } });
    S.step=2; say('السحابة: '+fmt(cloud.snapshot().remoteTotal)+' مستند','ok');
  }catch(e){ say('فشل: '+(e?.message||e),'bad'); }
  S.busy=false; S.prog=100; paint();
}
function paint(){
  const s = S.snap || cloud.snapshot();
  const localCols = Object.entries(s.local?.by || cloud.localCounts().by || {}).filter(([,n])=>n>0);
  root().innerHTML = `<div class="mg">
    <div class="mg-top mg-a">
      <img src="${ICON}" alt="">
      <div class="tx"><h1>🌐 نقل المنصة أونلاين</h1><p>اتصل → امسح القديم → ارفع بياناتك الجديدة</p></div>
      <a href="${PAGE('cloud.html')}">☁️ السحابة</a>
      <a href="${PAGE('admin.html')}">↩ الأدمن</a>
    </div>
    <div class="mg-steps">
      <div class="mg-st ${s.connected?'done':'on'}"><span class="n">${s.connected?'✓':'1'}</span><div><b>اتصل</b><small>${s.connected?PROJECT_LABEL:'مش متصل'}</small></div></div>
      <div class="mg-st ${S.wiped?'done':S.step===2?'on':''}"><span class="n">${S.wiped?'✓':'2'}</span><div><b>امسح القديم</b><small>${S.wiped?'اتمسح':'لسه'}</small></div></div>
      <div class="mg-st ${S.pushed?'done':S.step===3?'on':''}"><span class="n">${S.pushed?'✓':'3'}</span><div><b>ارفع الجديد</b><small>${S.pushed?'اترفع':'لسه'}</small></div></div>
    </div>
    <div class="mg-kpis">
      <div class="mg-k jade"><i>💻</i><b>${fmt(s.localTotal)}</b><span>على جهازك</span></div>
      <div class="mg-k"><i>📚</i><b>${fmt(localCols.length)}</b><span>كولكشن</span></div>
      <div class="mg-k amber"><i>☁️</i><b>${s.remoteTotal===null?'—':fmt(s.remoteTotal)}</b><span>السحابة</span></div>
      <div class="mg-k ${s.connected?'jade':''}"><i>${s.connected?'🟢':'⚪'}</i><b>${s.connected?'متصل':'مقطوع'}</b><span>${s.ping?.ms?s.ping.ms+'ms':'الحالة'}</span></div>
    </div>
    ${S.busy?`<div class="mg-card amber mg-a"><div class="mg-ch"><span class="mg-spin"></span><b>${esc(S.progText)}</b><span class="mg-pill amber">${S.prog}%</span></div><div class="mg-bar"><i style="width:${S.prog}%"></i></div></div>`:''}
    <div class="mg-card ${s.connected?'jade':''} mg-a">
      <div class="mg-ch"><b>1️⃣ الاتصال</b><span class="mg-pill ${s.connected?'jade':''}">${s.connected?'متصل ✅':'مش متصل'}</span></div>
      <div class="mg-line"><span>projectId</span><b>${esc(FIREBASE_CONFIG.projectId)}</b></div>
      <div class="mg-line"><span>الدومين</span><b>${esc(location.origin)}</b></div>
      <div class="mg-acts">
        <button class="mg-btn jade" data-connect ${S.busy?'disabled':''}><span class="sh"></span>${s.connected?'🔄 إعادة':'☁️ اتصل'}</button>
        <button class="mg-btn gh" data-count ${s.connected&&!S.busy?'':'disabled'}>🔢 عدّ</button>
        <button class="mg-btn gh" data-rules>🔒 القواعد</button>
        <a class="mg-btn gh" href="${CONSOLE_URL}" target="_blank" rel="noopener">🔗 Console</a>
      </div>
      <div class="mg-note amber">⚠️ القواعد لازم تكون مفتوحة مؤقتاً للمسح والرفع. بعدها رجّعها للآمنة.</div>
    </div>
    <div class="mg-card rose mg-a">
      <div class="mg-ch"><b>2️⃣ مسح كل القديم</b><span class="mg-pill rose">${s.remoteTotal?fmt(s.remoteTotal)+' مستند':'اضغط عدّ'}</span></div>
      <div class="mg-note rose"><b>⛔ بيمسح كل حاجة على ${esc(PROJECT_LABEL)}</b> — بيانات المنصة القديمة وكل الكولكشنز. بياناتك المحلية مش بتتلمس.</div>
      <div class="mg-acts"><button class="mg-btn rose" data-wipe ${s.connected&&!S.busy?'':'disabled'}><span class="sh"></span>🗑️ امسح كل القديم</button></div>
      <div class="mg-note">بيمسح ${ALL_COLLECTIONS.length} كولكشن معروف + ${LEGACY_COLLECTIONS.length} من المنصة القديمة.</div>
    </div>
    <div class="mg-card jade mg-a">
      <div class="mg-ch"><b>3️⃣ ارفع بياناتك</b><span class="mg-pill jade">${fmt(s.localTotal)} جاهز</span></div>
      <div class="mg-note jade">✅ بيستخدم دفعات متوازية — أسرع بكتير من كتابة لكل مستند. سجل التدقيق وأمثاله مش بيتزامنوا.</div>
      <div class="mg-acts">
        <button class="mg-btn jade" data-push ${s.connected&&!S.busy&&s.localTotal?'':'disabled'}><span class="sh"></span>📤 ارفع الجديد</button>
        <button class="mg-btn gh" data-pull ${s.connected&&!S.busy&&s.remoteTotal?'':'disabled'}>📥 اسحب بدل الرفع</button>
      </div>
    </div>
    ${localCols.length?`<div class="mg-card mg-a"><div class="mg-ch"><b>💻 بياناتك المحلية</b><span class="mg-pill jade">${localCols.length}</span></div>
      <div class="mg-cols">${localCols.sort((a,b)=>b[1]-a[1]).map(([c,n])=>{
        const r=s.remote?.[c]; const ok=r!==undefined&&r>=n;
        return `<div class="mg-col"><span class="n">${esc(c)}</span><span class="c" style="color:${r===undefined?'var(--jade2)':ok?'var(--jade2)':'var(--amber2)'}">${fmt(n)}${r!==undefined?' / '+fmt(r):''}</span></div>`;
      }).join('')}</div></div>`:''}
    ${S.log.length?`<div class="mg-card mg-a"><div class="mg-ch"><b>🧾 السجل</b><button class="mg-btn gh sm" data-clear>مسح</button></div>
      <div class="mg-log">${S.log.map(l=>`<div class="mg-lr ${l.tone}"><span class="t">${new Date(l.at).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</span><span style="flex:1">${esc(l.t)}</span></div>`).join('')}</div></div>`:''}
  </div>`;
  bind();
}
function bind(){
  const q=s=>root().querySelector(s);
  q('[data-clear]')?.addEventListener('click',()=>{ S.log=[]; paint(); });
  q('[data-connect]')?.addEventListener('click',async()=>{
    S.busy=true; S.progText='بيتصل…'; S.prog=20; paint();
    try{ await cloud.connect(true); await cloud.countRemote(); S.step=2; say('اتصل ✅','ok'); }catch(e){ say('فشل: '+(e?.message||e),'bad'); }
    S.busy=false; paint();
  });
  q('[data-count]')?.addEventListener('click',async()=>{
    S.busy=true; S.prog=0; paint();
    try{ await cloud.countRemote({ onProgress:p=>{ S.progText='بيعُدّ '+p.col; S.prog=Math.round(p.done/p.total*100); if(p.done%8===0) paint(); } }); say('اتعدّ ✅','ok'); }catch(e){ say('فشل: '+(e?.message||e),'bad'); }
    S.busy=false; paint();
  });
  q('[data-wipe]')?.addEventListener('click',()=>ask('🗑️ مسح كل القديم',`هيتمسح <b>${fmt(cloud.snapshot().remoteTotal||0)}</b> مستند من السيرفر. بياناتك المحلية آمنة.`,'امسح',async()=>{
    S.busy=true; S.prog=0; paint();
    try{
      const a=await createAdapter(FIREBASE_CONFIG);
      const cols=[...new Set([...ALL_COLLECTIONS,...LEGACY_COLLECTIONS])];
      let done=0,removed=0;
      const detail=await a.wipeCollections(cols,(c,n)=>{ S.progText='بيمسح '+c+' ('+fmt(n)+')'; });
      for(const c of cols){ removed+=detail[c]||0; done++; S.prog=Math.round(done*100/cols.length); if(done%8===0) paint(); }
      await cloud.countRemote(); S.wiped=true; S.step=3;
      say('اتمسح '+fmt(removed)+' مستند 🗑️','ok');
    }catch(e){ say('فشل: '+(e?.message||e),'bad'); }
    S.busy=false; S.prog=100; paint();
  }));
  q('[data-push]')?.addEventListener('click',()=>ask('📤 رفع الجديد',`هيترفع <b>${fmt(cloud.snapshot().localTotal)}</b> مستند. اللي بنفس الـid هيتكتب فوقه.`,'ارفع',async()=>{
    S.busy=true; S.prog=0; paint();
    try{ const n=await cloud.push({ onProgress:p=>{ if(p.phase==='push'){ S.progText='بيرفع '+p.col; S.prog=Math.round(p.done/p.total*100); paint(); } } });
      S.pushed=true; S.step=4; say('اترفع '+fmt(n)+' مستند ✅','ok');
    }catch(e){ say('فشل: '+(e?.message||e),'bad'); }
    S.busy=false; S.prog=100; paint();
  }));
  q('[data-pull]')?.addEventListener('click',()=>ask('📥 سحب من السحابة','هيتم تنزيل كل البيانات على الجهاز ده.','اسحب',async()=>{
    S.busy=true; S.prog=0; paint();
    try{ const n=await cloud.pull({ onProgress:p=>{ if(p.phase==='pull'){ S.progText='بينزّل '+p.col; S.prog=Math.round(p.done/p.total*100); paint(); } } });
      say('اتسحب '+fmt(n)+' مستند ✅','ok');
    }catch(e){ say('فشل: '+(e?.message||e),'bad'); }
    S.busy=false; S.prog=100; paint();
  }));
  q('[data-rules]')?.addEventListener('click',()=>{
    const m=document.createElement('div');
    m.style.cssText='position:fixed;inset:0;z-index:9000;background:rgba(3,5,18,.86);backdrop-filter:blur(10px);display:grid;place-items:center;padding:18px';
    m.innerHTML=`<div class="mg" style="max-width:540px;width:100%;padding:0"><div class="mg-card amber mg-a">
      <div class="mg-ch"><b>🔒 القواعد</b></div>
      <div class="mg-note amber">الصق المفتوحة مؤقتاً للنقل، بعدها رجّع الآمنة.</div>
      <textarea class="mg-code" readonly>${esc(RULES_OPEN)}</textarea>
      <div class="mg-acts"><button class="mg-btn amber sm" data-cp="o">📋 المفتوحة</button><button class="mg-btn jade sm" data-cp="s">📋 الآمنة</button>
        <a class="mg-btn gh sm" href="${RULES_URL}" target="_blank" rel="noopener">🔗 Console</a><button class="mg-btn gh sm" data-x>إغلاق</button></div>
      <textarea class="mg-code" readonly style="min-height:190px">${esc(RULES_SAFE)}</textarea></div></div>`;
    document.body.appendChild(m);
    m.querySelector('[data-x]').onclick=()=>m.remove();
    m.onclick=e=>{ if(e.target===m) m.remove(); };
    m.querySelectorAll('[data-cp]').forEach(b=>b.onclick=async()=>{ try{ await navigator.clipboard.writeText(b.dataset.cp==='o'?RULES_OPEN:RULES_SAFE); say('اتنسخت 📋','ok'); }catch{} m.remove(); });
  });
}
function ask(title,html,word,run){
  const m=document.createElement('div');
  m.style.cssText='position:fixed;inset:0;z-index:9500;background:rgba(3,5,18,.86);backdrop-filter:blur(10px);display:grid;place-items:center;padding:18px';
  m.innerHTML=`<div class="mg" style="max-width:520px;width:100%;padding:0"><div class="mg-card ${word==='امسح'?'rose':'jade'} mg-a">
    <div class="mg-ch"><b>${title}</b></div><div class="mg-note ${word==='امسح'?'rose':'jade'}">${html}</div>
    <div><label style="font-size:11.5px;font-weight:800;color:var(--mute);display:block;margin-bottom:6px">اكتب «${word}»</label><input class="mg-in" id="mgAsk" placeholder="${word}" autocomplete="off"></div>
    <div class="mg-acts"><button class="mg-btn gh" data-x>إلغاء</button><button class="mg-btn ${word==='امسح'?'rose':'jade'}" data-ok disabled>${word}</button></div></div></div>`;
  document.body.appendChild(m);
  const i=m.querySelector('#mgAsk'), ok=m.querySelector('[data-ok]');
  i.oninput=()=>{ ok.disabled=i.value.trim()!==word; };
  i.onkeydown=e=>{ if(e.key==='Enter'&&!ok.disabled) ok.click(); };
  m.querySelector('[data-x]').onclick=()=>m.remove();
  ok.onclick=()=>{ m.remove(); run(); };
  setTimeout(()=>i.focus(),80);
}