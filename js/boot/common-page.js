// Shared boot — correct layer order, no recursion, fast student entry.
import { initCore, initDatabase } from '../core/init.js';
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { EventBus } from '../core/bus.js';
import { ROLE_LABELS } from '../core/roles.js';
import * as push from '../core/push.js';
import * as sync from '../core/sync.js';
import * as notify from '../domain/notify.js';
import { studentsInScope, groupsInScope } from '../domain/assignments.js';
import { startAutoDigest } from '../domain/auto-digest.js';
import { openModal, modalNote, esc } from '../ui/components/modal.js';
import { toast } from '../ui/components/toast.js';
import { mountSyncBadge } from '../ui/components/sync-badge.js';
import { initTooltips } from '../ui/components/tooltip.js';
import { enterSection } from '../ui/components/activity.js';
import { confetti } from '../ui/components/confetti.js';
import { initImageGuard } from '../core/images.js';

const RAIL_KEY='eduflow_rail', STAFF=['admin','assistant','teacher'];
const MOBILE_CSS=new URL('../../css/mobile.css',import.meta.url).href;
const NAV_SEL='.ad-nav, .as-nav, .sd-nav, .ps-nav, .tc-nav';
const DOT_SEL='.ad-dot, .as-dot, .sd-dot, .ps-dot, .tc-dot';
const WRITE_HOOKS=['data-pay','data-late-pay','data-close','data-paydebt','data-release','data-release-all','data-session','data-session-only',
 'data-ap','data-tok','data-can','data-cancel','data-cancel-one','data-mad','data-early','data-undo','data-approve','data-open-manual',
 'data-settle','data-settle-g','data-retro','data-retro-g','data-unreg','data-add-exp','data-del-exp','data-set-exp','data-virtual',
 'data-count-ctl','data-new-group','data-new-exam','data-new-post','data-new-tpl','data-edit-group','data-edit-exam','data-edit-tpl',
 'data-del-group','data-del-exam','data-del-post','data-del-tpl','data-freeze','data-leader','data-enroll','data-ud-enroll',
 'data-ud-unenroll','data-open-fix','data-req-ok','data-req-no','data-lp-ok','data-so-ok','data-bq-ok','data-grade','data-frac',
 'data-pub','data-shares-force','data-members','data-gs-edit','data-transfer','data-add-q','data-rm-q','data-add-row','data-paste',
 'data-publish-wa','data-save-tpl','data-accept','data-reject','data-fix-group','data-paid','data-obj','data-att-obj','data-fault',
 'data-bulk-fix','data-fix','data-one','data-pickg','data-newg','data-create-for','data-enrol-picked','data-grade-group','data-praise',
 'data-enrol','data-manage','data-bulk-ready'];
const CSS=`
.ef-rail-btn{position:fixed!important;inset-inline-start:var(--rail-x,282px)!important;inset-inline-end:auto!important;inset-block-start:50%!important;inset-block-end:auto!important;margin-inline-start:-16px!important;margin-inline-end:0!important;margin-block:0!important;transform:translateY(-50%)!important;width:32px;height:62px;padding:0!important;z-index:1250;cursor:pointer;border:1px solid rgba(123,123,243,.36);border-inline-start:none;border-radius:0 16px 16px 0;background:linear-gradient(180deg,#1b2544,#0d1428);color:#a5a5ff;font-family:inherit;font-size:13px;display:grid!important;place-items:center;box-shadow:5px 0 18px rgba(2,6,23,.45);transition:width .2s,background .2s,color .2s;opacity:1!important;visibility:visible!important;pointer-events:auto!important}
html[dir="ltr"] .ef-rail-btn{border-radius:16px 0 0 16px;border-inline-start:1px solid rgba(123,123,243,.36);border-inline-end:none}
.ef-rail-btn::before{content:"";position:absolute;inset-inline-end:5px;top:50%;transform:translateY(-50%);width:3px;height:22px;border-radius:99px;background:currentColor;opacity:.35}
.ef-rail-btn:hover{width:38px;background:linear-gradient(180deg,#7b7bf3,#6d6df2);color:#fff}
.ef-rail-btn .ri{display:block;line-height:1;transition:transform .3s}
body.ef-rail .ef-rail-btn .ri{transform:rotate(180deg)}
@media (max-width:1024px){.ef-rail-btn{display:none!important}}
.ef-cloud{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:99px;border:1px solid rgba(148,163,184,.24);background:rgba(10,15,32,.6);color:#c3cddf;font-family:inherit;font-size:11px;font-weight:800;cursor:pointer;text-decoration:none;transition:.18s;white-space:nowrap}
.ef-cloud:hover{transform:translateY(-2px)}
.ef-cloud.ok{border-color:rgba(52,211,153,.45);color:#4ade80}
.ef-cloud.warn{border-color:rgba(251,191,36,.45);color:#fbbf24}
.ef-cloud.bad{border-color:rgba(248,113,113,.45);color:#fca5a5}
.ef-cloud .cd{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.ef-verify{display:inline-flex;align-items:center;gap:7px;padding:7px 14px;border-radius:99px;border:none;background:linear-gradient(135deg,#22c55e,#16a34a);color:#fff;font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;white-space:nowrap;flex:none;box-shadow:0 6px 18px rgba(34,197,94,.34);transition:transform .18s;animation:vfIn .32s cubic-bezier(.2,.9,.3,1.2) both}
.ef-verify:hover{transform:translateY(-2px)}
.ef-verify[hidden]{display:none}
.ef-verify .vi{font-size:13px;line-height:1}
.ef-verify .vn{min-width:20px;height:20px;padding:0 6px;border-radius:99px;background:rgba(0,0,0,.26);display:grid;place-items:center;font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;font-weight:800}
.ef-verify.done{background:linear-gradient(135deg,#7b7bf3,#6d6df2);pointer-events:none}
@keyframes vfIn{from{opacity:0;transform:translateY(-6px) scale(.9)}to{opacity:1;transform:none}}
@keyframes vfOut{to{opacity:0;transform:scale(.86)}}
.ef-verify.leaving{animation:vfOut .24s ease forwards}
@media (max-width:640px){.ef-verify{padding:6px 10px;font-size:0;gap:4px}.ef-verify .vi{font-size:14px}.ef-verify .vn{font-size:10px;min-width:18px;height:18px}.ef-cloud{padding:5px 9px;font-size:0;gap:0}.ef-cloud .cd{width:9px;height:9px}}
.cp-bell{position:relative}
.cp-badge{position:absolute;top:-5px;inset-inline-end:-6px;min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:var(--danger,#ef4444);color:#fff;font-size:10.5px;font-weight:800;display:grid;place-items:center;font-family:var(--font-en,'Poppins',monospace)}
.cp-panel{position:fixed;top:calc(var(--topbar-h,66px) + 8px);inset-inline-end:14px;width:min(390px,calc(100vw - 24px));max-height:min(72vh,640px);display:flex;flex-direction:column;z-index:9600;background:var(--surface-solid,#1e293b);border:1px solid var(--border,rgba(148,163,184,.18));border-radius:18px;box-shadow:var(--shadow-lg,0 20px 55px rgba(2,6,23,.42));color:var(--text,#f1f5f9);font-family:var(--font-ar,'Cairo',sans-serif);animation:cpPop .25s cubic-bezier(.2,.9,.3,1.15);overflow:hidden}
.cp-phead{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--border,rgba(148,163,184,.15));flex-wrap:wrap}
.cp-phead b{font-size:14.5px;flex:1}
.cp-pbtn{border:1px solid var(--border,rgba(148,163,184,.2));background:transparent;color:var(--text-2,#cbd5e1);border-radius:8px;padding:4px 9px;font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit}
.cp-pbtn:hover{border-color:var(--color-primary,#6366f1);color:var(--accent,#a78bfa)}
.cp-plist{overflow-y:auto;padding:8px;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#7b7bf3 rgba(123,123,243,.08)}
.cp-plist::-webkit-scrollbar{width:8px}
.cp-plist::-webkit-scrollbar-track{background:rgba(123,123,243,.08);border-radius:99px}
.cp-plist::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#7b7bf3,#a5a5ff);border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.cp-item{border:1px solid var(--border,rgba(148,163,184,.14));border-radius:12px;padding:10px 12px;margin-bottom:8px;background:var(--surface,rgba(30,41,59,.55))}
.cp-item.unread{border-inline-start:3px solid var(--color-primary,#6366f1)}
.cp-item.read{opacity:.62}
.cp-itop{display:flex;gap:8px;align-items:flex-start}
.cp-iico{font-size:16px;flex:none}
.cp-item b{font-size:13px;display:block;line-height:1.5}
.cp-item p{font-size:12px;color:var(--text-2,#cbd5e1);margin:2px 0 0;line-height:1.7;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cp-time{font-size:10.5px;color:var(--muted,#94a3b8);margin-top:4px;font-family:var(--font-en,'Poppins',monospace)}
.cp-iacts{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
.cp-ia{border:1px solid var(--border,rgba(148,163,184,.2));background:transparent;color:var(--text-2,#cbd5e1);border-radius:7px;padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit;min-height:28px}
.cp-ia:hover{background:rgba(99,102,241,.14);color:var(--accent,#a78bfa)}
.cp-empty{padding:34px 16px;text-align:center;color:var(--muted,#94a3b8);font-size:13px}
.cp-empty span{font-size:34px;display:block;margin-bottom:6px}
.cp-slide{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:10500;width:min(430px,calc(100vw - 24px));background:var(--surface-solid,#1e293b);border:1px solid rgba(99,102,241,.4);border-radius:16px;box-shadow:0 18px 50px rgba(2,6,23,.5);padding:14px 16px;color:var(--text,#f1f5f9);font-family:var(--font-ar,'Cairo',sans-serif);animation:cpSlide .4s cubic-bezier(.2,.9,.3,1.2)}
.cp-slide.out{animation:cpSlideOut .25s forwards}
.cp-srow{display:flex;gap:10px;align-items:flex-start}
.cp-srow b{font-size:14px}.cp-srow p{font-size:12.5px;color:var(--text-2,#cbd5e1);margin-top:2px;line-height:1.7}
@keyframes cpPop{from{opacity:0;transform:translateY(-10px) scale(.97)}to{opacity:1;transform:none}}
@keyframes cpSlide{from{opacity:0;transform:translate(-50%,-24px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes cpSlideOut{to{opacity:0;transform:translate(-50%,-18px)}}
.cp-sres{max-height:52vh;overflow-y:auto;margin-top:12px;scrollbar-width:thin;scrollbar-color:#7b7bf3 rgba(123,123,243,.08)}
.cp-sres::-webkit-scrollbar{width:8px}
.cp-sres::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#7b7bf3,#a5a5ff);border-radius:99px}
.cp-sgroup{font-size:11.5px;font-weight:800;color:var(--muted,#94a3b8);margin:12px 0 6px}
.cp-srow2{display:flex;align-items:center;gap:10px;padding:9px 10px;border:1px solid var(--border,rgba(148,163,184,.14));border-radius:11px;margin-bottom:6px;background:var(--surface,rgba(30,41,59,.55));flex-wrap:wrap}
.cp-srow2 .nm{flex:1;min-width:120px}.cp-srow2 .nm b{font-size:13px;display:block}.cp-srow2 .nm span{font-size:11px;color:var(--muted,#94a3b8)}
.cp-viewas{position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:10400;display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:center;max-width:calc(100vw - 24px);padding:10px 16px;border-radius:999px;background:linear-gradient(135deg,rgba(245,158,11,.95),rgba(239,68,68,.9));color:#231402;font-family:var(--font-ar,'Cairo',sans-serif);font-size:13px;font-weight:800}
.cp-viewas button{border:none;border-radius:999px;padding:6px 16px;background:#231402;color:#ffd9a8;font-family:inherit;font-weight:800;font-size:12.5px;cursor:pointer}
.cp-offline{position:fixed;bottom:14px;inset-inline-start:14px;z-index:10350;display:flex;align-items:center;gap:8px;padding:9px 15px;border-radius:999px;background:linear-gradient(135deg,#f59e0b,#ef4444);color:#231402;font-family:var(--font-ar,'Cairo',sans-serif);font-size:12.5px;font-weight:800}
.sm-err{border:1px solid rgba(239,68,68,.45);background:rgba(239,68,68,.08);border-radius:var(--radius,16px);padding:26px 20px;text-align:center;color:var(--text,#f1f5f9);font-family:var(--font-ar,'Cairo',sans-serif)}
.sm-err .ico{font-size:36px;display:block;margin-bottom:8px}
.sm-err b{font-size:15px}
.sm-err p{color:var(--muted,#94a3b8);font-size:12.5px;margin:8px auto 14px;max-width:52ch;line-height:1.8;word-break:break-word}
.sm-err button{padding:9px 22px;border-radius:10px;border:none;background:linear-gradient(135deg,var(--color-primary,#6366f1),var(--primary-dark,#4f46e5));color:#fff;font-weight:800;font-family:inherit;cursor:pointer}
.ro-off{display:none!important}
.cp-platforms{margin-bottom:14px}
.ef-geo-nav{display:flex;align-items:center;gap:9px;width:100%;padding:11px 13px;border-radius:12px;border:1px solid rgba(34,211,238,.3);background:linear-gradient(135deg,rgba(34,211,238,.14),rgba(124,109,242,.07));color:#67e8f9;font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;transition:.16s;margin-top:6px;text-align:start}
.ef-geo-nav:hover{border-color:rgba(34,211,238,.55);transform:translateY(-2px)}
`;
function ensureCss(){
  if(!document.getElementById('efCommonCss')){ const s=document.createElement('style'); s.id='efCommonCss'; s.textContent=CSS; document.head.appendChild(s); }
  if(!document.getElementById('efMobileCss')){ const l=document.createElement('link'); l.id='efMobileCss'; l.rel='stylesheet'; l.href=MOBILE_CSS; document.head.appendChild(l); }
}
const initials=n=>String(n||'?').trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('');
const norm=s=>String(s??'').toLowerCase().replace(/[\s\-.]/g,'');
function ago(t){ const s=Math.max(1,Math.floor((Date.now()-(t||0))/1000)); if(s<60) return 'الآن'; if(s<3600) return 'من '+Math.floor(s/60)+' د'; if(s<86400) return 'من '+Math.floor(s/3600)+' س'; return new Date(t).toLocaleDateString('ar-EG'); }
const TYPE_ICO={info:'ℹ️',success:'✅',warning:'⚠️',danger:'⛔',payment:'💰',attendance:'📸',points:'✨',exam:'📝',store:'🎁'};
async function copyText(t){ try{ await navigator.clipboard.writeText(t); }catch{ const ta=document.createElement('textarea'); ta.value=t; ta.style.cssText='position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); try{document.execCommand('copy');}catch{} ta.remove(); } toast.success('اتنسخ 📋'); }
function beep(){ try{ const C=window.AudioContext||window.webkitAudioContext; if(!C) return; beep.ctx=beep.ctx||new C(); const c=beep.ctx; if(c.state==='suspended') c.resume().catch(()=>{}); const o=c.createOscillator(),g=c.createGain(); o.type='sine'; o.frequency.setValueAtTime(880,c.currentTime); o.frequency.setValueAtTime(1174.66,c.currentTime+.09); g.gain.setValueAtTime(.0001,c.currentTime); g.gain.exponentialRampToValueAtTime(.07,c.currentTime+.02); g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+.35); o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime+.4); }catch{} }

function initRail(){
  const sb=document.querySelector('.ef-sidebar'); if(!sb) return;
  let on=false; try{ on=localStorage.getItem(RAIL_KEY)==='1'; }catch{}
  let btn=document.querySelector('[data-rail-toggle]');
  if(!btn){ btn=document.createElement('button'); btn.type='button'; btn.setAttribute('data-rail-toggle',''); }
  btn.className='ef-rail-btn'; btn.innerHTML='<span class="ri">⇥</span>';
  if(btn.parentElement!==document.body) document.body.appendChild(btn);
  ['position','left','right','top','bottom','inset','insetInlineStart','insetInlineEnd','margin','marginLeft','marginRight','transform'].forEach(p=>{ btn.style[p]=''; });
  const mq=matchMedia('(max-width: 1024px)');
  const track=()=>{ if(mq.matches){ btn.style.display='none'; return; } btn.style.display=''; document.documentElement.style.setProperty('--rail-x',Math.round(sb.getBoundingClientRect().width)+'px'); };
  const apply=()=>{ document.body.classList.toggle('ef-rail',on); btn.title=on?'فتح القائمة':'طي القائمة'; track(); };
  let raf=0,until=0;
  const glide=()=>{ track(); if(performance.now()<until) raf=requestAnimationFrame(glide); else raf=0; };
  const kick=()=>{ until=performance.now()+460; if(!raf) raf=requestAnimationFrame(glide); };
  btn.onclick=()=>{ on=!on; try{localStorage.setItem(RAIL_KEY,on?'1':'0');}catch{} apply(); kick(); };
  apply();
  try{ new ResizeObserver(track).observe(sb); }catch{}
  sb.addEventListener('transitionend',track);
  addEventListener('resize',track);
  setTimeout(track,150); setTimeout(track,700);
}
function activeNav(){ return document.querySelector(NAV_SEL.split(', ').map(s=>s+'.active').join(', ')); }
function initVerify(user){
  if(!STAFF.includes(user?.role)) return;
  const title=document.getElementById('pageTitle'); if(!title) return;
  let btn=document.querySelector('[data-verify]');
  if(!btn){ btn=document.createElement('button'); btn.type='button'; btn.className='ef-verify'; btn.setAttribute('data-verify',''); btn.hidden=true;
    btn.innerHTML='<span class="vi">✅</span><span class="vt">تم التحقق</span><span class="vn num">0</span>'; title.insertAdjacentElement('afterend',btn); }
  const read=()=>{ const nav=activeNav(); if(!nav) return {nav:null,n:0}; let n=0;
    nav.querySelectorAll(DOT_SEL).forEach(d=>{ const v=parseInt(String(d.textContent||'').replace(/[^\d]/g,''),10); if(Number.isFinite(v)&&v>0&&getComputedStyle(d).display!=='none') n+=v; });
    return {nav,n}; };
  const paint=()=>{ const {n}=read(); if(n>0){ btn.hidden=false; btn.classList.remove('done','leaving'); btn.querySelector('.vn').textContent=n>99?'99+':String(n); } else if(!btn.classList.contains('leaving')) btn.hidden=true; };
  btn.onclick=()=>{ const {nav,n}=read(); if(!nav||!n) return; const id=nav.dataset.nav||'';
    if(id){ try{ enterSection(id); }catch{} }
    nav.querySelectorAll(DOT_SEL).forEach(d=>{ d.textContent=''; d.style.display='none'; });
    document.querySelectorAll('[data-dot="'+id+'"]').forEach(d=>{ d.textContent=''; d.style.display='none'; });
    btn.classList.add('done'); btn.querySelector('.vt').textContent='تم ✓'; btn.querySelector('.vn').textContent='0';
    confetti(45); toast.success('تم التحقق ✅'); btn.classList.add('leaving');
    setTimeout(()=>{ btn.hidden=true; btn.classList.remove('done','leaving'); btn.querySelector('.vt').textContent='تم التحقق'; },260); };
  paint();
  const nav=document.getElementById('sideNav');
  if(nav){ try{ new MutationObserver(paint).observe(nav,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','style']}); }catch{} }
  document.addEventListener('ef:section-change',()=>setTimeout(paint,150));
}
async function initCloudChip(user){
  document.querySelectorAll('[data-cloud-chip]').forEach(n=>n.remove());
  if(!STAFF.includes(user?.role)) return;
  const host=document.querySelector('.ad-top-actions, .as-top-actions, .tc-top-actions, .ef-topbar');
  if(!host||host.querySelector('[data-cloud-chip]')) return;
  const a=document.createElement('a');
  a.className='ef-cloud'; a.setAttribute('data-cloud-chip','');
  a.href=new URL('../../pages/cloud.html',import.meta.url).href;
  host.prepend(a);
  try{ const cloud=await import('../core/cloud.js');
    cloud.watch(s=>{ const cls=s.connected&&s.pinned?'ok':s.connected?'warn':'bad';
      a.className='ef-cloud '+cls;
      a.innerHTML='<span class="cd"></span>'+(s.connected&&s.pinned?'☁️ سحابة':s.connected?'⚠️ ثبّت':'⛔ مقطع'); });
    cloud.startKeepAlive(150000);
  }catch{ a.className='ef-cloud bad'; a.innerHTML='<span class="cd"></span>⛔'; }
}
async function initGeoNav(user){
  if(!STAFF.includes(user?.role)) return;
  const nav=document.getElementById('sideNav'); if(!nav||nav.querySelector('[data-geo-nav]')) return;
  const b=document.createElement('button');
  b.className='ef-geo-nav'; b.setAttribute('data-geo-nav','');
  b.innerHTML='<span>📍</span><b>الموقع الجغرافي</b>';
  nav.appendChild(b);
  b.onclick=async()=>{
    const el=document.getElementById('sectionRoot'); if(!el) return;
    document.querySelectorAll(NAV_SEL).forEach(n=>n.classList.remove('active'));
    const t=document.getElementById('pageTitle'); if(t) t.textContent='📍 الموقع الجغرافي';
    el.innerHTML='<div class="card"><div class="skeleton" style="height:20px;width:38%;margin-bottom:14px"></div><div class="skeleton" style="height:130px"></div></div>';
    try{ const m=await import('../ui/assistant/geo-hub.js'); await safeMount('الموقع الجغرافي',m.mountGeoHub,el,{user}); }
    catch(e){ await safeMount('الموقع الجغرافي',()=>{ throw e; },el,{}); }
  };
}
async function initGradeWarning(user){
  if(!STAFF.includes(user?.role)) return;
  const host=document.getElementById('sectionRoot'); if(!host) return;
  try{ const m=await import('../domain/enrollment-guard.js'); m.mountGradeWarning(host); }catch(e){ console.info('[guard]',e?.message); }
}
export function applyReadOnly(el,user){
  if(!el||(user||auth.getCurrentUser())?.role!=='admin') return;
  el.querySelectorAll(WRITE_HOOKS.map(h=>`[${h}]`).join(',')).forEach(n=>{
    if(n.tagName==='A'&&(n.getAttribute('href')||'').startsWith('#')) return;
    n.classList.add('ro-off'); if('disabled' in n) n.disabled=true; });
}
async function injectPlatforms(el,user){
  if(!el||user?.role!=='student'||el.querySelector('.cp-platforms')) return;
  try{ const m=await import('../ui/family/platform-links.js'); if(!m.platformsReady().length) return;
    const host=document.createElement('div'); host.className='cp-platforms'; el.prepend(host);
    m.mountPlatformLinks(host,{student:user,note:false}); }catch{}
}
export async function bootPage({ roles=[] }={}){
  initCore();
  await initDatabase();
  try{ const cloud=await import('../core/cloud.js'); await cloud.autoEnsure(); }catch(e){ console.info('[cloud]',e?.message); }
  // ── layer order: secrets (innermost) → live (outermost). Each captures raw accessors. ──
  let secrets=null;
  try{ secrets=await import('../core/secrets.js'); secrets.initSecrets(repo); }catch(e){ console.info('[secrets]',e?.message); }
  try{ const l=await import('../core/live.js'); l.initLive(repo); }catch(e){ console.info('[live]',e?.message); }
  const user=auth.requireRole(roles);
  if(!user) return null;
  if(secrets){ try{ secrets.setViewer(user); await secrets.warm(repo); await secrets.sealAllPlain(); }catch(e){ console.info('[secrets]',e?.message); } }
  ensureCss(); initTooltips();
  try{ initImageGuard(); }catch{}
  try{ const m=await import('../domain/admin-controls.js'); m.initRewardWatch(); }catch(e){ console.info('[rewards]',e?.message); }
  sync.initSync().then(()=>{ try{ initSyncUi(user); }catch{} }).catch(e=>console.info('[sync]',e?.message));
  try{ initRail(); }catch(e){ console.error('[rail]',e); }
  try{ initVerify(user); }catch(e){ console.error('[verify]',e); }
  try{ await initCloudChip(user); }catch{}
  try{ await initGeoNav(user); }catch{}
  try{ await initGradeWarning(user); }catch{}
  try{ initUserChip(user); }catch(e){ console.error('[chip]',e); }
  try{ initLogout(); }catch{}
  try{ initSidebar(); }catch(e){ console.error('[sidebar]',e); }
  try{ initViewAsBar(user); }catch{}
  try{ await initBell(user); }catch(e){ console.error('[bell]',e); }
  try{ initNotifyModals(user); }catch{}
  try{ initSearch(user); }catch{}
  try{ initScan(user); }catch{}
  try{ startAutoDigest(user); }catch{}
  push.init(user).catch(e=>console.info('[push]',e?.message));
  window._pageReady=true;
  return { user, repo, auth };
}
function initSyncUi(user){
  if(!STAFF.includes(user?.role)) return;
  const host=document.querySelector('.as-top-actions, .ad-top-actions, .tc-top-actions');
  if(host&&!host.querySelector('[data-sync-badge]')) mountSyncBadge(host);
  const paint=()=>{ const s=sync.status(); let bar=document.getElementById('cpOffline');
    if(!(!s.online||s.pending>0)){ bar?.remove(); return; }
    if(!bar){ bar=document.createElement('div'); bar.id='cpOffline'; bar.className='cp-offline'; document.body.appendChild(bar); }
    bar.innerHTML=!s.online?'<span>📴</span> أوفلاين — الشغل محفوظ':`<span>⏳</span> ${s.pending} مستنية`; };
  sync.onChange(paint);
}
function initUserChip(user){
  const el=document.querySelector('[data-user-chip]'); if(!el) return;
  el.innerHTML=`<span class="avatar" style="width:32px;height:32px;font-size:12px">${esc(initials(user.name))}</span><span class="uc-txt" style="display:flex;flex-direction:column;line-height:1.3"><b style="font-size:12.5px">${esc(user.name)}</b><span style="font-size:10.5px;color:var(--muted)">${ROLE_LABELS[user.role]||user.role}</span></span>`;
  el.style.cssText+='display:inline-flex;align-items:center;gap:8px;min-width:0';
}
function initLogout(){
  document.querySelectorAll('[data-logout]').forEach(b=>b.onclick=()=>openModal({ title:'تسجيل الخروج', bodyHtml:modalNote('هتقفل جلستك وترجع لصفحة الدخول.'), submitLabel:'خروج 👋', onSubmit:(d,close)=>{ close(true); auth.endViewAs(); auth.logout(); auth.goLogin(); } }));
}
function initScan(user){
  if(!['assistant','teacher'].includes(user.role)){ document.querySelectorAll('[data-scan]').forEach(b=>b.remove()); return; }
  document.querySelectorAll('[data-scan]').forEach(b=>b.onclick=async()=>{
    try{ const m=await import('../ui/assistant/scanner.js'); m.openScanShortcut({camera:true}); }catch(e){ toast.error('السكان مش متاح: '+e.message); } });
}
function initSidebar(){
  const sb=document.querySelector('.ef-sidebar'), btn=document.querySelector('[data-menu]');
  if(!sb||!btn) return;
  const mq=matchMedia('(max-width: 1024px)');
  let ov=document.getElementById('efOverlay');
  if(!ov){ ov=document.createElement('div'); ov.id='efOverlay'; ov.className='ef-overlay'; document.body.appendChild(ov); }
  let closeBtn=sb.querySelector('[data-nav-close]');
  if(!closeBtn){ closeBtn=document.createElement('button'); closeBtn.type='button'; closeBtn.className='ef-nav-close'; closeBtn.setAttribute('data-nav-close',''); closeBtn.textContent='✕'; sb.appendChild(closeBtn); }
  const isOpen=()=>sb.classList.contains('open');
  const sync2=()=>{ btn.setAttribute('aria-expanded',String(mq.matches&&isOpen())); if(mq.matches) sb.setAttribute('aria-hidden',String(!isOpen())); else sb.removeAttribute('aria-hidden'); };
  const open=()=>{ if(!mq.matches) return; sb.classList.add('open'); ov.classList.add('show'); document.body.classList.add('ef-nav-open'); sync2(); };
  const close=()=>{ if(!isOpen()) return; sb.classList.remove('open'); ov.classList.remove('show'); document.body.classList.remove('ef-nav-open'); sync2(); };
  btn.onclick=()=>(isOpen()?close():open());
  closeBtn.onclick=close; ov.onclick=close;
  sb.addEventListener('click',e=>{ if(e.target.closest(NAV_SEL)) close(); });
  addEventListener('hashchange',close);
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&isOpen()) close(); });
  const onMq=()=>{ if(!mq.matches){ sb.classList.remove('open'); ov.classList.remove('show'); document.body.classList.remove('ef-nav-open'); } sync2(); };
  mq.addEventListener?mq.addEventListener('change',onMq):mq.addListener(onMq);
  sync2();
}
function initViewAsBar(user){
  const origin=auth.viewAsOrigin();
  if(!origin||origin.userId===user.id||document.getElementById('cpViewAs')) return;
  const bar=document.createElement('div'); bar.id='cpViewAs'; bar.className='cp-viewas';
  bar.innerHTML=`<span>👁 بتتصفح كـ <b>${esc(user.name)}</b></span><button type="button" data-va-return>رجوع ↩</button>`;
  document.body.appendChild(bar);
  bar.querySelector('[data-va-return]').onclick=()=>{ try{ const me=auth.returnFromViewAs(); location.assign(auth.routeFor(me?.role||'admin')); }catch(e){ toast.error(e.message); } };
}
export async function initBell(user){
  const bell=document.querySelector('[data-bell]'); if(!bell) return;
  ensureCss(); bell.classList.add('cp-bell');
  let panel=null;
  const refreshBadge=()=>{ const c=notify.unreadCount(user); bell.innerHTML='🔔'+(c?`<span class="cp-badge num">${c>99?'99+':c}</span>`:''); };
  const closePanel=()=>{ if(panel){ panel.remove(); panel=null; } };
  const renderPanel=()=>{ if(!panel) return;
    const list=notify.listFor(user), s=notify.getSettings(user.id), staff=STAFF.includes(user.role);
    panel.querySelector('.cp-plist').innerHTML=list.length?list.slice(0,40).map(n=>`<div class="cp-item ${notify.isRead(n,user.id)?'read':'unread'}"><div class="cp-itop"><span class="cp-iico">${TYPE_ICO[n.type]||'🔔'}</span><div style="flex:1;min-width:0"><b>${esc(n.title||'إشعار')}</b><p>${esc(n.message||'')}</p><div class="cp-time">${ago(n.at)}</div></div></div>
      <div class="cp-iacts"><button class="cp-ia" data-open="${esc(n.id)}">افتح ↗</button><button class="cp-ia" data-later="${esc(n.id)}">⏰ لاحقاً</button>${!notify.isRead(n,user.id)?`<button class="cp-ia" data-done="${esc(n.id)}">✓ تم</button>`:''}${staff?`<button class="cp-ia" data-wa="${esc(n.id)}">💬</button>`:''}</div></div>`).join(''):'<div class="cp-empty"><span>🎉</span>مفيش إشعارات دلوقتي</div>';
    const snd=panel.querySelector('[data-sound]'); if(snd) snd.textContent=s.sound===false?'🔕':'🔔'; };
  const openPanel=()=>{ closePanel();
    panel=document.createElement('div'); panel.className='cp-panel';
    panel.innerHTML=`<div class="cp-phead"><b>🔔 الإشعارات</b><button class="cp-pbtn" data-sound>🔔</button><button class="cp-pbtn" data-readall>قراءة الكل</button><button class="cp-pbtn" data-clearall>مسح</button><button class="cp-pbtn" data-close>✕</button></div><div class="cp-plist"></div>`;
    document.body.appendChild(panel); renderPanel();
    panel.onclick=e=>{ const t=e.target;
      if(t.closest('[data-close]')) return closePanel();
      if(t.closest('[data-sound]')){ const s=notify.getSettings(user.id); notify.saveSettings(user.id,{sound:s.sound===false}); return renderPanel(); }
      if(t.closest('[data-readall]')){ notify.markAllRead(user); return; }
      if(t.closest('[data-clearall]')) return openModal({ title:'مسح الإشعارات', bodyHtml:modalNote('هيتمسح كل إشعاراتك.'), submitLabel:'مسح 🗑️', onSubmit:(d,close)=>{ notify.clearAll(user); close(true); } });
      const o=t.closest('[data-open]'), l=t.closest('[data-later]'), dn=t.closest('[data-done]'), w=t.closest('[data-wa]');
      try{
        if(o){ const n=repo.get('notifications',o.dataset.open); notify.markRead(o.dataset.open); if(n) location.href=notify.linkFor(n); }
        else if(l){ notify.snooze(l.dataset.later,60); toast.info('هيفكّرك بعد ساعة ⏰'); }
        else if(dn){ notify.done(dn.dataset.done); }
        else if(w){ const n=repo.get('notifications',w.dataset.wa); if(n) window.open('https://wa.me/?text='+encodeURIComponent(notify.waText(n)),'_blank','noopener'); }
      }catch(err){ toast.error(err.message); } }; };
  bell.onclick=()=>panel?closePanel():openPanel();
  document.addEventListener('mousedown',e=>{ if(panel&&!panel.contains(e.target)&&!bell.contains(e.target)) closePanel(); });
  EventBus.subscribe('notify:new',()=>{ refreshBadge(); renderPanel(); });
  EventBus.subscribe('notify:changed',()=>{ refreshBadge(); renderPanel(); });
  refreshBadge();
}
function initNotifyModals(user){
  ensureCss();
  EventBus.subscribe('notify:new',n=>{
    if(!n||!notify.forUser(n,user)) return;
    const s=notify.getSettings(user.id);
    push.display(n,s).catch(()=>{});
    if(document.hidden) return;
    if(s.sound!==false) beep();
    const ex=document.querySelectorAll('.cp-slide'); if(ex.length>=2) ex[0].remove();
    const el=document.createElement('div'); el.className='cp-slide';
    el.style.top=(14+document.querySelectorAll('.cp-slide').length*96)+'px';
    el.innerHTML=`<div class="cp-srow"><span style="font-size:22px">${TYPE_ICO[n.type]||'🔔'}</span><div style="flex:1;min-width:0"><b>${esc(n.title||'إشعار جديد')}</b><p>${esc(n.message||'')}</p></div></div><div class="cp-iacts"><button class="cp-ia" data-sopen>افتح ↗</button><button class="cp-ia" data-slater>⏰ لاحقاً</button><button class="cp-ia" data-sdone>✓ تم</button></div>`;
    document.body.appendChild(el);
    const kill=()=>{ clearTimeout(el._t); el.classList.add('out'); setTimeout(()=>el.remove(),250); };
    el._t=setTimeout(kill,8000);
    el.onclick=e=>{ const t=e.target; try{ if(t.closest('[data-sopen]')){ if(n.id) notify.markRead(n.id); kill(); location.href=notify.linkFor(n); } else if(t.closest('[data-slater]')){ if(n.id) notify.snooze(n.id,60); kill(); } else if(t.closest('[data-sdone]')){ if(n.id) notify.done(n.id); kill(); } }catch{ kill(); } }; });
}
function initSearch(user){
  const btns=[...document.querySelectorAll('[data-search]')];
  if(!STAFF.includes(user.role)){ btns.forEach(b=>b.remove()); return; }
  document.addEventListener('keydown',e=>{ if((e.ctrlKey||e.metaKey)&&String(e.key).toLowerCase()==='k'){ e.preventDefault(); openSearch(user); } });
  btns.forEach(b=>b.onclick=()=>openSearch(user));
}
export function openSearch(user=auth.getCurrentUser()){
  ensureCss();
  openModal({ title:'🔎 بحث شامل', wide:true, submitLabel:false,
    bodyHtml:modalNote('بحث في نطاقك. <b>Ctrl/Cmd + K</b>.')+`<input id="cpSearchQ" class="input" placeholder="اكتب حرفين على الأقل…" autocomplete="off"><div class="cp-sres" id="cpSearchRes"><div class="cp-empty"><span>⌨️</span>ابدأ كتابة</div></div>`,
    onOpen:R=>{ const q=R.querySelector('#cpSearchQ'), res=R.querySelector('#cpSearchRes'); let t=0;
      q.oninput=()=>{ clearTimeout(t); t=setTimeout(()=>runSearch(q.value,res,user),200); };
      res.onclick=e=>{ const c=e.target.closest('[data-copy]'); if(c) copyText(c.dataset.copy); };
      setTimeout(()=>q.focus(),80); } });
}
function runSearch(query,res,user){
  const k=norm(query);
  if(k.length<2){ res.innerHTML='<div class="cp-empty"><span>⌨️</span>اكتب حرفين على الأقل…</div>'; return; }
  const users=studentsInScope(user).filter(u=>norm(u.name).includes(k)||norm(u.code).includes(k)||String(u.phone||'').includes(k)).slice(0,12);
  const groups=groupsInScope(user).filter(g=>norm(g.name).includes(k)||norm(g.center).includes(k)).slice(0,8);
  if(!users.length&&!groups.length){ res.innerHTML=`<div class="cp-empty"><span>🤷</span>مفيش نتائج لـ «${esc(query)}»</div>`; return; }
  let html='';
  if(users.length) html+='<div class="cp-sgroup">👥 الطلاب</div>'+users.map(u=>`<div class="cp-srow2"><span class="avatar" style="width:32px;height:32px;font-size:12px">${esc(initials(u.name))}</span><div class="nm"><b>${esc(u.name)}</b><span class="num">${esc(u.code||'')} · ${esc(u.phone||'')}</span></div>${u.code?`<button class="cp-ia" data-copy="${esc(u.code)}">📋</button>`:''}</div>`).join('');
  if(groups.length) html+='<div class="cp-sgroup">🗂️ المجموعات</div>'+groups.map(g=>`<div class="cp-srow2"><span style="font-size:18px">🗂️</span><div class="nm"><b>${esc(g.name)}</b><span>${esc(g.grade||'')} · ${esc(g.center||'')}</span></div><button class="cp-ia" data-copy="${esc(g.name)}">📋</button></div>`).join('');
  res.innerHTML=html;
}
export async function safeMount(name,fn,el,...args){
  if(!el) return false;
  ensureCss();
  const user=auth.getCurrentUser();
  try{ await fn(el,...args); applyReadOnly(el,user); await injectPlatforms(el,user); return true; }
  catch(err){
    console.error('[safeMount]',name,err);
    el.innerHTML=`<div class="sm-err"><span class="ico">🧩</span><b>قسم «${esc(name)}» حصل فيه خطأ</b><p>${esc(err?.message||err)}</p><button type="button" data-retry>🔄 إعادة</button></div>`;
    const r=el.querySelector('[data-retry]'); if(r) r.onclick=()=>safeMount(name,fn,el,...args);
    return false;
  }
}
export function makeRefresh(mountFn,ms=350){ let t=0; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>{ try{ mountFn(...a); }catch(e){ console.error('[refresh]',e); } },ms); }; }
export function bindRefresh(events,mountFn,ms=350){
  const fn=makeRefresh(mountFn,ms);
  const offs=events.map(ev=>EventBus.subscribe(ev,fn));
  offs.push(EventBus.subscribe('sync:remote',fn));
  return ()=>offs.forEach(off=>off());
}