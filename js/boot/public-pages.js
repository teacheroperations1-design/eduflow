// Public pages — pulls cloud data before rendering (fixes empty teachers/stats on a fresh browser),
// renders the door announcement and real public news.
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { initCore, initDatabase, applyBranding } from '../core/init.js';
import { site, liveStats, publicNews, waLink } from '../domain/site-content.js';
import { personImage, initialAvatar } from '../core/images.js';
import { schedulesOf, fmt12, dayAr } from '../domain/schedule.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n||0).toLocaleString('en-US');
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const ROOT=n=>new URL('../../'+n,import.meta.url).href;
const PAGE=n=>new URL('../../pages/'+n,import.meta.url).href;
const mode=()=>document.body.dataset.page||'home';
const HUES=['#7c6df2','#22d3ee','#10b981','#f59e0b','#ec4899','#a78bfa'];
const hueOf=s=>{let h=0;for(const c of String(s||''))h=(h*31+c.charCodeAt(0))>>>0;return HUES[h%HUES.length];};

function bg(){return `<div class="pbg" aria-hidden="true"><div class="pbg-mesh"></div><div class="pbg-orb a"></div><div class="pbg-orb b"></div><div class="pbg-orb c"></div><div class="pbg-grid"></div><div class="pbg-grain"></div><div class="pbg-vig"></div></div>`;}
function nav(S,active){
  let me=null;try{me=auth.getCurrentUser();}catch{}
  const links=[['home','الرئيسية',ROOT('index.html')],['about','من نحن',PAGE('about.html')],['teachers','الأساتذة',PAGE('teachers.html')]];
  return `<nav class="pnav" id="pnav">
    <a class="pnav-brand" href="${ROOT('index.html')}"><img src="${esc(S.brand.logoUrl||ROOT('icon.svg'))}" alt=""><b>${esc(S.brand.name)}</b></a>
    <button class="pnav-icon pnav-burger" id="pburger" type="button" aria-label="القائمة">☰</button>
    <div class="pnav-links" id="plinks">${links.map(([k,l,h])=>`<a href="${h}" class="${active===k?'on':''}">${l}</a>`).join('')}</div>
    <button class="pnav-icon" id="ptheme" type="button" title="الثيم">☀️</button>
    <a class="pnav-cta" href="${me?esc(auth.routeFor(me.role)):PAGE('login.html')}">${me?'🚀 لوحتي':'🔑 دخول'}</a></nav>`;
}
function foot(S){
  const wa=waLink(S.brand.wa||S.brand.phone);
  return `<footer class="pfoot"><div class="pfoot-in">
    <div class="pfoot-brand"><img src="${esc(S.brand.logoUrl||ROOT('icon.svg'))}" alt=""><div><b>${esc(S.brand.name)}</b><small>${esc(S.brand.company)}</small></div></div>
    <div class="pfoot-links"><a href="${PAGE('about.html')}">من نحن</a><a href="${PAGE('teachers.html')}">الأساتذة</a>
      <a href="${PAGE('register.html')}">التسجيل</a><a href="${PAGE('login.html')}">الدخول</a>
      ${wa?`<a href="${wa}" target="_blank" rel="noopener">💬 ${esc(S.brand.phone)}</a>`:''}</div>
    <div class="pfoot-copy">© ${new Date().getFullYear()} ${esc(S.brand.name)} · ${esc(S.brand.company)} · ${esc(S.footer.note)}</div>
  </div></footer>`;
}
function chrome(){
  const nv=document.getElementById('pnav'),lk=document.getElementById('plinks');
  addEventListener('scroll',()=>nv?.classList.toggle('solid',scrollY>30),{passive:true});
  document.getElementById('pburger')?.addEventListener('click',()=>lk?.classList.toggle('open'));
  lk?.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>lk.classList.remove('open')));
  const apply=t=>{document.documentElement.dataset.theme=t;document.documentElement.setAttribute('data-theme',t);
    const b=document.getElementById('ptheme');if(b)b.textContent=t==='light'?'🌙':'☀️';try{localStorage.setItem('eduflow_theme',t);}catch{}};
  try{const t=localStorage.getItem('eduflow_theme');if(t)apply(t);}catch{}
  document.getElementById('ptheme')?.addEventListener('click',()=>apply(document.documentElement.dataset.theme==='light'?'dark':'light'));
  const obs=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');obs.unobserve(e.target);}}),{threshold:.1,rootMargin:'0px 0px -6% 0px'});
  document.querySelectorAll('.pv').forEach((el,i)=>{el.style.transitionDelay=(i%6)*60+'ms';obs.observe(el);});
}
function mock(){
  return `<div class="phero-vis"><div class="pmock">
    <div class="pmock-head"><div class="pmock-av">أم</div><div class="mt"><b>أحمد محمد علي</b><small>EDU-8532 · الأول الثانوي</small></div><span class="pmock-live">🟢 الحصة شغالة</span></div>
    <div class="pmock-kpis"><div class="pmk j"><b>ملتزم</b><span>المواظبة</span></div><div class="pmk"><b>240</b><span>نقطة</span></div><div class="pmk a"><b>150</b><span>متبقي</span></div></div>
    <div class="pmock-lbl">🟩 دورة 03 — 6 من 8 حصص</div>
    <div class="psquares"><div class="psq p">1</div><div class="psq p">2</div><div class="psq a">3</div><div class="psq p">4</div><div class="psq c">5</div><div class="psq p">6</div><div class="psq">7</div><div class="psq">8</div></div>
    <div class="pmock-lbl">⏱️ الحصة الجارية</div><div class="pmock-bar"><i style="width:64%"></i></div>
    <div class="pmock-foot"><span>بدأت 4:00 م</span><span>خلص 64%</span><span>تنتهي 5:00 م</span></div></div>
    <div class="pfloat f1"><i>✨</i><div><b>+5 نقاط</b><small>حضور في الميعاد</small></div></div>
    <div class="pfloat f2"><i>📸</i><div><b>اتسجّل حاضر</b><small>منذ ثانيتين</small></div></div></div>`;
}
export function newsHTML(limit=4){
  const items=publicNews(limit);
  if(!items.length) return '';
  return `<div class="pinfo"><div class="pinfo-row" style="border:none;padding-bottom:4px"><span style="font-size:13px;font-weight:900;color:var(--txt)">📰 آخر الأخبار</span></div>
    ${items.map(i=>`<div class="pinfo-row"><span style="flex:1;min-width:120px"><b style="display:block;color:var(--txt);font-size:12.5px">${esc(i.title)}</b>
      <small style="display:block;color:var(--mute);font-size:11px;margin-top:2px;line-height:1.6">${esc(String(i.text||'').slice(0,140))}</small></span>
      ${i.at?`<span class="ptag">${new Date(i.at).toLocaleDateString('ar-EG')}</span>`:''}</div>`).join('')}</div>`;
}
export function doorAdHTML(S){
  const ad=S.doorAd||{};
  if(!ad.enabled) return '';
  const url=ad.ctaUrl||PAGE('register.html');
  return `<div class="pcard" style="--ph:#fbbf24;--ph2:#f59e0b;margin-top:14px">
    ${ad.image?`<img src="${esc(ad.image)}" alt="" style="width:100%;border-radius:14px;margin-bottom:13px">`:''}
    <i class="fi">${esc(ad.icon||'📣')}</i><b>${esc(ad.title||'إعلان السنتر')}</b><p>${esc(ad.text||'')}</p>
    ${ad.ctaText?`<div class="ptags"><a class="pbtn amber sm" href="${esc(url)}" target="_blank" rel="noopener"><span class="sh"></span>${esc(ad.ctaText)}</a></div>`:''}</div>`;
}
function teacherCards(S){
  const T=S.teachers, groups=repo.list('groups');
  const centers=repo.list('centers').filter(c=>c.active!==false);
  const teachers=repo.query('users',u=>u.role==='teacher'&&u.active!==false);
  const extraMap=new Map((T.extra||[]).map(e=>[e.userId,e]));
  const featured=new Set(T.featured||[]);
  const list=[...teachers].sort((a,b)=>(featured.has(b.id)?1:0)-(featured.has(a.id)?1:0)||String(a.name).localeCompare(String(b.name),'ar'));
  if(!list.length) return `<div class="pcard pempty pv"><i>🧑‍🏫</i>لسه مفيش أساتذة مسجلين</div>`;
  const cards=list.map(t=>{
    const mine=groups.filter(g=>g.teacherId===t.id);
    const cs=[...new Set(mine.map(g=>g.center).filter(Boolean))];
    const grades=[...new Set(mine.map(g=>g.grade).filter(Boolean))];
    const slots=[...new Set(mine.flatMap(g=>schedulesOf(g).map(s=>dayAr(s.day)+' '+fmt12(s.time))))];
    const ex=extraMap.get(t.id)||{}, hue=hueOf(t.name);
    return `<article class="pcard ptcard pv" style="--ph:${hue};--ph2:${hue}">
      <img src="${initialAvatar(t.name,96)}" data-tid="${esc(t.id)}" alt="${esc(t.name)}"><b>${esc(t.name)}</b>
      ${ex.subject||t.subject?`<span class="ptag iris">${esc(ex.subject||t.subject)}</span>`:''}
      ${ex.bio||t.bio?`<p style="text-align:center">${esc(ex.bio||t.bio)}</p>`:''}
      ${T.showCenters&&cs.length?`<div class="ptline"><span>السناتر</span><b>${cs.map(esc).join(' · ')}</b></div>`:''}
      ${grades.length?`<div class="ptline"><span>الصفوف</span><b>${grades.map(esc).join(' · ')}</b></div>`:''}
      ${T.showGroups?`<div class="ptline"><span>المجموعات</span><b>${mine.length}</b></div>`:''}
      ${slots.length?`<div class="ptags">${slots.slice(0,4).map(s=>`<span class="ptag cyan">${esc(s)}</span>`).join('')}${slots.length>4?`<span class="ptag">+${slots.length-4}</span>`:''}</div>`:''}
      <div class="ptags" style="width:100%;justify-content:center">
        ${T.showPhone&&t.phone?`<a class="pbtn jade sm" href="${waLink(t.phone)}" target="_blank" rel="noopener"><span class="sh"></span>📱 واتساب</a>`:''}
        <a class="pbtn gh sm" href="${PAGE('register.html')}?teacher=${encodeURIComponent(t.id)}"><span class="sh"></span>📝 سجّل معاه</a></div></article>`;
  }).join('');
  const centerCards=T.showCenters&&centers.length?`
    <div class="phead pv" style="margin-top:52px"><span class="peyebrow">المواقع</span><h2>السناتر</h2><p>كل سنتر والعنوان والمواعيد المتاحة فيه.</p></div>
    <div class="pgrid two">${centers.map(c=>{
      const gs=groups.filter(g=>g.center===c.name);
      const ts=[...new Set(gs.map(g=>g.teacherId).filter(Boolean))].map(id=>repo.get('users',id)?.name).filter(Boolean);
      return `<article class="pcard pcenter pv" style="--ph:#22d3ee;--ph2:#67e8f9"><div class="ci">🏢</div><div class="cx"><b>${esc(c.name)}</b>
        <small>${esc(c.address||'العنوان عند الإدارة')}</small>
        <div class="ptags" style="margin-top:10px"><span class="ptag iris">${gs.length} مجموعة</span>
          ${ts.length?`<span class="ptag">${ts.slice(0,3).map(esc).join(' · ')}</span>`:''}
          ${c.phone?`<a class="ptag jade" href="${waLink(c.phone)}" target="_blank" rel="noopener">📱 تواصل</a>`:''}
          ${c.mapUrl?`<a class="ptag cyan" href="${esc(c.mapUrl)}" target="_blank" rel="noopener">🗺️ الخريطة</a>`:''}</div></div></article>`;}).join('')}</div>`:'';
  return `<div class="pgrid">${cards}</div>${centerCards}`;
}
function teachersSection(S,compact){
  const T=S.teachers;
  return `<section class="psec" id="teachers"><div class="phead pv"><span class="peyebrow">الفريق</span><h2>${esc(T.title)}</h2><p>${esc(T.lead)}</p></div>
    ${teacherCards(S)}
    ${compact?`<div class="pcta pv" style="margin-top:34px;padding:32px 24px"><h2 style="font-size:22px">عايز التفاصيل كاملة؟</h2>
      <div class="pcta-acts"><a class="pbtn" href="${PAGE('teachers.html')}"><span class="sh"></span>🧑‍🏫 صفحة الأساتذة</a></div></div>`:''}</section>`;
}
function home(S){
  const st=liveStats(),H=S.home;
  const cs=[['#7c6df2','#a78bfa'],['#10b981','#34d399'],['#22d3ee','#67e8f9'],['#f59e0b','#fbbf24'],['#ec4899','#f9a8d4'],['#ef4444','#f87171']];
  return `${nav(S,'home')}<div class="pwrap">
    <header class="phero"><div class="phero-in"><div class="phero-txt">
      <span class="peyebrow"><span class="pip"></span> ${esc(H.eyebrow)}</span>
      <h1>${esc(H.title)}<br><em>${esc(H.highlight)}</em></h1><p>${esc(H.sub)}</p>
      <div class="phero-acts"><a class="pbtn" href="${PAGE('login.html')}"><span class="sh"></span>🔑 ابدأ دلوقتي</a>
        <a class="pbtn jade" href="${ROOT('student-qr.html')}"><span class="sh"></span>📸 امسح الكارنيه</a>
        <a class="pbtn gh" href="${PAGE('register.html')}"><span class="sh"></span>📝 سجّل طالب</a></div>
      ${H.showStats?`<div class="phero-stats">
        <div class="pstat"><b>${fmt(st.students)}</b><span>طالب</span></div><div class="pstat"><b>${fmt(st.groups)}</b><span>مجموعة</span></div>
        <div class="pstat"><b>${fmt(st.teachers)}</b><span>أستاذ</span></div><div class="pstat"><b>${fmt(st.centers)}</b><span>سنتر</span></div></div>`:''}
    </div>${mock()}</div></header>
    <section class="psec" id="features"><div class="phead pv"><span class="peyebrow">المميزات</span>
      <h2>كل اللي الطالب محتاجه — في <em>منصة واحدة</em></h2><p>${esc(H.sub.slice(0,120))}…</p></div>
      <div class="pgrid">${H.features.map((f,i)=>{const[c1,c2]=cs[i%cs.length];
        return `<article class="pcard pv" style="--ph:${c1};--ph2:${c2}"><i class="fi">${esc(f.icon)}</i><b>${esc(f.title)}</b><p>${esc(f.text)}</p>
          ${(f.tags||[]).length?`<div class="ptags">${f.tags.map(t=>`<span class="ptag">${esc(t)}</span>`).join('')}</div>`:''}</article>`;}).join('')}</div></section>
    <section class="psec" id="how"><div class="phead pv"><span class="peyebrow">البداية</span><h2>4 خطوات وتبدأ</h2><p>من غير تركيب ولا سيرفر.</p></div>
      <div class="psteps">${H.steps.map((s,i)=>`<div class="pstep pv"><div class="sn">${i+1}</div><b>${esc(s.title)}</b><p>${esc(s.text)}</p></div>`).join('')}</div></section>
    ${H.showTeachers?teachersSection(S,true):''}
    <section class="psec tight"><div class="phead pv"><span class="peyebrow">آخر الأخبار</span><h2>الجديد في المنصة</h2></div>${newsHTML(5)||'<div class="pcard pempty pv"><i>📰</i>مفيش أخبار لسه</div>'}</section>
    <section class="psec"><div class="pcta pv"><h2>جاهز تبدأ؟</h2><p>الدخول موحّد — كود واحد أو موبايلك، والمنصة تعرف دورك وتفتحلك لوحتك.</p>
      <div class="pcta-acts"><a class="pbtn" href="${PAGE('login.html')}"><span class="sh"></span>🔑 تسجيل الدخول</a>
        <a class="pbtn jade" href="${PAGE('register.html')}"><span class="sh"></span>📝 سجّل طالب جديد</a>
        <a class="pbtn gh" href="${PAGE('about.html')}"><span class="sh"></span>ℹ️ اعرف أكتر</a></div></div></section>${foot(S)}</div>`;
}
function about(S){
  const A=S.about,st=liveStats();
  const cs=[['#10b981','#34d399'],['#22d3ee','#67e8f9'],['#f59e0b','#fbbf24'],['#7c6df2','#a78bfa']];
  return `${nav(S,'about')}<div class="pwrap">
    <section class="psec" style="padding-top:calc(var(--nav) + 54px)">
      <div class="phead pv"><span class="peyebrow"><span class="pip"></span> من نحن</span><h2>${esc(A.title)}</h2><p>${esc(A.lead)}</p></div>
      <div class="pgrid four" style="margin-bottom:38px">${(A.stats||[]).map(s=>`<div class="pstat pv"><b>${esc(s.n)}</b><span>${esc(s.l)}</span></div>`).join('')}</div>
      <div class="pcard pv" style="--ph:#7c6df2;--ph2:#a78bfa;max-width:860px;margin:0 auto 22px"><i class="fi">📖</i><b>قصتنا</b><p style="font-size:13.5px">${esc(A.story)}</p></div>
      <div class="pgrid two" style="max-width:860px;margin:0 auto">
        <div class="pcard pv" style="--ph:#22d3ee;--ph2:#67e8f9"><i class="fi">🎯</i><b>رسالتنا</b><p>${esc(A.mission)}</p></div>
        <div class="pcard pv" style="--ph:#ec4899;--ph2:#f9a8d4"><i class="fi">🔭</i><b>رؤيتنا</b><p>${esc(A.vision)}</p></div></div></section>
    <section class="psec tight"><div class="phead pv"><span class="peyebrow">قيمنا</span><h2>اللي بنبني عليه</h2></div>
      <div class="pgrid">${(A.values||[]).map((v,i)=>{const[a,b]=cs[i%4];return `<article class="pcard pv" style="--ph:${a};--ph2:${b}"><i class="fi">${esc(v.icon)}</i><b>${esc(v.title)}</b><p>${esc(v.text)}</p></article>`;}).join('')}</div></section>
    <section class="psec tight"><div class="phead pv"><span class="peyebrow">الرحلة</span><h2>من سؤال الطالب لمنصة كاملة</h2></div>
      <div class="ptl">${(A.timeline||[]).map((t,i)=>`<div class="ptl-item pv"><div class="ptl-dot">${i+1}</div><div class="ptl-tx"><span class="yr">${esc(t.year)}</span><b>${esc(t.title)}</b><p>${esc(t.text)}</p></div></div>`).join('')}</div></section>
    <section class="psec tight"><div class="phead pv"><span class="peyebrow">أرقام حية</span><h2>المنصة دلوقتي</h2></div>
      <div class="pgrid four"><div class="pstat pv"><b>${fmt(st.students)}</b><span>طالب نشط</span></div><div class="pstat pv"><b>${fmt(st.groups)}</b><span>مجموعة</span></div>
        <div class="pstat pv"><b>${fmt(st.teachers)}</b><span>أستاذ</span></div><div class="pstat pv"><b>${fmt(st.centers)}</b><span>سنتر</span></div></div></section>
    <section class="psec tight"><div class="phead pv"><span class="peyebrow">أسئلة</span><h2>اللي بتسألوا كتير</h2></div>
      <div class="pfaq">${(A.faq||[]).map(f=>`<details class="pqa pv"><summary>${esc(f.q)}</summary><div class="ans">${esc(f.a)}</div></details>`).join('')}</div></section>
    <section class="psec"><div class="pcta pv"><h2>عايز تشوف بنفسك؟</h2><p>جرّب المنصة بحساب طالب أو افتح لوحة ولي الأمر.</p>
      <div class="pcta-acts"><a class="pbtn" href="${PAGE('login.html')}"><span class="sh"></span>🔑 دخول</a>
        <a class="pbtn jade" href="${PAGE('teachers.html')}"><span class="sh"></span>🧑‍🏫 الأساتذة</a>
        ${waLink(S.brand.phone)?`<a class="pbtn gh" href="${waLink(S.brand.phone)}" target="_blank" rel="noopener"><span class="sh"></span>💬 كلّمنا</a>`:''}</div></div></section>${foot(S)}</div>`;
}
function teachers(S){
  return `${nav(S,'teachers')}<div class="pwrap"><div style="padding-top:calc(var(--nav) + 20px)">${teachersSection(S,false)}</div>
    <section class="psec"><div class="pcta pv"><h2>اختار أستاذك وسجّل</h2><p>التسجيل بياخد دقيقة — الإدارة تراجع الطلب وتضمّك للمجموعة المناسبة لصفك.</p>
      <div class="pcta-acts"><a class="pbtn jade" href="${PAGE('register.html')}"><span class="sh"></span>📝 سجّل الآن</a>
        <a class="pbtn gh" href="${PAGE('login.html')}"><span class="sh"></span>🔑 عندي حساب</a></div></div></section>${foot(S)}</div>`;
}
export function marketingHTML(S,{reason=''}={}){
  const st=liveStats(),H=S.home;
  const cs=[['#7c6df2','#a78bfa'],['#10b981','#34d399'],['#22d3ee','#67e8f9']];
  return `${nav(S,'')}<div class="pwrap"><div class="pscan">
    ${doorAdHTML(S)}
    <div class="pres" style="--rh:rgba(124,109,242,.45);--rb:rgba(124,109,242,.2);--rh2:#a78bfa;--rh3:#7c6df2;margin-top:14px">
      <div class="ri">🎓</div><h2>أهلاً بيك في ${esc(S.brand.name)}</h2>
      <p>${reason?esc(reason)+'<br>':''}لو إنت طالب معانا سجّل دخول بكودك، ولو جديد سجّل من هنا.</p>
      <div class="pacts"><a class="pbtn jade" href="${PAGE('register.html')}"><span class="sh"></span>📝 سجّل طالب جديد</a>
        <a class="pbtn gh" href="${PAGE('login.html')}"><span class="sh"></span>🔑 عندي حساب</a></div></div>
    <div class="pinfo"><div class="pinfo-row"><span>طلاب المنصة</span><b>${fmt(st.students)}</b></div>
      <div class="pinfo-row"><span>المجموعات</span><b>${fmt(st.groups)}</b></div>
      <div class="pinfo-row"><span>الأساتذة</span><b>${fmt(st.teachers)}</b></div>
      <div class="pinfo-row"><span>السناتر</span><b>${fmt(st.centers)}</b></div></div>
    ${newsHTML(4)}
    <div class="pgrid" style="margin-top:14px;grid-template-columns:1fr">
      ${H.features.slice(0,3).map((f,i)=>`<article class="pcard" style="--ph:${cs[i][0]};--ph2:${cs[i][1]};padding:18px"><i class="fi" style="font-size:26px;margin-bottom:10px">${esc(f.icon)}</i><b style="font-size:14.5px">${esc(f.title)}</b><p>${esc(f.text.slice(0,120))}…</p></article>`).join('')}</div>
    <div class="pcta" style="margin-top:16px;padding:26px 20px"><h2 style="font-size:20px">عايز تعرف أكتر؟</h2>
      <div class="pcta-acts"><a class="pbtn sm" href="${PAGE('teachers.html')}"><span class="sh"></span>🧑‍🏫 الأساتذة</a>
        <a class="pbtn gh sm" href="${PAGE('about.html')}"><span class="sh"></span>ℹ️ من نحن</a>
        ${waLink(S.brand.phone)?`<a class="pbtn jade sm" href="${waLink(S.brand.phone)}" target="_blank" rel="noopener"><span class="sh"></span>💬 كلّمنا</a>`:''}</div></div>
  </div>${foot(S)}</div>`;
}
window._pageReady=true;
boot();
async function boot(){
  const root=document.getElementById('pubRoot')||document.body;
  root.innerHTML=bg()+'<div class="pwrap"><div class="pscan"><div class="pres"><div class="pspin"></div><h2>بنحمّل…</h2></div></div></div>';
  try{ initCore(); await initDatabase(); }catch{}
  // pull from cloud when this browser has no local mirror — fixes empty teachers/stats
  try{ const cloud=await import('../core/cloud.js'); await cloud.autoEnsure({}); }catch(e){ console.info('[public] cloud',e?.message); }
  try{ await applyBranding(); }catch{}
  const S=site(), m=mode();
  root.innerHTML=bg()+(m==='about'?about(S):m==='teachers'?teachers(S):home(S));
  document.title=(m==='about'?S.about.title+' — ':m==='teachers'?S.teachers.title+' — ':'')+S.brand.name;
  chrome();
  await Promise.all([...document.querySelectorAll('[data-tid]')].map(async im=>{
    const u=repo.get('users',im.dataset.tid); if(!u) return;
    try{ im.src=await personImage(u,{size:96}); }catch{}
  }));
}
export { home, about, teachers, chrome, bg, nav, foot };