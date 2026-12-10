// Universal scan router — final scenario.
// Card + no session → device register (max 2) → student/parent choice → welcome once → dashboard.
// Card + same student → dashboard (+ full-screen priority alerts).
// Card + other student → "مش باركودك" + switch behind their password.
// Card + staff → academic action desk.
// Door + student → check-in or next session + latest news + ad link.
// Door / event + stranger → door ad on top, general ad below, register CTA.
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { EventBus } from '../core/bus.js';
import { initCore, initDatabase, applyBranding } from '../core/init.js';
import { site, waLink } from '../domain/site-content.js';
import { marketingHTML, chrome, bg } from './public-pages.js';
import { findByCode, registerDevice, forgetDevice, deviceLabel, viewMode, setViewMode,
  needsWelcome, markWelcomed, loginAs, verifySwitch, MAX_DEVICES } from '../domain/scan-access.js';
import { studentGroups } from '../domain/enrollment-guard.js';
import { personImage, initialAvatar } from '../core/images.js';
import { schedulesOf, durationOf, fmt12, toMin } from '../domain/schedule.js';
import { confetti } from '../ui/components/confetti.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ROOT=n=>new URL('../../'+n,import.meta.url).href;
const PAGE=n=>new URL('../../pages/'+n,import.meta.url).href;
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const JS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const STAFF=['admin','assistant','teacher'];
const root=()=>document.getElementById('pubRoot')||document.body;
window._pageReady=true;

const TONES={ jade:['rgba(52,211,153,.45)','rgba(16,185,129,.2)','#34d399','#10b981'],
  cyan:['rgba(34,211,238,.45)','rgba(34,211,238,.18)','#67e8f9','#0891b2'],
  amber:['rgba(245,158,11,.45)','rgba(245,158,11,.18)','#fbbf24','#f59e0b'],
  iris:['rgba(124,109,242,.45)','rgba(124,109,242,.2)','#a78bfa','#7c6df2'],
  rose:['rgba(248,113,113,.45)','rgba(239,68,68,.18)','#f87171','#dc2626'] };
const shell=i=>bg()+i;
const spin=t=>shell(`<div class="pwrap"><div class="pscan"><div class="pres"><div class="pspin"></div><h2>${esc(t)}</h2><p>لحظة واحدة…</p></div></div></div>`);
function card({ tone='iris', icon, avatar='', title, sub, rows=[], acts=[], extra='' }){
  const T=TONES[tone]||TONES.iris;
  return `<div class="pwrap"><div class="pscan">
    <div class="pres" style="--rh:${T[0]};--rb:${T[1]};--rh2:${T[2]};--rh3:${T[3]}">
      ${avatar?`<img class="av" src="${avatar}" alt="">`:`<div class="ri">${icon}</div>`}
      <h2>${esc(title)}</h2><p>${sub}</p>
      <div class="pacts">${acts.map(([l,h,c,id])=>h
        ?`<a class="pbtn ${c||''}" href="${h}"><span class="sh"></span>${esc(l)}</a>`
        :`<button class="pbtn ${c||''}" id="${id}" type="button"><span class="sh"></span>${esc(l)}</button>`).join('')}</div>
    </div>
    ${rows.length?`<div class="pinfo">${rows.map(([k,v])=>`<div class="pinfo-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>`:''}
    ${extra}
  </div></div>`;
}
function sessionNow(sid){
  const gs=studentGroups(sid);
  const now=new Date(), d=iso(now), wd=JS[now.getDay()], mins=now.getHours()*60+now.getMinutes();
  const cs=repo.get('cancelledSessions','cs_'+d), ov=repo.get('dayOverrides',d);
  const live=[], soon=[];
  for(const g of gs){
    if((cs?.groups||[]).includes(g.id)) continue;
    const ex=(ov?.extra||[]).filter(e=>e.gid===g.id);
    const t=ex.length?ex[ex.length-1].time:(ov?.times?.[g.id]||schedulesOf(g).find(s=>s.day===wd)?.time);
    if(!t) continue;
    const start=toMin(t), end=start+durationOf(g), win=num(g.checkinWindow,15);
    if(mins>=start-win&&mins<=end) live.push({ g, time:t, date:d });
    else if(mins<start-win) soon.push({ g, time:t, date:d, in:start-mins });
  }
  live.sort((a,b)=>toMin(a.time)-toMin(b.time)); soon.sort((a,b)=>a.in-b.in);
  return { live:live[0]||null, soon:soon[0]||null, groups:gs };
}
function nextAny(gs){
  const now=new Date();
  for(let i=0;i<8;i++){
    const d=new Date(now); d.setDate(d.getDate()+i);
    const ds=iso(d), wd=JS[d.getDay()];
    for(const g of gs){
      if((repo.get('cancelledSessions','cs_'+ds)?.groups||[]).includes(g.id)) continue;
      const ex=(repo.get('dayOverrides',ds)?.extra||[]).filter(e=>e.gid===g.id);
      const t=ex.length?ex[ex.length-1].time:(repo.get('dayOverrides',ds)?.times?.[g.id]||schedulesOf(g).find(s=>s.day===wd)?.time);
      if(!t) continue;
      if(i===0){ const [h,m]=t.split(':').map(Number); if(h*60+m<=now.getHours()*60+now.getMinutes()) continue; }
      return { g, date:ds, time:t, today:i===0 };
    }
  }
  return null;
}
const already=(sid,gid,date)=>repo.query('checkIns',c=>String(c.studentId)===String(sid)&&c.groupId===gid&&c.date===date)[0]||null;
function checkIn(sid,gid,date,extra={}){
  const s=repo.get('users',sid), g=repo.get('groups',gid);
  const id='ci_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  repo.set('checkIns',id,{ id, studentId:sid, studentName:s?.name||'', groupId:gid, groupName:g?.name||'',
    date, at:Date.now(), source:'door-scan', status:'pending', ...extra });
  EventBus.publish('attendance:checkin',{ studentId:sid, groupId:gid });
  const staff=new Set();
  if(g?.teacherId) staff.add(g.teacherId);
  repo.query('users',u=>u.role==='assistant'&&u.active!==false&&u.teacherId===g?.teacherId).forEach(u=>staff.add(u.id));
  for(const t of staff){
    const nid='nt_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
    repo.set('notifications',nid,{ id:nid, targetUserId:t, title:'📸 تشيك-إن من الباب',
      message:`${s?.name||''} — ${g?.name||''}`, type:'info', priority:'high',
      meta:{event:'attendance:checkin',refId:id,section:'attendance'}, read:false, reads:{}, at:Date.now() });
    EventBus.publish('notify:new',repo.get('notifications',nid));
  }
  return id;
}
function newsHTML(limit=3){
  const posts=repo.list('classPosts').sort((a,b)=>num(b.at)-num(a.at)).slice(0,limit);
  const notes=repo.query('notifications',n=>n.broadcast&&n.alertKind==='info').sort((a,b)=>num(b.at)-num(a.at)).slice(0,limit);
  const items=[...posts.map(p=>({ t:p.title||'سبورة حصة', b:p.summary||p.groupName||'', d:p.date })),
    ...notes.map(n=>({ t:n.title, b:n.message, d:new Date(n.at||Date.now()).toLocaleDateString('ar-EG') }))].slice(0,limit);
  if(!items.length) return '';
  return `<div class="pinfo"><div class="pinfo-row" style="border:none;padding-bottom:4px"><span style="font-size:13px;font-weight:900;color:var(--txt)">📰 آخر الأخبار</span></div>
    ${items.map(i=>`<div class="pinfo-row"><span style="flex:1;min-width:120px"><b style="display:block;color:var(--txt);font-size:12.5px">${esc(i.t)}</b>
      <small style="display:block;color:var(--mute);font-size:11px;margin-top:2px;line-height:1.6">${esc(String(i.b).slice(0,110))}</small></span>
      <span class="ptag">${esc(i.d||'')}</span></div>`).join('')}</div>`;
}
function doorAdHTML(S){
  const ad=S.doorAd||{};
  if(!ad.enabled) return '';
  return `<div class="pcard" style="--ph:#fbbf24;--ph2:#f59e0b;margin-top:14px">
    ${ad.image?`<img src="${esc(ad.image)}" alt="" style="width:100%;border-radius:14px;margin-bottom:13px">`:''}
    <i class="fi">${esc(ad.icon||'📣')}</i><b>${esc(ad.title||'إعلان السنتر')}</b>
    <p>${esc(ad.text||'')}</p>
    ${ad.ctaText&&ad.ctaUrl?`<div class="ptags"><a class="pbtn amber sm" href="${esc(ad.ctaUrl)}" target="_blank" rel="noopener"><span class="sh"></span>${esc(ad.ctaText)}</a></div>`:''}
  </div>`;
}

boot();
async function boot(){
  root().innerHTML=spin('بنقرا الباركود…');
  try{ initCore(); await initDatabase(); }catch{}
  try{ await applyBranding(); }catch{}
  let S; try{ S=site(); }catch{ S=site(); }
  const q=new URLSearchParams(location.search);
  const code=q.get('code')||q.get('c')||'';
  const door=q.get('door')||q.get('d')||'';
  const event=q.get('event')||q.get('e')||'';
  let me=null; try{ me=auth.getCurrentUser(); }catch{}

  /* EVENT */
  if(event){
    const ev=repo.get('events',event);
    if(ev&&ev.published){ location.replace(PAGE('event.html')+'?id='+encodeURIComponent(event)); return; }
    root().innerHTML=shell(card({ tone:'amber', icon:'🎪', title:'صفحة الحدث',
      sub:'الحدث ده لسه ما اتنشرش. تابع آخر الأخبار أو كلّم الإدارة.',
      acts:[['🏠 الرئيسية',ROOT('index.html'),'']], extra:doorAdHTML(S)+newsHTML() }));
    chrome(); return;
  }

  /* CARD */
  if(code){
    const s=findByCode(code);
    if(!s){
      root().innerHTML=shell(marketingHTML(S,{ reason:'الكود ده مش مسجّل عندنا — لو إنت طالب جديد سجّل من هنا.' }));
      chrome(); return;
    }
    const avatar=await personImage(s,{size:100}).catch(()=>initialAvatar(s.name,100));
    const { live, soon, groups }=sessionNow(s.id);
    const nx=soon||nextAny(groups);

    if(me&&STAFF.includes(me.role)){
      location.replace(PAGE('academic.html')+'?id='+encodeURIComponent(s.id)); return;
    }
    if(me&&me.role==='parent'){
      location.replace(PAGE('parent.html')+'?child='+encodeURIComponent(s.id)); return;
    }
    if(me&&me.role==='student'&&me.id===s.id){
      if(live&&!already(s.id,live.g.id,live.date)){
        let gi={}; try{ const geo=await import('../domain/geo.js'); if(geo.config?.().enabled){ const r=await geo.tagCheckIn?.(live.g.id); if(r) gi={geo:r}; } }catch{}
        checkIn(s.id,live.g.id,live.date,gi); confetti(140);
        root().innerHTML=shell(card({ tone:'jade', avatar, title:'اتسجّلت حاضر!',
          sub:`حضورك في <b>${esc(live.g.name)}</b> اتسجّل. بنفتح داشبوردك…`,
          rows:[['الميعاد',fmt12(live.time)],['السنتر',live.g.center||'—']],
          acts:[['🏠 داشبوردي دلوقتي',PAGE('student.html'),'']] }));
        chrome(); setTimeout(()=>location.replace(PAGE('student.html')),1100); return;
      }
      location.replace(viewMode()==='parent'?PAGE('parent.html')+'?child='+encodeURIComponent(s.id):PAGE('student.html')); return;
    }
    if(me&&me.role==='student'&&me.id!==s.id){
      root().innerHTML=shell(card({ tone:'rose', avatar, title:'دا مش باركودك',
        sub:`إنت داخل بحساب <b>${esc(me.name)}</b>. الكارنيه ده لـ<b>${esc(s.name)}</b>.`,
        rows:[['صاحب الكارنيه',s.name],['كوده',s.code||'—']],
        acts:[['👤 بروفايلي أنا',PAGE('student.html'),''],['🔄 بدّل الحساب','','gh','swBtn']],
        extra:`<div class="pinfo" id="swBox" style="display:none">
          <div class="pfield"><label>باسورد ${esc(s.name)}</label><input id="swPw" type="password" placeholder="••••••"></div>
          <button class="pbtn jade wide" id="swGo" type="button"><span class="sh"></span>🔄 ادخل بحسابه</button>
          <div class="pnote amber">التبديل محتاج باسورد الطالب التاني — مش مجرد مسح الكارنيه.</div></div>` }));
      chrome();
      const box=document.getElementById('swBox');
      document.getElementById('swBtn').onclick=()=>{ box.style.display=box.style.display==='none'?'':'none'; document.getElementById('swPw')?.focus(); };
      document.getElementById('swGo').onclick=async()=>{
        const pw=document.getElementById('swPw').value;
        if(!pw){ document.querySelector('.pres').classList.add('shake'); setTimeout(()=>document.querySelector('.pres').classList.remove('shake'),420); return; }
        const r=await verifySwitch(s.id,pw);
        if(!r.ok){ box.querySelector('.pnote').className='pnote rose'; box.querySelector('.pnote').textContent=r.reason==='no-secret'?'الحساب مفيهوش باسورد — كلّم الإدارة.':'الباسورد غلط.'; return; }
        if(loginAs(s.id)){ confetti(90); location.replace(PAGE('student.html')); }
      };
      return;
    }
    // no session → device gate
    const reg=registerDevice(s.id);
    if(!reg.ok&&reg.reason==='device-limit'){
      root().innerHTML=shell(card({ tone:'rose', avatar, title:'وصلت لحد الأجهزة',
        sub:`الحساب ده مربوط بـ<b>${MAX_DEVICES} أجهزة</b> بالفعل. امسح من جهاز منهم، أو كلّم الإدارة تشيل جهاز قديم.`,
        rows:reg.devices.map((d,i)=>['جهاز '+(i+1),d.label+' · '+new Date(d.at).toLocaleDateString('ar-EG')]),
        acts:[['🔑 دخول بالباسورد',PAGE('login.html'),'gh'],
          ...(waLink(S.brand.phone)?[['💬 كلّم الإدارة',waLink(S.brand.phone),'jade']]:[])] }));
      chrome(); return;
    }
    // first time on this device → choose view
    if(!viewMode()){
      root().innerHTML=shell(card({ tone:'iris', avatar, title:'أهلاً '+String(s.name||'').split(' ')[0],
        sub:'قبل ما نبدأ — مين اللي بيستخدم الجهاز ده؟ الاختيار بيتحفظ على الجهاز.',
        rows:[['الكود',s.code||'—'],['الصف',s.grade||'—']],
        extra:`<div class="pinfo"><div class="pchoice">
          <button class="pch" data-view="student" type="button"><i>🎓</i><b>أنا الطالب</b><small>داشبورد كامل · حضور · امتحانات · نقاط</small></button>
          <button class="pch" data-view="parent" type="button"><i>👨‍👩‍👦</i><b>أنا ولي الأمر</b><small>متابعة المواظبة والدرجات والمدفوعات</small></button>
        </div><button class="pbtn jade wide" id="vGo" type="button" disabled><span class="sh"></span>كمّل ←</button></div>` }));
      chrome();
      let pick='';
      root().querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
        pick=b.dataset.view;
        root().querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('on',x===b));
        document.getElementById('vGo').disabled=false;
      });
      document.getElementById('vGo').onclick=()=>{ setViewMode(pick); boot(); };
      return;
    }
    if(!loginAs(s.id)){ location.replace(PAGE('login.html')); return; }
    // welcome once per account, on any device
    if(needsWelcome(repo.get('users',s.id))){
      const { mountWelcome }=await import('../ui/portal/welcome-page.js');
      root().innerHTML=shell(card({ tone:'jade', avatar, title:'أهلاً بيك أول مرة 🎉',
        sub:'بنجهّز لك صفحة الترحيب فيها كل بياناتك وباسوردك…', rows:[['الكود',s.code||'—']] }));
      chrome();
      await mountWelcome({ user:repo.get('users',s.id) });
      return;
    }
    if(live&&!already(s.id,live.g.id,live.date)){
      let gi={}; try{ const geo=await import('../domain/geo.js'); if(geo.config?.().enabled){ const r=await geo.tagCheckIn?.(live.g.id); if(r) gi={geo:r}; } }catch{}
      checkIn(s.id,live.g.id,live.date,gi); confetti(140);
    }
    const dest=viewMode()==='parent'?PAGE('parent.html')+'?child='+encodeURIComponent(s.id):PAGE('student.html');
    root().innerHTML=shell(card({ tone:live?'jade':'iris', avatar, title:'أهلاً '+String(s.name||'').split(' ')[0]+' 👋',
      sub:live?`سجّلنا حضورك في <b>${esc(live.g.name)}</b>. بنفتح لوحتك…`:'بنفتح لوحتك على طول…',
      rows:[['الكود',s.code||'—'],['الصف',s.grade||'—'],['الحصة الآن',live?live.g.name+' · '+fmt12(live.time):(nx?nx.g.name+' · '+fmt12(nx.time):'مفيش قريب')]],
      acts:[['🚀 افتح دلوقتي',dest,'']] }));
    chrome(); setTimeout(()=>location.replace(dest),700); return;
  }

  /* DOOR */
  if(me&&STAFF.includes(me.role)){
    root().innerHTML=shell(card({ tone:'cyan', icon:'🧑‍💼', title:'إنت داخل كموظف',
      sub:'باركود الباب للطلاب. افتح السكانر عندك عشان تسجّل حضور طالب.',
      acts:[['🚀 لوحتي',auth.routeFor(me.role),''],['📸 الحضور',PAGE('assistant.html')+'#attendance','gh']] }));
    chrome(); return;
  }
  if(me&&me.role==='student'){
    const { live, soon, groups }=sessionNow(me.id);
    if(!groups.length){
      root().innerHTML=shell(card({ tone:'amber', icon:'🗂️', title:'مش متسجّل في مجموعة',
        sub:`ابعت كودك <b>${esc(me.code||'')}</b> لتيم الأستاذ يضمّك، وبعدها امسح الباركود تاني.`,
        acts:[['🏠 داشبوردي',PAGE('student.html'),''],
          ...(waLink(S.brand.phone)?[['💬 كلّم الإدارة',waLink(S.brand.phone),'jade']]:[])],
        extra:doorAdHTML(S)+newsHTML() }));
      chrome(); return;
    }
    if(live){
      const prev=already(me.id,live.g.id,live.date);
      if(prev){
        root().innerHTML=shell(card({ tone:'cyan', icon:'✅', title:'إنت مسجّل بالفعل',
          sub:`سجّلت حضورك في ${esc(live.g.name)} الساعة ${new Date(prev.at).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'})}.`,
          rows:[['المجموعة',live.g.name],['الميعاد',fmt12(live.time)]],
          acts:[['🏠 داشبوردي',PAGE('student.html'),'']], extra:newsHTML() }));
      } else {
        let gi={}; try{ const geo=await import('../domain/geo.js'); if(geo.config?.().enabled){ const r=await geo.tagCheckIn?.(live.g.id); if(r) gi={geo:r}; } }catch{}
        checkIn(me.id,live.g.id,live.date,gi); confetti(140);
        root().innerHTML=shell(card({ tone:'jade', icon:'🎉', title:'اتسجّلت حاضر!',
          sub:`حضورك في ${esc(live.g.name)} اتسجّل. تيم الأستاذ هيعتمده والنقاط هتوصلك.`,
          rows:[['المجموعة',live.g.name],['الميعاد',fmt12(live.time)],['السنتر',live.g.center||'—']],
          acts:[['🏠 داشبوردي',PAGE('student.html'),''],['✨ نقاطي',PAGE('student.html')+'#points','gh']], extra:newsHTML() }));
      }
      chrome(); return;
    }
    const nx=soon||nextAny(groups);
    root().innerHTML=shell(card({ tone:'amber', icon:'⏰', title:'مفيش حصة دلوقتي',
      sub:nx?`أقرب حصة: ${esc(nx.g.name)} — ${nx.today?'النهاردة':new Date(nx.date+'T12:00:00').toLocaleDateString('ar-EG',{weekday:'long',day:'numeric',month:'short'})} الساعة ${fmt12(nx.time)}.`:'مفيش حصص جاية قريب.',
      rows:[['مجموعاتك',String(groups.length)],...(nx?[['المجموعة',nx.g.name],['الميعاد',fmt12(nx.time)],['التاريخ',nx.date]]:[])],
      acts:[['🏠 داشبوردي',PAGE('student.html'),''],['🗓️ جدولي',PAGE('student.html')+'#myschedule','gh']],
      extra:doorAdHTML(S)+newsHTML() }));
    chrome(); return;
  }
  if(me&&me.role==='parent'){
    root().innerHTML=shell(card({ tone:'iris', icon:'👨‍👩‍👦', title:'حساب ولي أمر',
      sub:'باركود الباب لتسجيل حضور الطالب. افتح لوحة المتابعة.',
      acts:[['🚀 لوحة المتابعة',PAGE('parent.html'),'']], extra:newsHTML() }));
    chrome(); return;
  }
  /* STRANGER / NEW STUDENT — door ad on top, general below, register CTA */
  root().innerHTML=shell(
    `<div class="pwrap"><div class="pscan">
      ${doorAdHTML(S)}
      <div class="pres" style="--rh:rgba(124,109,242,.45);--rb:rgba(124,109,242,.2);--rh2:#a78bfa;--rh3:#7c6df2;margin-top:14px">
        <div class="ri">🎓</div>
        <h2>أهلاً بيك في ${esc(S.brand.name)}</h2>
        <p>مسحت باركود السنتر. لو إنت طالب معانا سجّل دخول بكودك، ولو جديد سجّل من هنا.</p>
        <div class="pacts">
          <a class="pbtn jade" href="${PAGE('register.html')}"><span class="sh"></span>📝 سجّل طالب جديد</a>
          <a class="pbtn gh" href="${PAGE('login.html')}"><span class="sh"></span>🔑 عندي حساب</a>
        </div>
      </div>
      ${newsHTML(4)}
    </div></div>` + marketingHTML(S).replace(/^[\s\S]*?<div class="pwrap">/,'').replace(/<\/div>$/,'')
  );
  chrome();
}