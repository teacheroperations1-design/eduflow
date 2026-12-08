// Exam taker — fullscreen, shuffle, total/per-question timers, violation guard,
// photographed handwritten answers, partial score on submit when release is instant.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { mountPhotoAnswer, loadAnswerPhotos } from './photo-answer.js';

const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const fmtT=s=>Math.floor(Math.max(0,num(s))/60)+':'+String(Math.max(0,num(s))%60).padStart(2,'0');
const uid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const norm=s=>String(s??'').trim().toLowerCase().replace(/\s+/g,' ').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه');
const shuffle=a=>{ const r=[...a]; for(let i=r.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [r[i],r[j]]=[r[j],r[i]]; } return r; };
const isManual=q=>q.type==='essay'||!!q.allowPhoto;
const timingOf=e=>({mode:e?.timing?.mode==='perQuestion'?'perQuestion':'total',totalMin:num(e?.timing?.totalMin,num(e?.duration,30))||30,perQuestionSec:num(e?.timing?.perQuestionSec,45)||45});

const CSS=`
.et{--ink:#04051a;--pane:#0e1332;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);
 --txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 position:fixed;inset:0;z-index:9000;background:var(--ink);overflow-y:auto;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.et *{box-sizing:border-box}
.et ::-webkit-scrollbar{width:11px}
.et ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.et ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
@keyframes etIn{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes etPulse{0%,100%{opacity:.6}50%{opacity:1}}
.et-wrap{max-width:820px;margin:0 auto;padding:0 16px 90px}
.et-top{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:12px;padding:13px 16px;margin:0 -16px 16px;
 background:rgba(4,5,26,.92);backdrop-filter:blur(16px);border-bottom:1px solid var(--line);flex-wrap:wrap}
.et-top b{flex:1;min-width:130px;font-size:14.5px;font-weight:900}
.et-timer{font-family:'Poppins',monospace;font-size:19px;font-weight:800;padding:7px 15px;border-radius:12px;
 background:rgba(34,211,238,.14);border:1px solid rgba(34,211,238,.4);color:var(--cyan);direction:ltr;flex:none}
.et-timer.warn{background:rgba(245,158,11,.16);border-color:rgba(251,191,36,.45);color:var(--amber2);animation:etPulse 1s infinite}
.et-timer.bad{background:rgba(239,68,68,.16);border-color:rgba(248,113,113,.45);color:var(--rose2);animation:etPulse .6s infinite}
.et-viol{font-size:10.5px;font-weight:800;padding:5px 11px;border-radius:99px;background:rgba(239,68,68,.14);border:1px solid rgba(248,113,113,.4);color:var(--rose2);flex:none}
.et-prog{height:5px;background:rgba(150,164,190,.16);border-radius:99px;overflow:hidden;margin:0 -16px 16px}
.et-prog i{display:block;height:100%;background:linear-gradient(90deg,var(--iris),var(--cyan));transition:width .4s}
.et-nav{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px}
.et-dot{width:34px;height:34px;border-radius:10px;border:1px solid var(--line2);background:rgba(4,6,26,.6);color:var(--mute);
 font-family:'Poppins',monospace;font-size:12px;font-weight:800;cursor:pointer;transition:.16s}
.et-dot:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.et-dot.answered{background:rgba(16,185,129,.16);border-color:rgba(52,211,153,.45);color:var(--jade2)}
.et-dot.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);border-color:transparent;color:#fff;transform:scale(1.1)}
.et-dot.photo{border-color:rgba(251,191,36,.5)}
.et-q{background:linear-gradient(152deg,rgba(14,19,50,.9),rgba(9,13,36,.76));border:1px solid var(--line);border-radius:19px;
 padding:20px;display:flex;flex-direction:column;gap:14px;animation:etIn .35s cubic-bezier(.2,.85,.3,1) both}
.et-qh{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.et-qn{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;font-family:'Poppins',monospace;font-size:14px;font-weight:800;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;flex:none}
.et-pill{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.et-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.et-pill.cyan{background:rgba(34,211,238,.16);color:var(--cyan)}
.et-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.et-text{font-size:15.5px;font-weight:700;line-height:1.85}
.et-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.8;background:rgba(245,158,11,.09);border:1px solid rgba(251,191,36,.3);color:var(--amber2)}
.et-opts{display:flex;flex-direction:column;gap:9px}
.et-opt{display:flex;align-items:center;gap:11px;padding:13px 15px;border-radius:13px;border:1px solid var(--line2);
 background:rgba(4,6,26,.5);cursor:pointer;font-size:13.5px;font-weight:600;transition:.16s}
.et-opt:hover{border-color:rgba(167,139,250,.45);background:rgba(124,109,242,.08)}
.et-opt.on{border-color:var(--jade2);background:rgba(16,185,129,.12)}
.et-opt input{width:19px;height:19px;accent-color:var(--jade);flex:none;cursor:pointer}
.et-opt .oi{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;font-family:'Poppins',monospace;font-size:11px;font-weight:800;background:rgba(150,164,190,.14);color:var(--mute);flex:none}
.et-opt.on .oi{background:linear-gradient(135deg,var(--jade2),var(--jade));color:#fff}
.et-in{width:100%;padding:13px 15px;border-radius:13px;border:1px solid var(--line2);background:rgba(4,6,26,.7);color:var(--txt);font-family:inherit;font-size:14px;font-weight:600;line-height:1.8}
.et-in:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.et-order{display:flex;flex-direction:column;gap:8px}
.et-oi{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:12px;border:1px solid var(--line2);background:rgba(4,6,26,.5);font-size:13px;font-weight:600}
.et-oi .n{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;font-family:'Poppins',monospace;font-size:11px;font-weight:800;background:rgba(124,109,242,.2);color:var(--iris2);flex:none}
.et-oi .tx{flex:1;min-width:0}
.et-mv{width:30px;height:30px;border-radius:9px;border:1px solid var(--line2);background:rgba(9,13,36,.6);color:var(--mute);cursor:pointer;font-size:11px;flex:none;transition:.16s}
.et-mv:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.et-foot{position:fixed;bottom:0;left:0;right:0;z-index:25;display:flex;gap:9px;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px));
 background:rgba(4,5,26,.94);backdrop-filter:blur(16px);border-top:1px solid var(--line);max-width:820px;margin:0 auto}
.et-btn{position:relative;overflow:hidden;flex:1;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:14px 18px;
 border-radius:13px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:13.5px;font-weight:900;
 cursor:pointer;transition:transform .18s,box-shadow .18s;box-shadow:0 8px 22px rgba(92,79,214,.36)}
.et-btn:hover{transform:translateY(-2px);box-shadow:0 14px 30px rgba(92,79,214,.5)}
.et-btn.gh{background:rgba(4,6,26,.6);border:1px solid var(--line2);color:var(--txt2);box-shadow:none;flex:0 0 auto;min-width:100px}
.et-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669)}
.et-btn:disabled{opacity:.45;pointer-events:none}
.et-res{max-width:620px;margin:40px auto;padding:0 16px;text-align:center;animation:etIn .5s both}
.et-ring{width:150px;height:150px;margin:0 auto 20px;border-radius:50%;display:grid;place-items:center;position:relative}
.et-ring::after{content:"";position:absolute;inset:14px;border-radius:50%;background:rgba(6,9,28,.95)}
.et-ring .v{position:relative;z-index:1}
.et-ring .v b{display:block;font-family:'Poppins',monospace;font-size:34px;font-weight:800;line-height:1}
.et-ring .v small{display:block;font-size:10px;color:var(--mute);margin-top:3px}
.et-res h2{font-size:23px;font-weight:900;margin:0 0 10px}
.et-res p{font-size:13px;color:var(--txt2);line-height:1.9;margin:0 auto 18px;max-width:44ch}
.et-card{background:linear-gradient(152deg,rgba(14,19,50,.9),rgba(9,13,36,.76));border:1px solid var(--line);border-radius:17px;padding:17px;display:flex;flex-direction:column;gap:11px;text-align:start;margin-bottom:14px}
.et-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px dashed var(--line2);font-size:12.5px;flex-wrap:wrap}
.et-line:last-child{border:none}
.et-line span{color:var(--mute);font-weight:700}
.et-line b{font-family:'Poppins',monospace;font-weight:800}
.et-warn{position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:60;padding:12px 20px;border-radius:14px;
 background:linear-gradient(135deg,#f87171,#dc2626);color:#fff;font-size:13px;font-weight:800;box-shadow:0 16px 40px rgba(220,38,38,.5);animation:etIn .3s}
@media (max-width:600px){.et-wrap{padding:0 12px 86px}.et-top{padding:11px 12px;margin:0 -12px 14px}.et-prog{margin:0 -12px 14px}
 .et-q{padding:16px}.et-text{font-size:14.5px}.et-timer{font-size:16px;padding:6px 12px}.et-foot{padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px))}
 .et-btn{font-size:12.5px;padding:12px 14px}.et-btn.gh{min-width:82px}.et-ring{width:126px;height:126px}.et-ring .v b{font-size:28px}}
`;
function css(){ if(document.getElementById('etCss')) return; const s=document.createElement('style'); s.id='etCss'; s.textContent=CSS; document.head.appendChild(s); }
let host=null, timerId=0, guardOff=null;

export async function mountExamTaker(el, opts={}){
  css();
  const q=new URLSearchParams(location.search);
  const examId=opts.examId||q.get('exam');
  const reviewId=q.get('review');
  const me=opts.user||auth.getCurrentUser();
  if(reviewId) return reviewScreen(el, reviewId, me);
  const exam=repo.get('exams',examId);
  if(!exam){ el.innerHTML='<div class="et-res"><h2>🔎 الامتحان مش موجود</h2><p>ارجع لداشبوردك وجرّب تاني.</p><a class="et-btn" href="'+pageUrl('student.html')+'">🏠 داشبوردي</a></div>'; return; }
  if(!me||me.role!=='student'){ el.innerHTML='<div class="et-res"><h2>🔐 سجّل دخول كطالب</h2><a class="et-btn" href="'+pageUrl('login.html')+'">🔑 دخول</a></div>'; return; }
  const prev=repo.query('examAttempts',a=>a.refId===exam.id&&a.studentId===me.id&&a.refType!=='practice');
  if(prev.length&&!exam.allowRetry) return doneScreen(el,exam,prev.at(-1),me,'already');
  start(el,exam,me);
}
function start(el,exam,me){
  const attemptId=uid('at_');
  const t=timingOf(exam);
  let qs=(exam.questions||[]).map(q=>({...q}));
  if(exam.shuffle!==false){
    qs=shuffle(qs);
    qs=qs.map(q=>{
      if((q.type==='mcq'||q.type==='multi')&&Array.isArray(q.options)){
        const idx=shuffle(q.options.map((_,i)=>i));
        const options=idx.map(i=>q.options[i]);
        const map=o=>idx.indexOf(o);
        return {...q,options, ...(q.type==='multi'?{answers:(q.answers||[]).map(map)}:{answer:map(q.answer)})};
      }
      if(q.type==='order'&&Array.isArray(q.items)) return {...q, _shuffled:shuffle(q.items)};
      return q;
    });
  }
  const answers={}, photoPages={}, timeSpent={};
  let i=0, violations=0, autoSubmitted=false, submitted=false;
  let totalLeft=t.mode==='total'?t.totalMin*60:0;
  let qLeft=t.mode==='perQuestion'?num(qs[0]?.sec,t.perQuestionSec):0;
  let qStart=Date.now();
  host=document.createElement('div'); host.className='et'; document.body.appendChild(host);
  document.body.style.overflow='hidden';
  const maxV=num(exam.maxViolations,3);
  const warn=txt=>{ const w=document.createElement('div'); w.className='et-warn'; w.textContent=txt; host.appendChild(w); setTimeout(()=>w.remove(),2600); };
  const strike=reason=>{
    if(submitted) return;
    violations++;
    warn(`⚠️ مخالفة ${violations}/${maxV} — ${reason}`);
    if(violations>=maxV){ autoSubmitted=true; warn('🚫 وصلت للحد — تسليم تلقائي'); setTimeout(()=>submit(true),900); }
    else paint();
  };
  const onVis=()=>{ if(document.hidden) strike('خرجت من الصفحة'); };
  const onBlur=()=>strike('فقدت التركيز على النافذة');
  const onCtx=e=>{ e.preventDefault(); warn('النسخ مقفول'); };
  document.addEventListener('visibilitychange',onVis);
  addEventListener('blur',onBlur);
  host.addEventListener('contextmenu',onCtx);
  guardOff=()=>{ document.removeEventListener('visibilitychange',onVis); removeEventListener('blur',onBlur); host.removeEventListener('contextmenu',onCtx); };
  const answered=k=>{ const q=qs[k]; if(q.allowPhoto) return (photoPages[q.id]||[]).length>0; const a=answers[q.id]; return a!==undefined&&a!==null&&a!==''&&(!Array.isArray(a)||a.length>0); };
  const paint=()=>{
    const q=qs[i];
    const done=qs.filter((_,k)=>answered(k)).length;
    host.innerHTML=`<div class="et-wrap">
      <div class="et-top"><b>${esc(exam.title)}</b>
        ${t.mode==='total'?`<span class="et-timer ${totalLeft<=60?'bad':totalLeft<=180?'warn':''}" id="etT">${fmtT(totalLeft)}</span>`
          :`<span class="et-timer ${qLeft<=10?'bad':qLeft<=20?'warn':''}" id="etT">${fmtT(qLeft)}</span>`}
        ${violations?`<span class="et-viol">⚠️ ${violations}/${maxV}</span>`:''}</div>
      <div class="et-prog"><i style="width:${Math.round(done*100/qs.length)}%"></i></div>
      <div class="et-nav">${qs.map((x,k)=>`<button class="et-dot ${k===i?'on':''} ${answered(k)?'answered':''} ${x.allowPhoto?'photo':''}" data-go="${k}">${k+1}</button>`).join('')}</div>
      <div class="et-q" id="etQ"></div>
    </div>
    <div class="et-foot">
      <button class="et-btn gh" data-prev ${i===0?'disabled':''}>→ السابق</button>
      ${i<qs.length-1?`<button class="et-btn" data-next>التالي ←</button>`:`<button class="et-btn jade" data-submit>✅ تسليم (${done}/${qs.length})</button>`}
    </div>`;
    const box=host.querySelector('#etQ');
    box.innerHTML=`<div class="et-qh"><span class="et-qn">${i+1}</span>
        <span class="et-pill">${num(q.points)} درجة</span>
        ${isManual(q)?'<span class="et-pill amber">🖊️ تصحيح يدوي</span>':'<span class="et-pill cyan">⚡ تلقائي</span>'}
        ${q.allowPhoto?'<span class="et-pill amber">📸 صوّر حلّك</span>':''}
        ${t.mode==='perQuestion'?`<span class="et-pill">${num(q.sec,t.perQuestionSec)}ث</span>`:''}</div>
      <div class="et-text">${esc(q.text)}</div>
      ${q.allowPhoto?`<div class="et-note">📸 السؤال ده بيتصحّح من صورة حلّك المكتوب. درجته هتظهر بعد ما تيم الأستاذ يصحّحها${q.type==='essay'?' — تقدر تكتب كمان لو حابب':''}.</div>`:''}
      <div id="etBody"></div>
      ${q.allowPhoto?'<div id="etPhoto"></div>':''}`;
    const body=box.querySelector('#etBody');
    paintBody(body,q,answers,photoPages,attemptId,paint);
    if(q.allowPhoto){
      mountPhotoAnswer(box.querySelector('#etPhoto'), { attemptId, qid:q.id,
        onChange:pages=>{ photoPages[q.id]=pages; paintNavOnly(); } });
    }
    host.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>goto(+b.dataset.go));
    host.querySelector('[data-prev]')?.addEventListener('click',()=>goto(i-1));
    host.querySelector('[data-next]')?.addEventListener('click',()=>goto(i+1));
    host.querySelector('[data-submit]')?.addEventListener('click',()=>{
      const miss=qs.length-done;
      if(miss&&!confirm(`فاضل ${miss} سؤال من غير إجابة. تسلّم كده؟`)) return;
      submit(false);
    });
  };
  const paintNavOnly=()=>{
    const done=qs.filter((_,k)=>answered(k)).length;
    const bar=host.querySelector('.et-prog i'); if(bar) bar.style.width=Math.round(done*100/qs.length)+'%';
    host.querySelectorAll('[data-go]').forEach((b,k)=>b.classList.toggle('answered',answered(k)));
    const sb=host.querySelector('[data-submit]'); if(sb) sb.textContent=`✅ تسليم (${done}/${qs.length})`;
  };
  const goto=k=>{
    if(k<0||k>=qs.length||submitted) return;
    timeSpent[qs[i].id]=num(timeSpent[qs[i].id])+Math.round((Date.now()-qStart)/1000);
    i=k; qStart=Date.now();
    if(t.mode==='perQuestion') qLeft=num(qs[i].sec,t.perQuestionSec);
    paint();
    host.scrollTo?.({top:0,behavior:'smooth'});
  };
  clearInterval(timerId);
  timerId=setInterval(()=>{
    if(submitted) return;
    if(t.mode==='total'){
      totalLeft--;
      const n=host.querySelector('#etT');
      if(n){ n.textContent=fmtT(totalLeft); n.className='et-timer '+(totalLeft<=60?'bad':totalLeft<=180?'warn':''); }
      if(totalLeft<=0){ autoSubmitted=true; warn('⏰ الوقت خلص — تسليم تلقائي'); submit(true); }
    } else {
      qLeft--;
      const n=host.querySelector('#etT');
      if(n){ n.textContent=fmtT(qLeft); n.className='et-timer '+(qLeft<=10?'bad':qLeft<=20?'warn':''); }
      if(qLeft<=0){ if(i<qs.length-1){ warn('⏰ وقت السؤال خلص'); goto(i+1); } else { autoSubmitted=true; submit(true); } }
    }
  },1000);
  const submit=async auto=>{
    if(submitted) return;
    submitted=true; clearInterval(timerId); guardOff?.();
    timeSpent[qs[i].id]=num(timeSpent[qs[i].id])+Math.round((Date.now()-qStart)/1000);
    const original=(exam.questions||[]);
    const perQuestion=[];
    let autoScore=0, autoMax=0, manualMax=0;
    for(const shown of qs){
      const orig=original.find(x=>x.id===shown.id)||shown;
      const given=answers[shown.id];
      const pages=photoPages[shown.id]||[];
      const manual=isManual(orig);
      const max=num(orig.points,1);
      let correct=false, score=0;
      if(!manual){
        if(orig.type==='mcq'){ const gi=shown.options?.indexOf(orig.options?.[orig.answer]); correct=Number(given)===gi; }
        else if(orig.type==='multi'){ const want=(orig.answers||[]).map(k=>orig.options?.[k]); const got=(Array.isArray(given)?given:[]).map(k=>shown.options?.[k]); correct=want.length===got.length&&want.every(w=>got.includes(w)); }
        else if(orig.type==='tf') correct=String(given)===String(orig.answer);
        else if(orig.type==='short') correct=(orig.answers||[]).some(a=>norm(a)===norm(given));
        else if(orig.type==='order') correct=JSON.stringify(given||[])===JSON.stringify(orig.items||[]);
        score=correct?max:0; autoScore+=score; autoMax+=max;
      } else manualMax+=max;
      perQuestion.push({ qid:orig.id, type:orig.type, text:orig.text, max, points:score, given:given??null,
        correct, manual, manualDone:!manual, needsGrading:manual, manualScore:manual?0:score,
        hasPhoto:pages.length>0, photoPages:pages, timeSec:num(timeSpent[orig.id]) });
    }
    const pending=perQuestion.filter(x=>x.manual).length;
    const instant=exam.release!=='approval';
    const status=pending?'submitted':(instant?'released':'graded');
    const totalMax=autoMax+manualMax;
    const doc={ id:attemptId, refId:exam.id, refType:'exam', kind:'online', examTitle:exam.title,
      groupId:exam.groupId, studentId:me.id, answers, perQuestion,
      autoScore, autoMax, manualScore:0, manualMax, manualCount:pending, manualGraded:0,
      score:autoScore, max:totalMax, pct: totalMax>0?Math.round(autoScore*100/totalMax):0,
      autoPct: autoMax>0?Math.round(autoScore*100/autoMax):0,
      passPct:num(exam.passPct,75), status, partialReleased: instant&&pending>0,
      hasPhoto: perQuestion.some(x=>x.hasPhoto), violations, autoSubmitted:!!auto,
      timeSpentSec:Object.values(timeSpent).reduce((s,v)=>s+num(v),0), at:Date.now(), submittedAt:Date.now(),
      releasedAt: status==='released'?Date.now():null };
    repo.set('examAttempts',attemptId,doc);
    EventBus.publish('grades:approved',{id:attemptId});
    if(!pending&&instant&&doc.pct>=num(exam.passPct,75)&&num(exam.reward?.pass)>0){
      const pid=uid('mp_');
      repo.set('manualPoints',pid,{ id:pid, studentId:me.id, points:num(exam.reward.pass), reason:'🏅 نجاح في '+exam.title, by:'system', ref:'exam_'+exam.id+'_'+me.id, at:Date.now() });
      EventBus.publish('points:added',{studentId:me.id});
    }
    const staff=repo.query('users',u=>['assistant','admin'].includes(u.role)&&u.active!==false);
    for(const s of staff){
      const nid=uid('nt_');
      repo.set('notifications',nid,{ id:nid, targetUserId:s.id, title:auto?'🚫 تسليم تلقائي':'📥 تسليم امتحان',
        message:`${me.name} سلّم ${exam.title}${pending?' · '+pending+' إجابة يدوية مستنية':''}${violations?' · '+violations+' مخالفة':''}`,
        type:auto?'warning':'info', priority:'high', meta:{event:'exam:submitted',refId:attemptId,section:'content'}, read:false, reads:{}, at:Date.now() });
      EventBus.publish('notify:new',repo.get('notifications',nid));
    }
    host.remove(); host=null; document.body.style.overflow='';
    confetti(pending?60:130);
    doneScreen(el,exam,doc,me,'submitted');
  };
  paint();
}
function paintBody(body,q,answers,photoPages,attemptId,repaint){
  const set=v=>{ answers[q.id]=v; };
  if(q.type==='mcq'||q.type==='multi'){
    const multi=q.type==='multi';
    body.innerHTML=`<div class="et-opts">${(q.options||[]).map((o,oi)=>{
      const cur=answers[q.id]; const on=multi?(Array.isArray(cur)&&cur.includes(oi)):Number(cur)===oi;
      return `<label class="et-opt ${on?'on':''}"><input type="${multi?'checkbox':'radio'}" name="etO" data-o="${oi}" ${on?'checked':''}><span class="oi">${oi+1}</span><span>${esc(o)}</span></label>`;
    }).join('')}</div>`;
    body.querySelectorAll('[data-o]').forEach(x=>x.onchange=()=>{
      const oi=+x.dataset.o;
      if(multi){ const cur=Array.isArray(answers[q.id])?[...answers[q.id]]:[]; const k=cur.indexOf(oi); x.checked?(k<0&&cur.push(oi)):(k>=0&&cur.splice(k,1)); set(cur); }
      else set(oi);
      body.querySelectorAll('.et-opt').forEach((l,k)=>l.classList.toggle('on', multi?(answers[q.id]||[]).includes(k):Number(answers[q.id])===k));
    });
  } else if(q.type==='tf'){
    body.innerHTML=`<div class="et-opts">${[['true','✅ صح'],['false','❌ غلط']].map(([v,l])=>`<label class="et-opt ${String(answers[q.id])===v?'on':''}"><input type="radio" name="etTF" data-tf="${v}" ${String(answers[q.id])===v?'checked':''}><span>${l}</span></label>`).join('')}</div>`;
    body.querySelectorAll('[data-tf]').forEach(x=>x.onchange=()=>{ set(x.dataset.tf==='true'); body.querySelectorAll('.et-opt').forEach(l=>l.classList.toggle('on',l.contains(x))); });
  } else if(q.type==='short'){
    body.innerHTML=`<input class="et-in" data-short value="${esc(answers[q.id]||'')}" placeholder="اكتب إجابتك…">`;
    body.querySelector('[data-short]').oninput=e=>set(e.target.value);
  } else if(q.type==='order'){
    if(!Array.isArray(answers[q.id])) answers[q.id]=[...(q._shuffled||q.items||[])];
    const draw=()=>{
      body.innerHTML=`<div class="et-order">${answers[q.id].map((x,xi)=>`<div class="et-oi"><span class="n">${xi+1}</span><span class="tx">${esc(x)}</span>
        <button class="et-mv" data-up="${xi}">▲</button><button class="et-mv" data-dn="${xi}">▼</button></div>`).join('')}</div>`;
      body.querySelectorAll('[data-up]').forEach(b=>b.onclick=()=>{ const j=+b.dataset.up; if(j===0) return; const a=answers[q.id]; [a[j-1],a[j]]=[a[j],a[j-1]]; draw(); });
      body.querySelectorAll('[data-dn]').forEach(b=>b.onclick=()=>{ const j=+b.dataset.dn; const a=answers[q.id]; if(j>=a.length-1) return; [a[j+1],a[j]]=[a[j],a[j+1]]; draw(); });
    };
    draw();
  } else {
    body.innerHTML=`<textarea class="et-in" data-essay rows="5" placeholder="اكتب إجابتك بالتفصيل…">${esc(answers[q.id]||'')}</textarea>`;
    body.querySelector('[data-essay]').oninput=e=>set(e.target.value);
  }
}
function doneScreen(el,exam,a,me,mode){
  const instant=exam.release!=='approval';
  const pending=Math.max(0,num(a.manualCount)-num(a.manualGraded));
  const showAuto=instant&&num(a.autoMax)>0;
  const released=a.status==='released';
  const pct=showAuto?num(a.autoPct):released?num(a.pct):0;
  const color=pct>=num(exam.passPct,75)?'#34d399':'#fbbf24';
  el.innerHTML=`<div class="et-res">
    <div class="et-ring" style="background:conic-gradient(${released||showAuto?color:'#8b97ba'} ${released||showAuto?pct:0}%,rgba(150,164,190,.16) 0)">
      <div class="v"><b style="color:${released||showAuto?color:'#8b97ba'}">${released||showAuto?pct+'%':'⏳'}</b><small>${showAuto&&!released?'التلقائي':'النتيجة'}</small></div></div>
    <h2>${mode==='already'?'سلّمت الامتحان قبل كده':a.autoSubmitted?'اتسلّم تلقائياً':'اتسلّم ✅'}</h2>
    <p>${pending?`درجتك في الأسئلة التلقائية ${showAuto?'ظاهرة تحت':'هتظهر بعد اعتماد تيم الأستاذ'} — و<b>${pending}</b> إجابة (مقالي أو صورة حل) لسه قيد التصحيح، وهتوصلك إشعار أول ما تتصحّح.`
      :released?'درجتك الكاملة ظاهرة تحت.':'تسليمك وصل. الدرجة هتظهر بعد ما تيم الأستاذ يعتمدها.'}</p>
    <div class="et-card">
      <div class="et-line"><span>الامتحان</span><b style="font-family:inherit">${esc(exam.title)}</b></div>
      ${showAuto?`<div class="et-line"><span>الأسئلة التلقائية</span><b style="color:#34d399">${num(a.autoScore)} / ${num(a.autoMax)}</b></div>`:''}
      ${num(a.manualMax)?`<div class="et-line"><span>الأسئلة اليدوية</span><b style="color:${pending?'#fbbf24':'#34d399'}">${pending?'قيد التصحيح ⏳':num(a.manualScore)+' / '+num(a.manualMax)}</b></div>`:''}
      ${released?`<div class="et-line"><span>الدرجة الكاملة</span><b>${num(a.score)} / ${num(a.max)} · ${num(a.pct)}%</b></div>`:''}
      <div class="et-line"><span>الوقت</span><b>${fmtT(a.timeSpentSec)}</b></div>
      ${a.violations?`<div class="et-line"><span>مخالفات</span><b style="color:#f87171">${a.violations}</b></div>`:''}
    </div>
    ${pending?'<div class="et-note" style="text-align:start;margin-bottom:14px">🖊️ الأسئلة اللي بتصوير الحل أو المقالي بتتصحّح يدوي. تابع داشبوردك — هيوصلك إشعار بالدرجة.</div>':''}
    <a class="et-btn" href="${pageUrl('student.html')}#grades">📊 درجاتي</a>
  </div>`;
}
function reviewScreen(el,attemptId,me){
  const a=repo.get('examAttempts',attemptId);
  if(!a){ el.innerHTML='<div class="et-res"><h2>🔎 المحاولة مش موجودة</h2><a class="et-btn" href="'+pageUrl('student.html')+'">🏠 داشبوردي</a></div>'; return; }
  if(a.status!=='released'&&!(a.partialReleased)){ el.innerHTML='<div class="et-res"><h2>⏳ لسه مستني الاعتماد</h2><p>تيم الأستاذ هيعتمد الدرجة وهتوصلك إشعار.</p><a class="et-btn" href="'+pageUrl('student.html')+'">🏠 داشبوردي</a></div>'; return; }
  const e=repo.get('exams',a.refId);
  el.innerHTML=`<div class="et-wrap" style="padding-top:20px">
    <div class="et-top"><b>🔍 مراجعة — ${esc(a.examTitle||e?.title||'')}</b><span class="et-pill">${num(a.score)}/${num(a.max)}</span></div>
    ${(a.perQuestion||[]).map((x,i)=>`<div class="et-q" style="margin-bottom:12px">
      <div class="et-qh"><span class="et-qn">${i+1}</span><span class="et-pill ${x.manual?(x.manualDone?'jade':'amber'):(x.correct?'jade':'amber')}">${x.manual?(x.manualDone?num(x.manualScore)+'/'+num(x.max):'قيد التصحيح'):(x.correct?'✅ صح':'❌ غلط')}</span></div>
      <div class="et-text">${esc(x.text)}</div>
      ${x.hasPhoto?`<div class="et-note">📸 صورتك اتسلّمت${x.manualDone?' واتصحّحت':' ولسه قيد التصحيح'}</div>`:`<div class="et-note" style="background:rgba(4,6,26,.5);border-color:var(--line2);color:var(--txt2)">إجابتك: ${esc(Array.isArray(x.given)?x.given.join(' ← '):String(x.given??'—'))}</div>`}
      ${x.feedback?`<div class="et-note" style="background:rgba(124,109,242,.1);border-color:rgba(167,139,250,.3);color:var(--iris2)">💬 ${esc(x.feedback)}</div>`:''}
    </div>`).join('')}
    <a class="et-btn" href="${pageUrl('student.html')}#grades" style="margin-bottom:20px">📊 درجاتي</a>
  </div>`;
}
export default mountExamTaker;