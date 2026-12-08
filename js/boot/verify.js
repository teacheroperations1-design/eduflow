// Final verification — /pages/verify.html · exact local↔cloud diff per collection, one-tap repair.
import { repo } from '../core/repo.js';
import { initCore, initDatabase } from '../core/init.js';
import * as cloud from '../core/cloud.js';
import { PROJECT_LABEL, ALL_COLLECTIONS, LEGACY_COLLECTIONS, CONSOLE_URL, RULES_URL, AUTH_URL } from '../core/firebase-config.js';
import { createAdapter } from '../adapters/firebase-adapter.js';
import { FIREBASE_CONFIG } from '../core/firebase-config.js';

const ICON = new URL('../../icon.svg', import.meta.url).href;
const PAGE = n => new URL('../../pages/' + n, import.meta.url).href;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Number(n||0).toLocaleString('en-US');
const CRITICAL = ['users','groups','centers','cycles','attendance','payments','meta','enrollments','classPosts','manualPoints','exams','examAttempts'];
const S = { snap:null, diff:null, busy:false, prog:0, progText:'', log:[], tab:'sync', diag:null, adapter:null };
const say=(t,tone='')=>{ S.log.unshift({t,tone,at:Date.now()}); if(S.log.length>60) S.log.pop(); paint(); };

const CSS = `
.vf{--ink:#04051a;--pane:#0e1332;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);
 --txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--magenta:#ec4899;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 max-width:1000px;margin:0 auto;padding:22px 17px 74px;display:flex;flex-direction:column;gap:16px;font-family:'Cairo',system-ui,sans-serif;color:var(--txt)}
.vf *{box-sizing:border-box}
.vf ::-webkit-scrollbar{width:10px}
.vf ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.vf ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
@keyframes vfIn{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@keyframes vfSpin{to{transform:rotate(360deg)}}
@keyframes vfFlow{0%{background-position:0 0}100%{background-position:34px 0}}
.vf-a{animation:vfIn .48s cubic-bezier(.2,.85,.3,1) both}
.vf-top{display:flex;align-items:center;gap:14px;padding:16px 20px;border-radius:19px;background:linear-gradient(135deg,rgba(16,185,129,.18),rgba(34,211,238,.07));border:1px solid rgba(52,211,153,.34);flex-wrap:wrap}
.vf-top img{width:46px;height:46px;border-radius:14px;background:#fff;padding:6px;flex:none}
.vf-top .tx{flex:1;min-width:180px}
.vf-top h1{font-size:19px;font-weight:900;margin:0 0 3px}
.vf-top p{font-size:11.5px;color:var(--txt2);margin:0;line-height:1.75}
.vf-top a{padding:9px 15px;border-radius:11px;border:1px solid var(--line2);background:rgba(9,13,36,.6);color:var(--txt2);font-size:11.5px;font-weight:800;text-decoration:none}
.vf-top a:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.vf-hero{position:relative;overflow:hidden;border-radius:22px;padding:24px;border:1px solid transparent}
.vf-hero.good{background:linear-gradient(140deg,rgba(16,185,129,.24),rgba(9,13,36,.93) 62%);border-color:rgba(52,211,153,.46)}
.vf-hero.warn{background:linear-gradient(140deg,rgba(245,158,11,.22),rgba(9,13,36,.93) 62%);border-color:rgba(251,191,36,.44)}
.vf-hero.bad{background:linear-gradient(140deg,rgba(239,68,68,.22),rgba(9,13,36,.93) 62%);border-color:rgba(248,113,113,.44)}
.vf-hr{position:relative;display:flex;align-items:center;gap:20px;flex-wrap:wrap}
.vf-ring{width:114px;height:114px;border-radius:50%;display:grid;place-items:center;position:relative;flex:none}
.vf-ring::after{content:"";position:absolute;inset:13px;border-radius:50%;background:rgba(6,9,28,.94)}
.vf-ring b{position:relative;z-index:1;font-family:'Poppins',monospace;font-size:29px;font-weight:800}
.vf-ring small{position:relative;z-index:1;display:block;font-size:9px;color:var(--mute);margin-top:2px;font-weight:700}
.vf-ht{flex:1;min-width:210px}
.vf-ht h2{font-size:clamp(19px,3.2vw,27px);font-weight:900;margin:0 0 7px;line-height:1.25}
.vf-ht p{font-size:12.5px;line-height:1.9;color:var(--txt2);margin:0}
.vf-tags{display:flex;gap:7px;flex-wrap:wrap;margin-top:11px}
.vf-tag{font-size:9.5px;font-weight:800;padding:5px 12px;border-radius:99px;background:rgba(124,109,242,.18);color:var(--iris2);border:1px solid rgba(167,139,250,.34);white-space:nowrap}
.vf-tag.jade{background:rgba(16,185,129,.18);color:var(--jade2);border-color:rgba(52,211,153,.4)}
.vf-tag.amber{background:rgba(245,158,11,.18);color:var(--amber2);border-color:rgba(251,191,36,.4)}
.vf-tag.rose{background:rgba(239,68,68,.18);color:var(--rose2);border-color:rgba(248,113,113,.4)}
.vf-tabs{display:flex;gap:7px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.vf-tabs::-webkit-scrollbar{display:none}
.vf-tab{flex:none;padding:11px 18px;border-radius:99px;border:1px solid var(--line2);background:rgba(9,13,36,.7);color:var(--txt2);font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap}
.vf-tab.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent}
.vf-card{background:linear-gradient(150deg,rgba(14,19,50,.9),rgba(9,13,36,.76));border:1px solid var(--line);border-radius:19px;padding:19px;display:flex;flex-direction:column;gap:14px;position:relative;overflow:hidden}
.vf-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--iris),var(--iris2))}
.vf-card.jade::before{background:linear-gradient(180deg,var(--jade2),var(--jade))}
.vf-card.rose::before{background:linear-gradient(180deg,var(--rose2),var(--rose))}
.vf-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.vf-ch b{flex:1;min-width:145px;font-size:15.5px;font-weight:900}
.vf-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(116px,1fr));gap:10px}
.vf-k{background:rgba(4,7,26,.6);border:1px solid var(--line2);border-radius:15px;padding:15px 11px;text-align:center}
.vf-k i{font-style:normal;font-size:20px;display:block}
.vf-k b{display:block;font-family:'Poppins',monospace;font-size:24px;font-weight:800;color:var(--iris2);margin-top:5px}
.vf-k.jade b{color:var(--jade2)}.vf-k.amber b{color:var(--amber2)}.vf-k.rose b{color:var(--rose2)}
.vf-k span{display:block;font-size:10px;color:var(--mute);font-weight:700;margin-top:4px}
.vf-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.vf-note b{color:var(--iris2)}
.vf-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.vf-note.jade b{color:var(--jade2)}
.vf-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.vf-note.amber b{color:var(--amber2)}
.vf-acts{display:flex;gap:9px;flex-wrap:wrap}
.vf-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:150px;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:14px 20px;border-radius:14px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:13px;font-weight:900;cursor:pointer;text-decoration:none!important;transition:transform .2s,box-shadow .2s;box-shadow:0 9px 26px rgba(92,79,214,.36)}
.vf-btn .sh{position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.28),transparent 70%);transform:translateX(-130%);transition:transform .65s;pointer-events:none}
.vf-btn:hover .sh{transform:translateX(130%)}
.vf-btn:hover{transform:translateY(-3px);box-shadow:0 17px 40px rgba(92,79,214,.52)}
.vf-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669)}
.vf-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.vf-btn.gh{background:rgba(9,13,36,.75);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.vf-btn.sm{padding:9px 14px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.vf-btn:disabled{opacity:.42;pointer-events:none}
.vf-bar{height:12px;border-radius:99px;background:rgba(150,164,190,.16);overflow:hidden}
.vf-bar i{display:block;height:100%;border-radius:99px;background:repeating-linear-gradient(90deg,var(--jade2) 0 13px,rgba(52,211,153,.35) 13px 32px);background-size:32px 100%;animation:vfFlow .9s linear infinite;transition:width .3s}
.vf-spin{width:16px;height:16px;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:vfSpin .7s linear infinite;flex:none}
.vf-tbl{border:1px solid var(--line);border-radius:15px;overflow:auto;max-height:420px;background:rgba(4,7,26,.55)}
.vf-tbl table{width:100%;border-collapse:collapse;font-size:12px;min-width:520px}
.vf-tbl th{background:linear-gradient(180deg,rgba(124,109,242,.24),rgba(124,109,242,.09));padding:12px 11px;text-align:start;font-size:10px;font-weight:800;position:sticky;top:0;z-index:2;white-space:nowrap}
.vf-tbl td{padding:11px;border-top:1px solid var(--line2);font-family:'Poppins',monospace}
.vf-tbl td.n{font-family:'Cairo',sans-serif;font-weight:700}
.vf-tbl tr.ok td{background:rgba(16,185,129,.05)}
.vf-tbl tr.miss td{background:rgba(245,158,11,.07)}
.vf-tbl tr.extra td{background:rgba(239,68,68,.06)}
.vf-chk{display:flex;align-items:flex-start;gap:12px;padding:13px 15px;border:1px solid var(--line2);border-radius:13px;background:rgba(4,7,26,.5)}
.vf-chk.ok{border-color:rgba(52,211,153,.36);background:rgba(16,185,129,.06)}
.vf-chk.warn{border-color:rgba(251,191,36,.36);background:rgba(245,158,11,.06)}
.vf-chk.bad{border-color:rgba(248,113,113,.36);background:rgba(239,68,68,.06)}
.vf-chk .mk{font-size:17px;flex:none}
.vf-chk .dt{flex:1;min-width:0}
.vf-chk b{display:block;font-size:12.5px;font-weight:800;margin-bottom:3px}
.vf-chk small{display:block;font-size:10.5px;color:var(--mute);line-height:1.7}
.vf-log{max-height:230px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding-inline-end:4px}
.vf-lr{display:flex;gap:9px;padding:8px 11px;border-radius:9px;background:rgba(4,7,26,.5);border:1px solid var(--line2);font-size:11px}
.vf-lr.ok{border-inline-start:3px solid var(--jade2)}
.vf-lr.bad{border-inline-start:3px solid var(--rose2)}
.vf-lr.warn{border-inline-start:3px solid var(--amber2)}
.vf-lr .t{font-family:'Poppins',monospace;font-size:9.5px;color:var(--mute);flex:none}
.vf-empty{text-align:center;padding:30px;color:var(--mute);font-size:13px}
.vf-in{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line2);background:rgba(4,7,26,.6);color:var(--txt);font-family:inherit;font-size:14px;font-weight:700}
@media (max-width:600px){.vf{padding:15px 12px 58px}.vf-kpis{grid-template-columns:repeat(2,1fr)}.vf-btn{flex:1 1 100%}.vf-btn.sm{flex:0 0 auto}.vf-hero{padding:18px}.vf-ring{width:92px;height:92px}.vf-ring b{font-size:24px}.vf-tbl{max-height:none}}
`;
function css(){ if(document.getElementById('vfCss')) return; const s=document.createElement('style'); s.id='vfCss'; s.textContent=CSS; document.head.appendChild(s); }
const root=()=>document.getElementById('vfRoot');
window._pageReady=true;

boot();
async function boot(){
  css(); paint();
  try{ initCore(); await initDatabase(); }catch(e){ say('init: '+(e?.message||e),'warn'); }
  cloud.watch(s=>{ S.snap=s; if(!S.busy) paint(); });
  cloud.startKeepAlive(120000);
}
function verdict(){
  const s=S.snap||cloud.snapshot();
  const missing=S.diff?S.diff.reduce((a,d)=>a+d.missing.length,0):null;
  const extra=S.diff?S.diff.reduce((a,d)=>a+d.extra.length,0):null;
  const checks=[
    { ok:(s.localTotal>0), label:'بيانات محلية', detail:fmt(s.localTotal)+' مستند' },
    { ok:s.connected, label:'الاتصال بالسحابة', detail:s.connected?PROJECT_LABEL+' · '+(s.ping?.ms||0)+'ms':'مش متصل' },
    { ok:missing===0, w:missing!==null, label:'كل البيانات مرفوعة', detail:missing===null?'اضغط فحص شامل':missing?fmt(missing)+' ناقص':'مفيش ناقص ✅' },
    { ok:extra===0, w:extra!==null, label:'مفيش قديم متبقّي', detail:extra===null?'اضغط فحص شامل':extra?fmt(extra)+' زيادة':'السحابة نضيفة ✅' },
    { ok:s.pinned, label:'الاتصال مثبّت', detail:s.pinned?'مثبّت — كل صفحة هتتصل':'مش مثبّت — اضغط تثبيت' },
    { ok:S.diff?S.diff.filter(d=>CRITICAL.includes(d.col)&&d.missing.length).length===0:false, w:!!S.diff, label:'الكولكشنز الحرجة', detail:!S.diff?'لسه':'كلها مرفوعة ✅' }
  ];
  const known=checks.filter(c=>c.w!==false);
  const good=known.filter(c=>c.ok).length;
  const pct=known.length?Math.round(good*100/known.length):0;
  const blockers=known.filter(c=>!c.ok);
  const tone=!blockers.length?'good':blockers.some(b=>/مثبّت|حرجة/.test(b.label))?'bad':'warn';
  return { checks, pct, tone, blockers, good, total:known.length };
}
function paint(){
  const s=S.snap||cloud.snapshot(), V=verdict();
  const color=V.tone==='good'?'#34d399':V.tone==='warn'?'#fbbf24':'#f87171';
  const tabs=[['sync','🔄 المزامنة'],['conn','🔌 الاتصال'],['launch','🚀 النشر'],['log','🧾 السجل']];
  root().innerHTML=`<div class="vf">
    <div class="vf-top vf-a">
      <img src="${ICON}" alt="">
      <div class="tx"><h1>✅ التحقق النهائي</h1><p>مقارنة دقيقة بين جهازك والسحابة + كل اللي فاضل للنشر</p></div>
      <a href="${PAGE('cloud.html')}">☁️ السحابة</a><a href="${PAGE('admin.html')}">↩ الأدمن</a>
    </div>
    <div class="vf-hero ${V.tone} vf-a">
      <div class="vf-hr">
        <div class="vf-ring" style="background:conic-gradient(${color} ${V.pct}%,rgba(150,164,190,.16) 0)"><b style="color:${color}">${V.pct}%</b><small>جاهزية</small></div>
        <div class="vf-ht">
          <h2>${!V.blockers.length?'المنصة جاهزة للنشر 🚀':'فاضل '+V.blockers.length+' خطوة'}</h2>
          <p>${V.blockers.length?'اللي فاضل: '+V.blockers.map(b=>esc(b.label)).join(' · '):'كل الفحوص عدّت. الطلاب يقدروا يمسحوا الباركود من موبايلاتهم.'}</p>
          <div class="vf-tags">
            <span class="vf-tag jade">${V.good}/${V.total} ناجح</span>
            <span class="vf-tag">💻 ${fmt(s.localTotal)}</span>
            <span class="vf-tag ${s.remoteTotal?'jade':'amber'}">☁️ ${s.remoteTotal===null?'—':fmt(s.remoteTotal)}</span>
            <span class="vf-tag ${s.connected?'jade':'rose'}">${s.connected?'متصل '+(s.ping?.ms||0)+'ms':'مقطع'}</span>
          </div>
        </div>
      </div>
    </div>
    ${S.busy?`<div class="vf-card vf-a"><div class="vf-ch"><span class="vf-spin"></span><b>${esc(S.progText)}</b><span class="vf-tag amber">${S.prog}%</span></div><div class="vf-bar"><i style="width:${S.prog}%"></i></div></div>`:''}
    <div class="vf-tabs">${tabs.map(([k,l])=>`<button class="vf-tab ${S.tab===k?'on':''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="vfBody"></div></div>`;
  const body=root().querySelector('#vfBody');
  if(S.tab==='sync') syncTab(body,s);
  else if(S.tab==='conn') connTab(body,s);
  else if(S.tab==='launch') launchTab(body,V,s);
  else logTab(body);
  root().querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ S.tab=b.dataset.tab; paint(); });
}
function syncTab(body,s){
  const missing=S.diff?S.diff.reduce((a,d)=>a+d.missing.length,0):null;
  const extra=S.diff?S.diff.reduce((a,d)=>a+d.extra.length,0):null;
  body.innerHTML=`<div class="vf" style="padding:0;max-width:none;gap:14px">
    <div class="vf-card vf-a"><div class="vf-ch"><b>🔍 الفحص الشامل</b><span class="vf-tag ${S.diff?'jade':'amber'}">${S.diff?'اتعمل':'لسه'}</span></div>
      <div class="vf-note">بيقارن <b>كل مستند بالـID</b> — مش بس الأعداد. بيطلع الناقص والزيادة بالظبط ويصلحهم بضغطة.</div>
      <div class="vf-kpis">
        <div class="vf-k jade"><i>💻</i><b>${fmt(s.localTotal)}</b><span>محلي</span></div>
        <div class="vf-k"><i>☁️</i><b>${s.remoteTotal===null?'—':fmt(s.remoteTotal)}</b><span>سحابة</span></div>
        <div class="vf-k ${missing?'amber':'jade'}"><i>📤</i><b>${missing===null?'—':fmt(missing)}</b><span>ناقص</span></div>
        <div class="vf-k ${extra?'rose':'jade'}"><i>🗑️</i><b>${extra===null?'—':fmt(extra)}</b><span>زيادة</span></div>
      </div>
      <div class="vf-acts">
        <button class="vf-btn" data-scan ${S.busy?'disabled':''}><span class="sh"></span>🔍 فحص شامل</button>
        <button class="vf-btn jade" data-fix-miss ${s.connected&&missing&&!S.busy?'':'disabled'}><span class="sh"></span>📤 ارفع الناقص</button>
        <button class="vf-btn rose" data-fix-extra ${s.connected&&extra&&!S.busy?'':'disabled'}><span class="sh"></span>🗑️ امسح الزيادة</button>
      </div></div>
    ${S.diff?`<div class="vf-card vf-a"><div class="vf-ch"><b>📊 المقارنة</b>
      <span class="vf-tag jade">${S.diff.filter(d=>!d.missing.length&&!d.extra.length).length} مطابق</span>
      <span class="vf-tag amber">${S.diff.filter(d=>d.missing.length).length} ناقص</span>
      <span class="vf-tag rose">${S.diff.filter(d=>d.extra.length).length} زيادة</span></div>
      <div class="vf-tbl"><table><thead><tr><th>الكولكشن</th><th>محلي</th><th>سحابة</th><th>ناقص</th><th>زيادة</th><th>الحالة</th></tr></thead>
        <tbody>${S.diff.sort((a,b)=>(b.missing.length+b.extra.length)-(a.missing.length+a.extra.length)||b.local-a.local).map(d=>{
          const st=d.localOnly?'':d.missing.length?'miss':d.extra.length?'extra':'ok';
          const lbl=d.localOnly?'💾 محلي':d.missing.length?'📤 ناقص':d.extra.length?'🗑️ زيادة':'✅ مطابق';
          return `<tr class="${st}"><td class="n">${esc(d.col)}${CRITICAL.includes(d.col)?' <span class="vf-tag rose" style="font-size:8px;padding:2px 7px">حرج</span>':''}</td>
            <td>${fmt(d.local)}</td><td>${fmt(d.server)}</td>
            <td style="color:${d.missing.length?'#fbbf24':'#8b97ba'}">${fmt(d.missing.length)}</td>
            <td style="color:${d.extra.length?'#f87171':'#8b97ba'}">${fmt(d.extra.length)}</td>
            <td class="n">${lbl}</td></tr>`;
        }).join('')}</tbody></table></div></div>`:'<div class="vf-card vf-a"><div class="vf-empty">🔍 اضغط «فحص شامل» عشان تشوف المقارنة التفصيلية</div></div>'}
  </div>`;
  body.querySelector('[data-scan]').onclick=()=>runScan();
  body.querySelector('[data-fix-miss]')?.addEventListener('click',()=>fixMissing());
  body.querySelector('[data-fix-extra]')?.addEventListener('click',()=>fixExtra());
}
async function runScan(){
  S.busy=true; S.prog=5; S.progText='بيتصل…'; paint();
  try{
    const a=await cloud.connect(true); S.adapter=a;
    const local=cloud.localCounts();
    const cols=[...new Set([...Object.keys(local.by).filter(c=>local.by[c]>0),...ALL_COLLECTIONS,...LEGACY_COLLECTIONS])].filter(c=>!cloud.LOCAL_ONLY.has(c));
    const diff=[]; let done=0;
    const limit=8, q=[...cols]; let i=0;
    await Promise.all(Array.from({length:Math.min(limit,q.length)},async()=>{
      while(i<q.length){
        const c=q[i++];
        let ids=[]; try{ ids=await a.ids(c); }catch{ try{ ids=(await a.list(c)).map(d=>d.id); }catch{ ids=[]; } }
        const lIds=Object.keys(repo.dump()[c]||{});
        const sSet=new Set(ids), lSet=new Set(lIds);
        diff.push({ col:c, local:lIds.length, server:ids.length, missing:lIds.filter(x=>!sSet.has(x)), extra:ids.filter(x=>!lSet.has(x)), localOnly:false });
        done++; S.progText='بيقارن '+c; S.prog=5+Math.round(done*92/q.length);
        if(done%6===0) paint();
      }
    }));
    for(const c of cloud.LOCAL_ONLY) diff.push({ col:c, local:local.by[c]||0, server:0, missing:[], extra:[], localOnly:true });
    S.diff=diff;
    const m=diff.filter(d=>!d.localOnly).reduce((s,d)=>s+d.missing.length,0);
    const e=diff.reduce((s,d)=>s+d.extra.length,0);
    say(m||e?'⚠️ ناقص '+fmt(m)+' · زيادة '+fmt(e):'✅ كل حاجة مطابقة',m||e?'warn':'ok');
  }catch(err){ say('فشل: '+(err?.message||err),'bad'); }
  S.busy=false; S.prog=100; paint();
}
function fixMissing(){
  const targets=S.diff.filter(d=>!d.localOnly&&d.missing.length);
  const n=targets.reduce((s,d)=>s+d.missing.length,0);
  ask('📤 رفع الناقص',`هيترفع <b>${fmt(n)}</b> مستند ناقص. اللي موجود مش هيتلمس.`,'ارفع',async()=>{
    S.busy=true; S.prog=0; paint();
    try{
      const a=S.adapter||await cloud.connect();
      const dump=repo.dump(); let done=0,written=0;
      for(const d of targets){
        S.progText='بيرفع '+d.col; paint();
        const docs={}; for(const id of d.missing) if(dump[d.col]?.[id]) docs[id]=dump[d.col][id];
        try{ written+=await a.bulkSet(d.col,docs); }catch{}
        done++; S.prog=Math.round(done*100/targets.length); paint();
      }
      say('اترفع '+fmt(written)+' ✅','ok'); await runScan();
    }catch(e){ say('فشل: '+(e?.message||e),'bad'); S.busy=false; paint(); }
  });
}
function fixExtra(){
  const targets=S.diff.filter(d=>d.extra.length);
  const n=targets.reduce((s,d)=>s+d.extra.length,0);
  ask('🗑️ مسح الزيادة',`هيتمسح <b>${fmt(n)}</b> مستند موجود على السحابة ومش على جهازك — بقايا القديم.`,'امسح',async()=>{
    S.busy=true; S.prog=0; paint();
    try{
      const a=S.adapter||await cloud.connect();
      let done=0,removed=0;
      for(const d of targets){
        S.progText='بيمسح '+d.col; paint();
        try{ removed+=await a.bulkRemove(d.col,d.extra); }catch{ for(const id of d.extra){ try{ await a.remove(d.col,id); removed++; }catch{} } }
        done++; S.prog=Math.round(done*100/targets.length); paint();
      }
      say('اتمسح '+fmt(removed)+' 🗑️','ok'); await runScan();
    }catch(e){ say('فشل: '+(e?.message||e),'bad'); S.busy=false; paint(); }
  });
}
function connTab(body,s){
  body.innerHTML=`<div class="vf" style="padding:0;max-width:none;gap:14px">
    <div class="vf-card ${s.pinned?'jade':'rose'} vf-a"><div class="vf-ch"><b>🔌 حالة الاتصال</b><span class="vf-tag ${s.pinned?'jade':'rose'}">${s.pinned?'مثبّت ✅':'مش مثبّت ⚠️'}</span></div>
      <div class="vf-note ${s.pinned?'jade':'amber'}">${s.pinned?'كل صفحة هتفتحها هتتصل بالسحابة تلقائياً.':'الصفحات ممكن ترجع محلي وتبقى فاضية. اضغط تثبيت.'}</div>
      <div class="vf-kpis">
        <div class="vf-k"><i>💾</i><b>${esc(s.mode)}</b><span>repo.mode</span></div>
        <div class="vf-k ${s.connected?'jade':'rose'}"><i>${s.connected?'🟢':'⛔'}</i><b>${s.connected?(s.ping?.ms||0)+'ms':'مقطع'}</b><span>الاستجابة</span></div>
        <div class="vf-k"><i>🌐</i><b>${s.online?'أونلاين':'أوفلاين'}</b><span>النت</span></div>
      </div>
      <div class="vf-acts">
        <button class="vf-btn jade" data-pin><span class="sh"></span>📌 ثبّت الاتصال</button>
        <button class="vf-btn gh" data-diag ${S.busy?'disabled':''}>🩺 تشخيص</button>
        <a class="vf-btn gh" href="${PAGE('cloud.html')}">☁️ السحابة</a>
      </div></div>
    ${S.diag?`<div class="vf-card vf-a"><div class="vf-ch"><b>🩺 التشخيص</b><span class="vf-tag ${S.diag.every(d=>d.ok)?'jade':'amber'}">${S.diag.filter(d=>d.ok).length}/${S.diag.length}</span></div>
      ${S.diag.map(d=>`<div class="vf-chk ${d.ok?'ok':'bad'}"><span class="mk">${d.ok?'✅':'⛔'}</span><div class="dt"><b>${esc(d.label)}</b><small>${esc(d.detail)}</small></div></div>`).join('')}</div>`:''}
  </div>`;
  body.querySelector('[data-pin]').onclick=()=>{ cloud.pin(); say('اتثبّت 📌','ok'); };
  body.querySelector('[data-diag]').onclick=async()=>{ S.busy=true; S.progText='بيفحص…'; S.prog=40; paint(); try{ S.diag=await cloud.diagnose(); say('خلص','ok'); }catch(e){ say('فشل','bad'); } S.busy=false; paint(); };
}
function launchTab(body,V,s){
  const users=repo.list('users'), students=users.filter(u=>u.role==='student');
  const groups=repo.list('groups'), centers=repo.list('centers');
  const enrolled=new Set(); groups.forEach(g=>(g.studentIds||[]).forEach(id=>enrolled.add(String(id))));
  body.innerHTML=`<div class="vf" style="padding:0;max-width:none;gap:14px">
    <div class="vf-card vf-a"><div class="vf-ch"><b>📋 الفحوص</b><span class="vf-tag ${V.tone==='good'?'jade':'amber'}">${V.good}/${V.total}</span></div>
      ${V.checks.map(c=>`<div class="vf-chk ${c.w===false?'':c.ok?'ok':'warn'}"><span class="mk">${c.w===false?'⚪':c.ok?'✅':'⚠️'}</span><div class="dt"><b>${esc(c.label)}</b><small>${esc(c.detail)}</small></div></div>`).join('')}</div>
    <div class="vf-card jade vf-a"><div class="vf-ch"><b>📊 جودة البيانات</b></div>
      <div class="vf-kpis">
        <div class="vf-k jade"><i>🧑‍🎓</i><b>${fmt(students.length)}</b><span>طالب</span></div>
        <div class="vf-k"><i>🗂️</i><b>${fmt(groups.length)}</b><span>مجموعة</span></div>
        <div class="vf-k"><i>🏢</i><b>${fmt(centers.length)}</b><span>سنتر</span></div>
        <div class="vf-k amber"><i>🔗</i><b>${fmt(students.filter(x=>!enrolled.has(String(x.id))).length)}</b><span>بدون مجموعة</span></div>
        <div class="vf-k"><i>🕰️</i><b>${fmt(students.filter(x=>x.legacyCode).length)}</b><span>بكود قديم</span></div>
        <div class="vf-k ${students.every(x=>x.code)?'jade':'amber'}"><i>🪪</i><b>${fmt(students.filter(x=>!x.code).length)}</b><span>بدون كود</span></div>
      </div></div>
    <div class="vf-card vf-a"><div class="vf-ch"><b>🚀 خطوات النشر</b></div>
      <div class="vf-chk ok"><span class="mk">1️⃣</span><div class="dt"><b>ارفع على GitHub</b><small>Vercel هياخدها تلقائياً</small></div></div>
      <div class="vf-chk ok"><span class="mk">2️⃣</span><div class="dt"><b>الإعدادات في الكود</b><small>مفيش متغيرات بيئة محتاجة تظبيط</small></div></div>
      <div class="vf-chk warn"><span class="mk">3️⃣</span><div class="dt"><b>فعّل Auth وغيّر القواعد</b><small>Authentication → Email/Password ثم الصق القواعد الآمنة</small></div></div>
      <div class="vf-chk warn"><span class="mk">4️⃣</span><div class="dt"><b>ضيف الدومين في Authorized domains</b><small>Authentication → Settings</small></div></div>
      <div class="vf-chk ok"><span class="mk">5️⃣</span><div class="dt"><b>جرّب من موبايل حقيقي</b><small>امسح باركود طالب — لازم يفتح صفحته</small></div></div>
      <div class="vf-acts"><button class="vf-btn" data-report><span class="sh"></span>⬇️ نزّل التقرير</button>
        <a class="vf-btn gh" href="${AUTH_URL}" target="_blank" rel="noopener">🔑 Auth</a>
        <a class="vf-btn gh" href="${RULES_URL}" target="_blank" rel="noopener">🔒 Rules</a>
        <a class="vf-btn gh" href="${CONSOLE_URL}" target="_blank" rel="noopener">🔗 Console</a></div></div>
  </div>`;
  body.querySelector('[data-report]').onclick=()=>{
    const lines=['EduFlow verification — '+new Date().toLocaleString('ar-EG'),'Readiness: '+V.pct+'% ('+V.good+'/'+V.total+')','',
      '=== CHECKS ===',...V.checks.map(c=>(c.w===false?'[ ] ':c.ok?'[✓] ':'[!] ')+c.label+' — '+c.detail),'',
      '=== DIFF ===',...(S.diff||[]).map(d=>d.col+': local '+d.local+' / cloud '+d.server+' / missing '+d.missing.length+' / extra '+d.extra.length),'',
      '=== DATA ===','students '+students.length+' · groups '+groups.length+' · centers '+centers.length,'',
      '=== LOG ===',...S.log.map(l=>new Date(l.at).toLocaleTimeString('ar-EG')+' '+l.t)].join('\n');
    const u=URL.createObjectURL(new Blob([lines],{type:'text/plain;charset=utf-8'}));
    const a=document.createElement('a'); a.href=u; a.download='eduflow-verify.txt'; a.click();
    setTimeout(()=>URL.revokeObjectURL(u),1400); say('اتنزّل ⬇️','ok');
  };
}
function logTab(body){
  body.innerHTML=`<div class="vf-card vf-a"><div class="vf-ch"><b>🧾 السجل</b><span class="vf-tag">${S.log.length}</span><button class="vf-btn gh sm" data-clear>مسح</button></div>
    ${S.log.length?`<div class="vf-log">${S.log.map(l=>`<div class="vf-lr ${l.tone}"><span class="t">${new Date(l.at).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</span><span style="flex:1">${esc(l.t)}</span></div>`).join('')}</div>`:'<div class="vf-empty">مفيش عمليات لسه</div>'}</div>`;
  body.querySelector('[data-clear]').onclick=()=>{ S.log=[]; paint(); };
}
function ask(title,html,word,run){
  const m=document.createElement('div');
  m.style.cssText='position:fixed;inset:0;z-index:9500;background:rgba(3,5,18,.86);backdrop-filter:blur(10px);display:grid;place-items:center;padding:18px';
  m.innerHTML=`<div class="vf" style="max-width:520px;width:100%;padding:0"><div class="vf-card ${word==='امسح'?'rose':'jade'} vf-a">
    <div class="vf-ch"><b>${title}</b></div><div class="vf-note ${word==='امسح'?'amber':'jade'}">${html}</div>
    <div><label style="font-size:11.5px;font-weight:800;color:var(--mute);display:block;margin-bottom:6px">اكتب «${word}»</label><input class="vf-in" id="vfAsk" placeholder="${word}" autocomplete="off"></div>
    <div class="vf-acts"><button class="vf-btn gh" data-x>إلغاء</button><button class="vf-btn ${word==='امسح'?'rose':'jade'}" data-ok disabled>${word}</button></div></div></div>`;
  document.body.appendChild(m);
  const i=m.querySelector('#vfAsk'), ok=m.querySelector('[data-ok]');
  i.oninput=()=>{ ok.disabled=i.value.trim()!==word; };
  i.onkeydown=e=>{ if(e.key==='Enter'&&!ok.disabled) ok.click(); };
  m.querySelector('[data-x]').onclick=()=>m.remove();
  ok.onclick=()=>{ m.remove(); run(); };
  setTimeout(()=>i.focus(),80);
}