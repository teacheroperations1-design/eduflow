// Admin boot — adds Platform Status. Settings stays last.
import { bootPage, safeMount } from './common-page.js';
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { openModal, textField, modalNote, validateRequired, esc } from '../ui/components/modal.js';
import { toast } from '../ui/components/toast.js';
import { auth } from '../core/auth.js';
import { unregister } from '../core/scheduler.js';
import * as sys from '../domain/system-health.js';
import { openCustomNotify } from '../ui/components/people.js';
import { initImageGuard } from '../core/images.js';
import { initPerf, maybePurge } from '../core/perf.js';
import { changedSince, enterSection, paintBadge, ensureCss as actCss } from '../ui/components/activity.js';

const HIDE_CSS = `.ad-hide-write{display:none!important}`;
function hideCss(){ if(document.getElementById('adHideCss')) return; const s=document.createElement('style'); s.id='adHideCss'; s.textContent=HIDE_CSS; document.head.appendChild(s); }
const WRITE = ['data-pay','data-late-pay','data-close','data-paydebt','data-release','data-release-all','data-session','data-session-only',
 'data-ap','data-tok','data-can','data-cancel','data-cancel-one','data-mad','data-early','data-undo','data-approve','data-all',
 'data-open-manual','data-settle','data-settle-g','data-retro','data-retro-g','data-unreg','data-add-exp','data-del-exp',
 'data-set-exp','data-virtual','data-count-ctl','data-new-group','data-new-exam','data-new-post','data-new-tpl',
 'data-edit-group','data-edit-exam','data-edit-tpl','data-del-group','data-del-exam','data-del-post','data-del-tpl',
 'data-freeze','data-leader','data-enroll','data-ud-enroll','data-ud-unenroll','data-open-fix',
 'data-req-ok','data-req-no','data-lp-ok','data-so-ok','data-bq-ok','data-grade','data-frac','data-pub','data-shares-force',
 'data-members','data-gs-edit','data-transfer','data-add-q','data-rm-q','data-add-row','data-paste','data-publish-wa',
 'data-save-tpl','data-accept','data-reject','data-fix-group','data-paid','data-obj','data-att-obj','data-fault',
 'data-bulk-fix','data-fix','data-one','data-pickg','data-newg','data-create-for','data-enrol-picked','data-grade-group',
 'data-praise','data-enrol','data-manage','data-bulk-ready','data-freeze-one','data-unfreeze','data-freeze-groups'];
function lockWrites(el){
  if(!el) return;
  el.querySelectorAll(WRITE.map(h=>`[${h}]`).join(',')).forEach(n=>{
    if(n.tagName==='A' && (n.getAttribute('href')||'').startsWith('#')) return;
    n.classList.add('ad-hide-write');
  });
  el.querySelectorAll('.ob-acts').forEach(n=>n.classList.add('ad-hide-write'));
}
function attachStudentDelete(el, re){
  const anchors = el.querySelectorAll('[data-profile],[data-health],[data-details]');
  const seen = new Set();
  anchors.forEach(a => {
    const id = a.dataset.profile || a.dataset.health || a.dataset.details;
    if(!id || seen.has(id)) return;
    const u = repo.get('users', id);
    if(!u || u.role !== 'student') return;
    const row = a.closest('tr') || a.closest('.sh-card') || a.closest('.card');
    if(!row) return;
    const host = row.querySelector('.hub-row-actions') || row.querySelector('td:last-child') || row;
    if(host.querySelector('[data-st-del="'+id+'"]')) return;
    seen.add(id);
    const b = document.createElement('button');
    b.className = 'btn btn-danger btn-sm'; b.setAttribute('data-st-del', id);
    b.title = 'حذف الطالب'; b.textContent = '🗑️';
    b.onclick = () => deleteStudent(id, re);
    host.appendChild(b);
  });
}
function deleteStudent(id, done){
  const s = repo.get('users', id);
  if(!s){ toast.error('الطالب مش موجود'); return; }
  const gs = repo.list('groups').filter(g=>(g.studentIds||[]).map(String).includes(String(id)));
  const counts = {
    pay: repo.query('payments',p=>p.studentId===id).length,
    att: repo.query('attendance',a=>(a.records||[]).some(r=>r.studentId===id)).length,
    pts: repo.query('manualPoints',p=>p.studentId===id).length,
    ex: repo.query('examAttempts',a=>a.studentId===id).length
  };
  openModal({
    title:'🗑️ حذف '+s.name, wide:true, submitLabel:'🗑️ احذف نهائياً',
    bodyHtml: modalNote('الحذف <b>نهائي</b>. نسخة احتياطية بتتاخد الأول.') +
      `<div class="card" style="padding:14px;margin-bottom:12px">
        <div class="hub-line"><span>الطالب</span><b>${esc(s.name)} · ${esc(s.code||'—')}</b></div>
        <div class="hub-line"><span>الصف</span><b>${esc(s.grade||'—')}</b></div>
        ${gs.length?`<div class="hub-line"><span>هيتشال من مجموعات</span><b class="num">${gs.length}</b></div>`:''}
        ${counts.pay?`<div class="hub-line"><span>دفعات (تفضل في السجل)</span><b class="num">${counts.pay}</b></div>`:''}
        ${counts.att?`<div class="hub-line"><span>سجلات حضور (تفضل)</span><b class="num">${counts.att}</b></div>`:''}
        ${counts.pts?`<div class="hub-line"><span>حركات نقاط (تفضل)</span><b class="num">${counts.pts}</b></div>`:''}
        ${counts.ex?`<div class="hub-line"><span>محاولات امتحان (تفضل)</span><b class="num">${counts.ex}</b></div>`:''}</div>` +
      textField('اكتب «حذف» للتأكيد','c','text','',true),
    onSubmit: async (d,close,R)=>{
      if(!validateRequired(R))return;
      if(d.c.trim()!=='حذف') throw new Error('اكتب «حذف» بالظبط');
      try { sys.makeBackup('before-student-delete-'+id); } catch {}
      repo.remove('users', id);
      for(const g of gs) repo.set('groups', g.id, {...g, studentIds:(g.studentIds||[]).filter(x=>String(x)!==String(id)), leaderId:g.leaderId===id?null:g.leaderId, updatedAt:Date.now()});
      for(const e of repo.query('enrollments', x=>x.studentId===id)) repo.remove('enrollments', e.id);
      try { const im=await import('../core/images.js'); await im.removeImage('student', id); } catch {}
      try { auth.auditLog('student-delete', id, {name:s.name,code:s.code}); } catch {}
      EventBus.publish('users:changed',{deleted:id});
      EventBus.publish('groups:changed',{});
      EventBus.publish('assignment:changed',{studentId:id});
      close(true); toast.success('اتحذف '+s.name+' 🗑️'); done?.();
    }});
}
const SECTIONS = [
  { group:'نظرة عامة', items:[
    { id:'home', icon:'🛡️', label:'لوحة المنصة', mod:'../ui/admin/admin-home.js', fn:'mountAdminHome' },
    { id:'status', icon:'📡', label:'حالة المنصة', mod:'../ui/admin/status-hub.js', fn:'mountStatusHub', watch:['meta','users','groups'] },
    { id:'readiness', icon:'🚀', label:'جاهزية النشر', mod:'../ui/admin/readiness-hub.js', fn:'mountReadinessHub', watch:['users','groups','centers'] }
  ]},
  { group:'إحصائيات', items:[
    { id:'analytics', icon:'📊', label:'إحصائيات الطلاب', mod:'../ui/admin/students-analytics.js', fn:'mountStudentsAnalytics', watch:['users','payments','attendance','manualPoints'] },
    { id:'students', icon:'🧑‍🎓', label:'سجل الطلاب', mod:'../ui/users/students-hub.js', fn:'mountStudentsHub', watch:['users','enrollments'], studentDelete:true },
    { id:'groups', icon:'🗂️', label:'المجموعات', mod:'../ui/groups/groups-hub.js', fn:'mountGroupsHub', watch:['groups','cycles'] },
    { id:'collection', icon:'📈', label:'إحصائيات التحصيل', mod:'../ui/admin/reports-hub.js', fn:'mountCollectionMonitor', watch:['payments','cycles'] },
    { id:'reports', icon:'📑', label:'التقارير الإدارية', mod:'../ui/admin/reports-hub.js', fn:'mountReportsHub', watch:['payments','attendance'] },
    { id:'teacher-report', icon:'🧑‍🏫', label:'تقرير الأساتذة', mod:'../ui/ops/teacher-report-hub.js', fn:'mountTeacherReportHub', watch:['payments','attendance'] }
  ]},
  { group:'الإدارة', items:[
    { id:'accounts', icon:'👥', label:'حسابات الموظفين', mod:'../ui/admin/accounts-hub.js', fn:'mountAccountsHub', watch:['users','images'] },
    { id:'directory', icon:'🗃️', label:'قاعدة بيانات الطلاب', mod:'../ui/users/enroll-fix.js', fn:'mountEnrollFix', watch:['users','enrollments','groups'] },
    { id:'centers', icon:'🏢', label:'السناتر والمواقع', mod:'../ui/assistant/centers-hub.js', fn:'mountCentersHub', watch:['centers'] },
    { id:'viewas', icon:'👁', label:'View As', mod:'../ui/admin/viewas-hub.js', fn:'mountViewAsHub' }
  ]},
  { group:'التحكم', items:[
    { id:'controls', icon:'🎛️', label:'النقاط والتجميد والمسح', mod:'../ui/admin/controls-hub.js', fn:'mountControlsHub', watch:['manualPoints','groups'] }
  ]},
  { group:'النظام', items:[
    { id:'online', icon:'🌐', label:'الاتصال أونلاين', mod:'../ui/admin/online-hub.js', fn:'mountOnlineHub', watch:['meta'] },
    { id:'audit', icon:'🛡️', label:'الأمان وسجل التدقيق', mod:'../ui/admin/audit-hub.js', fn:'mountAuditHub', watch:['auditLog'] },
    { id:'cleanup', icon:'🧹', label:'تنظيف الملفات', mod:'../ui/admin/cleanup-hub.js', fn:'mountCleanupHub' },
    { id:'ecosystem', icon:'🛰️', label:'المنظومة والدخول الموحّد', mod:'../ui/admin/ecosystem-hub.js', fn:'mountEcosystemHub', watch:['ssoHandoffs'] },
    { id:'motivation', icon:'🎁', label:'إعدادات التحفيز', mod:'../ui/admin/motivation-hub.js', fn:'mountMotivationHub', watch:['storeCatalog'] },
    { id:'policy', icon:'🔔', label:'سياسة الإشعارات', mod:'../ui/notify/policy-hub.js', fn:'mountPolicyHub' }
  ]},
  { group:'الإعدادات', items:[
    { id:'settings', icon:'⚙️', label:'إعدادات المنصة', mod:'../ui/admin/settings-hub.js', fn:'mountSettingsHub', watch:['meta','images'] }
  ]}
];
const EVENT_MAP = {
  'users:changed':['accounts','students','analytics','directory','readiness','status','home'],
  'user:created':['accounts','students','analytics','directory','home'],
  'user:deleted':['accounts','students','analytics','directory','status','home'],
  'groups:changed':['centers','collection','groups','analytics','directory','readiness','controls','status','home'],
  'centers:changed':['centers','readiness','directory','status'],
  'assignment:changed':['students','analytics','groups','directory','readiness','status','home'],
  'cycle:changed':['collection','home','controls'],
  'ledger:refresh':['collection','analytics','home'],
  'payment:recorded':['collection','teacher-report','analytics','status','home'],
  'attendance:pending':['collection','reports','teacher-report','status'],
  'attendance:checkin':['collection','analytics','status'],
  'schedule:changed':['collection'],
  'requests:changed':['students','directory','home'],
  'disputes:changed':['reports','status'],
  'points:added':['analytics','motivation','controls','status','home'],
  'store:changed':['motivation'],
  'grades:approved':['reports','teacher-report','analytics'],
  'images:changed':['accounts','students','settings'],
  'notify:policy':['policy','ecosystem','readiness','home'],
  'settings:changed':['home','settings','controls','online','status'],
  'seed:added':['*'], 'sync:remote':['*']
};
let ctx=null, active='home', entered=null, mounting=false, timer=0, badgeTimer=0;
const pending=new Set();
const root=()=>document.getElementById('sectionRoot');
const flat=()=>SECTIONS.flatMap(g=>g.items);
const idle=fn=>(window.requestIdleCallback?requestIdleCallback(fn,{timeout:1200}):setTimeout(fn,60));
const stampOf=d=>Number(d?.updatedAt||d?.at||d?.closedAt||d?.sentAt||0)||(d?.date?new Date(d.date+'T12:00:00').getTime():0);
window._pageReady=true;
(function shell(){ const el=root(); if(el&&!el.children.length) el.innerHTML='<div class="card"><div class="skeleton" style="height:20px;width:40%;margin-bottom:12px"></div><div class="skeleton" style="height:120px"></div></div>'; })();
main();
async function main(){
  try { initPerf(); } catch(e){ console.info('[perf]', e?.message); }
  ctx = await bootPage({ roles:['admin'] });
  if(!ctx) return;
  actCss(); hideCss();
  try { initImageGuard(); } catch {}
  mirrorBrand(); buildNav();
  idle(()=>{ try { sys.maybeAutoBackup(); } catch {} });
  idle(()=>{ const r=maybePurge(); if(r?.total) console.info('[purge]', r); });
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
      },650);
      clearTimeout(badgeTimer); badgeTimer=setTimeout(()=>idle(paintDots),900);
    });
  }
  EventBus.subscribe('settings:changed', mirrorBrand);
  await fromHash();
  idle(paintDots);
}
function mirrorBrand(){
  try {
    const m=repo.get('meta','platform')||{}, b=m.branding||{};
    localStorage.setItem('eduflow_brand', JSON.stringify({ name:m.name||b.name||'EduFlow', company:m.company||b.company||'', supportPhone:m.supportPhone||b.supportPhone||'', logoUrl:b.logoUrl||b.logo||'' }));
    localStorage.removeItem('eduflow_logo_ok');
    window.dispatchEvent(new CustomEvent('ef:brand'));
  } catch {}
}
function paintDots(){
  if(!ctx) return;
  const cols=new Set(); for(const s of flat()) (s.watch||[]).forEach(c=>cols.add(c));
  const idx=new Map();
  for(const c of cols){ let rows=[]; try{ rows=repo.list(c); }catch{} idx.set(c, rows.map(stampOf)); }
  for(const s of flat()){
    const el=document.querySelector('[data-dot="'+s.id+'"]'); if(!el) continue;
    const w=s.watch||[]; if(!w.length){ paintBadge(el,0); continue; }
    const since=changedSince(s.id); let n=0;
    for(const c of w){ const arr=idx.get(c)||[]; for(const t of arr) if(t>since) n++; }
    paintBadge(el,n);
  }
  const chip=document.getElementById('adRoleChip');
  if(chip) chip.textContent = auth.isViewing()?'👁 معاينة':'🛡️ أدمن · إداري';
}
function buildNav(){
  const nav=document.getElementById('sideNav'); if(!nav) return;
  nav.innerHTML=SECTIONS.map(g=>`<div class="ad-navgroup">${esc(g.group)}</div>${g.items.map(i=>`<button class="ad-nav" data-nav="${i.id}" title="${esc(i.label)}"><span>${i.icon}</span><b>${esc(i.label)}</b><i class="ad-dot" data-dot="${i.id}"></i></button>`).join('')}`).join('');
  nav.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>{ location.hash='#'+b.dataset.nav; });
  const foot=document.querySelector('.ad-sidefoot');
  if(foot && !foot.querySelector('[data-cn]')){
    const btn=document.createElement('button');
    btn.className='btn btn-ghost btn-sm'; btn.setAttribute('data-cn',''); btn.textContent='📣 إشعار مخصص';
    btn.onclick=()=>openCustomNotify({onDone:()=>mountActive()});
    foot.prepend(btn);
  }
}
async function fromHash(){ const id=(location.hash||'#home').slice(1); active=flat().some(s=>s.id===id)?id:'home'; await mountActive(); }
async function mountActive(){
  if(mounting) return; mounting=true;
  try {
    document.dispatchEvent(new CustomEvent('ef:section-change'));
    unregister('ad-live');
    const sec=flat().find(s=>s.id===active)||flat()[0];
    document.querySelectorAll('.ad-nav').forEach(b=>b.classList.toggle('active',b.dataset.nav===active));
    const t=document.getElementById('pageTitle'); if(t) t.textContent=sec.icon+' '+sec.label;
    if(entered!==active){ enterSection(active); entered=active; }
    const el=root(); if(!el) return;
    el.innerHTML='<div class="card"><div class="skeleton" style="height:20px;width:38%;margin-bottom:14px"></div><div class="skeleton" style="height:130px"></div></div>';
    try {
      const mod=await import(sec.mod);
      const fn=mod[sec.fn];
      if(typeof fn!=='function') throw new Error('القسم مش متاح: '+sec.fn);
      await safeMount(sec.label, fn, el, { user:ctx.user, readOnly:true, onChanged:()=>mountActive() });
      lockWrites(el);
      if(sec.studentDelete) attachStudentDelete(el, ()=>mountActive());
    } catch(err){ await safeMount(sec.label, ()=>{ throw err; }, el, {}); }
  } finally { mounting=false; }
}