// Academic action desk — staff scans a student card and lands here.
// Every action is role-gated: teacher/assistant praise + points + notify; admin adds group,
// grade, profile and status edits. All mutations are live with instant feedback.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, paintAvatars, openPhotoManager } from '../components/people.js';
import { personImage } from '../../core/images.js';
import { studentGroups, addStudentToGroup, removeStudentFromGroup, gradeMismatch } from '../../domain/enrollment-guard.js';
import { ratingFor, ratingBadgeHTML } from '../family/attendance-rating.js';
import { STAGES, gradesOf } from '../components/filters.js';
import * as points from '../../domain/points.js';
import * as cycles from '../../domain/cycles.js';
import * as payments from '../../domain/payments.js';
import { schedulesOf, fmt12, dayAr } from '../../domain/schedule.js';

const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const fmt=n=>Number(n||0).toLocaleString('en-US');
const uid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const CSS=`
.aa{--ink:#04051a;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);--txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--magenta:#ec4899;--jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 max-width:900px;margin:0 auto;padding:20px 16px 70px;display:flex;flex-direction:column;gap:15px;font-family:'Cairo',system-ui,sans-serif;color:var(--txt)}
.aa *{box-sizing:border-box}
.aa ::-webkit-scrollbar{width:10px;height:10px}
.aa ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.aa ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
@keyframes aaIn{from{opacity:0;transform:translateY(15px)}to{opacity:1;transform:none}}
@keyframes aaShine{0%{background-position:-180% 0}100%{background-position:180% 0}}
.aa-a{animation:aaIn .44s cubic-bezier(.2,.85,.3,1) both}
.aa-hero{position:relative;overflow:hidden;border-radius:22px;padding:22px;color:#fff;
 background:linear-gradient(138deg,#6d6df2 0%,#8b8bf5 46%,#a5a5ff 100%);box-shadow:0 22px 56px rgba(109,109,242,.34)}
.aa-hero::before{content:"";position:absolute;inset:0;opacity:.13;pointer-events:none;background-image:radial-gradient(rgba(255,255,255,.6) 1px,transparent 1px);background-size:20px 20px}
.aa-hr{position:relative;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.aa-av{width:80px;height:80px;border-radius:50%;object-fit:cover;flex:none;border:3px solid rgba(255,255,255,.45);box-shadow:0 10px 28px rgba(2,4,18,.4);cursor:pointer;transition:transform .2s;background:rgba(255,255,255,.2)}
.aa-av:hover{transform:scale(1.05)}
.aa-hm{flex:1;min-width:180px}
.aa-eye{font-size:11px;font-weight:800;letter-spacing:.6px;opacity:.9;text-transform:uppercase}
.aa-hm h1{font-size:clamp(20px,3.8vw,27px);font-weight:900;margin:5px 0 6px;line-height:1.25}
.aa-hsub{font-size:12.5px;opacity:.95;display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.aa-hsub b{font-family:'Poppins',monospace;background:rgba(255,255,255,.22);padding:2px 10px;border-radius:99px}
.aa-role{position:relative;font-size:10px;font-weight:800;padding:6px 13px;border-radius:99px;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.34);white-space:nowrap}
.aa-tabs{display:flex;gap:7px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.aa-tabs::-webkit-scrollbar{display:none}
.aa-tab{flex:none;padding:10px 17px;border-radius:99px;border:1px solid var(--line2);background:rgba(9,13,36,.7);color:var(--txt2);font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.16s}
.aa-tab:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.aa-tab.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent}
.aa-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:10px}
.aa-k{background:rgba(4,6,26,.6);border:1px solid var(--line2);border-radius:14px;padding:14px 10px;text-align:center}
.aa-k i{font-style:normal;font-size:18px;display:block}
.aa-k b{display:block;font-family:'Poppins',monospace;font-size:21px;font-weight:800;color:var(--iris2);margin-top:4px;line-height:1.1}
.aa-k.jade b{color:var(--jade2)}.aa-k.amber b{color:var(--amber2)}.aa-k.rose b{color:var(--rose2)}
.aa-k span{display:block;font-size:9.5px;color:var(--mute);font-weight:700;margin-top:3px}
.aa-card{background:linear-gradient(152deg,rgba(15,21,64,.88),rgba(8,11,38,.74));border:1px solid var(--line);border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:13px;position:relative;overflow:hidden}
.aa-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--ah,var(--iris)),var(--ah2,var(--iris2)))}
.aa-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.aa-ch b{flex:1;min-width:130px;font-size:15px;font-weight:900}
.aa-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px dashed var(--line2);font-size:12.5px;flex-wrap:wrap}
.aa-line:last-child{border:none}
.aa-line span{color:var(--mute);font-weight:700}
.aa-line b{font-weight:800}
.aa-line b.num{font-family:'Poppins',monospace}
.aa-line b.due{color:var(--rose2)}.aa-line b.clr{color:var(--jade2)}
.aa-pill{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap;display:inline-block}
.aa-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.aa-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.aa-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.aa-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.aa-note b{color:var(--iris2)}
.aa-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}
.aa-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}
.aa-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}
.aa-acts{display:flex;gap:9px;flex-wrap:wrap}
.aa-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:132px;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:13px 18px;border-radius:13px;border:none;
 background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;text-decoration:none!important;transition:transform .2s,box-shadow .2s;box-shadow:0 9px 24px rgba(92,79,214,.34)}
.aa-btn .sh{position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.28),transparent 70%);transform:translateX(-130%);transition:transform .65s;pointer-events:none}
.aa-btn:hover .sh{transform:translateX(130%)}
.aa-btn:hover{transform:translateY(-3px);box-shadow:0 17px 38px rgba(92,79,214,.5)}
.aa-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669)}
.aa-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706);color:#231402}
.aa-btn.magenta{background:linear-gradient(135deg,var(--magenta),#be185d)}
.aa-btn.cyan{background:linear-gradient(135deg,var(--cyan),#0891b2)}
.aa-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.aa-btn.gh{background:rgba(9,13,36,.72);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.aa-btn.sm{padding:9px 13px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.aa-btn:disabled{opacity:.42;pointer-events:none}
.aa-quick{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:9px}
.aa-q{display:flex;flex-direction:column;align-items:center;gap:7px;padding:15px 9px;border-radius:14px;border:1px solid var(--line2);
 background:rgba(4,6,26,.5);cursor:pointer;font-family:inherit;color:var(--txt2);transition:.2s}
.aa-q:hover{transform:translateY(-4px);border-color:rgba(167,139,250,.45);background:rgba(124,109,242,.09);color:var(--iris2)}
.aa-q i{font-style:normal;font-size:22px;line-height:1}
.aa-q b{font-size:10.5px;font-weight:800;text-align:center;line-height:1.35}
.aa-grow{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:13px;border:1px solid var(--line2);background:rgba(4,6,26,.5);flex-wrap:wrap}
.aa-grow.bad{border-color:rgba(248,113,113,.45);background:rgba(239,68,68,.06)}
.aa-grow .gt{flex:1;min-width:130px}
.aa-grow .gt b{display:block;font-size:12.5px;font-weight:800}
.aa-grow .gt small{display:block;font-size:10px;color:var(--mute);margin-top:2px}
.aa-2{display:grid;grid-template-columns:1fr 1fr;gap:11px}
.aa-f{display:flex;flex-direction:column;gap:5px}
.aa-f label{font-size:11px;font-weight:800;color:var(--txt2)}
.aa-f input,.aa-f select,.aa-f textarea{width:100%;padding:11px 13px;border-radius:11px;border:1px solid var(--line2);background:rgba(4,6,26,.7);color:var(--txt);font-family:inherit;font-size:13.5px;font-weight:600}
.aa-f input:focus,.aa-f select:focus,.aa-f textarea:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.aa-bar{height:9px;border-radius:99px;background:rgba(150,164,190,.16);overflow:hidden}
.aa-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--jade2),var(--cyan));transition:width .8s;position:relative}
.aa-bar i::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.45),transparent 70%);background-size:180% 100%;animation:aaShine 2.4s linear infinite}
.aa-empty{text-align:center;padding:30px;color:var(--mute);font-size:13px}
.aa-empty i{font-style:normal;font-size:36px;display:block;margin-bottom:9px}
@media (max-width:640px){.aa{padding:15px 12px 56px}.aa-2{grid-template-columns:1fr}.aa-kpis{grid-template-columns:repeat(2,1fr)}
 .aa-av{width:64px;height:64px}.aa-btn{flex:1 1 calc(50% - 5px);min-width:0}.aa-btn.sm{flex:0 0 auto}}
`;
function css(){ if(document.getElementById('aaCss')) return; const s=document.createElement('style'); s.id='aaCss'; s.textContent=CSS; document.head.appendChild(s); }
const state={ tab:'actions' };
const PERMS={
  admin:{ praise:true, points:true, notify:true, group:true, profile:true, status:true, photo:true, password:true },
  assistant:{ praise:true, points:true, notify:true, group:true, profile:false, status:false, photo:true, password:false },
  teacher:{ praise:true, points:true, notify:true, group:false, profile:false, status:false, photo:true, password:false }
};

export async function mountAcademicActions(el,opts={}){
  css();
  const me=opts.user||auth.getCurrentUser();
  if(!me||!['admin','assistant','teacher'].includes(me.role)){
    el.innerHTML='<div class="aa"><div class="aa-card aa-empty"><i>🔒</i>الشاشة دي للموظفين بس</div></div>'; return;
  }
  const P=PERMS[me.role]||PERMS.teacher;
  const sid=opts.studentId||new URLSearchParams(location.search).get('id');
  const s=repo.get('users',sid);
  if(!s||s.role!=='student'){
    el.innerHTML='<div class="aa"><div class="aa-card aa-empty"><i>🔎</i>الطالب مش موجود<a class="aa-btn" href="'+pageUrl('assistant.html')+'" style="margin-top:14px">↩ رجوع</a></div></div>'; return;
  }
  const gs=studentGroups(sid), R=ratingFor(sid);
  const bal=points.pointsBalance(sid);
  const per=gs.map(g=>{
    const key=safe(()=>cycles.openRangeOf(g).key,'cycle-01');
    const rows=safe(()=>payments.dueMonths(sid,g),[]);
    const fee=safe(()=>payments.effFee(s,g),num(g.monthlyFee));
    const cur=rows.find(r=>r.month===key)||{ fee, paid:0, rem:fee };
    const arr=rows.filter(r=>r.month!==key).reduce((x,r)=>x+num(r.rem),0);
    return { g, cur, arr };
  });
  const due=per.reduce((x,p)=>x+num(p.cur.rem)+p.arr,0);
  const attempts=repo.query('examAttempts',a=>a.studentId===sid&&a.status==='released'&&a.refType!=='practice');
  const avg=attempts.length?Math.round(attempts.reduce((x,a)=>x+num(a.pct),0)/attempts.length):0;
  const bad=gs.filter(g=>gradeMismatch(s,g));
  const avatar=await personImage(s,{size:80}).catch(()=>null);
  const tabs=[['actions','⚡ إجراءات'],['acad','📊 أكاديمي'],['groups','🗂️ المجموعات'],['money','💰 التحصيل']];
  if(P.profile) tabs.push(['profile','👤 البيانات']);

  el.innerHTML=`<div class="aa">
    <section class="aa-hero aa-a"><div class="aa-hr">
      <img class="aa-av" src="${avatar||''}" alt="" ${P.photo?'data-photo':''}>
      <div class="aa-hm"><div class="aa-eye">⚡ شاشة الإجراء الأكاديمي</div>
        <h1>${esc(s.name)}</h1>
        <div class="aa-hsub"><b>${esc(s.code||'—')}</b><span>${esc(s.grade||'—')}</span>${ratingBadgeHTML(sid,{size:'sm'})}</div></div>
      <span class="aa-role">${me.role==='admin'?'🛡️ مدير':me.role==='assistant'?'🧑‍💼 مساعد':'🧑‍🏫 أستاذ'}</span>
    </div></section>
    ${bad.length?`<div class="aa-note rose">⛔ الطالب في <b>${bad.length}</b> مجموعة مش لصفه: ${bad.map(g=>esc(g.name)).join(' · ')}</div>`:''}
    <div class="aa-kpis">
      ${[['✨',fmt(bal),'نقطة',''],['📊',avg+'%','متوسط الدرجات','jade'],['💰',fmt(due),'متبقي',due?'amber':'jade'],
         ['🗂️',String(gs.length),'مجموعة',''],['📝',String(attempts.length),'امتحان مقيم','']]
        .map(([i,v,l,c],k)=>`<div class="aa-k ${c} aa-a" style="animation-delay:${k*40}ms"><i>${i}</i><b>${v}</b><span>${l}</span></div>`).join('')}
    </div>
    <div class="aa-tabs">${tabs.map(([k,l])=>`<button class="aa-tab ${state.tab===k?'on':''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="aaBody"></div></div>`;
  const re=()=>mountAcademicActions(el,opts);
  el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ state.tab=b.dataset.tab; re(); });
  el.querySelector('[data-photo]')?.addEventListener('click',()=>openPhotoManager(s,{ onDone:re }));
  const body=el.querySelector('#aaBody');
  if(state.tab==='actions') actionsTab(body,s,me,P,re);
  else if(state.tab==='acad') acadTab(body,s,sid,re);
  else if(state.tab==='groups') groupsTab(body,s,sid,P,re);
  else if(state.tab==='money') moneyTab(body,per,due);
  else profileTab(body,s,P,re);
  paintAvatars(el).catch(()=>{});
}
const safe=(fn,d)=>{ try{ const v=fn(); return v==null?d:v; }catch{ return d; } };

function actionsTab(body,s,me,P,re){
  const quick=[
    P.praise&&['praise','🌟','ثناء فوري'],
    P.points&&['points','✨','منح نقاط'],
    P.notify&&['notify','📣','إشعار'],
    P.group&&['move','🔀','تغيير مجموعة'],
    P.profile&&['edit','✏️','تعديل بيانات'],
    P.status&&['status',s.active===false?'▶️':'⏸️',s.active===false?'تفعيل':'إيقاف'],
    P.password&&['pw','🔑','باسورد جديد'],
    ['profile-page','📂','الملف الكامل']
  ].filter(Boolean);
  body.innerHTML=`<div class="aa">
    <div class="aa-card aa-a"><div class="aa-ch"><b>⚡ إجراءات سريعة</b><span class="aa-pill">${quick.length}</span></div>
      <div class="aa-quick">${quick.map(([k,i,l])=>`<button class="aa-q" data-act="${k}"><i>${i}</i><b>${l}</b></button>`).join('')}</div>
      <div class="aa-note">كل إجراء بيتطبق فوراً وبيوصل إشعار للطالب. الصلاحيات بتتحدد حسب دورك.</div></div>
    <div class="aa-card aa-a" style="--ah:#ec4899;--ah2:#be185d"><div class="aa-ch"><b>🌟 ثناء سريع</b></div>
      <div class="aa-acts">${[['ممتاز النهاردة',5],['التزام رائع',10],['مجهود مميز',15],['تحسّن ملحوظ',20]].map(([t,p])=>
        `<button class="aa-btn magenta sm" data-praise="${esc(t)}|${p}">${t} +${p}</button>`).join('')}</div></div>
  </div>`;
  body.querySelectorAll('[data-praise]').forEach(b=>b.onclick=()=>{
    const [t,p]=b.dataset.praise.split('|');
    doPraise(s,me,t,Number(p),re);
  });
  body.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{
    const k=b.dataset.act;
    if(k==='praise') praiseModal(s,me,re);
    else if(k==='points') pointsModal(s,me,re);
    else if(k==='notify') notifyModal(s,me,re);
    else if(k==='move') moveModal(s,re);
    else if(k==='edit') { state.tab='profile'; re(); }
    else if(k==='status') statusModal(s,re);
    else if(k==='pw') pwModal(s,re);
    else if(k==='profile-page') location.href=pageUrl('student-profile.html')+'?id='+encodeURIComponent(s.id);
  });
}
function acadTab(body,s,sid,re){
  const rows=repo.query('examAttempts',a=>a.studentId===sid&&a.refType!=='practice').sort((a,b)=>num(b.at)-num(a.at)).slice(0,12);
  const log=repo.query('manualPoints',p=>p.studentId===sid).sort((a,b)=>num(b.at)-num(a.at)).slice(0,12);
  body.innerHTML=`<div class="aa">
    <div class="aa-card aa-a"><div class="aa-ch"><b>📊 آخر الامتحانات</b><span class="aa-pill">${rows.length}</span></div>
      ${rows.length?rows.map(a=>`<div class="aa-line"><span style="flex:1;min-width:120px"><b style="color:var(--txt);font-size:12.5px">${esc(a.examTitle||'—')}</b>
        <div style="font-size:10px;color:var(--mute)">${new Date(a.at).toLocaleDateString('ar-EG')}</div></span>
        <span class="aa-pill ${a.status==='released'?(num(a.pct)>=num(a.passPct,75)?'jade':'rose'):'amber'}">${a.status==='released'?num(a.score)+'/'+num(a.max)+' · '+num(a.pct)+'%':'مستني'}</span></div>`).join('')
        :'<div class="aa-empty"><i>📝</i>مفيش محاولات</div>'}</div>
    <div class="aa-card aa-a" style="--ah:#fbbf24;--ah2:#f59e0b"><div class="aa-ch"><b>✨ آخر حركات النقاط</b><span class="aa-pill">${log.length}</span></div>
      ${log.length?log.map(p=>`<div class="aa-line"><span style="flex:1;min-width:120px">${esc(p.reason||'حركة')}</span>
        <span class="aa-pill ${p.points>0?'jade':'rose'}">${p.points>0?'+':''}${p.points}</span></div>`).join('')
        :'<div class="aa-empty"><i>✨</i>مفيش حركات</div>'}</div>
  </div>`;
}
function groupsTab(body,s,sid,P,re){
  const gs=studentGroups(sid);
  const avail=repo.list('groups').filter(g=>!gs.some(x=>x.id===g.id)&&(!s.grade||!g.grade||g.grade===s.grade));
  body.innerHTML=`<div class="aa">
    <div class="aa-card aa-a"><div class="aa-ch"><b>🗂️ مجموعاته</b><span class="aa-pill">${gs.length}</span></div>
      ${gs.length?gs.map(g=>{ const bad=gradeMismatch(s,g);
        return `<div class="aa-grow ${bad?'bad':''}"><div class="gt"><b>${esc(g.name)}${bad?' ⚠️':''}</b>
          <small>${esc(g.grade||'—')} · ${esc(g.center||'—')} · ${schedulesOf(g).map(x=>dayAr(x.day)+' '+fmt12(x.time)).join(' · ')||'—'}</small></div>
          ${P.group?`<button class="aa-btn rose sm" data-rm="${esc(g.id)}">➖ شيل</button>`:''}</div>`; }).join('')
        :'<div class="aa-empty"><i>🗂️</i>مش في أي مجموعة</div>'}</div>
    ${P.group?`<div class="aa-card aa-a" style="--ah:#34d399;--ah2:#10b981"><div class="ch"><b>➕ ضمّ لمجموعة</b></div>
      ${avail.length?`<div class="aa-f"><select id="aaAdd">${avail.map(g=>`<option value="${esc(g.id)}">${esc(g.name)} · ${esc(g.grade||'')} · ${esc(g.center||'')}</option>`).join('')}</select></div>
        <div class="aa-acts"><button class="aa-btn jade" data-add><span class="sh"></span>➕ ضمّ</button></div>`
        :'<div class="aa-note amber">مفيش مجموعة تانية لنفس صفه — اعمل مجموعة الأول.</div>'}</div>`:''}
  </div>`;
  body.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{
    const g=repo.get('groups',b.dataset.rm);
    openModal({ title:'➖ شيل من '+g.name, bodyHtml:modalNote('الطالب هيتشال من المجموعة ومن منصب الليدر. الدفعات والحضور بيفضلوا في السجل.'), submitLabel:'شيل',
      onSubmit:(d,close)=>{ removeStudentFromGroup(sid,g.id); close(true); toast.info('اتشال ✅'); re(); }});
  });
  body.querySelector('[data-add]')?.addEventListener('click',()=>{
    const gid=body.querySelector('#aaAdd').value;
    try{ addStudentToGroup(sid,gid,{source:'academic-actions'}); confetti(80); toast.success('اتضمّ ✅'); re(); }
    catch(e){ toast.error(e.message); }
  });
}
function moneyTab(body,per,due){
  body.innerHTML=`<div class="aa">
    <div class="aa-card aa-a" style="--ah:${due?'#fbbf24':'#34d399'};--ah2:${due?'#f59e0b':'#10b981'}">
      <div class="aa-ch"><b>💰 التحصيل</b><span class="aa-pill ${due?'amber':'jade'}">${due?fmt(due)+' ج متبقي':'خالص ✅'}</span></div>
      ${per.length?per.map(x=>`<div style="border:1px solid var(--line2);border-radius:13px;padding:13px;background:rgba(4,6,26,.45)">
        <div class="aa-ch" style="margin-bottom:7px"><b style="font-size:13.5px">${esc(x.g.name)}</b></div>
        <div class="aa-line"><span>الشهرية</span><b class="num">${fmt(num(x.cur.fee))} ج</b></div>
        <div class="aa-line"><span>مسدد</span><b class="num clr">${fmt(num(x.cur.paid))} ج</b></div>
        <div class="aa-line"><span>متبقي الدورة</span><b class="num ${num(x.cur.rem)?'due':'clr'}">${fmt(num(x.cur.rem))} ج</b></div>
        <div class="aa-line"><span>متأخرات</span><b class="num ${x.arr?'due':'clr'}">${fmt(x.arr)} ج</b></div>
      </div>`).join(''):'<div class="aa-empty"><i>💰</i>مفيش مجموعات</div>'}
      <div class="aa-note">تسجيل الدفعات من قسم التحصيل في لوحة الأسست.</div></div>
  </div>`;
}
function profileTab(body,s,P,re){
  body.innerHTML=`<div class="aa"><div class="aa-card aa-a"><div class="aa-ch"><b>👤 بيانات الطالب</b></div>
    <div class="aa-2">
      <div class="aa-f"><label>الاسم</label><input id="pfName" value="${esc(s.name||'')}"></div>
      <div class="aa-f"><label>الموبايل</label><input id="pfPhone" value="${esc(s.phone||'')}"></div>
      <div class="aa-f"><label>المرحلة</label><select id="pfStage">${STAGES.map(x=>`<option ${s.stage===x?'selected':''}>${esc(x)}</option>`).join('')}</select></div>
      <div class="aa-f"><label>الصف</label><select id="pfGrade">${gradesOf(s.stage||'ثانوي').map(g=>`<option ${s.grade===g?'selected':''}>${esc(g)}</option>`).join('')}</select></div>
      <div class="aa-f"><label>المدرسة</label><input id="pfSchool" value="${esc(s.school||'')}"></div>
      <div class="aa-f"><label>ولي الأمر</label><input id="pfPName" value="${esc(s.parentName||'')}"></div>
      <div class="aa-f"><label>موبايل ولي الأمر</label><input id="pfPPhone" value="${esc(s.parentPhone||'')}"></div>
      <div class="aa-f"><label>الكود</label><input value="${esc(s.code||'')}" readonly></div>
    </div>
    <div class="aa-f"><label>العنوان</label><textarea id="pfAddr" rows="2">${esc(s.address||'')}</textarea></div>
    <div class="aa-acts"><button class="aa-btn jade" data-save><span class="sh"></span>💾 حفظ البيانات</button></div>
    <div class="aa-note amber">⚠️ تغيير الصف ممكن يخلي مجموعات حالية مش مناسبة — راجع تبويب المجموعات بعد الحفظ.</div>
  </div></div>`;
  const st=body.querySelector('#pfStage'), gr=body.querySelector('#pfGrade');
  st.onchange=()=>{ gr.innerHTML=gradesOf(st.value).map(g=>`<option>${esc(g)}</option>`).join(''); };
  body.querySelector('[data-save]').onclick=()=>{
    const g=id=>body.querySelector('#'+id).value.trim();
    const name=g('pfName');
    if(name.split(/\s+/).filter(Boolean).length<2){ toast.error('اكتب الاسم كامل'); return; }
    repo.set('users',s.id,{ ...repo.get('users',s.id), name, phone:g('pfPhone'), stage:st.value, grade:gr.value,
      school:g('pfSchool'), parentName:g('pfPName'), parentPhone:g('pfPPhone'), address:g('pfAddr'), updatedAt:Date.now() });
    EventBus.publish('users:changed',{id:s.id});
    confetti(80); toast.success('اتحفظت البيانات ✅'); re();
  };
}
/* ── actions ── */
function grant(sid,pts,reason,me){
  const id=uid('mp_');
  const s=repo.get('users',sid);
  repo.set('manualPoints',id,{ id, studentId:sid, points:pts, reason, by:me.id, teacherId:s?.teacherId||null, ref:'act_'+id, at:Date.now() });
  const nid=uid('nt_');
  repo.set('notifications',nid,{ id:nid, targetUserId:sid, title:pts>0?'🎁 نقاط جديدة':'⚠️ خصم نقاط',
    message:`${reason} — ${pts>0?'+':''}${pts} نقطة`, type:pts>0?'success':'warning', priority:'high',
    meta:{event:'points:added',section:'points'}, read:false, reads:{}, at:Date.now() });
  EventBus.publish('points:added',{studentId:sid});
  EventBus.publish('notify:new',repo.get('notifications',nid));
}
function doPraise(s,me,text,pts,re){
  grant(s.id,pts,'🌟 '+text,me);
  confetti(110); toast.success('اتسجّل الثناء +'+pts+' نقطة 🌟'); re();
}
function praiseModal(s,me,re){
  openModal({ title:'🌟 ثناء — '+s.name, submitLabel:'🌟 ابعت الثناء',
    bodyHtml: textField('نص الثناء','text','text','التزامك رائع النهاردة',true)+textField('نقاط المكافأة','pts','number',10,true),
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return;
      doPraise(s,me,d.text,Math.max(0,Number(d.pts)||0),re); close(true); }});
}
function pointsModal(s,me,re){
  openModal({ title:'✨ منح نقاط — '+s.name, submitLabel:'✨ طبّق',
    bodyHtml: modalNote('الرصيد الحالي: <b>'+fmt(points.pointsBalance(s.id))+'</b> نقطة. تقدر تدي أو تخصم.')+
      textField('عدد النقاط (سالب للخصم)','pts','number',10,true)+textField('السبب','reason','text','مكافأة اجتهاد',true),
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return;
      const n=Math.round(Number(d.pts)||0);
      if(!n) throw new Error('اكتب عدد غير صفر');
      grant(s.id,n,d.reason,me); close(true); confetti(90); toast.success('اتطبّق '+n+' نقطة ✅'); re(); }});
}
function notifyModal(s,me,re){
  openModal({ title:'📣 إشعار — '+s.name, wide:true, submitLabel:'📨 ابعت',
    bodyHtml: textField('العنوان','title','text','📣 تنبيه مهم',true)+
      textareaField('الرسالة','msg','اكتب رسالتك…',3,true)+
      selectField('النوع','kind',[{value:'info',label:'📣 إعلان'},{value:'exam',label:'📝 امتحان'},{value:'payment',label:'💰 مطالبة دفع'},{value:'warning',label:'⚠️ تنبيه'},{value:'danger',label:'⛔ عاجل'},{value:'success',label:'🎉 خبر حلو'}],'info')+
      `<label style="display:flex;align-items:center;gap:9px;padding:11px 13px;border:1px solid rgba(150,164,190,.16);border-radius:11px;background:rgba(4,6,26,.5);cursor:pointer;font-size:12.5px;font-weight:700;margin-top:11px">
        <input type="checkbox" id="ntFull" style="width:18px;height:18px;accent-color:#fbbf24"> 🔔 يظهر ملء الشاشة أول ما يفتح الداشبورد</label>`,
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return;
      const full=R.querySelector('#ntFull').checked;
      const id=uid('nt_');
      repo.set('notifications',id,{ id, targetUserId:s.id, title:d.title, message:d.msg,
        type:d.kind==='exam'||d.kind==='payment'?d.kind:d.kind, alertKind:d.kind, fullscreen:full,
        priority:full?'high':'normal', meta:{event:'staff:notify',section:d.kind==='exam'?'exams':d.kind==='payment'?'payments':'home'},
        read:false, reads:{}, at:Date.now(), by:me.id });
      EventBus.publish('notify:new',repo.get('notifications',id));
      close(true); confetti(70); toast.success('اتبعت الإشعار ✅'); re(); }});
}
function moveModal(s,re){
  const gs=studentGroups(s.id);
  const avail=repo.list('groups').filter(g=>!gs.some(x=>x.id===g.id)&&(!s.grade||!g.grade||g.grade===s.grade));
  if(!avail.length){ toast.warning('مفيش مجموعة تانية لنفس صفه'); return; }
  openModal({ title:'🔀 تغيير مجموعة — '+s.name, submitLabel:'🔀 انقل',
    bodyHtml: (gs.length?selectField('شيل من','from',gs.map(g=>({value:g.id,label:g.name})),gs[0].id):'')+
      selectField('ضمّ لـ','to',avail.map(g=>({value:g.id,label:g.name+' · '+(g.center||'')})),avail[0].id)+
      modalNote('الطالب هيتشال من القديمة ويتضمّ للجديدة. الدفعات والحضور بيفضلوا في السجل.'),
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return;
      try{ addStudentToGroup(s.id,d.to,{source:'move'}); if(d.from) removeStudentFromGroup(s.id,d.from);
        close(true); confetti(100); toast.success('اتنقل ✅'); re(); }catch(e){ throw new Error(e.message); } }});
}
function statusModal(s,re){
  const on=s.active!==false;
  openModal({ title:(on?'⏸️ إيقاف':'▶️ تفعيل')+' — '+s.name,
    bodyHtml:modalNote(on?'الطالب مش هيقدر يدخل حسابه لحد ما تفعّله تاني.':'هيقدر يدخل حسابه تاني.'),
    submitLabel:on?'⏸️ أوقف':'▶️ فعّل',
    onSubmit:(d,close)=>{ repo.set('users',s.id,{ ...repo.get('users',s.id), active:!on, updatedAt:Date.now() });
      EventBus.publish('users:changed',{id:s.id}); close(true); toast.success(on?'اتوقف ⏸️':'اتفعّل ▶️'); re(); }});
}
function pwModal(s,re){
  openModal({ title:'🔑 باسورد جديد — '+s.name, submitLabel:'💾 عيّن',
    bodyHtml: modalNote('الباسورد القديم مش هيظهر. الطالب هيستخدم الجديد من أول دخول.')+
      textField('الباسورد الجديد','pw','text','',true),
    onSubmit:async(d,close,R)=>{ if(!validateRequired(R))return;
      if(d.pw.trim().length<4) throw new Error('4 أحرف على الأقل');
      const sec=await import('../../core/secrets.js');
      await sec.setPassword(s.id,d.pw.trim());
      const nid=uid('nt_');
      repo.set('notifications',nid,{ id:nid, targetUserId:s.id, title:'🔑 باسوردك اتغيّر',
        message:'الإدارة عيّنت لك باسورد جديد: '+d.pw.trim(), type:'warning', priority:'high',
        meta:{event:'password:reset',section:'settings'}, read:false, reads:{}, at:Date.now() });
      EventBus.publish('notify:new',repo.get('notifications',nid));
      close(true); confetti(80); toast.success('اتعيّن الباسورد ✅'); re(); }});
}
export default mountAcademicActions;