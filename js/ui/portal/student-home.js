// Student home — uses the SAME membership source as the shell, so counts never contradict.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { register, unregister } from '../../core/scheduler.js';
import { pageUrl } from '../../core/paths.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { esc, openModal, textField, selectField, textareaField, modalNote, validateRequired } from '../components/modal.js';
import { openPhotoManager } from '../components/people.js';
import { personImage, initialAvatar } from '../../core/images.js';
import { ratingFor, ratingBadgeHTML } from '../family/attendance-rating.js';
import { studentGroups, leaderGroups, gradeMismatch } from '../../domain/enrollment-guard.js';
import * as cycles from '../../domain/cycles.js';
import * as points from '../../domain/points.js';
import * as payments from '../../domain/payments.js';
import { schedulesOf, durationOf, fmt12, dayAr } from '../../domain/schedule.js';

const JOB='sd-home-clock';
const TIPS=['الحضور في ميعادك بيديك نقاط كل حصة ✨','كمّل بروفايلك مرة واحدة وخد نقاط 🎯','صندوق الحظ بيفتح بعد العصر 🎁','حل التحدي اليومي واكسب نقاط 🎮','لو غبت بالغلط ابعت اعتراض 📸','راجع سبورة الحصة قبل ما تنام 📋','سلسلة حضورك بتكبر كل حصة 🔥'];
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const fmt=n=>Number(n||0).toLocaleString('en-US');
const greet=()=>{ const h=new Date().getHours(); return h<5?['🌙','ليلة موفقة']:h<12?['🌅','صباح الخير']:h<17?['☀️','نهارك سعيد']:h<21?['🌆','مساء الخير']:['🌙','ليلة موفقة']; };
const safe=(fn,d)=>{ try{ const v=fn(); return v==null?d:v; }catch{ return d; } };
const teamOf=g=>{ const t=repo.get('users',g?.teacherId); return t?.name?'تيم '+t.name:'تيم الأستاذ'; };
let celebrated=false, stopSelf=null;

const CSS=`
.shx{--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);--txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171}
.shx-id{display:flex;align-items:center;gap:14px;margin-bottom:12px;position:relative;z-index:2}
.shx-av{position:relative;width:74px;height:74px;flex:none;cursor:pointer;border-radius:50%;transition:transform .22s}
.shx-av:hover{transform:scale(1.05)}
.shx-av img{width:100%;height:100%;border-radius:50%;object-fit:cover;border:3px solid rgba(255,255,255,.45);box-shadow:0 10px 26px rgba(2,4,18,.4);display:block;background:rgba(255,255,255,.2)}
.shx-av .cam{position:absolute;bottom:-2px;inset-inline-end:-2px;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:12px;background:linear-gradient(140deg,#fbbf24,#d97706);color:#231402;box-shadow:0 4px 12px rgba(217,119,6,.5);border:2px solid rgba(8,11,38,.9)}
.shx-tier{display:flex;align-items:center;gap:13px;padding:14px;border-radius:16px;background:linear-gradient(148deg,var(--tb,rgba(124,109,242,.16)),rgba(4,6,26,.55));border:1px solid var(--th,rgba(146,152,255,.3))}
.shx-tico{width:50px;height:50px;border-radius:15px;display:grid;place-items:center;font-size:24px;flex:none;background:rgba(4,6,26,.5);border:1px solid var(--th,rgba(146,152,255,.3))}
.shx-ttx{flex:1;min-width:0}
.shx-ttx b{display:block;font-size:15px;font-weight:900;line-height:1.3}
.shx-ttx small{display:block;font-size:11px;color:var(--txt2);margin-top:4px;line-height:1.6}
.shx-ladder{display:flex;gap:5px;margin-top:10px}
.shx-ls{flex:1;height:6px;border-radius:99px;background:rgba(150,164,190,.18);overflow:hidden}
.shx-ls i{display:block;height:100%;width:0;border-radius:99px;transition:width .8s}
.shx-ls.on i,.shx-ls.past i{width:100%}
.shx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:13px;align-items:start}
.shx-g{background:linear-gradient(152deg,rgba(14,19,50,.88),rgba(9,13,36,.74));border:1px solid var(--line);border-radius:17px;padding:16px;display:flex;flex-direction:column;gap:11px;position:relative;overflow:hidden;transition:transform .22s}
.shx-g:hover{transform:translateY(-3px)}
.shx-g::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--gh,var(--iris)),var(--gh2,var(--iris2)))}
.shx-gh{display:flex;align-items:flex-start;gap:9px;flex-wrap:wrap}
.shx-gh b{flex:1;min-width:120px;font-size:14.5px;font-weight:900;line-height:1.4}
.shx-pill{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap;display:inline-block}
.shx-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.shx-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.shx-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.shx-sub{font-size:10.5px;color:var(--mute);line-height:1.7}
.shx-sub b{color:var(--iris2)}
.shx-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.shx-line:last-child{border:none}
.shx-line span{color:var(--mute);font-weight:700}
.shx-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.shx-line b.ar{font-family:inherit;font-size:11px}
.shx-bar{height:8px;border-radius:99px;background:rgba(150,164,190,.16);overflow:hidden}
.shx-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--jade2),var(--cyan));transition:width .8s}
.shx-money{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap;background:rgba(4,6,26,.5);border:1px solid var(--line2);border-radius:12px;padding:11px 13px}
.shx-money .l{font-size:11px;color:var(--mute);font-weight:700;line-height:1.55}
.shx-money .v{font-family:var(--font-en,'Poppins',monospace);font-size:19px;font-weight:800}
.shx-note{border-radius:11px;padding:10px 12px;font-size:11px;line-height:1.8;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.shx-note b{color:var(--iris2)}
.shx-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}
.shx-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}
.shx-acts{display:flex;gap:7px;flex-wrap:wrap}
.shx-b{flex:1 1 auto;min-width:100px;display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:9px 13px;border-radius:10px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:11px;font-weight:800;cursor:pointer;transition:.16s;text-decoration:none!important}
.shx-b:hover{transform:translateY(-2px);box-shadow:0 9px 20px rgba(92,79,214,.36)}
.shx-b.gh{background:rgba(4,6,26,.6);border:1px solid var(--line2);color:var(--txt2)}
.shx-b.info{background:linear-gradient(135deg,#60a5fa,#2563eb)}
.shx-alert{display:flex;align-items:center;gap:11px;padding:12px 15px;border-radius:14px;background:rgba(59,130,246,.1);border:1px solid rgba(59,130,246,.36);font-size:12.5px;font-weight:700;line-height:1.75;flex-wrap:wrap;color:var(--txt2)}
.shx-alert .ai{font-size:19px;flex:none}
.shx-alert .at{flex:1;min-width:160px}
.shx-alert button{flex:0 0 auto;padding:9px 15px;border-radius:10px;border:none;background:linear-gradient(135deg,#60a5fa,#2563eb);color:#fff;font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer}
@media (max-width:640px){.shx-grid{grid-template-columns:1fr}.shx-av{width:60px;height:60px}.shx-tico{width:44px;height:44px;font-size:21px}}
`;
function css(){ if(document.getElementById('shxCss')) return; const s=document.createElement('style'); s.id='shxCss'; s.textContent=CSS; document.head.appendChild(s); }
function lastAttendance(gid,sid){
  const rows=repo.query('attendance',a=>a.groupId===gid&&a.status==='approved'&&(a.records||[]).some(r=>String(r.studentId)===String(sid)))
    .sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const a=rows[0];
  return a?{date:a.date,rec:(a.records||[]).find(r=>String(r.studentId)===String(sid))}:null;
}
function cycleInfo(g,sid){
  const key=safe(()=>cycles.openRangeOf(g).key,'cycle-01');
  const v=safe(()=>cycles.groupSessions(g.id,key),{done:0,required:num(g.sessionsPerMonth,8)});
  const required=num(v.required,num(g.sessionsPerMonth,8)), done=num(v.done);
  const warnSession=Math.max(1,required-num(g.warnAt,4)+1);
  const rows=safe(()=>payments.dueMonths(sid,g),[]);
  const fee=safe(()=>payments.effFee(repo.get('users',sid),g),num(g.monthlyFee));
  const cur=rows.find(r=>r.month===key)||{fee,paid:0,rem:fee};
  const arr=rows.filter(r=>r.month!==key).reduce((s,r)=>s+num(r.rem),0);
  return { key, required, done, warnSession, reached:done>=warnSession, remaining:Math.max(0,warnSession-done), cur, arr };
}
function fileDispute(p){
  const s=repo.get('users',p.studentId), g=repo.get('groups',p.groupId);
  const id='dp_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  repo.set('disputes',id,{ id, studentId:p.studentId, studentName:s?.name||'', groupId:p.groupId, groupName:g?.name||'',
    type:p.type, typeLabel:p.type==='attendance'?'📸 حضور':'⚠️ عطل', date:p.date||iso(new Date()), reason:p.reason,
    status:'pending', by:p.studentId, byStudent:true, reply:'', at:Date.now(), ...(p.extra||{}) });
}
function faultModal(gid,sid,done){
  const g=repo.get('groups',gid); if(!g){ toast.error('المجموعة مش موجودة'); return; }
  openModal({ title:'⚠️ إبلاغ عن عطل — '+g.name, wide:true, submitLabel:'📨 ابعت',
    bodyHtml: modalNote('بلّغ <b>'+esc(teamOf(g))+'</b> وهيصلحها.')+
      selectField('نوع الغلطة','kind',[{value:'schedule',label:'🗓️ المواعيد'},{value:'fee',label:'💵 الشهرية'},{value:'grade',label:'🎓 الصف'},{value:'center',label:'🏢 السنتر'},{value:'other',label:'❓ تانية'}],'schedule')+
      textareaField('اكتب الغلطة','reason','مثال: ميعاد الحصة السبت 4 مش 5…',3,true),
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return;
      fileDispute({studentId:sid,groupId:gid,type:'group',reason:'['+d.kind+'] '+d.reason});
      close(true); toast.success('وصل البلاغ ✅'); done?.(); }});
}
function objModal(gid,sid,date,done){
  const g=repo.get('groups',gid);
  openModal({ title:'📸 حضرت فعلياً — '+date, wide:true, submitLabel:'📨 ابعت',
    bodyHtml: modalNote('اتسجّلت <b>غايب</b> في <b>'+esc(g?.name||'')+'</b> يوم <b class="num">'+esc(date)+'</b>.')+
      textField('إثبات / ملاحظة','reason','text','',true)+textField('وقت وصولك','time','time',''),
    onSubmit:(d,close,R)=>{ if(!validateRequired(R))return;
      fileDispute({studentId:sid,groupId:gid,type:'attendance',date,reason:d.reason+(d.time?' — '+d.time:'')});
      close(true); confetti(70); toast.success('وصل اعتراضك ✅'); done?.(); }});
}
function nextSession(groups){
  const now=new Date();
  for(let i=0;i<8;i++){
    const d=new Date(now); d.setDate(d.getDate()+i);
    const ds=iso(d), wd=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getDay()];
    for(const g of groups){
      if((repo.get('cancelledSessions','cs_'+ds)?.groups||[]).includes(g.id)) continue;
      const ex=(repo.get('dayOverrides',ds)?.extra||[]).filter(e=>e.gid===g.id);
      const t=ex.length?ex[ex.length-1].time:(repo.get('dayOverrides',ds)?.times?.[g.id]||schedulesOf(g).find(s=>s.day===wd)?.time);
      if(!t) continue;
      if(i===0){ const [h,m]=t.split(':').map(Number); if(h*60+m<=now.getHours()*60+now.getMinutes()) continue; }
      return { group:g, date:ds, time:t };
    }
  }
  return null;
}

export async function mountStudentHome(el, opts={}){
  css(); unregister(JOB);
  if(stopSelf){ try{ stopSelf(); }catch{} stopSelf=null; }
  const user=opts.user||auth.getCurrentUser();
  if(!user){ el.innerHTML='<div class="card empty">سجّل دخول الأول</div>'; return; }
  const sid=opts.studentId||opts.sid||user.id;
  const me=repo.get('users',sid)||user;
  const groups=studentGroups(sid);            // ← same source as the shell
  const lead=leaderGroups(sid);
  const gids=new Set(groups.map(g=>g.id));
  const R=ratingFor(sid), tier=R.tier;
  const balance=points.pointsBalance(sid);
  const streak=safe(()=>{
    const rows=repo.query('attendance',a=>a.status==='approved'&&(a.records||[]).some(r=>String(r.studentId)===String(sid)))
      .sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    let n=0; for(const a of rows){ const r=(a.records||[]).find(x=>String(x.studentId)===String(sid)); if(r?.status==='absent') break; n++; } return n;
  },0);
  const infos=groups.map(g=>({g,c:cycleInfo(g,sid),last:lastAttendance(g.id,sid)}));
  const due=infos.reduce((s,x)=>s+num(x.c.cur.rem)+x.c.arr,0);
  const alerts=infos.filter(x=>num(x.c.cur.rem)+x.c.arr>0&&(x.c.reached||x.c.arr>0));
  const absentLast=infos.filter(x=>x.last?.rec?.status==='absent');
  const badGrade=groups.filter(g=>gradeMismatch(me,g));
  const openDp=repo.query('disputes',d=>String(d.studentId)===String(sid)&&d.status==='pending');
  const next=nextSession(groups);
  const availExam=repo.query('exams',e=>gids.has(e.groupId)&&e.published!==false&&e.kind!=='offline'
    &&!repo.query('examAttempts',a=>a.refId===e.id&&String(a.studentId)===String(sid)&&a.refType!=='practice').length)[0];
  const pendingManual=repo.query('examAttempts',a=>String(a.studentId)===String(sid)&&a.refType!=='practice'&&num(a.manualCount)>num(a.manualGraded)).length;
  const posts=repo.query('classPosts',p=>gids.has(p.groupId)).sort((a,b)=>num(b.at)-num(a.at)).slice(0,3);
  const news=repo.query('notifications',n=>n.targetUserId===sid&&!n.read).sort((a,b)=>num(b.at)-num(a.at)).slice(0,3);
  const attempts=repo.query('examAttempts',a=>String(a.studentId)===String(sid)&&a.status==='released'&&a.refType!=='practice');
  const avgPct=attempts.length?Math.round(attempts.reduce((s,a)=>s+num(a.pct),0)/attempts.length):0;
  const weekAgo=Date.now()-7*86400000;
  const weekPoints=repo.query('manualPoints',p=>String(p.studentId)===String(sid)&&p.points>0&&num(p.at)>=weekAgo).reduce((s,p)=>s+num(p.points),0);
  const goalPct=Math.min(100,Math.round(weekPoints*100/50));
  const perfect=repo.query('challengeAttempts',a=>String(a.studentId)===String(sid)&&num(a.total)>0&&num(a.correct)===num(a.total)).length>0;
  const ach=[['📸','أول حضور',streak>=1],['🔥','سلسلة 5',streak>=5],['💯','100 نقطة',balance>=100],['🎯','بروفايل كامل',R.photo&&!(R.gaps||[]).length],['🏅','امتحان ناجح',attempts.some(a=>num(a.pct)>=75)],['🌟','علامة كاملة',perfect]];
  const unlocked=ach.filter(a=>a[2]).length;
  const shortcuts=[['attendance','📸','التزامي'],['myschedule','🗓️','جدولي'],['grades','📊','درجاتي'],['exams','📝','امتحاناتي'],['challenges','🎮','تحديات'],['store','🎁','متجر'],['posts','📋','سبورات'],['settings','⚙️','إعدادات']];
  const weeklySessions=groups.reduce((s,g)=>s+schedulesOf(g).length,0);
  const [emoji,hello]=greet();
  const avatar=await personImage(me,{size:74}).catch(()=>initialAvatar(me.name,74));
  const tierArc=R.hasData?Math.max(8,100-R.level*25):0;

  el.innerHTML=`<div class="shx">
    <div id="sdSelf"></div>
    ${!groups.length?`<div class="shx-alert" style="background:rgba(245,158,11,.1);border-color:rgba(251,191,36,.4)"><span class="ai">🗂️</span>
      <div class="at"><b>مش متسجّل في أي مجموعة دلوقتي</b> — ابعت كودك <b class="num">${esc(me.code||'')}</b> لتيم الأستاذ يضمّك.</div></div>`:''}
    ${badGrade.length?`<div class="shx-alert" style="background:rgba(239,68,68,.1);border-color:rgba(248,113,113,.4)"><span class="ai">⚠️</span>
      <div class="at"><b>${badGrade.length} مجموعة مش لصفك</b> — ${badGrade.map(g=>esc(g.name)).join(' · ')}. كلّم تيم الأستاذ يصلحها.</div></div>`:''}
    ${alerts.length?`<div class="sd-alertstrip"><span class="ico">⚠️</span>
      <div style="flex:1;min-width:180px"><b>${alerts.length} مجموعة محتاجة سداد</b><div class="sd-muted">${alerts.map(a=>esc(a.g.name)+' · '+fmt(num(a.c.cur.rem)+a.c.arr)+' ج').join(' · ')}</div></div>
      <button class="btn btn-danger btn-sm" data-scroll-groups>التفاصيل ↓</button></div>`:''}
    ${absentLast.length?`<div class="shx-alert"><span class="ai">📸</span>
      <div class="at"><b>اتسجّلت غايب في ${absentLast.length} حصة</b> — لو حضرت فعلاً ابعت اعتراض.</div>
      <button data-obj-first="${esc(absentLast[0].g.id)}" data-obj-date="${esc(absentLast[0].last.date)}">📸 حضرت فعلياً</button></div>`:''}
    ${openDp.length?`<div class="shx-alert" style="background:rgba(245,158,11,.1);border-color:rgba(251,191,36,.4)"><span class="ai">⏳</span><div class="at"><b>${openDp.length}</b> اعتراض مستني المراجعة.</div></div>`:''}
    ${pendingManual?`<div class="shx-alert" style="background:rgba(245,158,11,.1);border-color:rgba(251,191,36,.4)"><span class="ai">🖊️</span><div class="at"><b>${pendingManual}</b> امتحان فيه إجابة قيد التصحيح.</div></div>`:''}
    ${lead.length?`<button class="sd-leadbanner" data-go="leader"><span class="lb-crown">👑</span><span style="flex:1;text-align:start">أنت ليدر ${lead.length>1?lead.length+' مجموعات':esc(lead[0].name)}<small>ارصد الحضور · بلّغ دفعة · انشر السبورة</small></span><span class="lb-go">↗</span></button>`:''}

    <section class="sd-hero" id="sdHero">
      <div class="sd-hero-aurora" aria-hidden="true"></div><div class="sd-hero-grid" aria-hidden="true"></div>
      <span class="sd-orb o1" aria-hidden="true"></span><span class="sd-orb o2" aria-hidden="true"></span><span class="sd-orb o3" aria-hidden="true"></span>
      <div class="sd-hero-row">
        <div class="sd-hero-main">
          <div class="shx-id">
            <div class="shx-av" data-photo title="اضغط لتغيير صورتك"><img src="${avatar}" alt="${esc(me.name)}"><span class="cam">📷</span></div>
            <div style="flex:1;min-width:0">
              <div class="sd-hello"><span class="sd-hello-emoji">${emoji}</span><span>${hello} يا</span></div>
              <h2 class="sd-name">${esc(String(me.name||'').split(' ')[0])}<span class="sd-wave">👋</span></h2>
              <div class="sd-brandline">${esc(me.code||'')} · ${esc(me.grade||'')}</div>
            </div>
          </div>
          <div class="sd-tip"><span>💡</span><p>${TIPS[new Date().getDay()]}</p></div>
          <div class="sd-badges">
            <span class="sd-badge" style="--i:0">🗂️ <b class="num">${groups.length}</b> مجموعة</span>
            <span class="sd-badge" style="--i:1">✨ <b class="num">${fmt(balance)}</b> نقطة</span>
            <span class="sd-badge" style="--i:2">🔥 سلسلة <b class="num">${streak}</b></span>
            <span class="sd-badge ${due?'is-due':'is-clear'}" style="--i:3">${due?'💰 متبقي <b class="num">'+fmt(due)+'</b> ج':'✅ السداد كامل'}</span>
          </div>
        </div>
        <div class="sd-ringwrap">
          <svg class="sd-ring" viewBox="0 0 120 120" role="img" aria-label="التزامي ${esc(tier.ar)}">
            <defs><linearGradient id="sdRingGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#dcd6ff"/><stop offset="1" stop-color="#a5f3fc"/></linearGradient></defs>
            <circle cx="60" cy="60" r="52" class="sd-ring-bg"/>
            <circle cx="60" cy="60" r="52" class="sd-ring-arc" stroke="url(#sdRingGrad)" style="stroke-dasharray:${(2*Math.PI*52).toFixed(1)};stroke-dashoffset:${(2*Math.PI*52*(1-tierArc/100)).toFixed(1)}"/>
          </svg>
          <div class="sd-ring-txt"><b style="font-size:26px">${tier.icon}</b><small>${esc(tier.ar)}</small></div>
        </div>
      </div>
    </section>

    <div class="card sd-cta"><span class="sd-cta-ico">👨‍👩‍👦</span>
      <div class="sd-cta-txt"><b>متابعة ولي الأمر</b><div class="sd-muted">افتح لوحة ولي أمرك يشوف التزامك ودرجاتك.</div></div>
      <button class="btn btn-primary" data-parent>افتح اللوحة ↗</button></div>

    <div class="card sd-next ${next?'':'is-empty'}" id="sdNext">
      ${next?`<div class="sd-next-info"><div class="sd-next-l">⏭️ أقرب حصة</div><b>${esc(next.group.name)}</b>
        <div class="sd-chips"><span class="chip">🏢 ${esc(next.group.center||'')}</span><span class="chip info num">${next.time}</span><span class="chip">${new Date(next.date+'T00:00:00').toLocaleDateString('ar-EG',{weekday:'long'})}</span><button class="btn btn-ghost btn-sm" data-go="myschedule">🗓️ جدولي</button></div></div>
        <div class="sd-clock" id="sdClock">
          <div class="sd-clock-ringwrap"><svg viewBox="0 0 100 100" class="sd-clock-ring"><circle cx="50" cy="50" r="44" class="bg"/><circle cx="50" cy="50" r="44" class="arc" id="sdClockArc"/></svg>
            <div class="sd-clock-in"><span class="sd-count num" id="sdCountdown">--:--:--</span><small id="sdClockLabel">فاضل على الحصة</small></div></div>
          <div class="sd-clock-flat"><div class="sd-flat-row"><span class="sd-count num" id="sdCountdownFlat">--:--:--</span><small id="sdClockLabelFlat">فاضل على الحصة</small></div><div class="sd-clock-bar"><i id="sdClockBar"></i></div></div>
        </div>`:'<div class="empty" style="padding:14px"><span class="ico">📅</span>مفيش حصص جاية في جدولك</div>'}
    </div>

    ${availExam?`<div class="card sd-examcard"><span class="sd-exam-ico">📝</span>
      <div style="flex:1;min-width:180px"><b>امتحان مستنيك: ${esc(availExam.title)}</b><div class="sd-muted">${esc(repo.get('groups',availExam.groupId)?.name||'')}</div></div>
      <button class="btn btn-primary sd-pulse" data-exam="${esc(availExam.id)}">ابدأ ←</button></div>`:''}

    <div class="card" style="gap:12px">
      <div class="card-title">📸 التزامي في الحضور ${R.hasData?`<span class="chip">${R.trend.icon} ${esc(R.trend.ar)}</span>`:''}</div>
      <div class="shx-tier" style="--th:${tier.hue}66;--tb:${tier.hue}1f">
        <div class="shx-tico">${tier.icon}</div>
        <div class="shx-ttx"><b style="color:${tier.hue}">${esc(tier.ar)}</b><small>${esc(R.hasData?tier.line:'أول ما تحضر حصص هيظهر تقييمك')}</small></div>
      </div>
      <div class="shx-ladder">${[...Array(4)].map((_,i)=>{ const idx=3-i; const cls=!R.hasData?'':idx===R.level?'on':idx>R.level?'past':''; const hue=['#f87171','#fbbf24','#22d3ee','#34d399'][idx];
        return `<div class="shx-ls ${cls}"><i style="background:${hue}"></i></div>`; }).join('')}</div>
      ${R.hasData&&R.next?`<div class="shx-note amber">🎯 الهدف الجاي: <b>${esc(R.next.ar)}</b> — ${esc(R.next.tip)}</div>`:'<div class="shx-note">التقييم بيتحدّث بعد كل حصة معتمدة.</div>'}
      <div class="shx-acts"><button class="shx-b gh" data-go="attendance">📸 تفاصيل التزامي</button></div>
    </div>

    <div class="sd-sec"><span>🗂️</span> مجموعاتي <em class="num">${groups.length}</em>
      ${groups.length?'<button class="btn btn-ghost btn-sm" data-group-objection>⚠️ غلطة؟ بلّغ</button>':''}</div>
    ${groups.length?`<div class="shx-grid" id="sdGroups">${infos.map(({g,c,last})=>{
      const total=num(c.cur.rem)+c.arr, pct=c.required>0?Math.min(100,Math.round(c.done*100/c.required)):0;
      const slots=schedulesOf(g).map(s=>dayAr(s.day)+' '+fmt12(s.time)).join(' · ');
      const bad=gradeMismatch(me,g);
      return `<article class="shx-g" style="--gh:${bad?'#f87171':total?'#fbbf24':'#34d399'};--gh2:${bad?'#dc2626':total?'#f59e0b':'#10b981'}">
        <div class="shx-gh"><b>${esc(g.name)}</b><span class="shx-pill">${esc(g.grade||'')}</span>${ratingBadgeHTML(sid,{groupId:g.id,size:'sm'})}${bad?'<span class="shx-pill rose">مش لصفك</span>':''}</div>
        <div class="shx-sub">🧑‍🏫 <b>${esc(teamOf(g))}</b>${g.center?' · 🏢 '+esc(g.center):''}</div>
        <div class="shx-line"><span>المواعيد</span><b class="ar">${esc(slots||'—')}</b></div>
        <div class="shx-line"><span>حصص الدورة</span><b>${c.done}/${c.required}</b></div>
        <div class="shx-bar"><i style="width:${pct}%"></i></div>
        <div class="shx-money"><span class="l">${total?'المتبقي'+(c.arr?'<br>منه '+fmt(c.arr)+' متأخرات':''):'الحالة'}</span><span class="v" style="color:${total?'#fbbf24':'#34d399'}">${total?fmt(total)+' ج':'خالص ✅'}</span></div>
        <div class="shx-note ${c.reached?'amber':''}">${c.reached?`🔔 <b>المطالبة بدأت</b> — الحصة ${c.warnSession}`:`⏳ المطالبة عند الحصة <b>${c.warnSession}</b> · فاضل <b>${c.remaining}</b>`}</div>
        ${last?`<div class="shx-line"><span>آخر حصة ${esc(last.date)}</span><span class="shx-pill ${last.rec?.status==='absent'?'rose':'jade'}">${last.rec?.status==='absent'?'غايب':'حاضر'}</span></div>`:''}
        <div class="shx-acts">${last?.rec?.status==='absent'?`<button class="shx-b info" data-obj="${esc(g.id)}" data-date="${esc(last.date)}">📸 حضرت</button>`:''}
          <button class="shx-b gh" data-fault="${esc(g.id)}">⚠️ بلّغ</button></div>
      </article>`; }).join('')}</div>`
      :`<div class="card empty"><span class="ico">🗂️</span>لسه مش متسجّل في مجموعة — ابعت كودك <b class="num">${esc(me.code||'')}</b> لتيم الأستاذ.</div>`}

    <div class="sd-two">
      <div class="card sd-goal">
        <div class="card-title">🎯 هدف الأسبوع <span class="chip ${goalPct>=100?'ok':'info'} num">${goalPct}%</span></div>
        <div class="sd-goal-num"><b class="num">${fmt(weekPoints)}</b><span>/ 50 نقطة</span></div>
        <div class="sd-goalbar"><i id="sdGoalBar" style="width:0%"></i><span class="sd-goal-flag" style="inset-inline-start:${Math.min(98,goalPct)}%">${goalPct>=100?'🏆':'🚩'}</span></div>
        <div class="sd-muted">${goalPct>=100?'🎉 وصلت للهدف!':'فاضل '+(50-weekPoints)+' نقطة'}</div>
      </div>
      <div class="card">
        <div class="card-title">🎖️ إنجازاتي <span class="chip ok num">${unlocked}/6</span></div>
        <div class="sd-ach">${ach.map(([ico,label,on],i)=>`<div class="${on?'on':'off'}" style="--i:${i}"><span>${on?ico:'🔒'}</span>${label}</div>`).join('')}</div>
      </div>
    </div>

    <div class="sd-shortcuts">${shortcuts.map(([id,ico,label],i)=>`<button class="sd-sc" data-go="${id}" style="--i:${i}"><span>${ico}</span>${label}</button>`).join('')}</div>

    <div class="sd-sec"><span>🔔</span> ما الجديد</div>
    <div class="card sd-news">
      ${news.map(n=>`<div class="sd-newsrow"><span class="sd-news-ico">🔔</span><div style="flex:1;min-width:0"><b>${esc(n.title)}</b><p>${esc(n.message)}</p></div><span class="chip warn">جديد</span></div>`).join('')}
      ${posts.map(p=>`<div class="sd-newsrow"><span class="sd-news-ico">📋</span><div style="flex:1;min-width:0"><b>${esc(p.title||'سبورة')}</b><p>${esc(p.summary||p.groupName||'')}</p></div><button class="btn btn-ghost btn-sm" data-go="posts">افتح</button></div>`).join('')}
      ${!news.length&&!posts.length?'<div class="empty" style="padding:16px"><span class="ico">🌙</span>مفيش جديد دلوقتي</div>':''}
    </div>

    <div class="sd-sec"><span>📈</span> إحصائياتي</div>
    <div class="sd-stats">
      <div class="sd-stat"><b class="num">${weeklySessions}</b><span>حصة أسبوعياً</span></div>
      <div class="sd-stat"><b class="num">${groups.length}</b><span>مجموعة</span></div>
      <div class="sd-stat"><b class="num">${fmt(balance)}</b><span>نقاطي</span></div>
      <div class="sd-stat"><b style="font-size:15px;color:${tier.hue}">${tier.icon} ${esc(tier.ar)}</b><span>التزامي</span></div>
      <div class="sd-stat"><b class="num">${avgPct}%</b><span>متوسط درجاتي</span></div>
      <div class="sd-stat"><b class="num">${streak}</b><span>سلسلتي</span></div>
    </div>
  </div>`;

  const rerender=()=>mountStudentHome(el,opts);
  if(groups.length){ try{ const m=await import('../family/self-attendance.js'); stopSelf=m.mountSelfAttendance(el.querySelector('#sdSelf'),{sid,onDone:rerender}); }catch(e){ console.info('[self]',e?.message); } }
  else el.querySelector('#sdSelf')?.remove();
  el.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{ location.hash='#'+b.dataset.go; });
  el.querySelector('[data-photo]')?.addEventListener('click',()=>openPhotoManager(me,{rewardKey:'photoUpload',onDone:rerender}));
  el.querySelector('[data-group-objection]')?.addEventListener('click',()=>{
    if(groups.length===1){ faultModal(groups[0].id,sid,rerender); return; }
    openModal({ title:'⚠️ بلّغ عن عطل', submitLabel:'كمّل ←',
      bodyHtml: modalNote('اختار المجموعة.')+selectField('المجموعة','gid',groups.map(g=>({value:g.id,label:g.name})),groups[0].id),
      onSubmit:(d,close)=>{ close(true); faultModal(d.gid,sid,rerender); }});
  });
  el.querySelectorAll('[data-fault]').forEach(b=>b.onclick=()=>faultModal(b.dataset.fault,sid,rerender));
  el.querySelectorAll('[data-obj]').forEach(b=>b.onclick=()=>objModal(b.dataset.obj,sid,b.dataset.date,rerender));
  el.querySelector('[data-obj-first]')?.addEventListener('click',e=>objModal(e.currentTarget.dataset.objFirst,sid,e.currentTarget.dataset.objDate,rerender));
  el.querySelector('[data-scroll-groups]')?.addEventListener('click',()=>el.querySelector('#sdGroups')?.scrollIntoView({behavior:'smooth',block:'center'}));
  el.querySelector('[data-parent]')?.addEventListener('click',()=>window.open(pageUrl('parent.html')+'?child='+encodeURIComponent(sid),'_blank','noopener'));
  el.querySelector('[data-exam]')?.addEventListener('click',e=>{ location.href=pageUrl('exam-taker.html')+'?exam='+encodeURIComponent(e.currentTarget.dataset.exam); });
  const bar=el.querySelector('#sdGoalBar'); if(bar) setTimeout(()=>{ bar.style.width=goalPct+'%'; },260);
  if(goalPct>=100&&!celebrated){ celebrated=true; setTimeout(()=>{ confetti(150); toast.success('🏆 وصلت لهدف الأسبوع!'); },900); }
  if(next){
    const target=new Date(next.date+'T'+next.time+':00').getTime();
    const arc=el.querySelector('#sdClockArc'), C=2*Math.PI*44;
    if(arc) arc.style.strokeDasharray=C.toFixed(1);
    const win=6*3600*1000;
    const tick=()=>{
      const a=document.getElementById('sdCountdown'), b=document.getElementById('sdCountdownFlat');
      if(!a&&!b) return unregister(JOB);
      const ms=Math.max(0,target-Date.now()), s=Math.floor(ms/1000);
      const txt=pad(Math.floor(s/3600))+':'+pad(Math.floor(s/60)%60)+':'+pad(s%60);
      if(a) a.textContent=txt; if(b) b.textContent=txt;
      const p=Math.min(1,ms/win);
      if(arc) arc.style.strokeDashoffset=(C*(1-p)).toFixed(1);
      const lin=document.getElementById('sdClockBar'); if(lin) lin.style.width=(p*100).toFixed(1)+'%';
      const soon=ms<=15*60000, label=soon?'الحصة قربت — يلا!':'فاضل على الحصة';
      ['sdClockLabel','sdClockLabelFlat'].forEach(id=>{ const n=document.getElementById(id); if(n) n.textContent=label; });
      document.getElementById('sdNext')?.classList.toggle('is-soon',soon);
    };
    tick(); register(JOB,tick,1000);
  }
  document.addEventListener('ef:section-change',()=>{ unregister(JOB); if(stopSelf){ try{ stopSelf(); }catch{} } },{once:true});
}
export default mountStudentHome;