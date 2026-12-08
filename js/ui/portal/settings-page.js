// Account settings — works for student AND parent. Theme, photo, profile, password,
// notifications, follow-up code, rewards progress. Self-contained: no fragile theme imports.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { openPhotoManager } from '../components/people.js';
import { personImage, initialAvatar } from '../../core/images.js';
import { STAGES, gradesOf } from '../components/filters.js';
import * as notify from '../../domain/notify.js';

const THEME_KEY = 'eduflow_theme';
const readTheme = () => { try { return localStorage.getItem(THEME_KEY) || 'dark'; } catch { return 'dark'; } };
const applyThemeLocal = mode => {
  const real = mode === 'auto'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : mode;
  document.documentElement.dataset.theme = real;
  document.documentElement.setAttribute('data-theme', real);
  document.documentElement.style.colorScheme = real;
  try { localStorage.setItem(THEME_KEY, mode); } catch {}
  try { window.dispatchEvent(new CustomEvent('ef:theme', { detail:{ pref:mode, resolved:real } })); } catch {}
  return real;
};
const num = (v,d=0) => Number.isFinite(Number(v)) ? Number(v) : d;
const digits = s => String(s??'').replace(/\D/g,'');
const validPhone = p => /^01[0125][0-9]{8}$/.test(String(p||'').trim());
const gapsOf = u => {
  const g = [];
  if(String(u.name||'').trim().split(/\s+/).filter(Boolean).length < 3) g.push('الاسم ثلاثي');
  if(!validPhone(u.phone)) g.push('موبايلك');
  if(!String(u.school||'').trim()) g.push('المدرسة');
  if(!String(u.address||'').trim()) g.push('العنوان');
  if(!String(u.parentName||'').trim()) g.push('اسم ولي الأمر');
  if(!validPhone(u.parentPhone)) g.push('موبايل ولي الأمر');
  if(!u.grade) g.push('الصف');
  return g;
};

const CSS = `
.ps{--ink:#04051a;--pane:#0e1332;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);
 --txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--magenta:#ec4899;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.ps *{box-sizing:border-box}
.ps ::-webkit-scrollbar{width:10px;height:10px}
.ps ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.ps ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.ps ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--cyan),var(--iris2));background-clip:padding-box}
@keyframes psIn{from{opacity:0;transform:translateY(15px)}to{opacity:1;transform:none}}
@keyframes psShine{0%{background-position:-180% 0}100%{background-position:180% 0}}
.ps-a{animation:psIn .45s cubic-bezier(.2,.85,.3,1) both}
.ps-hero{position:relative;overflow:hidden;border-radius:22px;padding:22px;color:#fff;
 background:linear-gradient(135deg,#6d6df2 0%,#8b8bf5 48%,#a5a5ff 100%);box-shadow:0 20px 50px rgba(109,109,242,.32)}
.ps-hero::before{content:"";position:absolute;inset:0;opacity:.13;pointer-events:none;background-image:radial-gradient(rgba(255,255,255,.6) 1px,transparent 1px);background-size:20px 20px}
.ps-hr{position:relative;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.ps-av{position:relative;width:78px;height:78px;flex:none;cursor:pointer;border-radius:50%;transition:transform .2s}
.ps-av:hover{transform:scale(1.05)}
.ps-av img{width:100%;height:100%;border-radius:50%;object-fit:cover;border:3px solid rgba(255,255,255,.45);box-shadow:0 10px 26px rgba(2,4,18,.4);display:block;background:rgba(255,255,255,.2)}
.ps-av .cam{position:absolute;bottom:-2px;inset-inline-end:-2px;width:27px;height:27px;border-radius:50%;display:grid;place-items:center;font-size:12px;
 background:linear-gradient(140deg,#fbbf24,#d97706);color:#231402;box-shadow:0 4px 12px rgba(217,119,6,.5);border:2px solid rgba(8,11,38,.9)}
.ps-hm{flex:1;min-width:180px}
.ps-eye{font-size:11px;font-weight:800;letter-spacing:.5px;opacity:.9;text-transform:uppercase}
.ps-hm h2{font-size:clamp(19px,3.6vw,25px);font-weight:900;margin:5px 0 6px;line-height:1.25}
.ps-hsub{font-size:12.5px;opacity:.95;display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.ps-hsub b{font-family:var(--font-en,'Poppins',monospace);background:rgba(255,255,255,.22);padding:2px 10px;border-radius:99px}
.ps-tabs{display:flex;gap:7px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.ps-tabs::-webkit-scrollbar{display:none}
.ps-tab{flex:none;display:inline-flex;align-items:center;gap:6px;padding:10px 16px;border-radius:99px;border:1px solid var(--line2);
 background:rgba(9,13,36,.7);color:var(--txt2);font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.16s}
.ps-tab:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.ps-tab.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent}
.ps-card{background:linear-gradient(152deg,rgba(14,19,50,.88),rgba(9,13,36,.74));border:1px solid var(--line);border-radius:18px;
 padding:17px;display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden}
.ps-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--ch,var(--iris)),var(--ch2,var(--iris2)))}
.ps-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ps-ch b{flex:1;min-width:130px;font-size:15px;font-weight:900}
.ps-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:13px;align-items:start}
.ps-2{display:grid;grid-template-columns:1fr 1fr;gap:11px}
.ps-f{display:flex;flex-direction:column;gap:5px}
.ps-f.full{grid-column:1/-1}
.ps-f label{font-size:11px;font-weight:800;color:var(--txt2)}
.ps-f input,.ps-f select,.ps-f textarea{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line2);
 background:rgba(4,6,26,.7);color:var(--txt);font-family:inherit;font-size:13.5px;font-weight:600;transition:.18s}
.ps-f input:focus,.ps-f select:focus,.ps-f textarea:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.ps-f input[readonly]{opacity:.7;cursor:default}
.ps-f small{font-size:9.5px;color:var(--dim);line-height:1.55}
.ps-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px dashed var(--line2);font-size:12px;flex-wrap:wrap}
.ps-line:last-child{border:none}
.ps-line span{color:var(--mute);font-weight:700}
.ps-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.ps-line b.ar{font-family:inherit}
.ps-pill{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.ps-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.ps-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.ps-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.ps-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.ps-note b{color:var(--iris2)}
.ps-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}.ps-note.jade b{color:var(--jade2)}
.ps-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}.ps-note.amber b{color:var(--amber2)}
.ps-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}.ps-note.rose b{color:var(--rose2)}
.ps-bar{height:9px;border-radius:99px;background:rgba(150,164,190,.16);overflow:hidden}
.ps-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--iris),var(--iris2) 55%,var(--cyan));transition:width .9s;position:relative}
.ps-bar i::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.45),transparent 70%);background-size:180% 100%;animation:psShine 2.4s linear infinite}
.ps-chips{display:flex;gap:6px;flex-wrap:wrap}
.ps-chip{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(245,158,11,.14);color:var(--amber2);border:1px solid rgba(251,191,36,.3)}
.ps-themes{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}
.ps-th{display:flex;flex-direction:column;align-items:center;gap:7px;padding:14px 9px;border-radius:14px;border:1px solid var(--line2);
 background:rgba(4,6,26,.5);cursor:pointer;transition:.18s;font-family:inherit;color:var(--txt2)}
.ps-th:hover{transform:translateY(-3px);border-color:rgba(167,139,250,.45)}
.ps-th.on{border-color:var(--iris2);background:rgba(124,109,242,.14);color:var(--iris2)}
.ps-th i{font-style:normal;font-size:22px;line-height:1}
.ps-th b{font-size:11px;font-weight:800}
.ps-sw{display:flex;align-items:center;gap:11px;padding:12px 14px;border-radius:13px;border:1px solid var(--line2);background:rgba(4,6,26,.5);cursor:pointer;transition:.16s}
.ps-sw:hover{border-color:rgba(167,139,250,.4)}
.ps-sw.on{border-color:rgba(52,211,153,.45);background:rgba(16,185,129,.08)}
.ps-sw .si{font-size:18px;flex:none}
.ps-sw .sx{flex:1;min-width:0}
.ps-sw .sx b{display:block;font-size:12.5px;font-weight:800}
.ps-sw .sx small{display:block;font-size:10px;color:var(--mute);margin-top:2px;line-height:1.5}
.ps-tog{position:relative;width:44px;height:25px;flex:none}
.ps-tog input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer;z-index:2}
.ps-tog i{position:absolute;inset:0;border-radius:99px;background:rgba(150,164,190,.3);transition:.2s}
.ps-tog i::after{content:"";position:absolute;top:3px;inset-inline-start:3px;width:19px;height:19px;border-radius:50%;background:#fff;transition:.2s}
.ps-tog input:checked + i{background:linear-gradient(135deg,var(--jade2),var(--jade))}
.ps-tog input:checked + i::after{inset-inline-start:22px}
.ps-pw{font-family:var(--font-en,'Poppins',monospace);font-size:17px;font-weight:800;letter-spacing:2px;
 background:rgba(245,158,11,.12);border:1px dashed rgba(251,191,36,.45);color:var(--amber2);padding:10px 18px;border-radius:12px;display:inline-block;direction:ltr}
.ps-acts{display:flex;gap:9px;flex-wrap:wrap}
.ps-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:132px;display:inline-flex;align-items:center;justify-content:center;gap:7px;
 padding:13px 18px;border-radius:13px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:12.5px;font-weight:800;
 cursor:pointer;text-decoration:none!important;transition:transform .2s cubic-bezier(.2,.85,.3,1),box-shadow .2s;box-shadow:0 9px 24px rgba(92,79,214,.34)}
.ps-btn .sh{position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.28),transparent 70%);transform:translateX(-130%);transition:transform .68s;pointer-events:none}
.ps-btn:hover .sh{transform:translateX(130%)}
.ps-btn:hover{transform:translateY(-3px);box-shadow:0 17px 38px rgba(92,79,214,.5)}
.ps-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669)}
.ps-btn.amber{background:linear-gradient(135deg,var(--amber2),#d97706);color:#231402}
.ps-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.ps-btn.gh{background:rgba(9,13,36,.72);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.ps-btn.gh:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.ps-btn.sm{padding:9px 14px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.ps-empty{text-align:center;padding:28px;color:var(--mute);font-size:13px}
@media (max-width:640px){.ps-hero{padding:17px}.ps-av{width:62px;height:62px}.ps-grid,.ps-2{grid-template-columns:1fr}
 .ps-btn{flex:1 1 calc(50% - 5px);min-width:0}.ps-btn.sm{flex:0 0 auto}.ps-themes{gap:6px}.ps-th{padding:11px 6px}}
`;
function css(){ if(document.getElementById('psCss')) return; const s=document.createElement('style'); s.id='psCss'; s.textContent=CSS; document.head.appendChild(s); }
const state = { tab:'profile' };

export async function mountSettingsPage(el, opts = {}){
  css();
  const me = opts.user || auth.getCurrentUser();
  if(!me){ el.innerHTML='<div class="ps"><div class="ps-card ps-empty">سجّل دخول الأول</div></div>'; return; }
  const isParent = me.role === 'parent';
  const sid = opts.studentId || opts.sid || me.id;
  const u = repo.get('users', sid) || me;
  const gaps = isParent ? [] : gapsOf(u);
  const pct = isParent ? 100 : Math.round((7-gaps.length)*100/7);
  const hasPhoto = !!u.photoLocal || !!u.photoUrl;
  const avatar = await personImage(u,{size:78}).catch(()=>initialAvatar(u.name,78));
  const tabs = isParent
    ? [['profile','👤 بياناتي'],['look','🎨 المظهر'],['notify','🔔 الإشعارات'],['security','🔑 الأمان']]
    : [['profile','👤 بياناتي'],['photo','🖼️ الصورة'],['look','🎨 المظهر'],['notify','🔔 الإشعارات'],['security','🔑 الأمان'],['family','👨‍👩‍👦 ولي الأمر']];
  if(!tabs.some(t=>t[0]===state.tab)) state.tab = 'profile';

  el.innerHTML = `<div class="ps">
    <section class="ps-hero ps-a">
      <div class="ps-hr">
        <div class="ps-av" ${isParent?'':'data-photo'} title="${isParent?'':'اضغط لتغيير صورتك'}">
          <img src="${avatar}" alt="${esc(u.name)}">
          ${isParent?'':'<span class="cam">📷</span>'}
        </div>
        <div class="ps-hm">
          <div class="ps-eye">⚙️ إعداداتي</div>
          <h2>${esc(u.name)}</h2>
          <div class="ps-hsub"><b>${esc(u.code||u.phone||'—')}</b><span>${isParent?'ولي أمر':esc(u.grade||'—')}</span></div>
        </div>
      </div>
    </section>
    ${!isParent?`<div class="ps-card ps-a" style="--ch:${pct>=100&&hasPhoto?'#34d399':'#fbbf24'};--ch2:${pct>=100&&hasPhoto?'#10b981':'#f59e0b'}">
      <div class="ps-ch"><b>🎯 اكتمال البروفايل</b><span class="ps-pill ${pct>=100?'jade':'amber'}">${pct}%</span></div>
      <div class="ps-bar"><i style="width:${pct}%"></i></div>
      ${gaps.length?`<div class="ps-chips">${gaps.map(g=>`<span class="ps-chip">${esc(g)}</span>`).join('')}</div>
        <div class="ps-note amber">كمّل البيانات الناقصة واكسب نقاط المكافأة 🎁</div>`
        :`<div class="ps-note jade">🎉 بياناتك كاملة${hasPhoto?' وصورتك مرفوعة':' — فاضل الصورة بس'}</div>`}
    </div>`:''}
    <div class="ps-tabs">${tabs.map(([k,l])=>`<button class="ps-tab ${state.tab===k?'on':''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="psBody"></div>
  </div>`;
  const re = () => mountSettingsPage(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ state.tab=b.dataset.tab; re(); });
  el.querySelector('[data-photo]')?.addEventListener('click',()=>openPhotoManager(u,{ rewardKey:'photoUpload', onDone:re }));
  const body = el.querySelector('#psBody');
  if(state.tab==='profile') profileTab(body,u,isParent,re);
  else if(state.tab==='photo') photoTab(body,u,re);
  else if(state.tab==='look') lookTab(body,re);
  else if(state.tab==='notify') notifyTab(body,u,re);
  else if(state.tab==='security') securityTab(body,u,re);
  else familyTab(body,u,re);
}
export const mountStudentSettings = mountSettingsPage;
export const mountParentSettings = mountSettingsPage;
export const mountAccountSettings = mountSettingsPage;

function profileTab(body,u,isParent,re){
  body.innerHTML = `<div class="ps-card ps-a">
    <div class="ps-ch"><b>👤 البيانات الأساسية</b></div>
    <div class="ps-2">
      <div class="ps-f"><label>الاسم الكامل</label><input id="psName" value="${esc(u.name||'')}" placeholder="أحمد محمد علي"></div>
      <div class="ps-f"><label>الموبايل</label><input id="psPhone" value="${esc(u.phone||'')}" placeholder="01xxxxxxxxx" inputmode="numeric"></div>
    </div>
    <div class="ps-2">
      <div class="ps-f"><label>الإيميل</label><input id="psEmail" type="email" value="${esc(u.email||'')}" placeholder="اختياري"></div>
      <div class="ps-f"><label>الكود</label><input value="${esc(u.code||'—')}" readonly><small>الكود بيتولّد من الإدارة</small></div>
    </div>
    ${isParent?'':`
      <div class="ps-2">
        <div class="ps-f"><label>المرحلة</label><select id="psStage">${STAGES.map(s=>`<option ${u.stage===s?'selected':''}>${esc(s)}</option>`).join('')}</select></div>
        <div class="ps-f"><label>الصف</label><select id="psGrade">${gradesOf(u.stage||'ثانوي').map(g=>`<option ${u.grade===g?'selected':''}>${esc(g)}</option>`).join('')}</select></div>
      </div>
      <div class="ps-2">
        <div class="ps-f"><label>المدرسة</label><input id="psSchool" value="${esc(u.school||'')}" placeholder="اسم المدرسة"></div>
        <div class="ps-f"><label>ولي الأمر</label><input id="psParentName" value="${esc(u.parentName||'')}" placeholder="محمد علي"></div>
      </div>
      <div class="ps-f full"><label>موبايل ولي الأمر</label><input id="psParentPhone" value="${esc(u.parentPhone||'')}" placeholder="01xxxxxxxxx" inputmode="numeric"><small>هيدخل بيه على لوحة المتابعة</small></div>
      <div class="ps-f full"><label>العنوان</label><textarea id="psAddress" rows="2" placeholder="المنطقة / الشارع">${esc(u.address||'')}</textarea></div>`}
    <div class="ps-acts"><button class="ps-btn jade" data-save><span class="sh"></span>💾 حفظ البيانات</button></div>
    <div class="ps-note">التغييرات بتتحدث فوراً وبتتزامن مع السيرفر.</div>
  </div>`;
  const g = id => body.querySelector('#'+id)?.value ?? '';
  const ss = body.querySelector('#psStage');
  if(ss) ss.onchange = () => { body.querySelector('#psGrade').innerHTML = gradesOf(ss.value).map(x=>`<option>${esc(x)}</option>`).join(''); };
  body.querySelector('[data-save]').onclick = () => {
    const name = g('psName').trim();
    if(name.split(/\s+/).filter(Boolean).length < 2){ toast.error('اكتب الاسم كامل'); return; }
    const phone = g('psPhone').trim();
    if(phone && !validPhone(phone)){ toast.error('رقم الموبايل غير صحيح'); return; }
    const patch = { name, phone, email:g('psEmail').trim(), updatedAt:Date.now() };
    if(!isParent){
      const pp = g('psParentPhone').trim();
      if(pp && !validPhone(pp)){ toast.error('موبايل ولي الأمر غير صحيح'); return; }
      Object.assign(patch, { stage:g('psStage'), grade:g('psGrade'), school:g('psSchool').trim(),
        parentName:g('psParentName').trim(), parentPhone:pp, address:g('psAddress').trim() });
    }
    repo.set('users', u.id, { ...repo.get('users',u.id), ...patch });
    EventBus.publish('users:changed',{ id:u.id });
    confetti(80); toast.success('اتحفظت البيانات ✅');
    if(!isParent){ import('../../domain/admin-controls.js').then(m=>m.checkStudentRewards(u.id)).catch(()=>{}); }
    re();
  };
}
function photoTab(body,u,re){
  body.innerHTML = `<div class="ps-card ps-a">
    <div class="ps-ch"><b>🖼️ الصورة الشخصية</b><span class="ps-pill ${u.photoLocal||u.photoUrl?'jade':'amber'}">${u.photoLocal||u.photoUrl?'مرفوعة':'مفيش'}</span></div>
    <div class="ps-note">الصورة بتتضغط على جهازك لـ<b>320×320</b> (~25KB) وبتترفع على السحابة فتظهر عند الأدمن والأسست كمان. أول رفع بيدي نقاط هدية 🎁</div>
    <div class="ps-acts"><button class="ps-btn amber" data-open><span class="sh"></span>📷 ارفع أو غيّر الصورة</button></div>
  </div>`;
  body.querySelector('[data-open]').onclick = () => openPhotoManager(u,{ rewardKey:'photoUpload', onDone:re });
}
function lookTab(body,re){
  const cur = readTheme();
  body.innerHTML = `<div class="ps-card ps-a">
    <div class="ps-ch"><b>🎨 المظهر</b></div>
    <div class="ps-themes">
      ${[['dark','🌙','داكن'],['light','☀️','فاتح'],['auto','🖥️','تلقائي']].map(([k,i,l])=>
        `<button class="ps-th ${cur===k?'on':''}" data-th="${k}"><i>${i}</i><b>${l}</b></button>`).join('')}
    </div>
    <div class="ps-note">«تلقائي» بيتبع إعداد نظام جهازك — لو الجهاز داكن المنصة تبقى داكنة.</div>
  </div>`;
  body.querySelectorAll('[data-th]').forEach(b=>b.onclick=()=>{
    applyThemeLocal(b.dataset.th);
    toast.success('اتغيّر المظهر ✅');
    re();
  });
}
function notifyTab(body,u,re){
  let s = {};
  try { s = notify.getSettings(u.id) || {}; } catch { s = {}; }
  const rows = [
    ['sound','🔔','صوت الإشعارات','نغمة قصيرة مع كل إشعار جديد'],
    ['desktop','🖥️','إشعارات المتصفح','تظهر حتى لو التاب مش مفتوح'],
    ['attendance','📸','إشعارات الحضور','لما تتسجّل حاضر أو غايب'],
    ['payment','💰','إشعارات المدفوعات','تسجيل دفعة أو مطالبة'],
    ['points','✨','إشعارات النقاط','مكافأة أو خصم نقاط'],
    ['exam','📝','إشعارات الامتحانات','درجة اتصححت أو امتحان جديد']
  ];
  body.innerHTML = `<div class="ps-card ps-a">
    <div class="ps-ch"><b>🔔 الإشعارات</b></div>
    ${rows.map(([k,i,l,h])=>`<label class="ps-sw ${s[k]!==false?'on':''}">
      <span class="si">${i}</span><span class="sx"><b>${l}</b><small>${h}</small></span>
      <span class="ps-tog"><input type="checkbox" data-nt="${k}" ${s[k]!==false?'checked':''}><i></i></span></label>`).join('')}
    <div class="ps-acts"><button class="ps-btn jade" data-save><span class="sh"></span>💾 حفظ</button>
      <button class="ps-btn gh" data-test>🔔 جرّب إشعار</button></div>
  </div>`;
  body.querySelectorAll('[data-nt]').forEach(x=>x.onchange=()=>x.closest('.ps-sw').classList.toggle('on',x.checked));
  body.querySelector('[data-save]').onclick = () => {
    const next = { ...s };
    body.querySelectorAll('[data-nt]').forEach(x=>next[x.dataset.nt]=x.checked);
    try { notify.saveSettings(u.id, next); } catch { repo.set('notifySettings', u.id, { id:u.id, ...next }); }
    EventBus.publish('notify:changed',{});
    toast.success('اتحفظت الإعدادات ✅'); re();
  };
  body.querySelector('[data-test]').onclick = () => {
    const id='nt_'+Date.now().toString(36);
    repo.set('notifications',id,{ id, targetUserId:u.id, title:'🔔 إشعار تجريبي',
      message:'لو شفت ده يبقى الإشعارات شغالة تمام ✅', type:'success', priority:'high',
      meta:{event:'test',section:'home'}, read:false, reads:{}, at:Date.now() });
    EventBus.publish('notify:new', repo.get('notifications',id));
    confetti(50);
  };
}
function securityTab(body,u,re){
  body.innerHTML = `<div class="ps-grid">
    <div class="ps-card ps-a" style="--ch:#f59e0b;--ch2:#fbbf24">
      <div class="ps-ch"><b>🔑 الباسورد</b></div>
      <div style="text-align:center;margin:6px 0"><div style="font-size:11px;color:var(--mute);margin-bottom:8px">الباسورد الحالي</div>
        <span class="ps-pw">${esc(u.password||'مفيش')}</span></div>
      <div class="ps-acts"><button class="ps-btn gh sm" data-copy>📋 نسخ</button></div>
      <div class="ps-2">
        <div class="ps-f"><label>باسورد جديد</label><input id="psPw" type="text" placeholder="4 أحرف على الأقل"></div>
        <div class="ps-f"><label>تأكيد</label><input id="psPw2" type="text"></div>
      </div>
      <div class="ps-acts"><button class="ps-btn amber" data-save><span class="sh"></span>💾 غيّر الباسورد</button></div>
      <div class="ps-note">لو ناسي الباسورد الحالي كلّم تيم الأستاذ.</div>
    </div>
    <div class="ps-card ps-a" style="--ch:#22d3ee;--ch2:#0891b2">
      <div class="ps-ch"><b>📱 الأجهزة والجلسة</b></div>
      <div class="ps-line"><span>أجهزة مربوطة</span><b>${(u.devices||[]).length}</b></div>
      <div class="ps-line"><span>آخر تحديث للحساب</span><b>${u.updatedAt?new Date(u.updatedAt).toLocaleDateString('ar-EG'):'—'}</b></div>
      <div class="ps-acts">
        <button class="ps-btn gh" data-unlink><span class="sh"></span>📱 فك الأجهزة</button>
        <button class="ps-btn rose" data-logout><span class="sh"></span>🚪 تسجيل خروج</button>
      </div>
      <div class="ps-note">فك الأجهزة بيسجّل خروج من كل جهاز تاني مربوط بالحساب.</div>
    </div>
  </div>`;
  body.querySelector('[data-copy]').onclick = async () => { try{ await navigator.clipboard.writeText(u.password||''); toast.success('اتنسخ 📋'); }catch{ toast.error('النسخ مش متاح'); } };
  body.querySelector('[data-save]').onclick = () => {
    const a=body.querySelector('#psPw').value.trim(), b=body.querySelector('#psPw2').value.trim();
    if(!a){ toast.error('اكتب الباسورد الجديد'); return; }
    if(a.length<4){ toast.error('4 أحرف على الأقل'); return; }
    if(a!==b){ toast.error('التأكيد مش مطابق'); return; }
    repo.set('users',u.id,{ ...repo.get('users',u.id), password:a, updatedAt:Date.now() });
    EventBus.publish('users:changed',{id:u.id});
    confetti(70); toast.success('اتغيّر الباسورد ✅'); re();
  };
  body.querySelector('[data-unlink]').onclick = () => openModal({ title:'📱 فك الأجهزة',
    bodyHtml: modalNote('هيتشال ربط كل جهاز تاني. الأجهزة دي هتحتاج تسجيل دخول من جديد.'),
    submitLabel:'فك', onSubmit:(d,close)=>{ repo.set('users',u.id,{...repo.get('users',u.id),devices:[],updatedAt:Date.now()});
      EventBus.publish('users:changed',{id:u.id}); close(true); toast.success('اتفكت الأجهزة ✅'); re(); }});
  body.querySelector('[data-logout]').onclick = () => openModal({ title:'🚪 تسجيل الخروج',
    bodyHtml: modalNote('هتقفل جلستك وترجع لصفحة الدخول.'), submitLabel:'خروج 👋',
    onSubmit:(d,close)=>{ close(true); try{ auth.endViewAs(); }catch{} auth.logout(); auth.goLogin(); }});
}
function familyTab(body,u,re){
  const ph = digits(u.parentPhone).slice(-10);
  const parentAcc = ph.length>=10 ? repo.query('users',x=>x.role==='parent'&&digits(x.phone).slice(-10)===ph)[0] : null;
  const siblings = ph.length>=10 ? repo.query('users',x=>x.role==='student'&&x.id!==u.id&&digits(x.parentPhone).slice(-10)===ph) : [];
  body.innerHTML = `<div class="ps-grid">
    <div class="ps-card ps-a" style="--ch:#ec4899;--ch2:#f9a8d4">
      <div class="ps-ch"><b>👨‍👩‍👦 بيانات ولي الأمر</b></div>
      <div class="ps-line"><span>الاسم</span><b class="ar">${esc(u.parentName||'—')}</b></div>
      <div class="ps-line"><span>الموبايل</span><b>${esc(u.parentPhone||'—')}</b></div>
      <div class="ps-line"><span>كود المتابعة</span><b>${esc(u.parentAccess||'مفيش')}</b></div>
      <div class="ps-line"><span>حساب مربوط</span><span class="ps-pill ${parentAcc?'jade':'amber'}">${parentAcc?esc(parentAcc.name):'مفيش حساب'}</span></div>
      ${!parentAcc?'<div class="ps-note amber">مفيش حساب ولي أمر — أول ما يدخل بموبايله وكود المتابعة هيتعمل حساب تلقائياً.</div>':''}
      <div class="ps-acts">
        <button class="ps-btn" data-gen><span class="sh"></span>🔑 ولّد كود متابعة</button>
        <a class="ps-btn gh" href="${pageUrl('parent.html')}?child=${encodeURIComponent(u.id)}" target="_blank" rel="noopener"><span class="sh"></span>↗ افتح لوحة المتابعة</a>
      </div>
      <div class="ps-note">ولي الأمر بيدخل بموبايله + كود المتابعة من صفحة الدخول — بيشوف التزامك ودرجاتك ومدفوعاتك.</div>
    </div>
    <div class="ps-card ps-a">
      <div class="ps-ch"><b>👨‍👩‍👧 الإخوة</b><span class="ps-pill">${siblings.length}</span></div>
      ${siblings.length?siblings.map(x=>`<div class="ps-line"><span>${esc(x.name)}</span><b>${esc(x.code||'')}</b></div>`).join(''):'<div class="ps-empty">مفيش إخوة مسجلين بنفس رقم ولي الأمر</div>'}
    </div>
  </div>`;
  body.querySelector('[data-gen]').onclick = () => {
    const code = String(Math.floor(1000+Math.random()*9000));
    repo.set('users',u.id,{ ...repo.get('users',u.id), parentAccess:code, updatedAt:Date.now() });
    EventBus.publish('users:changed',{id:u.id});
    confetti(70); toast.success('كود المتابعة: '+code); re();
  };
}
export default mountSettingsPage;