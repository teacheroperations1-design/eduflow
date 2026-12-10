// Student shell — wires the one-time welcome and the full-screen priority alerts,
// keeps membership authoritative, and reacts to every live change without render storms.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { safeMount } from '../../boot/common-page.js';
import * as points from '../../domain/points.js';
import { ratingBadgeHTML } from '../family/attendance-rating.js';
import { studentGroups, leaderGroups, reconcileStudent, gradeMismatch } from '../../domain/enrollment-guard.js';
import { viewMode, needsWelcome } from '../../domain/scan-access.js';

const BASE = [
  { id:'home', icon:'🏠', label:'الرئيسية', mod:'./student-home.js', fns:['mountStudentHome'] },
  { id:'attendance', icon:'📸', label:'التزامي', mod:'../family/attendance-rating.js', fns:['mountAttendanceView','mountAttendanceRating'] },
  { id:'grades', icon:'📊', label:'درجاتي', mod:'./portal-content.js', fns:['mountGradesView'] },
  { id:'exams', icon:'📝', label:'امتحاناتي', mod:'./learn-pages.js', fns:['mountExamsPage','mountStudentExams'] },
  { id:'myschedule', icon:'🗓️', label:'جدولي', mod:'./learn-pages.js', fns:['mountMySchedule','mountSchedulePage'] },
  { id:'posts', icon:'📋', label:'السبورات', mod:'./portal-content.js', fns:['mountPostsView'] },
  { id:'payments', icon:'💰', label:'مدفوعاتي', mod:'./portal-content.js', fns:['mountPaymentsView'] },
  { id:'points', icon:'✨', label:'نقاطي', local:'points' },
  { id:'store', icon:'🎁', label:'المتجر', mod:'../store/store-hub.js', fns:['mountStudentStore','mountStoreHub'] },
  { id:'challenges', icon:'🎮', label:'التحديات', mod:'../challenges/challenges.js', fns:['mountChallenge','mountChallenges','mountStudentChallenges'] },
  { id:'teachers', icon:'🧑‍🏫', label:'أساتذتي', mod:'./learn-pages.js', fns:['mountTeachersPage','mountStudentTeachers'] },
  { id:'settings', icon:'⚙️', label:'إعداداتي', chain:[
      { mod:'./settings-page.js', fns:['mountSettingsPage','mountStudentSettings'] },
      { mod:'./portal-content.js', fns:['mountAccountSettings'] }
    ] }
];
const LEADER = { id:'leader', icon:'👑', label:'الليدر', mod:'./leader-panel.js', fns:['mountLeaderPanel'] };
const EVENTS = ['users:changed','groups:changed','assignment:changed','centers:changed','cycle:changed',
 'attendance:checkin','attendance:pending','payment:recorded','ledger:refresh','grades:approved','content:changed',
 'points:added','reward:granted','store:changed','disputes:changed','images:changed','settings:changed',
 'schedule:changed','notify:changed','sync:remote'];

let me=null, sections=[], active='home', mounting=false, timer=0;
let stopFloat=null, stopWelcome=null, stopAlerts=null, offs=[], iv=0, lastSig='';
const root=()=>document.getElementById('sectionRoot');
const fmt=n=>Number(n||0).toLocaleString('en-US');
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
export const leaderGroupsOf = sid => leaderGroups(sid);
function signature(){
  const gs=studentGroups(me.id), lead=leaderGroups(me.id);
  const gMax=gs.reduce((m,g)=>Math.max(m,num(g.updatedAt)),0);
  const exams=repo.query('exams',e=>e.published!==false&&gs.some(g=>g.id===e.groupId));
  const att=repo.query('examAttempts',a=>String(a.studentId)===String(me.id));
  return [gs.length,gMax,lead.length,lead.map(g=>g.id).join(','),exams.length,att.length,
    att.reduce((m,a)=>Math.max(m,num(a.releasedAt)),0),num(me.updatedAt),num(me.grade)].join('|');
}
function buildSections(){
  const lead=leaderGroups(me.id);
  sections = lead.length ? [...BASE.slice(0,8),LEADER,...BASE.slice(8)] : [...BASE];
  return lead;
}
export async function mountStudentShell(el, opts={}){
  me = opts.user || auth.getCurrentUser();
  if(!me){ el.innerHTML='<div class="card empty">سجّل دخول الأول</div>'; return; }
  if(me.role!=='student'){
    el.innerHTML=`<div class="card empty"><span class="ico">🎓</span>الحساب ده مش طالب.<div style="margin-top:12px"><a class="btn btn-primary" href="${pageUrl(auth.routeFor(me.role).replace(/^pages\//,''))}">افتح لوحتك</a></div></div>`;
    return;
  }
  try{ reconcileStudent(me.id); }catch{}
  me = repo.get('users', me.id) || me;
  buildSections(); buildNav();
  lastSig = signature();

  // ── one-time welcome (fires on ANY entry, not just barcode) ──
  try{
    const w = await import('./welcome-page.js');
    if(stopWelcome) stopWelcome();
    stopWelcome = w.watchWelcome({ user: me });
  }catch(e){ console.info('[welcome]', e?.message); }

  // ── full-screen priority alerts (after welcome closes) ──
  try{
    const a = await import('./priority-alerts.js');
    if(stopAlerts) stopAlerts();
    const parent = viewMode()==='parent';
    stopAlerts = a.watchPriorityAlerts({ user: me, parent });
  }catch(e){ console.info('[alerts]', e?.message); }

  // ── floating profile nudge ──
  try{
    const m = await import('./rewards-card.js');
    if(stopFloat) stopFloat();
    stopFloat = m.watchRewardsFloat({ user: me, studentId: me.id });
  }catch(e){ console.info('[nudge]', e?.message); }

  addEventListener('hashchange', fromHash);
  offs.forEach(f=>{ try{ f(); }catch{} }); offs=[]; clearInterval(iv);
  const react = () => {
    clearTimeout(timer);
    timer = setTimeout(()=>{
      if(document.querySelector('.efx-backdrop')) return;
      try{ reconcileStudent(me.id); }catch{}
      me = repo.get('users', me.id) || me;
      const sig = signature();
      if(sig === lastSig) return;
      lastSig = sig;
      const had = sections.some(s=>s.id==='leader');
      buildSections();
      const has = sections.some(s=>s.id==='leader');
      buildNav();
      if(had && !has && active==='leader'){ toast.info('اتشال منصب الليدر 👑'); location.hash='#home'; return; }
      mountActive();
    }, 400);
  };
  for(const ev of EVENTS) offs.push(EventBus.subscribe(ev, react));
  iv = setInterval(()=>{ if(!document.hidden) react(); }, 30000);
  offs.push(()=>clearInterval(iv));
  await fromHash();
}
function buildNav(){
  const nav=document.getElementById('sideNav'); if(!nav) return;
  const gs=studentGroups(me.id), lead=leaderGroups(me.id);
  const bad=gs.filter(g=>gradeMismatch(me,g));
  nav.innerHTML=`<div class="sd-navhead"><b>${esc(me.name)}</b><span class="num">${esc(me.code||'')}</span>${gs.length?`<em>${gs.length} مجموعة</em>`:'<em class="warn">مفيش مجموعة</em>'}${lead.length?`<em class="crown">👑 ليدر ${lead.length}</em>`:''}${bad.length?`<em class="warn">⚠️ ${bad.length} مش لصفك</em>`:''}</div>`+
    sections.map(s=>`<button class="sd-nav" data-nav="${s.id}" title="${esc(s.label)}"><span>${s.icon}</span><b>${esc(s.label)}</b>${s.id==='leader'?'<i class="sd-crown">👑</i>':''}</button>`).join('');
  nav.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>{ location.hash='#'+b.dataset.nav; });
}
async function fromHash(){
  let id=(location.hash||'#home').slice(1);
  if(id==='leader'&&!sections.some(s=>s.id==='leader')){ id='home'; location.hash='#home'; }
  active = sections.some(s=>s.id===id)?id:'home';
  await mountActive();
}
async function tryChain(el,list,opts){
  for(const item of list){
    try{ const mod=await import(item.mod);
      const fn=item.fns.map(n=>mod[n]).find(f=>typeof f==='function');
      if(fn){ await safeMount('قسم',fn,el,opts); return true; }
    }catch(e){ console.error('[shell]',item.mod,e?.message||e); }
  }
  return false;
}
async function mountActive(){
  if(mounting||!me) return;
  mounting=true;
  try{
    document.dispatchEvent(new CustomEvent('ef:section-change'));
    const sec=sections.find(s=>s.id===active)||sections[0];
    document.querySelectorAll('.sd-nav').forEach(b=>b.classList.toggle('active',b.dataset.nav===active));
    const t=document.getElementById('pageTitle'); if(t) t.textContent=sec.icon+' '+sec.label;
    const el=root(); if(!el) return;
    const opts={ user:me, studentId:me.id, sid:me.id, onChanged:()=>mountActive() };
    if(sec.local==='points'){ await safeMount(sec.label,()=>pointsView(el),el); return; }
    const ok=await tryChain(el, sec.chain||[{mod:sec.mod,fns:sec.fns}], opts);
    if(!ok) await safeMount(sec.label,()=>fallback(el,sec),el);
  } finally { mounting=false; }
}
function pointsView(el){
  const bal=points.pointsBalance(me.id);
  const log=repo.query('manualPoints',p=>String(p.studentId)===String(me.id)).sort((a,b)=>num(b.at)-num(a.at));
  const orders=repo.query('storeOrders',o=>String(o.studentId)===String(me.id)).sort((a,b)=>num(b.at)-num(a.at));
  const gained=log.filter(p=>p.points>0).reduce((s,p)=>s+num(p.points),0);
  const spent=orders.filter(o=>['approved','delivered'].includes(o.status)).reduce((s,o)=>s+num(o.points),0);
  el.innerHTML=`
    <div class="sd-hero"><div class="sd-hrow"><div class="sd-hmain">
      <div class="sd-eyebrow">✨ نقاطي</div><h2 class="num">${fmt(bal)}</h2>
      <div class="sd-sub">التزامي ${ratingBadgeHTML(me.id,{size:'sm'})}</div></div></div></div>
    <div class="kpi-grid">
      <div class="kpi is-ok"><span class="ico">⬆️</span><div class="v num">${fmt(gained)}</div><div class="l">مكتسبة</div></div>
      <div class="kpi"><span class="ico">⬇️</span><div class="v num">${fmt(spent)}</div><div class="l">مستبدلة</div></div>
      <div class="kpi"><span class="ico">🎁</span><div class="v num">${orders.length}</div><div class="l">طلبات</div></div>
    </div>
    <div class="section-title">🧾 سجل النقاط</div>
    ${log.length?`<div class="card sd-list">${log.slice(0,40).map(p=>`<div class="sd-row"><span class="chip ${p.points>0?'ok':'bad'} num">${p.points>0?'+':''}${p.points}</span><div class="sd-grow"><b>${esc(p.reason||'حركة نقاط')}</b><div class="sd-muted num">${new Date(p.at).toLocaleDateString('ar-EG')}</div></div></div>`).join('')}</div>`:'<div class="card empty">مفيش حركات لسه</div>'}
    <div class="sd-acts" style="margin-top:14px"><button class="btn btn-primary" data-go-store>🎁 روح المتجر</button></div>`;
  el.querySelector('[data-go-store]')?.addEventListener('click',()=>{ location.hash='#store'; });
}
function fallback(el,sec){
  el.innerHTML=`<div class="card empty"><span class="ico">${sec.icon}</span><b>قسم «${esc(sec.label)}» مش متاح دلوقتي</b>
    <div class="sd-acts" style="justify-content:center;margin-top:12px"><button class="btn btn-primary btn-sm" data-h>🏠 الرئيسية</button><button class="btn btn-ghost btn-sm" data-r>🔄 إعادة</button></div></div>`;
  el.querySelector('[data-h]')?.addEventListener('click',()=>{ location.hash='#home'; });
  el.querySelector('[data-r]')?.addEventListener('click',()=>mountActive());
}
export function disposeStudentShell(){
  offs.forEach(f=>{ try{ f(); }catch{} }); offs=[];
  clearInterval(iv); clearTimeout(timer);
  [stopFloat,stopWelcome,stopAlerts].forEach(f=>{ try{ f?.(); }catch{} });
  stopFloat=stopWelcome=stopAlerts=null;
}
export default mountStudentShell;