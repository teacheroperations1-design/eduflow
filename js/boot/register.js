// Student registration — 4 guided steps, live validation, creates a pending request.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { initCore, initDatabase, applyBranding } from '../core/init.js';
import { pageUrl } from '../core/paths.js';
import { ICON } from '../core/assets.js';
import { toast } from '../ui/components/toast.js';
import { confetti } from '../ui/components/confetti.js';
import { STAGES, gradesOf } from '../ui/components/filters.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const digits = s => String(s ?? '').replace(/\D/g, '');
const validPhone = p => /^01[0125][0-9]{8}$/.test(String(p || '').trim());
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const CSS = `
.rg{--ink:#05061a;--pane:#0e1332;--line:rgba(139,148,255,.17);--line2:rgba(148,163,184,.11);
 --txt:#eef2ff;--txt2:#c3cde6;--mute:#8592b4;--dim:#5d6a8c;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--magenta:#ec4899;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 min-height:100vh;position:relative;font-family:'Cairo',system-ui,sans-serif;color:var(--txt);overflow-x:hidden;
 display:flex;flex-direction:column;align-items:center;padding:26px 18px 60px}
.rg *{box-sizing:border-box}
.rg ::-webkit-scrollbar{width:10px}
.rg ::-webkit-scrollbar-track{background:rgba(124,109,242,.07);border-radius:99px;margin:4px}
.rg ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
@keyframes rgRise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
@keyframes rgDrift{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(-28px,24px) scale(1.06)}}
@keyframes rgSpin{to{transform:rotate(360deg)}}
@keyframes rgShake{0%,100%{transform:translateX(0)}25%{transform:translateX(-7px)}75%{transform:translateX(7px)}}
@keyframes rgPop{0%{transform:scale(.86);opacity:0}60%{transform:scale(1.04)}100%{transform:scale(1);opacity:1}}
.rg-bg{position:fixed;inset:0;z-index:0;pointer-events:none;
 background:radial-gradient(880px 600px at 84% 4%,rgba(124,109,242,.28),transparent 62%),
 radial-gradient(700px 520px at 8% 96%,rgba(34,211,238,.16),transparent 60%),
 radial-gradient(560px 420px at 50% 50%,rgba(236,72,153,.1),transparent 66%),var(--ink)}
.rg-orb{position:fixed;border-radius:50%;filter:blur(70px);pointer-events:none;z-index:0;opacity:.4}
.rg-orb.a{width:330px;height:330px;top:-80px;right:-60px;background:radial-gradient(circle,rgba(124,109,242,.6),transparent 68%);animation:rgDrift 20s ease-in-out infinite}
.rg-orb.b{width:270px;height:270px;bottom:-60px;left:-50px;background:radial-gradient(circle,rgba(34,211,238,.42),transparent 68%);animation:rgDrift 26s ease-in-out infinite reverse}
.rg-wrap{position:relative;z-index:1;width:100%;max-width:620px}
.rg-top{display:flex;align-items:center;gap:13px;margin-bottom:22px;animation:rgRise .55s cubic-bezier(.2,.85,.3,1) both}
.rg-top img{width:48px;height:48px;border-radius:14px;background:#fff;padding:6px;flex:none;box-shadow:0 10px 28px rgba(124,109,242,.4)}
.rg-top .tt{flex:1;min-width:0}
.rg-top b{display:block;font-size:19px;font-weight:900;line-height:1.25}
.rg-top small{display:block;font-size:11px;color:var(--mute);margin-top:2px}
.rg-top a{padding:9px 15px;border-radius:11px;border:1px solid var(--line2);background:rgba(9,13,36,.6);color:var(--txt2);font-size:11.5px;font-weight:800;text-decoration:none;transition:.18s;flex:none}
.rg-top a:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
/* progress */
.rg-prog{display:flex;gap:7px;margin-bottom:20px;animation:rgRise .55s cubic-bezier(.2,.85,.3,1) .06s both}
.rg-pstep{flex:1;display:flex;flex-direction:column;gap:7px}
.rg-pbar{height:5px;border-radius:99px;background:rgba(148,163,184,.16);overflow:hidden}
.rg-pbar i{display:block;height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,var(--iris),var(--iris2));transition:width .5s cubic-bezier(.2,.85,.3,1)}
.rg-pstep.done .rg-pbar i,.rg-pstep.on .rg-pbar i{width:100%}
.rg-pstep.on .rg-pbar i{background:linear-gradient(90deg,var(--cyan),var(--iris2))}
.rg-pstep span{font-size:9.5px;font-weight:800;color:var(--dim);text-align:center;transition:.2s}
.rg-pstep.on span{color:var(--cyan)}
.rg-pstep.done span{color:var(--jade2)}
/* card */
.rg-card{background:linear-gradient(158deg,rgba(14,19,50,.95),rgba(8,11,36,.9));border:1px solid var(--line);
 border-radius:24px;padding:28px 25px;box-shadow:0 30px 82px rgba(3,5,20,.66);backdrop-filter:blur(18px);position:relative;overflow:hidden;
 animation:rgRise .6s cubic-bezier(.2,.85,.3,1) .12s both}
.rg-card::before{content:"";position:absolute;top:0;left:0;right:0;height:3px;background:linear-gradient(90deg,var(--iris),var(--cyan),var(--magenta))}
.rg-card.shake{animation:rgShake .4s}
.rg-step{display:none}
.rg-step.on{display:block;animation:rgRise .4s cubic-bezier(.2,.85,.3,1) both}
.rg-sh{display:flex;align-items:center;gap:12px;margin-bottom:20px}
.rg-sh .si{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;font-size:22px;flex:none;
 background:linear-gradient(140deg,var(--iris),var(--iris2));box-shadow:0 9px 24px rgba(92,79,214,.36)}
.rg-sh b{display:block;font-size:17.5px;font-weight:900}
.rg-sh small{display:block;font-size:11.5px;color:var(--mute);margin-top:3px;line-height:1.6}
.rg-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.rg-f{display:flex;flex-direction:column;gap:6px;margin-bottom:14px}
.rg-f.full{grid-column:1/-1}
.rg-f label{font-size:11.5px;font-weight:800;color:var(--txt2);display:flex;align-items:center;gap:6px}
.rg-f label .req{color:var(--rose2)}
.rg-f input,.rg-f select,.rg-f textarea{width:100%;padding:13px 15px;border-radius:13px;border:1px solid var(--line2);
 background:rgba(5,7,26,.7);color:var(--txt);font-family:inherit;font-size:14.5px;font-weight:700;transition:.2s}
.rg-f input:focus,.rg-f select:focus,.rg-f textarea:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 4px rgba(124,109,242,.15);background:rgba(5,7,26,.92)}
.rg-f input::placeholder,.rg-f textarea::placeholder{color:var(--dim);font-weight:600}
.rg-f.bad input,.rg-f.bad select{border-color:rgba(248,113,113,.55);box-shadow:0 0 0 3px rgba(239,68,68,.12)}
.rg-f.good input,.rg-f.good select{border-color:rgba(52,211,153,.45)}
.rg-f .hint{font-size:10px;color:var(--dim);line-height:1.6}
.rg-f .err{font-size:10.5px;color:var(--rose2);font-weight:700;display:none}
.rg-f.bad .err{display:block}
.rg-note{border-radius:13px;padding:12px 15px;font-size:11.5px;line-height:1.85;margin-bottom:15px;
 background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.rg-note b{color:var(--iris2)}
.rg-note.warn{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}
.rg-note.warn b{color:var(--amber2)}
.rg-note.ok{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}
.rg-note.ok b{color:var(--jade2)}
/* group picker */
.rg-groups{display:flex;flex-direction:column;gap:8px;max-height:270px;overflow-y:auto;padding-inline-end:4px}
.rg-g{display:flex;align-items:center;gap:11px;padding:13px 15px;border:1px solid var(--line2);border-radius:14px;
 background:rgba(5,7,26,.5);cursor:pointer;transition:.18s}
.rg-g:hover{border-color:rgba(167,139,250,.5);background:rgba(124,109,242,.08)}
.rg-g.on{border-color:var(--jade2);background:rgba(16,185,129,.1)}
.rg-g input{width:19px;height:19px;accent-color:var(--jade);flex:none}
.rg-g .gi{flex:1;min-width:0}
.rg-g b{display:block;font-size:13px;font-weight:800}
.rg-g small{display:block;font-size:10.5px;color:var(--mute);margin-top:2px}
.rg-g .fee{font-family:'Poppins',monospace;font-size:13px;font-weight:800;color:var(--amber2);flex:none}
/* review */
.rg-rev{display:flex;flex-direction:column;gap:1px}
.rg-rline{display:flex;align-items:center;justify-content:space-between;gap:11px;padding:11px 0;border-bottom:1px dashed var(--line2);font-size:12.5px;flex-wrap:wrap}
.rg-rline:last-child{border:none}
.rg-rline span{color:var(--mute);font-weight:700}
.rg-rline b{font-weight:800;text-align:end}
/* actions */
.rg-acts{display:flex;gap:10px;margin-top:22px;padding-top:18px;border-top:1px dashed var(--line2);flex-wrap:wrap}
.rg-btn{position:relative;overflow:hidden;flex:1;min-width:130px;display:inline-flex;align-items:center;justify-content:center;gap:8px;
 padding:14px 22px;border-radius:14px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;
 font-family:inherit;font-size:14px;font-weight:900;cursor:pointer;text-decoration:none;
 transition:transform .2s cubic-bezier(.2,.85,.3,1),box-shadow .2s;box-shadow:0 10px 28px rgba(92,79,214,.38)}
.rg-btn::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.26),transparent 70%);transform:translateX(-130%);transition:transform .65s cubic-bezier(.2,.85,.3,1)}
.rg-btn:hover::after{transform:translateX(130%)}
.rg-btn:hover{transform:translateY(-3px);box-shadow:0 18px 42px rgba(92,79,214,.52)}
.rg-btn:active{transform:translateY(0) scale(.985)}
.rg-btn.gh{background:rgba(9,13,36,.7);border:1px solid var(--line2);color:var(--txt2);box-shadow:none;flex:0 0 auto;min-width:110px}
.rg-btn.gh:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.rg-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 10px 28px rgba(5,150,105,.4)}
.rg-btn:disabled{opacity:.45;pointer-events:none;filter:grayscale(.4)}
.rg-spin{width:17px;height:17px;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:rgSpin .7s linear infinite}
/* success */
.rg-done{text-align:center;padding:14px 0;animation:rgPop .55s cubic-bezier(.2,.85,.3,1) both}
.rg-done .di{width:88px;height:88px;border-radius:50%;margin:0 auto 20px;display:grid;place-items:center;font-size:42px;
 background:linear-gradient(140deg,var(--jade2),var(--jade));box-shadow:0 16px 44px rgba(5,150,105,.45)}
.rg-done h2{font-size:23px;font-weight:900;margin:0 0 10px}
.rg-done p{font-size:13px;color:var(--txt2);line-height:1.9;margin:0 auto 20px;max-width:44ch}
.rg-code{font-family:'Poppins',monospace;font-size:26px;font-weight:800;letter-spacing:3px;
 background:rgba(124,109,242,.14);border:1px dashed rgba(167,139,250,.5);color:var(--iris2);
 padding:14px 24px;border-radius:15px;display:inline-block;margin-bottom:18px}
.rg-foot{text-align:center;margin-top:20px;font-size:11px;color:var(--dim);line-height:1.9}
.rg-foot a{color:var(--iris2);text-decoration:none;font-weight:800}
@media (max-width:560px){
 .rg{padding:18px 13px 48px}
 .rg-card{padding:22px 18px;border-radius:20px}
 .rg-grid{grid-template-columns:1fr}
 .rg-prog{gap:4px}
 .rg-pstep span{font-size:8.5px}
 .rg-acts .rg-btn{min-width:100%}
 .rg-acts .rg-btn.gh{min-width:100%}
 .rg-top b{font-size:16px}
}
`;
function css(){ if(document.getElementById('rgCss')) return; const s=document.createElement('style'); s.id='rgCss'; s.textContent=CSS; document.head.appendChild(s); }

const S = { step:0, busy:false, data:{ name:'', phone:'', stage:'ثانوي', grade:'', school:'', center:'', groupId:'', parentName:'', parentPhone:'', address:'', email:'' }, requestId:null };
const STEPS = [['👤','بياناتك','الاسم والموبايل'],['🎓','الصف','المرحلة والمدرسة'],['🗂️','المجموعة','السنتر والمجموعة'],['👨‍👩‍👦','ولي الأمر','بيانات المتابعة']];
const host = () => document.getElementById('registerRoot') || document.body;
window._pageReady = true;

main();
async function main(){
  css();
  initCore();
  await initDatabase();
  try { await applyBranding(); } catch {}
  const q = new URLSearchParams(location.search);
  const gid = q.get('group');
  if(gid){
    const g = repo.get('groups', gid);
    if(g){ S.data.groupId = gid; S.data.center = g.center || ''; S.data.stage = g.stage || 'ثانوي'; S.data.grade = g.grade || ''; }
  }
  if(!S.data.grade) S.data.grade = gradesOf(S.data.stage)[0];
  paint();
}
function paint(){
  const brand = window.EduFlow?.brand || {};
  const h = host();
  if(h === document.body) h.innerHTML = '<div id="registerRoot"></div>';
  const root = document.getElementById('registerRoot') || h;
  root.innerHTML = `<div class="rg">
    <div class="rg-bg"></div><div class="rg-orb a"></div><div class="rg-orb b"></div>
    <div class="rg-wrap">
      <div class="rg-top">
        <img src="${esc(brand.logoUrl || ICON)}" alt="" data-brand-logo>
        <div class="tt"><b>سجّل طالب جديد</b><small>${esc(brand.name || 'EduFlow')} · ${esc(brand.company || 'Habbash Group')}</small></div>
        <a href="${pageUrl('login.html')}">🔑 دخول</a>
      </div>
      <div class="rg-prog">${STEPS.map(([i,l],k)=>`<div class="rg-pstep ${k<S.step?'done':k===S.step?'on':''}"><div class="rg-pbar"><i></i></div><span>${i} ${l}</span></div>`).join('')}</div>
      <div class="rg-card" id="rgCard">
        ${S.requestId ? doneView() : stepView()}
      </div>
      <div class="rg-foot">
        عندك حساب؟ <a href="${pageUrl('login.html')}">سجّل دخول</a> · <a href="../index.html">الرئيسية</a><br>
        الدعم <a href="https://wa.me/${String(brand.supportPhone || '01505497845').replace(/\D/g,'').replace(/^0/,'2')}" target="_blank" rel="noopener">${esc(brand.supportPhone || '01505497845')}</a>
      </div>
    </div>
  </div>`;
  bind();
}
function stepView(){
  const d = S.data;
  const centers = repo.list('centers').filter(c => c.active !== false);
  const groups = repo.list('groups').filter(g => (!d.stage || g.stage === d.stage) && (!d.grade || g.grade === d.grade) && (!d.center || g.center === d.center));
  if(S.step === 0) return `<div class="rg-step on">
    <div class="rg-sh"><div class="si">👤</div><div><b>بياناتك الأساسية</b><small>الاسم ثلاثي زي ما هو في السنتر</small></div></div>
    <div class="rg-f full" data-v="name"><label>الاسم الكامل <span class="req">*</span></label>
      <input id="rName" value="${esc(d.name)}" placeholder="أحمد محمد علي" autocomplete="name">
      <div class="hint">3 أسماء على الأقل — زي الكارنيه</div><div class="err">اكتب الاسم ثلاثي</div></div>
    <div class="rg-grid">
      <div class="rg-f" data-v="phone"><label>موبايلك <span class="req">*</span></label>
        <input id="rPhone" value="${esc(d.phone)}" placeholder="01xxxxxxxxx" inputmode="numeric" autocomplete="tel">
        <div class="hint">مصري صحيح</div><div class="err">رقم مصري غير صحيح</div></div>
      <div class="rg-f"><label>الإيميل</label><input id="rEmail" type="email" value="${esc(d.email)}" placeholder="اختياري" autocomplete="email"><div class="hint">للتواصل لو احتجنا</div></div>
    </div>
    <div class="rg-note">📌 الطلب بيتراجع من تيم الأستاذ. بعد الموافقة بتاخد كودك وباسوردك وتقدر تمسح الكارنيه.</div>
    ${acts()}
  </div>`;
  if(S.step === 1) return `<div class="rg-step on">
    <div class="rg-sh"><div class="si">🎓</div><div><b>الصف والمدرسة</b><small>عشان نرشّحلك المجموعات المناسبة</small></div></div>
    <div class="rg-grid">
      <div class="rg-f"><label>المرحلة <span class="req">*</span></label>
        <select id="rStage">${STAGES.map(s=>`<option ${d.stage===s?'selected':''}>${esc(s)}</option>`).join('')}</select></div>
      <div class="rg-f"><label>الصف <span class="req">*</span></label>
        <select id="rGrade">${gradesOf(d.stage).map(g=>`<option ${d.grade===g?'selected':''}>${esc(g)}</option>`).join('')}</select></div>
    </div>
    <div class="rg-f full"><label>المدرسة</label><input id="rSchool" value="${esc(d.school)}" placeholder="اسم المدرسة"><div class="hint">اختياري — بيساعد في المتابعة</div></div>
    <div class="rg-f full"><label>العنوان</label><textarea id="rAddress" rows="2" placeholder="المنطقة / الشارع">${esc(d.address)}</textarea><div class="hint">هيفيدك في توصيل الكتب والملازم</div></div>
    ${acts()}
  </div>`;
  if(S.step === 2) return `<div class="rg-step on">
    <div class="rg-sh"><div class="si">🗂️</div><div><b>السنتر والمجموعة</b><small>اختار من المتاح لصفك — أو سيبها للإدارة</small></div></div>
    <div class="rg-f full"><label>السنتر</label>
      <select id="rCenter"><option value="">كل السناتر</option>${centers.map(c=>`<option ${d.center===c.name?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
      <div class="hint">${centers.length} سنتر متاح</div></div>
    ${groups.length ? `<div class="rg-note"><b>${groups.length} مجموعة</b> متاحة لـ${esc(d.grade)}${d.center?' في '+esc(d.center):''}. اختار واحدة أو سيبها للإدارة توزّعك.</div>
      <div class="rg-groups">${groups.map(g=>{
        const t = repo.get('users', g.teacherId);
        const slots = (g.schedules || []).length;
        return `<label class="rg-g ${d.groupId===g.id?'on':''}"><input type="radio" name="rGroup" value="${esc(g.id)}" ${d.groupId===g.id?'checked':''}>
          <div class="gi"><b>${esc(g.name)}</b><small>${esc(t?.name || '—')} · ${esc(g.center || '—')} · ${slots} موعد/أسبوع</small></div>
          <span class="fee">${Number(g.monthlyFee)||0} ج</span></label>`;
      }).join('')}</div>`
      : `<div class="rg-note warn">⚠️ مفيش مجموعات لـ${esc(d.grade)}${d.center?' في '+esc(d.center):''} دلوقتي. كمّل التسجيل والإدارة هتوزّعك على المجموعة المناسبة.</div>`}
    ${acts()}
  </div>`;
  return `<div class="rg-step on">
    <div class="rg-sh"><div class="si">👨‍👩‍👦</div><div><b>ولي الأمر</b><small>عشان يقدر يتابع حضورك ودرجاتك</small></div></div>
    <div class="rg-grid">
      <div class="rg-f"><label>اسم ولي الأمر</label><input id="rParentName" value="${esc(d.parentName)}" placeholder="محمد علي"></div>
      <div class="rg-f" data-v="parentPhone"><label>موبايل ولي الأمر <span class="req">*</span></label>
        <input id="rParentPhone" value="${esc(d.parentPhone)}" placeholder="01xxxxxxxxx" inputmode="numeric">
        <div class="hint">هيدخل بيه على لوحة المتابعة</div><div class="err">رقم مصري غير صحيح</div></div>
    </div>
    <div class="rg-note ok">✅ <b>كود المتابعة</b> بيتولّد تلقائياً بعد الموافقة — 4 أرقام ولي الأمر يدخل بيهم مع موبايله.</div>
    <div class="rg-rev">
      <div class="rg-rline"><span>الاسم</span><b>${esc(d.name || '—')}</b></div>
      <div class="rg-rline"><span>موبايلك</span><b>${esc(d.phone || '—')}</b></div>
      <div class="rg-rline"><span>الصف</span><b>${esc(d.grade || '—')}</b></div>
      <div class="rg-rline"><span>المدرسة</span><b>${esc(d.school || '—')}</b></div>
      <div class="rg-rline"><span>المجموعة</span><b>${esc(repo.get('groups', d.groupId)?.name || 'الإدارة هتحدد')}</b></div>
      <div class="rg-rline"><span>السنتر</span><b>${esc(repo.get('groups', d.groupId)?.center || d.center || '—')}</b></div>
    </div>
    ${acts(true)}
  </div>`;
}
function acts(last = false){
  return `<div class="rg-acts">
    ${S.step > 0 ? '<button class="rg-btn gh" data-back>→ رجوع</button>' : `<a class="rg-btn gh" href="${pageUrl('login.html')}">🔑 عندي حساب</a>`}
    <button class="rg-btn ${last?'jade':''}" data-next ${S.busy?'disabled':''}>
      ${S.busy ? '<span class="rg-spin"></span> بنبعت…' : last ? '📨 ابعت الطلب' : 'كمّل ←'}
    </button>
  </div>`;
}
function doneView(){
  const r = repo.get('requests', S.requestId);
  return `<div class="rg-done">
    <div class="di">✅</div>
    <h2>وصل طلبك!</h2>
    <p>تيم الأستاذ هيراجع البيانات ويوافق. بعدها بتاخد كودك وباسوردك وتقدر تمسح الكارنيه وتسجّل حضورك.</p>
    <div class="rg-code">${esc(r?.requestNo || S.requestId.slice(-6).toUpperCase())}</div>
    <div class="rg-note">📞 احتفظ برقم الطلب. لو محتاج استعجال كلّم الدعم على <b>${esc(window.EduFlow?.brand?.supportPhone || '01505497845')}</b>.</div>
    <div class="rg-acts">
      <a class="rg-btn" href="${pageUrl('login.html')}">🔑 صفحة الدخول</a>
      <button class="rg-btn gh" data-again>📝 طلب تاني</button>
    </div>
  </div>`;
}
function bind(){
  const q = s => document.querySelector(s);
  const card = q('#rgCard');
  const grab = () => {
    const g = id => q('#' + id)?.value ?? null;
    const map = { rName:'name', rPhone:'phone', rEmail:'email', rStage:'stage', rGrade:'grade', rSchool:'school', rAddress:'address', rCenter:'center', rParentName:'parentName', rParentPhone:'parentPhone' };
    for(const [id,key] of Object.entries(map)){ const v = g(id); if(v !== null) S.data[key] = String(v).trim(); }
    const gr = q('input[name="rGroup"]:checked'); if(gr) S.data.groupId = gr.value;
    else if(q('input[name="rGroup"]') && !q('input[name="rGroup"]:checked')) S.data.groupId = '';
  };
  q('#rStage')?.addEventListener('change', e => {
    S.data.stage = e.target.value;
    S.data.grade = gradesOf(S.data.stage)[0];
    S.data.groupId = '';
    grab(); paint();
  });
  q('#rGrade')?.addEventListener('change', e => { S.data.grade = e.target.value; S.data.groupId = ''; grab(); paint(); });
  q('#rCenter')?.addEventListener('change', e => { S.data.center = e.target.value; S.data.groupId = ''; grab(); paint(); });
  document.querySelectorAll('input[name="rGroup"]').forEach(r => r.onchange = () => { grab(); paint(); });
  ['rName','rPhone','rParentPhone'].forEach(id => {
    const el = q('#' + id);
    el?.addEventListener('blur', () => { grab(); validateField(id); });
    el?.addEventListener('input', () => { const f = el.closest('.rg-f'); if(f?.classList.contains('bad')){ grab(); validateField(id); } });
  });
  q('[data-back]')?.addEventListener('click', () => { grab(); S.step = Math.max(0, S.step - 1); paint(); });
  q('[data-next]')?.addEventListener('click', async () => {
    grab();
    if(!validateStep()){ card?.classList.add('shake'); setTimeout(() => card?.classList.remove('shake'), 420); return; }
    if(S.step < 3){ S.step++; paint(); return; }
    await submit();
  });
  q('[data-again]')?.addEventListener('click', () => {
    S.step = 0; S.requestId = null;
    S.data = { name:'', phone:'', stage:'ثانوي', grade:gradesOf('ثانوي')[0], school:'', center:'', groupId:'', parentName:'', parentPhone:'', address:'', email:'' };
    paint();
  });
}
function validateField(id){
  const el = document.getElementById(id);
  const f = el?.closest('.rg-f');
  if(!f) return true;
  const v = String(el.value || '').trim();
  let ok = true;
  if(id === 'rName') ok = v.split(/\s+/).filter(Boolean).length >= 3;
  if(id === 'rPhone' || id === 'rParentPhone') ok = validPhone(v);
  f.classList.toggle('bad', !ok && v.length > 0);
  f.classList.toggle('good', ok && v.length > 0);
  return ok;
}
function validateStep(){
  if(S.step === 0){
    const a = validateField('rName'), b = validateField('rPhone');
    if(!S.data.name){ document.querySelector('[data-v="name"]')?.classList.add('bad'); }
    if(!S.data.phone){ document.querySelector('[data-v="phone"]')?.classList.add('bad'); }
    if(!a || !b){ toast.error('راجع الاسم والموبايل'); return false; }
    const dup = repo.query('users', u => u.role === 'student' && digits(u.phone).slice(-10) === digits(S.data.phone).slice(-10))[0];
    if(dup){ toast.error('الرقم ده مسجّل بالفعل باسم ' + dup.name); return false; }
    return true;
  }
  if(S.step === 1){
    if(!S.data.grade){ toast.error('اختار الصف'); return false; }
    return true;
  }
  if(S.step === 2) return true;
  if(!validPhone(S.data.parentPhone)){
    document.querySelector('[data-v="parentPhone"]')?.classList.add('bad');
    toast.error('موبايل ولي الأمر مطلوب وصحيح');
    return false;
  }
  return true;
}
async function submit(){
  S.busy = true; paint();
  await new Promise(r => setTimeout(r, 420));
  const d = S.data;
  const g = d.groupId ? repo.get('groups', d.groupId) : null;
  const id = uid('rq_');
  const no = 'REQ-' + String(repo.list('requests').length + 1).padStart(4, '0');
  repo.set('requests', id, {
    id, requestNo:no, type:'student-register',
    name:d.name, phone:d.phone, email:d.email,
    stage:d.stage, grade:d.grade, school:d.school, address:d.address,
    center:g?.center || d.center || '', groupId:g?.id || null, groupName:g?.name || '',
    parentName:d.parentName, parentPhone:d.parentPhone,
    status:'pending', source:'public-form', at:Date.now()
  });
  // notify staff of the target teacher, else all assistants+admins
  const targets = new Set();
  if(g?.teacherId){
    targets.add(g.teacherId);
    repo.query('users', u => u.role === 'assistant' && u.active !== false && u.teacherId === g.teacherId).forEach(u => targets.add(u.id));
  } else {
    repo.query('users', u => ['admin','assistant'].includes(u.role) && u.active !== false).forEach(u => targets.add(u.id));
  }
  for(const uid2 of targets){
    const nid = uid('nt_');
    repo.set('notifications', nid, { id:nid, targetUserId:uid2, title:'📝 طلب تسجيل جديد',
      message:`${d.name} · ${d.grade}${g ? ' · ' + g.name : ''} — راجعه من قسم الطلبات`,
      type:'info', priority:'high', meta:{ event:'requests:changed', refId:id, section:'requests', url:'pages/assistant.html#requests' },
      read:false, reads:{}, at:Date.now() });
  }
  EventBus.publish('requests:changed', { id });
  S.requestId = id; S.busy = false;
  paint();
  confetti(150);
  toast.success('وصل طلبك ✅ رقم ' + no);
}