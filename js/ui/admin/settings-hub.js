// Platform settings — links tab REMOVED. Assets resolved from core/assets (no relative 404s).
// Tabs: connection · branding · automation · storage · backups · danger zone.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { ICON, assetUrl } from '../../core/assets.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import * as sys from '../../domain/system-health.js';
import * as ops from '../../domain/ops.js';
import { saveImage, loadImage, removeImage, imageStats } from '../../core/images.js';
import { localOnlyList } from '../../core/perf.js';
import { countAll, reveal, bag } from '../components/motion.js';

const ADAPTER_KEY='eduflow_adapter', CFG_KEY='eduflow_adapter_cfg';
const LOCAL=new Set(['local','ls','idb','indexeddb','memory','']);
const mode=()=>{ try{ return String(repo.mode||'idb').toLowerCase(); }catch{ return 'idb'; } };
const kind=()=>{ const k=String(localStorage.getItem(ADAPTER_KEY)||'').toLowerCase(); return k&&!LOCAL.has(k)?k:(LOCAL.has(mode())?'local':mode()); };
const remote=()=>!LOCAL.has(kind());
const cfg=()=>{ try{ return JSON.parse(localStorage.getItem(CFG_KEY)||'{}'); }catch{ return {}; } };
async function applyAdapter(k,c){
  try{ sys.makeBackup('before-adapter-'+k); }catch{}
  try{ localStorage.setItem(CFG_KEY,JSON.stringify(c)); localStorage.setItem(ADAPTER_KEY,k); }catch{}
  if(typeof repo.useAdapter==='function'){ try{ await repo.useAdapter(k,c); }catch(e){ console.info('[adapter]',e?.message); } }
}

const CSS=`
.sx{--ink:#05081c;--pane:#0d1531;--line:rgba(139,148,255,.17);--line2:rgba(148,163,184,.12);
 --txt:#eef2ff;--txt2:#c2cbe4;--mute:#8592b4;--iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;--sky:#3b82f6;
 display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.sx *{box-sizing:border-box}
.sx ::-webkit-scrollbar{width:10px;height:10px}
.sx ::-webkit-scrollbar-track{background:rgba(124,109,242,.07);border-radius:99px;margin:3px}
.sx ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.sx ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--iris2),var(--cyan));background-clip:padding-box}
@keyframes sxIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes sxFlow{0%{background-position:0 0}100%{background-position:30px 0}}
.sx-a{animation:sxIn .45s cubic-bezier(.2,.85,.3,1) both}
.sx-tabs{display:flex;gap:7px;overflow-x:auto;padding-bottom:5px;scrollbar-width:none}
.sx-tabs::-webkit-scrollbar{display:none}
.sx-tab{flex:none;display:inline-flex;align-items:center;gap:7px;padding:11px 18px;border-radius:99px;border:1px solid var(--line2);
 background:rgba(11,18,38,.7);color:var(--txt2);font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.18s}
.sx-tab:hover{transform:translateY(-2px);border-color:rgba(167,139,250,.5);color:var(--iris2)}
.sx-tab.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent;box-shadow:0 8px 22px rgba(92,79,214,.4)}
.sx-tab.bad.on{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.sx-why{display:flex;gap:14px;padding:16px 18px;border-radius:16px;background:linear-gradient(120deg,rgba(124,109,242,.14),rgba(34,211,238,.06));
 border:1px solid rgba(124,109,242,.28);position:relative;overflow:hidden}
.sx-why .ic{font-size:27px;flex:none;position:relative;z-index:1}
.sx-why .tx{flex:1;min-width:0;position:relative;z-index:1}
.sx-why b{display:block;font-size:15px;font-weight:900;margin-bottom:5px}
.sx-why p{font-size:12.5px;line-height:1.9;color:var(--txt2);margin:0}
.sx-why p+p{margin-top:7px}
.sx-why em{font-style:normal;color:var(--iris2);font-weight:800}
.sx-why strong{color:var(--amber2)}
.sx-conn{position:relative;overflow:hidden;border-radius:22px;padding:23px;border:1px solid transparent;box-shadow:0 22px 58px rgba(3,7,24,.5)}
.sx-conn.local{background:linear-gradient(140deg,rgba(16,185,129,.22),rgba(11,18,38,.9) 62%);border-color:rgba(52,211,153,.42)}
.sx-conn.remote{background:linear-gradient(140deg,rgba(245,158,11,.22),rgba(11,18,38,.9) 62%);border-color:rgba(251,191,36,.42)}
.sx-connrow{position:relative;display:flex;align-items:center;gap:19px;flex-wrap:wrap}
.sx-big{width:84px;height:84px;border-radius:25px;display:grid;place-items:center;font-size:38px;flex:none;border:2px solid rgba(255,255,255,.26)}
.sx-conn.local .sx-big{background:linear-gradient(145deg,var(--jade2),var(--jade))}
.sx-conn.remote .sx-big{background:linear-gradient(145deg,var(--amber2),var(--amber))}
.sx-ct{flex:1;min-width:210px}
.sx-ct .ey{font-size:11px;font-weight:800;letter-spacing:.5px;opacity:.85;text-transform:uppercase}
.sx-ct h2{font-size:clamp(19px,3.3vw,27px);font-weight:900;margin:5px 0 7px;line-height:1.25}
.sx-ct p{font-size:12.5px;line-height:1.9;color:var(--txt2);margin:0}
.sx-cs{display:flex;gap:9px;flex-wrap:wrap}
.sx-cst{background:rgba(5,8,26,.55);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:12px 15px;text-align:center;min-width:90px}
.sx-cst b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:22px;font-weight:800;line-height:1.1}
.sx-conn.local .sx-cst b{color:var(--jade2)}
.sx-conn.remote .sx-cst b{color:var(--amber2)}
.sx-cst span{font-size:10px;color:var(--mute);font-weight:700}
.sx-flow{display:flex;align-items:flex-start;overflow-x:auto;padding:18px 2px 6px;scrollbar-width:none}
.sx-flow::-webkit-scrollbar{display:none}
.sx-node{flex:none;display:flex;flex-direction:column;align-items:center;gap:7px;min-width:98px;text-align:center}
.sx-node .bx{width:64px;height:64px;border-radius:19px;display:grid;place-items:center;font-size:27px;background:rgba(11,18,38,.85);border:2px solid var(--line)}
.sx-node.on .bx{border-color:rgba(52,211,153,.6);box-shadow:0 0 0 4px rgba(16,185,129,.12)}
.sx-node.off .bx{opacity:.32;filter:grayscale(.85);border-style:dashed}
.sx-node b{font-size:11px;font-weight:800}
.sx-node small{font-size:9.5px;color:var(--mute)}
.sx-wire{flex:1;min-width:54px;height:5px;border-radius:99px;position:relative;margin:30px 5px 0}
.sx-wire.on{background:repeating-linear-gradient(90deg,var(--jade2) 0 12px,rgba(52,211,153,.22) 12px 30px);background-size:30px 100%;animation:sxFlow .85s linear infinite}
.sx-wire.off{background:repeating-linear-gradient(90deg,rgba(148,163,184,.26) 0 6px,transparent 6px 14px)}
.sx-wire .tg{position:absolute;top:-24px;left:50%;transform:translateX(-50%);white-space:nowrap;font-size:9px;font-weight:800;padding:3px 9px;border-radius:99px}
.sx-wire.on .tg{background:rgba(16,185,129,.2);color:var(--jade2);border:1px solid rgba(52,211,153,.4)}
.sx-wire.off .tg{background:rgba(148,163,184,.14);color:var(--mute);border:1px solid var(--line2)}
.sx-card{background:linear-gradient(150deg,rgba(13,21,49,.88),rgba(11,18,38,.72));border:1px solid var(--line);border-radius:18px;padding:18px;
 display:flex;flex-direction:column;gap:13px;position:relative;overflow:hidden;backdrop-filter:blur(12px)}
.sx-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--iris),var(--iris2))}
.sx-card.jade::before{background:linear-gradient(180deg,var(--jade2),var(--jade))}
.sx-card.amber::before{background:linear-gradient(180deg,var(--amber2),var(--amber))}
.sx-card.rose{border-color:rgba(248,113,113,.35);background:linear-gradient(150deg,rgba(239,68,68,.08),rgba(11,18,38,.85))}
.sx-card.rose::before{background:linear-gradient(180deg,var(--rose2),var(--rose))}
.sx-card.sky::before{background:linear-gradient(180deg,#60a5fa,var(--sky))}
.sx-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sx-ch b{flex:1;min-width:140px;font-size:15px;font-weight:900}
.sx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,305px),1fr));gap:14px;align-items:start}
.sx-line{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:10px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.sx-line:last-child{border:none}
.sx-line span{color:var(--mute);font-weight:700}
.sx-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800;word-break:break-all}
.sx-pill{font-size:9.5px;font-weight:800;padding:4px 11px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.sx-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.sx-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.sx-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.sx-pill.mute{background:rgba(148,163,184,.14);color:var(--mute)}
.sx-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.sx-note b{color:var(--iris2)}
.sx-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.sx-note.jade b{color:var(--jade2)}
.sx-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.sx-note.amber b{color:var(--amber2)}
.sx-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}.sx-note.rose b{color:var(--rose2)}
.sx-note code{font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;background:rgba(148,163,184,.14);padding:2px 7px;border-radius:6px;color:var(--cyan)}
.sx-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(116px,1fr));gap:10px}
.sx-k{background:rgba(5,8,26,.6);border:1px solid var(--line2);border-radius:15px;padding:15px 11px;text-align:center;transition:transform .2s}
.sx-k:hover{transform:translateY(-3px)}
.sx-k i{font-style:normal;font-size:20px;display:block}
.sx-k b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:24px;font-weight:800;color:var(--iris2);margin-top:5px;line-height:1.1}
.sx-k.jade b{color:var(--jade2)}.sx-k.amber b{color:var(--amber2)}.sx-k.rose b{color:var(--rose2)}
.sx-k span{display:block;font-size:10px;color:var(--mute);font-weight:700;margin-top:4px}
.sx-acts{display:flex;gap:9px;flex-wrap:wrap}
.sx-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:148px;display:inline-flex;align-items:center;justify-content:center;gap:7px;
 padding:13px 19px;border-radius:13px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:12.5px;font-weight:800;
 cursor:pointer;text-decoration:none!important;transition:transform .18s cubic-bezier(.2,.85,.3,1),box-shadow .18s;box-shadow:0 7px 20px rgba(92,79,214,.3)}
.sx-btn::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 32%,rgba(255,255,255,.24),transparent 68%);transform:translateX(-130%);transition:transform .6s cubic-bezier(.2,.85,.3,1);pointer-events:none}
.sx-btn:hover::after{transform:translateX(130%)}
.sx-btn:hover{transform:translateY(-3px);box-shadow:0 14px 32px rgba(92,79,214,.45)}
.sx-btn:active{transform:translateY(0) scale(.98)}
.sx-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 7px 20px rgba(5,150,105,.32)}
.sx-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706)}
.sx-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.sx-btn.gh{background:rgba(11,18,38,.75);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.sx-btn.gh:hover{border-color:rgba(167,139,250,.55);color:var(--iris2);background:rgba(124,109,242,.1)}
.sx-btn.sm{padding:9px 14px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.sx-btn:disabled{opacity:.42;pointer-events:none;filter:grayscale(.5)}
.sx-actrow{display:flex;align-items:flex-start;gap:13px;padding:14px;border-radius:14px;background:rgba(5,8,26,.5);border:1px solid var(--line2);flex-wrap:wrap;transition:.18s}
.sx-actrow:hover{border-color:rgba(167,139,250,.4)}
.sx-actrow .tx{flex:1;min-width:185px}
.sx-actrow .tx b{display:block;font-size:13px;font-weight:800;margin-bottom:4px}
.sx-actrow .tx small{display:block;font-size:11px;color:var(--mute);line-height:1.8}
.sx-actrow .go{flex:none;align-self:center}
.sx-bar{height:12px;border-radius:99px;background:rgba(148,163,184,.16);overflow:hidden}
.sx-bar i{display:block;height:100%;border-radius:99px;transition:width .85s}
.sx-bar.jade i{background:linear-gradient(90deg,var(--jade2),var(--cyan))}
.sx-bar.amber i{background:linear-gradient(90deg,var(--amber2),var(--rose2))}
.sx-cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,192px),1fr));gap:9px}
.sx-col{display:flex;align-items:center;gap:9px;padding:10px 12px;border:1px solid var(--line2);border-radius:11px;background:rgba(5,8,26,.5);font-size:11.5px}
.sx-col .n{flex:1;min-width:0;font-family:var(--font-en,'Poppins',monospace);font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sx-col .c{font-family:var(--font-en,'Poppins',monospace);font-weight:800;color:var(--iris2)}
.sx-col .k{font-size:9.5px;color:var(--mute)}
.sx-chk{display:flex;align-items:flex-start;gap:11px;padding:13px;border:1px solid var(--line2);border-radius:13px;background:rgba(5,8,26,.5);cursor:pointer;transition:.16s}
.sx-chk:hover{border-color:rgba(167,139,250,.45)}
.sx-chk.on{border-color:rgba(248,113,113,.55);background:rgba(239,68,68,.08)}
.sx-chk input{width:19px;height:19px;accent-color:var(--rose);flex:none;margin-top:2px;cursor:pointer}
.sx-chk .n{flex:1;min-width:0}
.sx-chk b{display:block;font-size:12.5px;line-height:1.45}
.sx-chk small{display:block;font-size:10.5px;color:var(--mute);margin-top:4px;line-height:1.7}
.sx-chk .cnt{font-family:var(--font-en,'Poppins',monospace);font-size:15px;font-weight:800;color:var(--amber2);flex:none}
.sx-risk{font-size:8.5px;font-weight:800;padding:3px 8px;border-radius:99px;flex:none}
.sx-risk.high{background:rgba(245,158,11,.2);color:var(--amber2)}
.sx-risk.medium{background:rgba(59,130,246,.2);color:#60a5fa}
.sx-risk.low{background:rgba(16,185,129,.18);color:var(--jade2)}
.sx-bk{display:flex;align-items:center;gap:12px;padding:13px 15px;border:1px solid var(--line2);border-radius:13px;background:rgba(5,8,26,.5);flex-wrap:wrap}
.sx-bk .n{flex:1;min-width:150px}
.sx-bk b{font-size:12.5px;display:block;font-family:var(--font-en,'Poppins',monospace)}
.sx-bk small{font-size:10.5px;color:var(--mute);display:block;margin-top:3px}
.sx-logo{display:flex;gap:15px;align-items:center;flex-wrap:wrap}
.sx-logo img{width:76px;height:76px;border-radius:18px;object-fit:contain;background:#fff;padding:7px;flex:none;border:1px solid rgba(124,109,242,.35)}
.sx-logo .pa{flex:1;min-width:172px;display:flex;gap:8px;flex-wrap:wrap}
.sx-empty{text-align:center;padding:30px;color:var(--mute);font-size:13px}
.sx-faq{display:flex;flex-direction:column;gap:9px}
.sx-qa{border:1px solid var(--line2);border-radius:13px;background:rgba(5,8,26,.45);overflow:hidden}
.sx-qa summary{padding:13px 15px;cursor:pointer;font-size:12.5px;font-weight:800;list-style:none;display:flex;align-items:center;gap:9px}
.sx-qa summary::-webkit-details-marker{display:none}
.sx-qa summary::before{content:"▸";color:var(--iris2);transition:transform .2s;flex:none}
.sx-qa[open] summary::before{transform:rotate(90deg)}
.sx-qa .ans{padding:12px 15px 14px;font-size:12px;line-height:1.95;color:var(--txt2);border-top:1px dashed var(--line2)}
@media (max-width:640px){.sx-grid{grid-template-columns:1fr}.sx-kpis{grid-template-columns:repeat(2,1fr)}.sx-conn{padding:18px}
 .sx-big{width:64px;height:64px;font-size:29px}.sx-cs{width:100%}.sx-cst{flex:1;min-width:0;padding:10px 8px}
 .sx-btn{flex:1 1 100%}.sx-btn.sm{flex:0 0 auto}.sx-node{min-width:80px}.sx-node .bx{width:52px;height:52px;font-size:22px}}
`;
function css(){ if(document.getElementById('sxCss')) return; const s=document.createElement('style'); s.id='sxCss'; s.textContent=CSS; document.head.appendChild(s); }
const state={ tab:'conn', purge:[], days:30 };
const fmt=n=>Number(n||0).toLocaleString('en-US');
const dt=t=>t?new Date(t).toLocaleString('ar-EG',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
let fx=bag();
const meta=()=>repo.get('meta','platform')||{id:'platform'};
const saveMeta=p=>repo.set('meta','platform',{...meta(),...p});

export async function mountSettingsHub(el, opts={}){
  css(); fx.dispose(); fx=bag();
  const tabs=[['conn','🔌 الاتصال'],['brand','🎨 الهوية'],['auto','🔔 الأتمتة'],['storage','🗄️ التخزين'],['backups','💾 النسخ'],['danger','☢️ منطقة الخطر']];
  if(!tabs.some(t=>t[0]===state.tab)) state.tab='conn';
  el.innerHTML=`<div class="sx">
    <div class="pg-head"><div><h2>⚙️ إعدادات المنصة</h2><p class="pg-sub">الاتصال والهوية والأتمتة والتخزين والنسخ والتنظيف</p></div></div>
    <div class="sx-tabs">${tabs.map(([k,l])=>`<button class="sx-tab ${k==='danger'?'bad':''} ${state.tab===k?'on':''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="sxBody"></div></div>`;
  const re=()=>mountSettingsHub(el,opts);
  el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ state.tab=b.dataset.tab; re(); });
  const body=el.querySelector('#sxBody');
  if(state.tab==='conn') connTab(body,re);
  else if(state.tab==='brand') await brandTab(body,re);
  else if(state.tab==='auto') autoTab(body,re);
  else if(state.tab==='storage') await storageTab(body,re);
  else if(state.tab==='backups') backupsTab(body,re);
  else dangerTab(body,re);
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change',()=>fx.dispose(),{once:true});
}
function connTab(body,re){
  const isR=remote(), c=cfg(), st=sys.collectionStats();
  body.innerHTML=`<div class="sx">
    <div class="sx-conn ${isR?'remote':'local'} sx-a">
      <div class="sx-connrow">
        <div class="sx-big">${isR?'☁️':'💾'}</div>
        <div class="sx-ct">
          <div class="ey">${isR?'متزامن مع سيرفر':'محلي على الجهاز'}</div>
          <h2>${isR?'البيانات بتترفع على Firebase':'البيانات على الجهاز ده وبس'}</h2>
          <p>${isR?'كل حفظ بيتزامن. الطلاب يمسحوا الباركود من موبايلاتهم وولي الأمر يتابع من جهازه.'
            :'مفيش اتصال بالنت للبيانات. لو طالب فتح من موبايله هيلقى المنصة فاضية. مناسب للتجربة على جهاز واحد.'}</p>
        </div>
        <div class="sx-cs">
          <div class="sx-cst"><b>${fmt(st.total)}</b><span>مستند</span></div>
          <div class="sx-cst"><b>${st.mb}</b><span>MB</span></div>
          <div class="sx-cst"><b>${esc(mode())}</b><span>الوضع</span></div>
        </div>
      </div>
    </div>
    <div class="sx-card ${isR?'amber':'jade'} sx-a">
      <div class="sx-ch"><b>🔄 رحلة البيانات</b></div>
      <div class="sx-flow">
        <div class="sx-node on"><div class="bx">💻</div><b>جهازك</b><small>${esc(mode())}</small></div>
        <div class="sx-wire ${isR?'on':'off'}"><span class="tg">${isR?'بيرفع ✓':'مقطوع ✕'}</span></div>
        <div class="sx-node ${isR?'on':'off'}"><div class="bx">☁️</div><b>Firestore</b><small>follow-up-ee4cc</small></div>
        <div class="sx-wire ${isR?'on':'off'}"><span class="tg">${isR?'بينزل ✓':'مقطوع ✕'}</span></div>
        <div class="sx-node ${isR?'on':'off'}"><div class="bx">📱</div><b>موبايل الطالب</b><small>${isR?'يشوف بياناته':'مش هيشوف'}</small></div>
      </div>
    </div>
    <div class="sx-card jade sx-a">
      <div class="sx-ch"><b>💾 كولكشنز محلية دايماً — صفر استهلاك</b><span class="sx-pill jade">${localOnlyList().length}</span></div>
      <div class="sx-note jade">دي بتتخزن على الجهاز بس <b>ومش بتتزامن خالص</b> حتى لو متصل بـFirebase. يعني صفر قراءات وصفر كتابات على السيرفر منها.</div>
      <div class="sx-cols">${localOnlyList().map(x=>`<div class="sx-col"><span class="n">💾 ${esc(x)}</span><span class="c">${fmt(repo.list(x).length)}</span></div>`).join('')}</div>
      <div class="sx-note">سجل التدقيق (<code>auditLog</code>) منها — بيتكتب محلي وبيتقرا محلي. تقدر ترفعه للسيرفر يدوياً من صفحة الأمان لو احتجت.</div>
    </div>
    <div class="sx-card sx-a">
      <div class="sx-ch"><b>🎛️ تحويل الوضع</b></div>
      <div class="sx-actrow"><div class="tx"><b>☁️ الاتصال بـFirebase</b><small>projectId و apiKey من Console. بعد الاتصال الطلاب يمسحوا من موبايلاتهم.</small></div>
        <div class="go"><button class="sx-btn amber sm" data-fb>${isR?'✏️ عدّل':'☁️ اتصل'}</button></div></div>
      <div class="sx-actrow"><div class="tx"><b>💾 الرجوع للوضع المحلي</b><small>الرفع بيقف. بياناتك المحلية مش بتروح. اللي اترفع بيفضل على السيرفر.</small></div>
        <div class="go"><button class="sx-btn jade sm" data-local ${isR?'':'disabled'}>💾 محلي</button></div></div>
      <div class="sx-actrow"><div class="tx"><b>🔄 إعادة تعيين الاتصال</b><small>يمسح إعدادات السيرفر بس ويرجّع محلي. <b>بياناتك آمنة.</b></small></div>
        <div class="go"><button class="sx-btn rose sm" data-reset>🔄 تصفير</button></div></div>
      <div class="sx-acts"><a class="sx-btn gh" href="#status">📡 حالة المنصة</a><a class="sx-btn gh" href="verify.html">✅ التحقق الشامل</a></div>
    </div>
    <div class="sx-card sky sx-a">
      <div class="sx-ch"><b>❓ أسئلة</b></div>
      <div class="sx-faq">
        <details class="sx-qa"><summary>لو حوّلت محلي بياناتي هتضيع؟</summary><div class="ans">لأ. اللي في المتصفح بيفضل. اللي بيقف هو الرفع للسيرفر بس.</div></details>
        <details class="sx-qa"><summary>الطلاب يمسحوا الباركود في الوضع المحلي؟</summary><div class="ans">من نفس الجهاز آه. من موبايل الطالب لأ — لازم Firebase أو REST.</div></details>
        <details class="sx-qa"><summary>سجل التدقيق بيستهلك Firestore؟</summary><div class="ans">لأ خالص. <code>auditLog</code> محلي دائماً — القراءة والكتابة على الجهاز. صفر تكلفة.</div></details>
        <details class="sx-qa"><summary>الصور بتتخزن فين؟</summary><div class="ans">بتتضغط على الجهاز لـ320×320 (~25KB) وبتتحفظ في IndexedDB منفصل + كولكشن <code>images</code> على Firestore عشان تظهر على كل الأجهزة. مش Firebase Storage فمفيش Blaze.</div></details>
      </div>
    </div>
  </div>`;
  body.querySelector('[data-fb]').onclick=()=>openModal({ title:'☁️ الاتصال بـFirebase', wide:true, submitLabel:'☁️ اتصل',
    bodyHtml:`<div class="rg-two">${textField('projectId','projectId','text',c.projectId||'follow-up-ee4cc',true)}${textField('apiKey','apiKey','text',c.apiKey||'',true)}</div>`+
      textField('authDomain','authDomain','text',c.authDomain||'')+textField('appId','appId','text',c.appId||'')+
      '<div class="sx"><div class="sx-note amber">⚠️ القواعد لازم تكون مظبوطة قبل النشر.</div></div>'+textField('اكتب «اتصال»','c2','text','',true),
    onSubmit:async(d,close,R)=>{ if(!validateRequired(R))return; if(d.c2.trim()!=='اتصال')throw new Error('اكتب «اتصال»');
      await applyAdapter('firebase',{kind:'firebase',projectId:d.projectId.trim(),apiKey:d.apiKey.trim(),authDomain:d.authDomain.trim(),appId:d.appId.trim()});
      close(true); toast.success('اتصل ✅'); setTimeout(()=>location.reload(),800); }});
  body.querySelector('[data-local]')?.addEventListener('click',()=>openModal({ title:'💾 الرجوع محلي', bodyHtml:modalNote('الرفع بيقف. بياناتك المحلية مش بتروح.')+textField('اكتب «محلي»','c','text','',true), submitLabel:'💾 حوّل',
    onSubmit:async(d,close,R)=>{ if(!validateRequired(R))return; if(d.c.trim()!=='محلي')throw new Error('اكتب «محلي»');
      await applyAdapter('local',{}); close(true); toast.success('اتحوّل محلي'); setTimeout(()=>location.reload(),800); }}));
  body.querySelector('[data-reset]').onclick=()=>openModal({ title:'🔄 تصفير الاتصال', bodyHtml:modalNote('يمسح إعدادات السيرفر بس. <b>بياناتك آمنة.</b>')+textField('اكتب «تصفير»','c','text','',true), submitLabel:'🔄 صفّر',
    onSubmit:async(d,close,R)=>{ if(!validateRequired(R))return; if(d.c.trim()!=='تصفير')throw new Error('اكتب «تصفير»');
      try{ localStorage.removeItem(CFG_KEY); localStorage.setItem(ADAPTER_KEY,'local'); }catch{}
      close(true); toast.success('اتصفّر — بياناتك آمنة ✅'); setTimeout(()=>location.reload(),800); }});
}
async function brandTab(body,re){
  const m=meta(), b=m.branding||{};
  const logo=await loadImage('logo','platform');
  body.innerHTML=`<div class="sx">
    <div class="sx-why sx-a"><span class="ic">🎨</span><div class="tx"><b>التبويب ده بيعمل إيه؟</b>
      <p>بيغيّر <em>شكل المنصة</em> — الاسم والشعار والألوان في كل الصفحات والتقارير والكارنيهات.</p>
      <p>الشعار اللي ترفعه بيتضغط ويتخزن على الجهاز وبيظهر فوراً. <em>الرفع من الجهاز أضمن بكتير من رابط Drive</em>.</p></div></div>
    <div class="sx-grid">
      <div class="sx-card sx-a"><div class="sx-ch"><b>🖼️ الشعار والهوية</b></div>
        <div class="sx-logo"><img id="sxLogo" src="${logo||ICON}" alt="">
          <div class="pa"><input type="file" id="sxFile" accept="image/*" hidden>
            <button class="sx-btn sm" data-pick>📷 ارفع من الجهاز</button>
            <button class="sx-btn gh sm" data-url>🔗 رابط</button>
            <button class="sx-btn rose sm" data-rm>🗑️</button></div></div>
        ${textField('اسم المنصة','name','text',m.name||b.name||'EduFlow')}
        ${textField('الشركة','company','text',m.company||b.company||'')}
        ${textField('رقم الدعم','phone','tel',m.supportPhone||b.supportPhone||'')}
        <div class="rg-two">${textField('اللون الأساسي','c1','text',b.primary||'#6d6df2')}${textField('الأكسنت','c2','text',b.accent||'#a5a5ff')}</div>
        <div class="efx-field"><label>نبذة (صفحة من نحن)</label><textarea class="input" id="sxAbout" rows="3">${esc(m.about||'')}</textarea></div>
        <div class="sx-acts"><button class="sx-btn" data-save>💾 حفظ وتطبيق</button></div></div>
      <div class="sx-card sky sx-a"><div class="sx-ch"><b>👁️ معاينة</b></div>
        <div style="background:linear-gradient(135deg,${esc(b.primary||'#6d6df2')},${esc(b.accent||'#a5a5ff')});border-radius:16px;padding:19px;color:#fff">
          <div style="display:flex;align-items:center;gap:12px"><img src="${logo||ICON}" style="width:44px;height:44px;border-radius:12px;background:#fff;padding:5px;box-sizing:border-box" alt="">
            <div><b style="font-size:16px;display:block">${esc(m.name||'EduFlow')}</b><small style="opacity:.9;font-size:11.5px">${esc(m.company||'')}</small></div></div>
          <div style="margin-top:13px;font-size:12.5px;opacity:.96">أهلاً أحمد 👋</div></div>
        <div class="sx-line"><span>الدعم</span><b>${esc(m.supportPhone||'—')}</b></div></div>
    </div></div>`;
  const file=body.querySelector('#sxFile');
  body.querySelector('[data-pick]').onclick=()=>file.click();
  file.onchange=async()=>{ const f=file.files?.[0]; if(!f)return;
    try{ const s=await saveImage('logo','platform',f,{max:256,quality:0.9});
      body.querySelector('#sxLogo').src=s.dataUrl;
      saveMeta({branding:{...b,logoUrl:''}});
      localStorage.removeItem('eduflow_logo_ok'); window.dispatchEvent(new CustomEvent('ef:brand'));
      toast.success('الشعار اتحفظ ✅'); confetti(60);
    }catch(e){ toast.error(e.message); } };
  body.querySelector('[data-url]').onclick=()=>openModal({ title:'🔗 رابط شعار', bodyHtml:textField('الرابط','url','url',b.logoUrl||'',true)+modalNote('Drive لازم «Anyone with the link». الرفع من الجهاز أضمن.'), submitLabel:'حفظ',
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return; if(!/^https?:\/\//i.test(d.url))throw new Error('لازم https://');
      removeImage('logo','platform').catch(()=>{}); saveMeta({branding:{...b,logoUrl:d.url.trim()}});
      localStorage.removeItem('eduflow_logo_ok'); window.dispatchEvent(new CustomEvent('ef:brand'));
      close(true); toast.success('اتحفظ ✅'); re(); }});
  body.querySelector('[data-rm]').onclick=async()=>{ await removeImage('logo','platform'); saveMeta({branding:{...b,logoUrl:''}});
    localStorage.removeItem('eduflow_logo_ok'); window.dispatchEvent(new CustomEvent('ef:brand')); toast.info('اتشال'); re(); };
  body.querySelector('[data-save]').onclick=()=>{
    const g=k=>body.querySelector('#f_'+k)?.value||'';
    saveMeta({ name:g('name').trim()||'EduFlow', company:g('company').trim(), supportPhone:g('phone').trim(),
      about:body.querySelector('#sxAbout').value, branding:{...b,primary:g('c1').trim()||'#6d6df2',accent:g('c2').trim()||'#a5a5ff'} });
    document.documentElement.style.setProperty('--color-primary',g('c1').trim()||'#6d6df2');
    document.documentElement.style.setProperty('--accent',g('c2').trim()||'#a5a5ff');
    localStorage.removeItem('eduflow_logo_ok'); window.dispatchEvent(new CustomEvent('ef:brand'));
    EventBus.publish('settings:changed',{branding:true}); confetti(80); toast.success('اتحفظ وطُبّق ✅'); re();
  };
}
function autoTab(body,re){
  const rules=ops.getAutoRules();
  const rows=[['digest','📊 البريفينج اليومي','hour','ساعة اليوم (0–23)'],['sessionReminder','⏰ تذكير قبل الحصة','minutesBefore','دقائق قبل الحصة'],['paymentReminder','💰 تذكير الدفعات','day','يوم الشهر (1–28)']];
  body.innerHTML=`<div class="sx">
    <div class="sx-why sx-a"><span class="ic">🔔</span><div class="tx"><b>التبويب ده بيعمل إيه؟</b>
      <p>بيشغّل أو يوقف <em>الرسائل التلقائية</em>. المنصة بتفحص كل دقيقة وتبعت المستحق.</p>
      <p>الأتمتة للأسست والأستاذ بس — <em>الأدمن بيوصله البريفينج فقط</em>.</p></div></div>
    <div class="sx-card sx-a"><div class="sx-ch"><b>⚙️ القواعد</b></div>
      ${rows.map(([k,l,f,h])=>`<div class="sx-actrow"><div class="tx"><b>${l}</b><small>${h}</small></div>
        <div class="go" style="display:flex;gap:9px;align-items:center">
          <input type="number" class="input" style="width:76px;padding:8px 10px;text-align:center;font-family:var(--font-en)" value="${rules[k]?.[f]??0}" data-rn="${k}|${f}">
          <input type="checkbox" data-re="${k}" ${rules[k]?.enabled?'checked':''} style="width:20px;height:20px;accent-color:#10b981;cursor:pointer"></div></div>`).join('')}
      <div class="sx-acts"><button class="sx-btn" data-save>💾 حفظ</button><a class="sx-btn gh" href="#policy">🔔 السياسة التفصيلية</a></div></div>
  </div>`;
  body.querySelector('[data-save]').onclick=()=>{
    const next={...rules};
    body.querySelectorAll('[data-rn]').forEach(i=>{ const [k,f]=i.dataset.rn.split('|'); next[k]={...(next[k]||{}),[f]:Number(i.value)||0}; });
    body.querySelectorAll('[data-re]').forEach(i=>{ const k=i.dataset.re; next[k]={...(next[k]||{}),enabled:i.checked}; });
    ops.saveAutoRules(next); EventBus.publish('settings:changed',{rules:true}); toast.success('اتحفظ ✅'); re();
  };
}
async function storageTab(body,re){
  const q=await sys.quota(), imgs=await imageStats();
  body.innerHTML=`<div class="sx">
    <div class="sx-why sx-a"><span class="ic">🗄️</span><div class="tx"><b>التبويب ده بيعمل إيه؟</b>
      <p>بيعرض <em>مساحة المتصفح</em> على الجهاز — مش السيرفر. لو قربت تتملي المتصفح ممكن يمسح بيانات قديمة.</p>
      <p><em>قراءة فقط</em> — المسح في منطقة الخطر.</p></div></div>
    <div class="sx-card ${q.warn?'rose':q.near?'amber':'jade'} sx-a">
      <div class="sx-ch"><b>💽 المساحة</b><span class="sx-pill ${q.warn?'rose':q.near?'amber':'jade'}">${q.pct}%</span></div>
      <div class="sx-bar ${q.warn||q.near?'amber':'jade'}"><i style="width:${Math.min(100,q.pct)}%"></i></div>
      <div class="sx-note ${q.warn?'rose':'jade'}">مستخدم <b>${q.mbUsage} MB</b>${q.mbQuota?' من <b>'+fmt(q.mbQuota)+' MB</b>':''} · الوضع <b>${esc(q.mode)}</b></div>
      <div class="sx-kpis">
        <div class="sx-k"><i>🧾</i><b>${fmt(q.stats.total)}</b><span>مستند</span></div>
        <div class="sx-k"><i>📦</i><b>${q.stats.mb}</b><span>MB بيانات</span></div>
        <div class="sx-k jade"><i>🖼️</i><b>${fmt(imgs.count)}</b><span>صورة</span></div>
        <div class="sx-k jade"><i>💾</i><b>${imgs.mb}</b><span>MB صور</span></div>
      </div></div>
    <div class="sx-card sx-a"><div class="sx-ch"><b>📊 أكبر الكولكشنز</b><span class="sx-pill">${q.stats.rows.length}</span></div>
      <div class="sx-cols">${q.stats.rows.slice(0,36).map(r=>`<div class="sx-col"><span class="n">${esc(r.col)}</span><span class="c">${fmt(r.count)}</span><span class="k">${fmt(r.kb)}KB</span></div>`).join('')}</div>
      <div class="sx-acts"><button class="sx-btn gh" data-danger>🧹 تنظيف انتقائي</button></div></div>
  </div>`;
  body.querySelector('[data-danger]').onclick=()=>{ state.tab='danger'; re(); };
}
function backupsTab(body,re){
  const list=sys.listBackups(), hrs=sys.hoursSinceBackup();
  body.innerHTML=`<div class="sx">
    <div class="sx-why sx-a"><span class="ic">💾</span><div class="tx"><b>التبويب ده بيعمل إيه؟</b>
      <p><em>نسخة على الجهاز</em> — سريعة، آخر 3 نسخ، تلقائية كل 24 ساعة وقبل أي عملية خطيرة.</p>
      <p><em>تنزيل كملف</em> — على جهازك، دي الأأمن. <strong>نزّل ملف كل أسبوع واحفظه بره المتصفح.</strong></p></div></div>
    <div class="sx-card jade sx-a"><div class="sx-ch"><b>⚡ إجراءات</b><span class="sx-pill ${hrs===null||hrs>48?'amber':'jade'}">${hrs===null?'مفيش نسخة':'من '+hrs+' ساعة'}</span></div>
      <div class="sx-actrow"><div class="tx"><b>💾 نسخة الآن</b><small>لقطة كاملة في المتصفح فوراً.</small></div><div class="go"><button class="sx-btn sm" data-mk>💾 خد نسخة</button></div></div>
      <div class="sx-actrow"><div class="tx"><b>⬇️ تنزيل كملف</b><small>ملف JSON فيه كل حاجة — الأمان الحقيقي.</small></div><div class="go"><button class="sx-btn jade sm" data-dl>⬇️ نزّل</button></div></div>
      <div class="sx-actrow"><div class="tx"><b>📥 استعادة من ملف</b><small>نسخة أمان للحالي بتتاخد الأول.</small></div><div class="go"><button class="sx-btn gh sm" data-imp>📥 استعد</button><input type="file" id="sxFile2" accept="application/json" hidden></div></div>
    </div>
    <div class="sx-card sx-a"><div class="sx-ch"><b>📦 المحفوظة</b><span class="sx-pill">${list.length}/3</span></div>
      ${list.length?list.map(b=>`<div class="sx-bk"><div class="n"><b>${dt(b.at)}</b><small>${esc(b.reason)} · ${fmt(b.docs)} مستند · ${fmt(b.kb)} KB</small></div>
        <div class="sx-acts" style="flex:0 0 auto"><button class="sx-btn gh sm" data-bdl="${esc(b.id)}">⬇️</button>
          <button class="sx-btn amber sm" data-bres="${esc(b.id)}">♻️</button>
          <button class="sx-btn rose sm" data-bdel="${esc(b.id)}">🗑️</button></div></div>`).join(''):'<div class="sx-empty">مفيش نسخ لسه</div>'}</div>
  </div>`;
  body.querySelector('[data-mk]').onclick=()=>{ try{ const b=sys.makeBackup('manual'); toast.success('اتعملت ('+b.kb+' KB) 💾'); confetti(60); re(); }catch(e){ toast.error(e.message); } };
  body.querySelector('[data-dl]').onclick=()=>{ sys.downloadBackup(); toast.success('اتنزّلت ⬇️'); };
  const f=body.querySelector('#sxFile2');
  body.querySelector('[data-imp]').onclick=()=>f.click();
  f.onchange=async()=>{ const file=f.files?.[0]; if(!file)return;
    try{ const data=JSON.parse(await file.text()); const dump=data.dump||data;
      openModal({ title:'📥 استعادة', bodyHtml:modalNote('الملف فيه <b>'+Object.keys(dump).length+'</b> كولكشن.')+textField('اكتب «استعادة»','c','text','',true), submitLabel:'استعد',
        onSubmit:(d,close,R)=>{ if(!validateRequired(R))return; if(d.c.trim()!=='استعادة')throw new Error('اكتب «استعادة»');
          try{ sys.makeBackup('before-file-restore'); }catch{}
          repo.clear(); let n=0;
          for(const c of Object.keys(dump)) for(const id of Object.keys(dump[c]||{})){ repo.set(c,id,dump[c][id]); n++; }
          close(true); confetti(100); toast.success('اتاسترجع '+n+' ♻️'); re(); }});
    }catch(e){ toast.error('الملف مش صالح: '+e.message); } };
  body.querySelectorAll('[data-bdl]').forEach(b=>b.onclick=()=>{ sys.downloadBackup(b.dataset.bdl); toast.success('اتنزّلت ⬇️'); });
  body.querySelectorAll('[data-bdel]').forEach(b=>b.onclick=()=>{ sys.deleteBackup(b.dataset.bdel); toast.info('اتمسحت'); re(); });
  body.querySelectorAll('[data-bres]').forEach(b=>b.onclick=()=>openModal({ title:'♻️ استعادة', bodyHtml:modalNote('البيانات الحالية هتتستبدل. نسخة أمان الأول.')+textField('اكتب «استعادة»','c','text','',true), submitLabel:'استعد',
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return; if(d.c.trim()!=='استعادة')throw new Error('اكتب «استعادة»');
      const n=sys.restoreBackup(b.dataset.bres); close(true); confetti(100); toast.success('اتاسترجع '+n+' ♻️'); re(); }}));
}
function dangerTab(body,re){
  const plan=sys.purgePreview(state.days), chosen=plan.filter(g=>state.purge.includes(g.id));
  const total=chosen.reduce((s,g)=>s+g.count,0), kb=chosen.reduce((s,g)=>s+g.kb,0);
  body.innerHTML=`<div class="sx">
    <div class="sx-why sx-a" style="background:linear-gradient(120deg,rgba(239,68,68,.14),rgba(245,158,11,.06));border-color:rgba(248,113,113,.32)">
      <span class="ic">☢️</span><div class="tx"><b>التبويب ده بيعمل إيه؟</b>
      <p>بيمسح <em>السجلات القديمة اللي مالهاش قيمة</em> — منع تكرار الإشعارات، إيصالات القراءة، سجل التدقيق.</p>
      <p><strong>مفيش حاجة مالية أو أكاديمية في القائمة أصلاً.</strong> الدفعات والحضور المعتمد والدرجات مش موجودين.</p>
      <p>كل مسح بياخد <em>نسخة احتياطية تلقائية</em> الأول.</p></div></div>
    <div class="sx-card sx-a"><div class="sx-ch"><b>🧽 تنظيف انتقائي</b><span class="sx-pill ${total?'amber':'jade'}">${state.purge.length} مجموعة · ${fmt(total)} سجل · ${fmt(kb)} KB</span></div>
      <div class="sx-line"><span>امسح الأقدم من</span><select class="input" id="sxDays" style="max-width:155px;padding:9px 13px">${[7,14,30,60,90,180,365].map(d=>`<option value="${d}" ${state.days===d?'selected':''}>${d} يوم</option>`).join('')}</select></div>
      <div class="sx-grid">${plan.map(g=>`<label class="sx-chk ${state.purge.includes(g.id)?'on':''}"><input type="checkbox" data-p="${g.id}" ${state.purge.includes(g.id)?'checked':''}>
        <div class="n"><b>${g.label}</b><small>${g.desc}${g.local?' · 💾 محلي':''}</small></div>
        <span class="sx-risk ${g.risk}">${g.risk==='high'?'عالي':g.risk==='medium'?'متوسط':'آمن'}</span><span class="cnt">${fmt(g.count)}</span></label>`).join('')}</div>
      <div class="sx-acts"><button class="sx-btn gh" data-none>إلغاء</button><button class="sx-btn jade" data-safe>✅ الآمن بس</button>
        <button class="sx-btn rose" data-run ${state.purge.length?'':'disabled'}>🧽 امسح (${fmt(total)})</button></div></div>
    <div class="sx-card rose sx-a"><div class="sx-ch"><b style="color:var(--rose2)">🗑️ مسح كامل</b></div>
      <div class="sx-note rose">بيمسح <b>كل</b> الطلاب والمجموعات والدفعات. حساب الأدمن بيفضل.</div>
      <div class="sx-acts"><button class="sx-btn rose" data-wipe>🗑️ مسح الكل</button><a class="sx-btn gh" href="#controls">🎛️ مسح باختيارك</a></div></div>
  </div>`;
  body.querySelector('#sxDays').onchange=e=>{ state.days=Number(e.target.value); re(); };
  body.querySelectorAll('[data-p]').forEach(i=>i.onchange=()=>{ const id=i.dataset.p,k=state.purge.indexOf(id); k>=0?state.purge.splice(k,1):state.purge.push(id); re(); });
  body.querySelector('[data-none]').onclick=()=>{ state.purge=[]; re(); };
  body.querySelector('[data-safe]').onclick=()=>{ state.purge=plan.filter(g=>g.risk==='low').map(g=>g.id); re(); toast.info('الآمن بس ✅'); };
  body.querySelector('[data-run]')?.addEventListener('click',()=>openModal({ title:'🧽 تأكيد', wide:true, submitLabel:'🧽 امسح',
    bodyHtml:modalNote('هيتمسح <b class="num">'+fmt(total)+'</b> سجل ('+fmt(kb)+' KB) أقدم من <b>'+state.days+'</b> يوم.')+
      '<div class="sx">'+chosen.map(g=>`<div class="sx-line"><span>${g.label}</span><b>${fmt(g.count)}</b></div>`).join('')+'</div>'+textField('اكتب «امسح»','c','text','',true),
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return;
      const r=sys.purgeSelected(state.purge,{days:state.days,confirm:d.c});
      close(true); state.purge=[]; confetti(90); toast.success('اتمسح '+fmt(r.removed)+' 🧽'); re(); }}));
  body.querySelector('[data-wipe]').onclick=()=>openModal({ title:'🗑️ مسح الكل', wide:true, submitLabel:'🗑️ امسح',
    bodyHtml:modalNote('<b>كل</b> البيانات هتروح. حساب الأدمن بيفضل.')+textField('اكتب «مسح الكل»','c','text','',true),
    onSubmit:async(d,close,R)=>{ if(!validateRequired(R))return; if(d.c.trim()!=='مسح الكل')throw new Error('اكتب «مسح الكل»');
      try{ sys.makeBackup('before-wipe'); }catch{}
      try{ const m=await import('../../core/wipe-all.js'); if(typeof m.wipeAll==='function') await m.wipeAll({keepAdmin:true}); else repo.clear(); }catch{ repo.clear(); }
      close(true); toast.success('اتمسح الكل'); setTimeout(()=>location.reload(),1200); }});
}
export default mountSettingsHub;