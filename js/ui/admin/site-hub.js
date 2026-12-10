// Site editor — admin controls the landing, about, and teachers pages from one screen.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { site, saveSite, resetSite, DEFAULTS, liveStats } from '../../domain/site-content.js';
import { saveImage, loadImage } from '../../core/images.js';

const state={ tab:'brand' };
const CSS=`
.st{--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);--txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.st *{box-sizing:border-box}
.st ::-webkit-scrollbar{width:10px}
.st ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.st ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
@keyframes stIn{from{opacity:0;transform:translateY(13px)}to{opacity:1;transform:none}}
.st-a{animation:stIn .4s cubic-bezier(.2,.85,.3,1) both}
.st-tabs{display:flex;gap:7px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.st-tabs::-webkit-scrollbar{display:none}
.st-tab{flex:none;padding:10px 17px;border-radius:99px;border:1px solid var(--line2);background:rgba(9,13,36,.7);color:var(--txt2);font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.16s}
.st-tab:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.st-tab.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent}
.st-card{background:linear-gradient(150deg,rgba(14,19,50,.88),rgba(9,13,36,.74));border:1px solid var(--line);border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:13px;position:relative;overflow:hidden}
.st-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--ch,var(--iris)),var(--ch2,var(--iris2)))}
.st-ch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.st-ch b{flex:1;min-width:140px;font-size:15px;font-weight:900}
.st-2{display:grid;grid-template-columns:1fr 1fr;gap:11px}
.st-3{display:grid;grid-template-columns:repeat(3,1fr);gap:11px}
.st-f{display:flex;flex-direction:column;gap:5px}
.st-f.full{grid-column:1/-1}
.st-f label{font-size:11px;font-weight:800;color:var(--txt2)}
.st-f input,.st-f select,.st-f textarea{width:100%;padding:11px 13px;border-radius:11px;border:1px solid var(--line2);background:rgba(4,6,26,.7);color:var(--txt);font-family:inherit;font-size:13.5px;font-weight:600;transition:.18s}
.st-f input:focus,.st-f select:focus,.st-f textarea:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.st-f textarea{resize:vertical;min-height:64px;line-height:1.75}
.st-f small{font-size:9.5px;color:var(--dim);line-height:1.55}
.st-item{border:1px solid var(--line2);border-radius:14px;padding:13px;background:rgba(4,6,26,.45);display:flex;flex-direction:column;gap:10px;position:relative}
.st-ih{display:flex;align-items:center;gap:8px}
.st-ih b{flex:1;font-size:12.5px;font-weight:800;color:var(--iris2)}
.st-x{width:28px;height:28px;border-radius:8px;border:1px solid rgba(248,113,113,.35);background:rgba(239,68,68,.14);color:var(--rose2);cursor:pointer;font-size:12px;flex:none;transition:.16s}
.st-x:hover{background:rgba(239,68,68,.28);transform:rotate(90deg)}
.st-mv{width:26px;height:26px;border-radius:7px;border:1px solid var(--line2);background:rgba(9,13,36,.6);color:var(--mute);cursor:pointer;font-size:10px;flex:none}
.st-mv:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.st-add{width:100%;padding:11px;border-radius:11px;border:1px dashed rgba(167,139,250,.4);background:rgba(124,109,242,.08);color:var(--iris2);font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;transition:.18s}
.st-add:hover{background:rgba(124,109,242,.16);border-color:rgba(167,139,250,.65)}
.st-chk{display:flex;align-items:center;gap:9px;font-size:12px;font-weight:700;cursor:pointer;padding:10px 12px;border:1px solid var(--line2);border-radius:11px;background:rgba(4,6,26,.5)}
.st-chk input{width:18px;height:18px;accent-color:var(--jade);flex:none;cursor:pointer}
.st-acts{display:flex;gap:9px;flex-wrap:wrap}
.st-btn{position:relative;overflow:hidden;flex:1 1 auto;min-width:140px;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:13px 18px;border-radius:13px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;text-decoration:none!important;transition:transform .2s,box-shadow .2s;box-shadow:0 9px 24px rgba(92,79,214,.34)}
.st-btn:hover{transform:translateY(-3px);box-shadow:0 17px 38px rgba(92,79,214,.5)}
.st-btn.jade{background:linear-gradient(135deg,var(--jade2),#059669)}
.st-btn.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.st-btn.gh{background:rgba(9,13,36,.72);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.st-btn.sm{padding:9px 13px;font-size:11.5px;min-width:0;flex:0 0 auto;border-radius:11px}
.st-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.st-note b{color:var(--iris2)}
.st-note.jade{background:rgba(16,185,129,.09);border-color:rgba(52,211,153,.3)}
.st-logo{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.st-logo img{width:72px;height:72px;border-radius:17px;object-fit:contain;background:#fff;padding:6px;flex:none;border:1px solid rgba(124,109,242,.35)}
.st-pill{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2)}
.st-pick{max-height:280px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding-inline-end:4px}
.st-pr{display:flex;align-items:center;gap:9px;padding:9px 11px;border:1px solid var(--line2);border-radius:11px;background:rgba(4,6,26,.5);cursor:pointer;font-size:12px}
.st-pr input{width:17px;height:17px;accent-color:var(--iris);flex:none}
@media (max-width:640px){.st-2,.st-3{grid-template-columns:1fr}.st-btn{flex:1 1 100%}.st-btn.sm{flex:0 0 auto}}
`;
function css(){ if(document.getElementById('stCss')) return; const s=document.createElement('style'); s.id='stCss'; s.textContent=CSS; document.head.appendChild(s); }
const F=(label,key,val,type='text',hint='')=>`<div class="st-f"><label>${esc(label)}</label>
  ${type==='textarea'?`<textarea data-k="${key}" rows="3">${esc(val||'')}</textarea>`:`<input data-k="${key}" type="${type}" value="${esc(val||'')}">`}
  ${hint?`<small>${esc(hint)}</small>`:''}</div>`;
const collect=R=>{ const o={}; R.querySelectorAll('[data-k]').forEach(el=>{ o[el.dataset.k]=el.type==='checkbox'?el.checked:el.value; }); return o; };
const setDeep=(obj,path,val)=>{ const p=path.split('.'); let c=obj; for(let i=0;i<p.length-1;i++){ c[p[i]]=c[p[i]]||{}; c=c[p[i]]; } c[p.at(-1)]=val; };

export async function mountSiteHub(el,opts={}){
  css();
  const S=site();
  const tabs=[['brand','🏷️ الهوية'],['home','🏠 الرئيسية'],['about','ℹ️ من نحن'],['teachers','🧑‍🏫 الأساتذة']];
  el.innerHTML=`<div class="st">
    <div class="pg-head"><div><h2>🌐 صفحات الموقع</h2><p class="pg-sub">تحكّم كامل في الرئيسية ومن نحن والأساتذة — التغيير يظهر للزوار فوراً</p></div>
      <div class="hub-row-actions">
        <a class="st-btn gh sm" href="../index.html" target="_blank" rel="noopener">🏠 معاينة</a>
        <a class="st-btn gh sm" href="about.html" target="_blank" rel="noopener">ℹ️ من نحن</a>
        <a class="st-btn gh sm" href="teachers.html" target="_blank" rel="noopener">🧑‍🏫 الأساتذة</a></div></div>
    <div class="st-tabs">${tabs.map(([k,l])=>`<button class="st-tab ${state.tab===k?'on':''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="stBody"></div></div>`;
  const re=()=>mountSiteHub(el,opts);
  el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ state.tab=b.dataset.tab; re(); });
  const body=el.querySelector('#stBody');
  if(state.tab==='brand') brandTab(body,S,re);
  else if(state.tab==='home') homeTab(body,S,re);
  else if(state.tab==='about') aboutTab(body,S,re);
  else teachersTab(body,S,re);
}
export const mountSiteSettings = mountSiteHub;

function save(patch,re,msg){
  try{ saveSite(patch); confetti(80); toast.success(msg||'اتحفظ ✅ — ظهر للزوار'); re(); }
  catch(e){ toast.error(e.message); }
}
function brandTab(body,S,re){
  const b=S.brand;
  body.innerHTML=`<div class="st">
    <div class="st-card st-a"><div class="st-ch"><b>🏷️ هوية المنصة</b></div>
      <div class="st-logo"><img id="stLogo" src="${esc(b.logoUrl||'../icon.svg')}" alt="">
        <div style="flex:1;min-width:170px;display:flex;gap:8px;flex-wrap:wrap">
          <input type="file" id="stFile" accept="image/*" hidden>
          <button class="st-btn sm" data-pick>📷 ارفع شعار</button>
          <button class="st-btn rose sm" data-rm>🗑️ شيل</button></div></div>
      <div class="st-2">${F('اسم المنصة','brand.name',b.name)}${F('الشركة / المجموعة','brand.company',b.company)}</div>
      <div class="st-2">${F('الشعار النصي','brand.tagline',b.tagline)}${F('رقم الدعم','brand.phone',b.phone,'tel')}</div>
      <div class="st-2">${F('البريد','brand.email',b.email,'email')}${F('واتساب (لو مختلف)','brand.wa',b.wa,'tel')}</div>
      <div class="st-f full">${F('العنوان','brand.address',b.address)}</div>
      <div class="st-3">${F('فيسبوك','brand.fb',b.fb,'url')}${F('إنستجرام','brand.ig',b.ig,'url')}${F('يوتيوب','brand.yt',b.yt,'url')}</div>
      <div class="st-f full">${F('نص الفوتر','footer.note',S.footer.note)}</div>
      <div class="st-acts"><button class="st-btn jade" data-save>💾 حفظ الهوية</button>
        <button class="st-btn rose" data-reset>↩️ استرجاع الافتراضي</button></div>
      <div class="st-note jade">الهوية بتتطبق على كل الصفحات والتقارير والكارنيهات فوراً.</div>
    </div></div>`;
  const file=body.querySelector('#stFile');
  body.querySelector('[data-pick]').onclick=()=>file.click();
  file.onchange=async()=>{ const f=file.files?.[0]; if(!f) return;
    try{ const s=await saveImage('logo','platform',f,{max:256,quality:.9});
      body.querySelector('#stLogo').src=s.dataUrl; save({brand:{logoUrl:''}},re,'الشعار اتحفظ ✅'); }catch(e){ toast.error(e.message); } };
  body.querySelector('[data-rm]').onclick=async()=>{ try{ const m=await import('../../core/images.js'); await m.removeImage('logo','platform'); save({brand:{logoUrl:''}},re,'اتشال الشعار'); }catch(e){ toast.error(e.message); } };
  body.querySelector('[data-save]').onclick=()=>{ const d=collect(body); const patch={}; for(const [k,v] of Object.entries(d)) setDeep(patch,k,v); save(patch,re); };
  body.querySelector('[data-reset]').onclick=()=>openModal({ title:'↩️ استرجاع الافتراضي', bodyHtml:modalNote('كل نصوص الموقع هترجع للأصل. البيانات مش بتتأثر.'), submitLabel:'استرجع',
    onSubmit:(x,close)=>{ resetSite(); close(true); toast.success('اترجع الافتراضي'); re(); }});
  loadImage('logo','platform').then(s=>{ if(s) body.querySelector('#stLogo').src=s; }).catch(()=>{});
}
function homeTab(body,S,re){
  const H=S.home;
  const listHTML=(arr,key,fields)=>arr.map((it,i)=>`<div class="st-item" data-i="${i}" data-arr="${key}">
    <div class="st-ih"><b>${i+1}</b>
      <button class="st-mv" data-mv="${key}:${i}:-1">▲</button><button class="st-mv" data-mv="${key}:${i}:1">▼</button>
      <button class="st-x" data-rm="${key}:${i}">✕</button></div>
    ${fields.map(([f,l,t])=>`<div class="st-f"><label>${esc(l)}</label>${t==='textarea'?`<textarea data-arr-k="${key}:${i}:${f}" rows="2">${esc(it[f]||'')}</textarea>`:`<input data-arr-k="${key}:${i}:${f}" value="${esc(Array.isArray(it[f])?it[f].join(' · '):(it[f]||''))}">`}</div>`).join('')}
  </div>`).join('');
  body.innerHTML=`<div class="st">
    <div class="st-card st-a"><div class="st-ch"><b>🎯 الواجهة الرئيسية</b></div>
      <div class="st-2">${F('الشريط الصغير','home.eyebrow',H.eyebrow)}${F('العنوان','home.title',H.title)}</div>
      <div class="st-f full">${F('الجزء الملوّن','home.highlight',H.highlight)}</div>
      <div class="st-f full">${F('الوصف','home.sub',H.sub,'textarea')}</div>
      <div class="st-3">
        <label class="st-chk"><input type="checkbox" data-k="home.showStats" ${H.showStats?'checked':''}> أرقام حية</label>
        <label class="st-chk"><input type="checkbox" data-k="home.showTeachers" ${H.showTeachers?'checked':''}> قسم الأساتذة</label>
        <label class="st-chk"><input type="checkbox" data-k="home.showCenters" ${H.showCenters?'checked':''}> السناتر</label></div>
      <div class="st-acts"><button class="st-btn jade" data-save-head>💾 حفظ الواجهة</button></div></div>
    <div class="st-card st-a"><div class="st-ch"><b>✨ المميزات</b><span class="st-pill">${H.features.length}</span></div>
      <div id="stFeats">${listHTML(H.features,'features',[['icon','الأيقونة'],['title','العنوان'],['text','الوصف','textarea'],['tags','الوسوم (افصل بـ ·)']])}</div>
      <button class="st-add" data-add="features">➕ ميزة</button>
      <div class="st-acts"><button class="st-btn jade" data-save-arr="features">💾 حفظ المميزات</button></div></div>
    <div class="st-card st-a"><div class="st-ch"><b>🚀 خطوات البداية</b><span class="st-pill">${H.steps.length}</span></div>
      <div id="stSteps">${listHTML(H.steps,'steps',[['title','العنوان'],['text','الوصف','textarea']])}</div>
      <button class="st-add" data-add="steps">➕ خطوة</button>
      <div class="st-acts"><button class="st-btn jade" data-save-arr="steps">💾 حفظ الخطوات</button></div></div>
  </div>`;
  const readArr=key=>{
    const out=[];
    body.querySelectorAll(`[data-arr="${key}"]`).forEach(row=>{
      const i=+row.dataset.i, o={};
      row.querySelectorAll('[data-arr-k]').forEach(el=>{ const f=el.dataset.arrK.split(':')[2];
        o[f]= f==='tags' ? el.value.split('·').map(s=>s.trim()).filter(Boolean) : el.value; });
      out[i]=o;
    });
    return out.filter(Boolean);
  };
  body.querySelector('[data-save-head]').onclick=()=>{ const d=collect(body); const patch={}; for(const [k,v] of Object.entries(d)) setDeep(patch,k,v); save(patch,re); };
  body.querySelectorAll('[data-save-arr]').forEach(b=>b.onclick=()=>save({ home:{ [b.dataset.saveArr]:readArr(b.dataset.saveArr) } },re));
  body.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{
    const k=b.dataset.add, arr=[...H[k]];
    arr.push(k==='features'?{icon:'✨',title:'ميزة جديدة',text:'وصف الميزة',tags:[]}:{title:'خطوة جديدة',text:'وصف الخطوة'});
    save({home:{[k]:arr}},re,'اتضافت ✅');
  });
  body.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{ const [k,i]=b.dataset.rm.split(':'); const arr=H[k].filter((_,x)=>x!==+i); save({home:{[k]:arr}},re,'اتشالت'); });
  body.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>{ const [k,i,d]=b.dataset.mv.split(':'); const arr=[...H[k]]; const j=+i+ +d;
    if(j<0||j>=arr.length) return; [arr[+i],arr[j]]=[arr[j],arr[+i]]; save({home:{[k]:arr}},re); });
}
function aboutTab(body,S,re){
  const A=S.about;
  const simple=(arr,key,fields,label)=>`<div class="st-card st-a"><div class="st-ch"><b>${label}</b><span class="st-pill">${arr.length}</span></div>
    ${arr.map((it,i)=>`<div class="st-item" data-i="${i}" data-arr="${key}">
      <div class="st-ih"><b>${i+1}</b><button class="st-mv" data-mv="${key}:${i}:-1">▲</button><button class="st-mv" data-mv="${key}:${i}:1">▼</button><button class="st-x" data-rm="${key}:${i}">✕</button></div>
      ${fields.map(([f,l,t])=>`<div class="st-f"><label>${esc(l)}</label>${t==='textarea'?`<textarea data-arr-k="${key}:${i}:${f}" rows="2">${esc(it[f]||'')}</textarea>`:`<input data-arr-k="${key}:${i}:${f}" value="${esc(it[f]||'')}">`}</div>`).join('')}
    </div>`).join('')}
    <button class="st-add" data-add="${key}">➕ عنصر</button>
    <div class="st-acts"><button class="st-btn jade" data-save-arr="${key}">💾 حفظ</button></div></div>`;
  body.innerHTML=`<div class="st">
    <div class="st-card st-a"><div class="st-ch"><b>ℹ️ النصوص الأساسية</b></div>
      <div class="st-2">${F('العنوان','about.title',A.title)}${F('المقدمة','about.lead',A.lead)}</div>
      <div class="st-f full">${F('القصة','about.story',A.story,'textarea')}</div>
      <div class="st-2">${F('الرسالة','about.mission',A.mission,'textarea')}${F('الرؤية','about.vision',A.vision,'textarea')}</div>
      <div class="st-acts"><button class="st-btn jade" data-save-head>💾 حفظ النصوص</button></div></div>
    ${simple(A.values,'values',[['icon','الأيقونة'],['title','العنوان'],['text','الوصف','textarea']],'💎 القيم')}
    ${simple(A.timeline,'timeline',[['year','المرحلة'],['title','العنوان'],['text','الوصف','textarea']],'📅 الرحلة')}
    ${simple(A.faq,'faq',[['q','السؤال'],['a','الإجابة','textarea']],'❓ الأسئلة')}
    ${simple(A.stats,'stats',[['n','الرقم'],['l','الوصف']],'📊 أرقام ثابتة')}
  </div>`;
  const readArr=key=>{ const out=[];
    body.querySelectorAll(`[data-arr="${key}"]`).forEach(row=>{ const i=+row.dataset.i,o={};
      row.querySelectorAll('[data-arr-k]').forEach(el=>{ o[el.dataset.arrK.split(':')[2]]=el.value; }); out[i]=o; });
    return out.filter(Boolean); };
  body.querySelector('[data-save-head]').onclick=()=>{ const d=collect(body); const patch={}; for(const [k,v] of Object.entries(d)) setDeep(patch,k,v); save(patch,re); };
  body.querySelectorAll('[data-save-arr]').forEach(b=>b.onclick=()=>save({about:{[b.dataset.saveArr]:readArr(b.dataset.saveArr)}},re));
  const blanks={ values:{icon:'✨',title:'قيمة',text:'وصف'}, timeline:{year:'مرحلة',title:'عنوان',text:'وصف'}, faq:{q:'سؤال؟',a:'إجابة'}, stats:{n:'0',l:'وصف'} };
  body.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{ const k=b.dataset.add; save({about:{[k]:[...A[k],{...blanks[k]}]}},re,'اتضافت ✅'); });
  body.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{ const [k,i]=b.dataset.rm.split(':'); save({about:{[k]:A[k].filter((_,x)=>x!==+i)}},re); });
  body.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>{ const [k,i,d]=b.dataset.mv.split(':'); const arr=[...A[k]]; const j=+i+ +d;
    if(j<0||j>=arr.length) return; [arr[+i],arr[j]]=[arr[j],arr[+i]]; save({about:{[k]:arr}},re); });
}
function teachersTab(body,S,re){
  const T=S.teachers;
  const teachers=repo.query('users',u=>u.role==='teacher'&&u.active!==false);
  const extraMap=new Map((T.extra||[]).map(e=>[e.userId,e]));
  body.innerHTML=`<div class="st">
    <div class="st-card st-a"><div class="st-ch"><b>🧑‍🏫 إعداد صفحة الأساتذة</b></div>
      <div class="st-2">${F('العنوان','teachers.title',T.title)}${F('المقدمة','teachers.lead',T.lead)}</div>
      <div class="st-3">
        <label class="st-chk"><input type="checkbox" data-k="teachers.showCenters" ${T.showCenters?'checked':''}> عرض السناتر</label>
        <label class="st-chk"><input type="checkbox" data-k="teachers.showGroups" ${T.showGroups?'checked':''}> عدد المجموعات</label>
        <label class="st-chk"><input type="checkbox" data-k="teachers.showPhone" ${T.showPhone?'checked':''}> زر واتساب</label></div>
      <div class="st-acts"><button class="st-btn jade" data-save-head>💾 حفظ الإعداد</button></div></div>
    <div class="st-card st-a"><div class="st-ch"><b>⭐ الأساتذة المميزون</b><span class="st-pill">${(T.featured||[]).length}</span></div>
      <div class="st-note">المميزين بيظهروا أول القائمة.</div>
      <div class="st-pick">${teachers.map(t=>`<label class="st-pr"><input type="checkbox" data-feat="${esc(t.id)}" ${(T.featured||[]).includes(t.id)?'checked':''}>
        <span style="flex:1">${esc(t.name)}</span><small style="color:var(--mute)">${esc(t.subject||'')}</small></label>`).join('')||'<div class="st-note">مفيش أساتذة</div>'}</div>
      <div class="st-acts"><button class="st-btn jade" data-save-feat>💾 حفظ التمييز</button></div></div>
    <div class="st-card st-a"><div class="st-ch"><b>📝 نبذة ومادة لكل أستاذ</b></div>
      ${teachers.map(t=>{ const e=extraMap.get(t.id)||{};
        return `<div class="st-item"><div class="st-ih"><b>${esc(t.name)}</b></div>
          <div class="st-2"><div class="st-f"><label>المادة</label><input data-ex="${esc(t.id)}:subject" value="${esc(e.subject||t.subject||'')}"></div>
            <div class="st-f"><label>سنوات الخبرة</label><input data-ex="${esc(t.id)}:years" value="${esc(e.years||'')}"></div></div>
          <div class="st-f"><label>نبذة</label><textarea data-ex="${esc(t.id)}:bio" rows="2">${esc(e.bio||t.bio||'')}</textarea></div></div>`; }).join('')}
      <div class="st-acts"><button class="st-btn jade" data-save-extra>💾 حفظ النبذات</button></div></div>
  </div>`;
  body.querySelector('[data-save-head]').onclick=()=>{ const d=collect(body); const patch={}; for(const [k,v] of Object.entries(d)) setDeep(patch,k,v); save(patch,re); };
  body.querySelector('[data-save-feat]').onclick=()=>save({teachers:{featured:[...body.querySelectorAll('[data-feat]:checked')].map(x=>x.dataset.feat)}},re);
  body.querySelector('[data-save-extra]').onclick=()=>{
    const map=new Map();
    body.querySelectorAll('[data-ex]').forEach(el=>{ const [id,f]=el.dataset.ex.split(':');
      if(!map.has(id)) map.set(id,{userId:id}); map.get(id)[f]=el.value; });
    save({teachers:{extra:[...map.values()]}},re);
  };
}
export default mountSiteHub;