// Parent boot — same welcome/alerts pipeline as the student, parent-worded copy.
import { bootPage, safeMount } from './common-page.js';
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { esc } from '../ui/components/modal.js';
import { childrenOf } from '../domain/assignments.js';
import { initImageGuard } from '../core/images.js';
import { changedSince, enterSection, paintBadge, ensureCss as actCss } from '../ui/components/activity.js';
import { setViewMode } from '../domain/scan-access.js';

const SECTIONS = [
  { id:'home', icon:'🏠', label:'نظرة عامة', mod:'../ui/portal/parent-home.js', fns:['mountParentHome'] },
  { id:'attendance', icon:'📸', label:'المواظبة', mod:'../ui/family/attendance-rating.js', fns:['mountAttendanceView','mountParentAttendance'] },
  { id:'grades', icon:'📊', label:'الدرجات', mod:'../ui/portal/portal-content.js', fns:['mountGradesView'] },
  { id:'posts', icon:'📋', label:'السبورات', mod:'../ui/portal/portal-content.js', fns:['mountPostsView'] },
  { id:'payments', icon:'💰', label:'المدفوعات', mod:'../ui/portal/portal-content.js', fns:['mountPaymentsView'] },
  { id:'settings', icon:'⚙️', label:'إعداداتي', chain:[
      { mod:'../ui/portal/settings-page.js', fns:['mountSettingsPage','mountParentSettings','mountStudentSettings'] },
      { mod:'../ui/portal/portal-content.js', fns:['mountAccountSettings'] }
    ] }
];
const EVENT_MAP = {
  'users:changed':['home','attendance','settings'], 'groups:changed':['home','attendance'],
  'assignment:changed':['home','attendance'], 'attendance:pending':['home','attendance'],
  'attendance:checkin':['home','attendance'], 'disputes:changed':['attendance'],
  'payment:recorded':['home','payments'], 'cycle:changed':['home','payments'],
  'grades:approved':['home','grades'], 'content:changed':['posts'],
  'images:changed':['home','settings'], 'settings:changed':['settings'], 'sync:remote':['*']
};
let ctx=null, kids=[], active='home', entered=null, mounting=false, timer=0, stopAlerts=null;
const pending=new Set();
const root=()=>document.getElementById('sectionRoot');
const idle=fn=>(window.requestIdleCallback?requestIdleCallback(fn,{timeout:1200}):setTimeout(fn,60));
const stampOf=d=>Number(d?.updatedAt||d?.at||0)||(d?.date?new Date(d.date+'T12:00:00').getTime():0);
window._pageReady=true;
(function shell(){ const el=root(); if(el&&!el.children.length) el.innerHTML='<div class="card"><div class="skeleton" style="height:20px;width:40%;margin-bottom:12px"></div><div class="skeleton" style="height:120px"></div></div>'; })();
main();
async function main(){
  ctx = await bootPage({ roles:['parent','student'] });
  if(!ctx) return;
  actCss();
  try{ initImageGuard(); }catch{}
  const q=new URLSearchParams(location.search);
  const childId=q.get('child');
  kids = ctx.user.role==='parent' ? childrenOf(ctx.user) : [ctx.user];
  if(childId){
    const c=repo.get('users',childId);
    if(c) kids=[c,...kids.filter(k=>k.id!==childId)];
  }
  window.__efParentKids = kids;
  try{ setViewMode('parent'); }catch{}
  buildNav();

  // full-screen alerts for the first child, parent-worded
  try{
    const a=await import('../ui/portal/priority-alerts.js');
    if(stopAlerts) stopAlerts();
    const target = kids[0];
    if(target) stopAlerts = a.watchPriorityAlerts({ user: target, parent: true });
  }catch(e){ console.info('[alerts]',e?.message); }

  addEventListener('hashchange', fromHash);
  for(const ev of Object.keys(EVENT_MAP)){
    EventBus.subscribe(ev, ()=>{
      for(const s of EVENT_MAP[ev]) pending.add(s);
      clearTimeout(timer);
      timer=setTimeout(()=>{
        const hit=pending.has('*')||pending.has(active);
        pending.clear();
        if(!hit) return;
        if(document.querySelector('.efx-backdrop')){ pending.add(active); setTimeout(()=>{ if(!document.querySelector('.efx-backdrop')) mountActive(); },900); return; }
        mountActive();
      },600);
    });
  }
  await fromHash();
  idle(paintDots);
}
function paintDots(){
  const cols=['users','groups','attendance','payments','examAttempts','classPosts','cycles','disputes'];
  const idx=new Map();
  for(const c of cols){ let rows=[]; try{ rows=repo.list(c); }catch{} idx.set(c,rows.map(stampOf)); }
  for(const s of SECTIONS){
    const el=document.querySelector('[data-dot="'+s.id+'"]'); if(!el) continue;
    const since=changedSince(s.id); let n=0;
    for(const arr of idx.values()) for(const t of arr) if(t>since) n++;
    paintBadge(el, s.id==='home'?0:Math.min(n,99));
  }
}
function buildNav(){
  const nav=document.getElementById('sideNav'); if(!nav) return;
  const label = ctx.user.role==='parent' ? `${kids.length} ${kids.length===1?'ابن':'أبناء'}` : 'وضع ولي الأمر';
  nav.innerHTML=`<div class="ps-navhead" style="padding:11px 13px;border-radius:13px;background:linear-gradient(135deg,rgba(124,109,242,.2),rgba(34,211,238,.08));border:1px solid rgba(124,109,242,.34);margin-bottom:6px">
      <b style="display:block;font-size:13px;font-weight:900;color:#f0f3ff">${esc(kids[0]?.name||ctx.user.name)}</b>
      <span style="display:inline-block;margin-top:5px;font-size:10px;font-weight:800;padding:2px 10px;border-radius:99px;background:rgba(52,211,153,.18);color:#4ade80">${esc(label)}</span></div>`+
    SECTIONS.map(s=>`<button class="ps-nav" data-nav="${s.id}" title="${esc(s.label)}"><span>${s.icon}</span><b>${esc(s.label)}</b><i class="ps-dot" data-dot="${s.id}"></i></button>`).join('');
  nav.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>{ location.hash='#'+b.dataset.nav; });
}
async function fromHash(){ const id=(location.hash||'#home').slice(1); active=SECTIONS.some(s=>s.id===id)?id:'home'; await mountActive(); }
async function mountActive(){
  if(mounting) return; mounting=true;
  try{
    document.dispatchEvent(new CustomEvent('ef:section-change'));
    const sec=SECTIONS.find(s=>s.id===active)||SECTIONS[0];
    document.querySelectorAll('.ps-nav').forEach(b=>b.classList.toggle('active',b.dataset.nav===active));
    const t=document.getElementById('pageTitle'); if(t) t.textContent=sec.icon+' '+sec.label;
    if(entered!==active){ enterSection(active); entered=active; }
    const el=root(); if(!el) return;
    el.innerHTML='<div class="card"><div class="skeleton" style="height:20px;width:38%;margin-bottom:14px"></div><div class="skeleton" style="height:130px"></div></div>';
    const opts={ user:kids[0]||ctx.user, kids, studentId:kids[0]?.id, sid:kids[0]?.id, parent:true, onChanged:()=>mountActive() };
    const chain = sec.chain || [{ mod:sec.mod, fns:sec.fns }];
    let ok=false;
    for(const item of chain){
      try{
        const mod=await import(item.mod);
        const fn=item.fns.map(n=>mod[n]).find(f=>typeof f==='function');
        if(fn){ await safeMount(sec.label, fn, el, opts); ok=true; break; }
      }catch(e){ console.info('[parent]', item.mod, e?.message||e); }
    }
    if(!ok) await safeMount(sec.label, ()=>{
      el.innerHTML=`<div class="card empty"><span class="ico">${sec.icon}</span><b>قسم «${esc(sec.label)}» مش متاح دلوقتي</b>
        <div style="margin-top:12px"><button class="btn btn-primary btn-sm" data-h>🏠 نظرة عامة</button></div></div>`;
      el.querySelector('[data-h]')?.addEventListener('click',()=>{ location.hash='#home'; });
    }, el);
  } finally { mounting=false; }
}