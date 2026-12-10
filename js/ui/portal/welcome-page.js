// One-time welcome — everything about the student, default password + change, card download,
// photo upload for points, a 3-beat tour, and the student/parent choice. Fires once per account.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { openPhotoManager } from '../components/people.js';
import { personImage, initialAvatar } from '../../core/images.js';
import { markWelcomed, defaultPasswordOf, viewMode, setViewMode } from '../../domain/scan-access.js';
import { studentGroups } from '../../domain/enrollment-guard.js';
import * as cycles from '../../domain/cycles.js';
import * as payments from '../../domain/payments.js';
import { schedulesOf, fmt12, dayAr } from '../../domain/schedule.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const fmt=n=>Number(n||0).toLocaleString('en-US');
const CSS=`
.wl{--ink:#04051a;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);--txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--magenta:#ec4899;--jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 position:fixed;inset:0;z-index:10700;background:var(--ink);overflow-y:auto;font-family:'Cairo',system-ui,sans-serif;color:var(--txt);animation:wlIn .4s}
@keyframes wlIn{from{opacity:0}to{opacity:1}}
@keyframes wlUp{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
@keyframes wlDrift{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(-26px,22px) scale(1.06)}}
@keyframes wlShine{0%{background-position:-180% 0}100%{background-position:180% 0}}
.wl::-webkit-scrollbar{width:11px}
.wl::-webkit-scrollbar-track{background:rgba(124,109,242,.1);border-radius:99px;margin:6px}
.wl::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.wl-bg{position:fixed;inset:0;z-index:0;pointer-events:none;background:
 radial-gradient(900px 620px at 84% -8%,rgba(124,109,242,.4),transparent 62%),
 radial-gradient(760px 540px at 6% 106%,rgba(34,211,238,.22),transparent 60%),
 radial-gradient(600px 460px at 50% 46%,rgba(236,72,153,.14),transparent 64%),var(--ink)}
.wl-orb{position:fixed;border-radius:50%;filter:blur(74px);opacity:.45;pointer-events:none;z-index:0}
.wl-orb.a{width:360px;height:360px;top:-100px;right:-80px;background:radial-gradient(circle,rgba(124,109,242,.7),transparent 68%);animation:wlDrift 22s ease-in-out infinite}
.wl-orb.b{width:290px;height:290px;bottom:-70px;left:-60px;background:radial-gradient(circle,rgba(34,211,238,.48),transparent 68%);animation:wlDrift 28s ease-in-out infinite reverse}
.wl-in{position:relative;z-index:1;max-width:620px;margin:0 auto;padding:26px 18px 90px;display:flex;flex-direction:column;gap:15px}
.wl-hero{position:relative;overflow:hidden;border-radius:24px;padding:26px 22px;text-align:center;color:#fff;
 background:linear-gradient(138deg,#6d6df2 0%,#8b8bf5 46%,#a5a5ff 100%);box-shadow:0 24px 62px rgba(109,109,242,.36);animation:wlUp .5s cubic-bezier(.2,.85,.3,1) both}
.wl-hero::before{content:"";position:absolute;inset:0;opacity:.13;pointer-events:none;background-image:radial-gradient(rgba(255,255,255,.6) 1px,transparent 1px);background-size:20px 20px}
.wl-av{position:relative;width:104px;height:104px;margin:0 auto 14px;border-radius:50%;cursor:pointer;transition:transform .2s}
.wl-av:hover{transform:scale(1.05)}
.wl-av img{width:100%;height:100%;border-radius:50%;object-fit:cover;border:4px solid rgba(255,255,255,.5);box-shadow:0 12px 34px rgba(2,4,18,.4);display:block;background:rgba(255,255,255,.2)}
.wl-av .cam{position:absolute;bottom:0;inset-inline-end:0;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;font-size:14px;
 background:linear-gradient(140deg,#fbbf24,#d97706);color:#231402;border:3px solid rgba(109,109,242,.95);box-shadow:0 4px 14px rgba(217,119,6,.5)}
.wl-hero .ey{position:relative;font-size:11px;font-weight:800;letter-spacing:.7px;opacity:.9;text-transform:uppercase}
.wl-hero h1{position:relative;font-size:clamp(23px,4.6vw,31px);font-weight:900;margin:6px 0 8px;line-height:1.25}
.wl-hero p{position:relative;font-size:13px;opacity:.95;margin:0;line-height:1.8}
.wl-code{position:relative;font-family:'Poppins',monospace;font-size:22px;font-weight:800;letter-spacing:3px;margin-top:14px;
 background:rgba(255,255,255,.2);border:1px dashed rgba(255,255,255,.5);padding:10px 22px;border-radius:14px;display:inline-block;direction:ltr}
.wl-card{background:linear-gradient(152deg,rgba(15,21,64,.9),rgba(8,11,38,.78));border:1px solid var(--line);border-radius:19px;padding:19px;
 display:flex;flex-direction:column;gap:13px;position:relative;overflow:hidden;animation:wlUp .5s cubic-bezier(.2,.85,.3,1) both}
.wl-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--wh,var(--iris)),var(--wh2,var(--iris2)))}
.wl-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.wl-ch b{flex:1;min-width:130px;font-size:15.5px;font-weight:900}
.wl-pill{font-size:9.5px;font-weight:800;padding:4px 11px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.wl-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.wl-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.wl-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px dashed var(--line2);font-size:12.5px;flex-wrap:wrap}
.wl-line:last-child{border:none}
.wl-line span{color:var(--mute);font-weight:700}
.wl-line b{font-weight:800}
.wl-line b.num{font-family:'Poppins',monospace}
.wl-line b.due{color:var(--rose2)}.wl-line b.clr{color:var(--jade2)}
.wl-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.wl-note b{color:var(--iris2)}
.wl-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.wl-note.jade b{color:var(--jade2)}
.wl-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.wl-note.amber b{color:var(--amber2)}
.wl-pw{display:flex;align-items:center;gap:11px;flex-wrap:wrap;background:rgba(4,6,26,.55);border:1px solid var(--line2);border-radius:14px;padding:13px 15px}
.wl-pw .pv{flex:1;min-width:120px;font-family:'Poppins',monospace;font-size:20px;font-weight:800;letter-spacing:3px;color:var(--amber2);direction:ltr}
.wl-2{display:grid;grid-template-columns:1fr 1fr;gap:11px}
.wl-f{display:flex;flex-direction:column;gap:5px}
.wl-f label{font-size:11px;font-weight:800;color:var(--txt2)}
.wl-f input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line2);background:rgba(4,6,26,.72);color:var(--txt);font-family:'Poppins',monospace;font-size:14px;font-weight:700;letter-spacing:2px}
.wl-f input:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.wl-tour{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.wl-t{background:rgba(4,6,26,.5);border:1px solid var(--line2);border-radius:15px;padding:15px 11px;text-align:center;transition:.2s}
.wl-t:hover{transform:translateY(-4px);border-color:rgba(167,139,250,.45)}
.wl-t i{font-style:normal;font-size:26px;display:block;margin-bottom:8px}
.wl-t b{display:block;font-size:12px;font-weight:900;margin-bottom:5px}
.wl-t small{display:block;font-size:10px;color:var(--mute);line-height:1.6}
.wl-choice{display:grid;grid-template-columns:1fr 1fr;gap:11px}
.wl-ch2{display:flex;flex-direction:column;align-items:center;gap:8px;padding:18px 12px;border-radius:16px;border:1px solid var(--line2);
 background:rgba(4,6,26,.55);cursor:pointer;font-family:inherit;color:var(--txt2);transition:.2s}
.wl-ch2:hover{transform:translateY(-4px);border-color:rgba(167,139,250,.5)}
.wl-ch2.on{border-color:var(--iris2);background:rgba(124,109,242,.16);color:var(--iris2);box-shadow:0 10px 26px rgba(92,79,214,.3)}
.wl-ch2 i{font-style:normal;font-size:30px;line-height:1}
.wl-ch2 b{font-size:13.5px;font-weight:900}
.wl-ch2 small{font-size:10px;color:var(--mute);text-align:center;line-height:1.55}
.wl-acts{display:flex;gap:10px;flex-wrap:wrap}
.wl-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:140px;display:inline-flex;align-items:center;justify-content:center;gap:8px;
 padding:14px 20px;border-radius:14px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:13.5px;font-weight:900;
 cursor:pointer;text-decoration:none!important;transition:transform .2s,box-shadow .2s;box-shadow:0 10px 28px rgba(92,79,214,.38)}
.wl-btn .sh{position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.28),transparent 70%);transform:translateX(-130%);transition:transform .65s;pointer-events:none}
.wl-btn:hover .sh{transform:translateX(130%)}
.wl-btn:hover{transform:translateY(-3px);box-shadow:0 18px 42px rgba(92,79,214,.54)}
.wl-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669)}
.wl-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706);color:#231402}
.wl-btn.gh{background:rgba(4,6,26,.65);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.wl-btn.sm{padding:10px 15px;font-size:12px;min-width:0;flex:0 0 auto;border-radius:11px}
.wl-go{position:sticky;bottom:0;padding:14px 0 4px;background:linear-gradient(180deg,transparent,rgba(4,5,26,.96) 34%)}
.wl-go .wl-btn{width:100%;padding:17px;font-size:15px;background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 14px 36px rgba(5,150,105,.45)}
@media (max-width:560px){.wl-in{padding:18px 13px 84px}.wl-2,.wl-choice{grid-template-columns:1fr}.wl-tour{grid-template-columns:1fr}
 .wl-av{width:88px;height:88px}.wl-btn{flex:1 1 100%}.wl-btn.sm{flex:0 0 auto}}
`;
function css(){ if(document.getElementById('wlCss')) return; const s=document.createElement('style'); s.id='wlCss'; s.textContent=CSS; document.head.appendChild(s); }
let live=null, chosen='';

export async function mountWelcome(opts={}){
  css();
  const me=opts.user||auth.getCurrentUser();
  const u=repo.get('users',me?.id);
  if(!u||u.role!=='student') return ()=>{};
  chosen=viewMode()||'student';
  const gs=studentGroups(u.id);
  const per=gs.map(g=>{
    const key=(()=>{ try{ return cycles.openRangeOf(g).key; }catch{ return 'cycle-01'; } })();
    const rows=(()=>{ try{ return payments.dueMonths(u.id,g); }catch{ return []; } })();
    const fee=(()=>{ try{ return payments.effFee(u,g); }catch{ return num(g.monthlyFee); } })();
    const cur=rows.find(r=>r.month===key)||{ fee, paid:0, rem:fee };
    const arr=rows.filter(r=>r.month!==key).reduce((s,r)=>s+num(r.rem),0);
    const req=num(g.sessionsPerMonth,8), warnAt=num(g.warnAt,4);
    return { g, cur, arr, req, warnSession:Math.max(1,req-warnAt+1) };
  });
  const due=per.reduce((s,x)=>s+num(x.cur.rem)+x.arr,0);
  const teacher=gs[0]?repo.get('users',gs[0].teacherId):null;
  const brand=(()=>{ try{ return JSON.parse(localStorage.getItem('eduflow_brand')||'{}'); }catch{ return {}; } })();
  const support=brand.supportPhone||'01505497845';
  const defPw=defaultPasswordOf(u);
  const avatar=await personImage(u,{size:104}).catch(()=>initialAvatar(u.name,104));

  close();
  const wrap=document.createElement('div');
  wrap.className='wl';
  wrap.innerHTML=`<div class="wl-bg"></div><div class="wl-orb a"></div><div class="wl-orb b"></div>
  <div class="wl-in">
    <section class="wl-hero">
      <div class="wl-av" data-photo><img src="${avatar}" alt=""><span class="cam">📷</span></div>
      <div class="ey">🎉 أهلاً بيك في ${esc(brand.name||'EduFlow')}</div>
      <h1>${esc(u.name)}</h1>
      <p>${esc(u.grade||'—')}${gs.length?' · '+gs.length+' مجموعة':''}</p>
      <div class="wl-code">${esc(u.code||'—')}</div>
    </section>

    <div class="wl-card" style="--wh:#fbbf24;--wh2:#f59e0b">
      <div class="wl-ch"><b>🔑 باسوردك الافتراضي</b><span class="wl-pill amber">غيّره دلوقتي</span></div>
      <div class="wl-pw"><span class="pv" id="wlPw">${esc(defPw)}</span>
        <button class="wl-btn gh sm" data-copy>📋 نسخ</button>
        <button class="wl-btn gh sm" data-eye>👁️ إظهار</button></div>
      <div class="wl-2">
        <div class="wl-f"><label>باسورد جديد</label><input id="wlNew" type="text" placeholder="4 أحرف على الأقل"></div>
        <div class="wl-f"><label>تأكيد</label><input id="wlNew2" type="text" placeholder="نفس الباسورد"></div>
      </div>
      <div class="wl-acts"><button class="wl-btn amber" data-save-pw><span class="sh"></span>💾 غيّر الباسورد</button></div>
      <div class="wl-note amber">⚠️ <b>احتفظ بالكود والباسورد</b> — الكارنيه بتاعك هو مفتاح حسابك. ما تديهوش لحد غريب.</div>
    </div>

    <div class="wl-card">
      <div class="wl-ch"><b>🗂️ مجموعاتك ومواعيدك</b><span class="wl-pill">${gs.length}</span></div>
      ${per.length?per.map(x=>`<div style="border:1px solid var(--line2);border-radius:14px;padding:13px;background:rgba(4,6,26,.45)">
        <div class="wl-ch" style="margin-bottom:8px"><b style="font-size:14px">${esc(x.g.name)}</b><span class="wl-pill">${esc(x.g.grade||'')}</span></div>
        <div class="wl-line"><span>الأستاذ</span><b>${esc(repo.get('users',x.g.teacherId)?.name||'—')}</b></div>
        <div class="wl-line"><span>السنتر</span><b>${esc(x.g.center||'—')}</b></div>
        <div class="wl-line"><span>المواعيد</span><b style="font-size:11px">${schedulesOf(x.g).map(s=>dayAr(s.day)+' '+fmt12(s.time)).join(' · ')||'—'}</b></div>
        <div class="wl-line"><span>الشهرية</span><b class="num">${fmt(num(x.cur.fee))} ج</b></div>
        <div class="wl-line"><span>المتبقي</span><b class="num ${num(x.cur.rem)+x.arr?'due':'clr'}">${num(x.cur.rem)+x.arr?fmt(num(x.cur.rem)+x.arr)+' ج':'خالص ✅'}</b></div>
        <div class="wl-line"><span>المطالبة تبدأ</span><b>الحصة ${x.warnSession} من ${x.req}</b></div>
      </div>`).join(''):'<div class="wl-note amber">لسه مش متسجّل في مجموعة — ابعت كودك لتيم الأستاذ يضمّك.</div>'}
      ${due?`<div class="wl-note amber">💰 إجمالي المتبقي عليك: <b>${fmt(due)} ج</b></div>`:'<div class="wl-note jade">✅ مفيش مستحقات عليك دلوقتي</div>'}
    </div>

    <div class="wl-card" style="--wh:#22d3ee;--wh2:#0891b2">
      <div class="wl-ch"><b>⚡ المنصة بتعمل إيه ليك</b></div>
      <div class="wl-tour">
        <div class="wl-t"><i>📸</i><b>حضورك</b><small>امسح كارنيهك وقت الحصة — حضور في ثانية وتقييم مواظبة</small></div>
        <div class="wl-t"><i>📝</i><b>تحصيلك</b><small>امتحانات أونلاين · درجاتك · سبورة كل حصة والواجب</small></div>
        <div class="wl-t"><i>✨</i><b>مكافآتك</b><small>نقاط على الحضور والنجاح · تحديات · متجر جوايز</small></div>
      </div>
      <div class="wl-acts">
        <a class="wl-btn gh sm" href="${pageUrl('student-qr.html')}?code=${encodeURIComponent(u.code||'')}" target="_blank" rel="noopener">🎫 نزّل الكارنيه</a>
        <button class="wl-btn amber sm" data-photo-btn>📷 ارفع صورتك (+10 نقاط)</button>
      </div>
    </div>

    <div class="wl-card" style="--wh:#ec4899;--wh2:#be185d">
      <div class="wl-ch"><b>👤 مين اللي بيستخدم الجهاز ده؟</b></div>
      <div class="wl-choice">
        <button class="wl-ch2 ${chosen==='student'?'on':''}" data-view="student"><i>🎓</i><b>أنا الطالب</b><small>داشبورد كامل · حضور · امتحانات · نقاط</small></button>
        <button class="wl-ch2 ${chosen==='parent'?'on':''}" data-view="parent"><i>👨‍👩‍👦</i><b>أنا ولي الأمر</b><small>متابعة المواظبة والدرجات والمدفوعات</small></button>
      </div>
      <div class="wl-note">الاختيار بيتحفظ على الجهاز ده — تقدر تغيّره بعدين من الإعدادات.</div>
    </div>

    <div class="wl-card">
      <div class="wl-ch"><b>📞 محتاج مساعدة؟</b></div>
      <div class="wl-line"><span>الأستاذ</span><b>${esc(teacher?.name||'—')}</b></div>
      <div class="wl-line"><span>الدعم</span><b class="num">${esc(support)}</b></div>
      <div class="wl-acts"><a class="wl-btn jade sm" href="https://wa.me/${String(support).replace(/\D/g,'').replace(/^0/,'2')}" target="_blank" rel="noopener">💬 واتساب الدعم</a></div>
    </div>

    <div class="wl-go"><button class="wl-btn" data-start><span class="sh"></span>🚀 يلا نبدأ</button></div>
  </div>`;
  document.body.appendChild(wrap);
  live=wrap;
  document.body.style.overflow='hidden';

  const q=s=>wrap.querySelector(s);
  let shown=true;
  q('#wlPw').textContent='•'.repeat(Math.max(6,defPw.length));
  q('[data-eye]').onclick=()=>{ shown=!shown; q('#wlPw').textContent=shown?defPw:'•'.repeat(Math.max(6,defPw.length)); q('[data-eye]').textContent=shown?'🙈 إخفاء':'👁️ إظهار'; };
  q('[data-copy]').onclick=async()=>{ try{ await navigator.clipboard.writeText(defPw); toast.success('اتنسخ 📋'); }catch{ toast.error('النسخ مش متاح'); } };
  q('[data-save-pw]').onclick=async()=>{
    const a=q('#wlNew').value.trim(), b=q('#wlNew2').value.trim();
    if(a.length<4){ toast.error('4 أحرف على الأقل'); return; }
    if(a!==b){ toast.error('التأكيد مش مطابق'); return; }
    try{
      const sec=await import('../../core/secrets.js');
      await sec.setPassword(u.id,a);
      confetti(90); toast.success('اتغيّر الباسورد ✅');
      q('#wlPw').textContent=a; shown=true;
      q('#wlNew').value=''; q('#wlNew2').value='';
    }catch(e){ toast.error(e.message); }
  };
  const openPhoto=()=>openPhotoManager(repo.get('users',u.id)||u,{ rewardKey:'photoUpload', onDone:async()=>{
    const im=wrap.querySelector('.wl-av img');
    if(im) im.src=await personImage(repo.get('users',u.id),{size:104}).catch(()=>im.src);
  }});
  q('[data-photo]').onclick=openPhoto;
  q('[data-photo-btn]').onclick=openPhoto;
  wrap.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
    chosen=b.dataset.view;
    wrap.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('on',x.dataset.view===chosen));
  });
  q('[data-start]').onclick=()=>{
    setViewMode(chosen);
    markWelcomed(u.id);
    confetti(160);
    close();
    const target=chosen==='parent'?pageUrl('parent.html')+'?child='+encodeURIComponent(u.id):pageUrl('student.html');
    setTimeout(()=>location.replace(target),450);
  };
  return close;
}
function close(){ if(live){ live.remove(); live=null; document.body.style.overflow=''; } }
export function watchWelcome(opts={}){
  const me=opts.user||auth.getCurrentUser();
  const u=repo.get('users',me?.id);
  if(u?.role==='student'&&!u.welcomedAt) mountWelcome({user:u});
  const off=EventBus.subscribe('users:changed',()=>{
    const cur=repo.get('users',me?.id);
    if(cur?.role==='student'&&!cur.welcomedAt&&!live) mountWelcome({user:cur});
  });
  return ()=>{ try{off();}catch{} close(); };
}
export default mountWelcome;