// Student registry — errors surfaced per row (grade mismatch / no group / no code / no grade),
// admin can edit the grade inline, remove from any group, and delete the student.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, textField, selectField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, paintAvatars } from '../components/people.js';
import { STAGES, gradesOf } from '../components/filters.js';
import { studentGroups, gradeMismatch, removeStudentFromGroup, addStudentToGroup, reconcileStudent, mismatchedStudents, studentsWithoutGrade } from '../../domain/enrollment-guard.js';
import * as sys from '../../domain/system-health.js';

const FK='eduflow_sh_filters';
const DEF={ q:'', grade:'', stage:'', center:'', status:'all', sort:'name' };
const load=()=>{ try{ return { ...DEF, ...JSON.parse(localStorage.getItem(FK)||'{}'), q:'' }; }catch{ return { ...DEF }; } };
const state={ f:load(), picked:[], limit:150 };
const persist=()=>{ try{ const {grade,stage,center,status,sort}=state.f; localStorage.setItem(FK,JSON.stringify({grade,stage,center,status,sort})); }catch{} };
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const fmt=n=>Number(n||0).toLocaleString('en-US');
const digits=s=>String(s??'').replace(/\D/g,'');
const norm=s=>String(s??'').toLowerCase().replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();

const CSS=`
.sh{--ink:#04051a;--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);--txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 display:flex;flex-direction:column;gap:14px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.sh *{box-sizing:border-box}
.sh ::-webkit-scrollbar{width:10px;height:10px}
.sh ::-webkit-scrollbar-track{background:rgba(124,109,242,.08);border-radius:99px;margin:4px}
.sh ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
@keyframes shIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.sh-a{animation:shIn .4s cubic-bezier(.2,.85,.3,1) both}
.sh-err{display:flex;align-items:center;gap:12px;padding:13px 15px;border-radius:15px;flex-wrap:wrap;
 background:linear-gradient(120deg,rgba(239,68,68,.14),rgba(245,158,11,.07));border:1px solid rgba(248,113,113,.42)}
.sh-err .ic{font-size:22px;flex:none}
.sh-err .tx{flex:1;min-width:180px}
.sh-err .tx b{display:block;font-size:13px;font-weight:900}
.sh-err .tx small{display:block;font-size:11px;color:var(--txt2);margin-top:3px;line-height:1.65}
.sh-err .acts{display:flex;gap:7px;flex-wrap:wrap}
.sh-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(114px,1fr));gap:10px}
.sh-k{background:linear-gradient(150deg,rgba(14,19,50,.88),rgba(9,13,36,.74));border:1px solid var(--line);border-radius:14px;padding:14px 10px;text-align:center;position:relative;overflow:hidden}
.sh-k::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--kh,var(--iris)),var(--kh2,var(--iris2)))}
.sh-k i{font-style:normal;font-size:18px;display:block}
.sh-k b{display:block;font-family:'Poppins',monospace;font-size:22px;font-weight:800;color:var(--kh2,var(--iris2));margin-top:4px;line-height:1.1}
.sh-k span{display:block;font-size:9.5px;color:var(--mute);font-weight:700;margin-top:3px}
.sh-bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:linear-gradient(135deg,rgba(14,19,50,.85),rgba(9,13,36,.7));border:1px solid var(--line);border-radius:15px;padding:12px 14px}
.sh-bar input,.sh-bar select{padding:10px 12px;border-radius:11px;border:1px solid var(--line2);background:rgba(4,6,26,.65);color:var(--txt);font-family:inherit;font-size:12.5px;font-weight:700}
.sh-bar input{flex:2;min-width:180px}
.sh-bar select{flex:1;min-width:126px;max-width:180px}
.sh-bar input:focus,.sh-bar select:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.sh-chips{display:flex;gap:6px;flex-wrap:wrap}
.sh-chip{padding:7px 13px;border-radius:99px;border:1px solid var(--line2);background:rgba(4,6,26,.55);color:var(--txt2);font-family:inherit;font-size:11px;font-weight:800;cursor:pointer;transition:.15s;white-space:nowrap}
.sh-chip:hover{border-color:var(--iris);color:var(--iris2)}
.sh-chip.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent}
.sh-chip .n{font-family:'Poppins',monospace;opacity:.85;margin-inline-start:4px}
.sh-bulk{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:linear-gradient(120deg,rgba(124,109,242,.14),rgba(34,211,238,.06));border:1px solid rgba(124,109,242,.38);border-radius:14px;padding:11px 14px}
.sh-all{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:800;cursor:pointer}
.sh-all input,.sh-pick{width:18px;height:18px;accent-color:var(--iris);cursor:pointer;flex:none}
.sh-tbl{border:1px solid var(--line);border-radius:15px;overflow:auto;max-height:62vh;background:rgba(4,6,26,.5)}
.sh-tbl table{width:100%;border-collapse:collapse;font-size:12.5px;min-width:860px}
.sh-tbl th{background:linear-gradient(180deg,rgba(124,109,242,.22),rgba(124,109,242,.09));padding:11px 10px;text-align:start;font-size:10px;font-weight:800;position:sticky;top:0;z-index:2;white-space:nowrap}
.sh-tbl td{padding:10px;border-top:1px solid var(--line2);vertical-align:middle}
.sh-tbl tbody tr:hover td{background:rgba(124,109,242,.06)}
.sh-tbl tr.bad td{background:rgba(239,68,68,.05)}
.sh-tbl tr.off td{opacity:.55}
.sh-p{display:flex;align-items:center;gap:10px;min-width:0}
.sh-p b{display:block;font-size:13px;font-weight:800;line-height:1.4}
.sh-p small{display:block;font-size:10px;color:var(--mute);font-family:'Poppins',monospace;margin-top:1px}
.sh-g{display:inline-flex;align-items:center;gap:4px;font-size:9.5px;font-weight:800;padding:3px 9px;border-radius:99px;margin:1px;background:rgba(150,164,190,.13);color:var(--txt2);border:1px solid var(--line2)}
.sh-g.bad{background:rgba(239,68,68,.16);color:var(--rose2);border-color:rgba(248,113,113,.4)}
.sh-g.none{background:rgba(245,158,11,.14);color:var(--amber2);border-color:rgba(251,191,36,.35)}
.sh-pill{font-size:9.5px;font-weight:800;padding:3px 9px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap;display:inline-block}
.sh-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.sh-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.sh-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.sh-acts{display:flex;gap:5px;flex-wrap:wrap}
.sh-b{display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:8px 11px;border-radius:9px;border:none;background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:10.5px;font-weight:800;cursor:pointer;transition:.16s;text-decoration:none!important;white-space:nowrap}
.sh-b:hover{transform:translateY(-2px);box-shadow:0 8px 18px rgba(92,79,214,.36)}
.sh-b.gh{background:rgba(9,13,36,.72);border:1px solid var(--line2);color:var(--txt2)}
.sh-b.gh:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.sh-b.amber{background:linear-gradient(135deg,var(--amber2),#d97706);color:#231402}
.sh-b.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.sh-b.jade{background:linear-gradient(135deg,var(--jade2),#059669)}
.sh-b:disabled{opacity:.42;pointer-events:none}
.sh-more{display:flex;align-items:center;justify-content:center;gap:11px;padding:13px;font-size:12px;color:var(--mute);flex-wrap:wrap}
.sh-empty{text-align:center;padding:34px;color:var(--mute);font-size:13px}
.sh-empty i{font-style:normal;font-size:36px;display:block;margin-bottom:9px}
.sh-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.sh-note b{color:var(--iris2)}
.sh-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}
.sh-note.rose{background:rgba(239,68,68,.08);border-color:rgba(248,113,113,.3)}
.sh-2{display:grid;grid-template-columns:1fr 1fr;gap:11px}
.sh-f{display:flex;flex-direction:column;gap:5px}
.sh-f label{font-size:11px;font-weight:800;color:var(--txt2)}
.sh-f input,.sh-f select{width:100%;padding:11px 13px;border-radius:11px;border:1px solid var(--line2);background:rgba(4,6,26,.7);color:var(--txt);font-family:inherit;font-size:13.5px;font-weight:600}
.sh-f input:focus,.sh-f select:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.sh-grow{display:flex;align-items:center;gap:10px;padding:11px 13px;border-radius:12px;border:1px solid var(--line2);background:rgba(4,6,26,.5);flex-wrap:wrap}
.sh-grow .gt{flex:1;min-width:130px}
.sh-grow .gt b{display:block;font-size:12.5px;font-weight:800}
.sh-grow .gt small{display:block;font-size:10px;color:var(--mute);margin-top:2px}
@media (max-width:900px){.sh-tbl{max-height:none}}
@media (max-width:640px){.sh-bar input,.sh-bar select{flex:1 1 100%;max-width:100%}.sh-2{grid-template-columns:1fr}.sh-kpis{grid-template-columns:repeat(2,1fr)}
 .sh-tbl table,.sh-tbl thead,.sh-tbl tbody,.sh-tbl tr,.sh-tbl td{display:block;width:100%;min-width:0}
 .sh-tbl thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
 .sh-tbl tr{border:1px solid var(--line);border-radius:13px;padding:11px;margin-bottom:9px}
 .sh-tbl td{border:none!important;padding:5px 0!important;display:flex;justify-content:space-between;gap:10px;align-items:center}
 .sh-tbl td[data-th]::before{content:attr(data-th);font-size:10px;font-weight:800;color:var(--mute);flex:none}
 .sh-acts{width:100%;justify-content:flex-end}}
`;
function css(){ if(document.getElementById('shCss')) return; const s=document.createElement('style'); s.id='shCss'; s.textContent=CSS; document.head.appendChild(s); }

function rowsData(){
  const all=repo.list('groups');
  return repo.query('users',u=>u.role==='student').map(s=>{
    const gs=studentGroups(s.id);
    const bad=gs.filter(g=>gradeMismatch(s,g));
    const errors=[];
    if(bad.length) errors.push({ k:'grade', label:`في ${bad.length} مجموعة مش لصفه`, tone:'rose' });
    if(!gs.length) errors.push({ k:'nogroup', label:'من غير مجموعة', tone:'amber' });
    if(!s.code) errors.push({ k:'nocode', label:'من غير كود', tone:'rose' });
    if(!String(s.grade||'').trim()) errors.push({ k:'nograde', label:'من غير صف', tone:'rose' });
    if(!s.password&&!s.passwordEnc) errors.push({ k:'nopw', label:'من غير باسورد', tone:'amber' });
    if(s.active===false) errors.push({ k:'off', label:'موقوف', tone:'amber' });
    return { s, gs, bad, errors, centers:[...new Set(gs.map(g=>g.center).filter(Boolean))], active:s.active!==false };
  });
}
function apply(rows){
  const f=state.f;
  let out=rows;
  if(f.grade) out=out.filter(r=>(r.s.grade||'')===f.grade);
  if(f.stage) out=out.filter(r=>(r.s.stage||'')===f.stage);
  if(f.center) out=out.filter(r=>r.centers.includes(f.center));
  if(f.status==='errors') out=out.filter(r=>r.errors.some(e=>['grade','nocode','nograde'].includes(e.k)));
  else if(f.status==='grade') out=out.filter(r=>r.bad.length);
  else if(f.status==='nogroup') out=out.filter(r=>!r.gs.length);
  else if(f.status==='nograde') out=out.filter(r=>!String(r.s.grade||'').trim());
  else if(f.status==='off') out=out.filter(r=>!r.active);
  if(f.q){ const k=norm(f.q); out=out.filter(r=>norm(r.s.name).includes(k)||norm(r.s.code).includes(k)||norm(r.s.legacyCode).includes(k)||String(r.s.phone||'').includes(f.q)||String(r.s.parentPhone||'').includes(f.q)); }
  const by={ name:(a,b)=>String(a.s.name).localeCompare(String(b.s.name),'ar'),
    errors:(a,b)=>b.errors.length-a.errors.length,
    grade:(a,b)=>String(a.s.grade||'').localeCompare(String(b.s.grade||''),'ar'),
    groups:(a,b)=>a.gs.length-b.gs.length,
    recent:(a,b)=>num(b.s.createdAt)-num(a.s.createdAt) };
  return [...out].sort(by[f.sort]||by.name);
}

export async function mountStudentsHub(el, opts={}){
  css();
  const me=opts.user||auth.getCurrentUser();
  const isAdmin=me?.role==='admin';
  const all=rowsData();
  const rows=apply(all);
  const visible=rows.slice(0,state.limit);
  const ids=new Set(rows.map(r=>r.s.id));
  state.picked=state.picked.filter(id=>ids.has(id));
  const mismatch=all.filter(r=>r.bad.length);
  const noGrade=all.filter(r=>!String(r.s.grade||'').trim());
  const noGroup=all.filter(r=>!r.gs.length);
  const errCount=all.filter(r=>r.errors.some(e=>['grade','nocode','nograde'].includes(e.k))).length;
  const centersList=[...new Set(repo.list('groups').map(g=>g.center).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  const gradesList=[...new Set(all.map(r=>r.s.grade).filter(Boolean))];
  const counts={ all:all.length, errors:errCount, grade:mismatch.length, nogroup:noGroup.length, nograde:noGrade.length, off:all.filter(r=>!r.active).length };

  el.innerHTML=`<div class="sh">
    <div class="pg-head"><div><h2>🧑‍🎓 سجل الطلاب</h2><p class="pg-sub">كل طالب وأخطاؤه · عدّل الصف · شيل من مجموعة · احذف</p></div>
      <div class="hub-row-actions"><button class="sh-b gh" data-csv>⬇️ CSV</button>
        ${isAdmin?'<button class="sh-b amber" data-reconcile>🔧 تصحيح الاشتراكات</button>':''}</div></div>

    ${mismatch.length||noGrade.length?`<div class="sh-err sh-a"><span class="ic">⛔</span>
      <div class="tx"><b>${mismatch.length?mismatch.length+' طالب في مجموعة مش لصفه':''}${mismatch.length&&noGrade.length?' · ':''}${noGrade.length?noGrade.length+' طالب من غير صف':''}</b>
        <small>${mismatch.length?'دوس «✏️ الصف» على الصف وعدّل صف الطالب، أو «🗂️» تشيل الاشتراك الغلط.':''}${noGrade.length?' الطالب من غير صف مش هيتحقق له الضم.':''}</small></div>
      <div class="acts">${mismatch.length?'<button class="sh-b amber" data-only-grade>👀 اعرض المخالفين</button>':''}
        ${isAdmin&&mismatch.length?'<button class="sh-b rose" data-fix-all>🔧 شيل الاشتراكات الغلط</button>':''}</div></div>`:''}

    <div class="sh-kpis">
      ${[['🧑‍🎓',fmt(all.length),'إجمالي','--kh:#7c6df2;--kh2:#a78bfa'],
         ['⛔',fmt(errCount),'فيهم أخطاء','--kh:#ef4444;--kh2:#f87171'],
         ['🎓',fmt(mismatch.length),'مجموعة مش لصفه','--kh:#f59e0b;--kh2:#fbbf24'],
         ['🔗',fmt(noGroup.length),'من غير مجموعة','--kh:#22d3ee;--kh2:#67e8f9'],
         ['📋',fmt(noGrade.length),'من غير صف','--kh:#ec4899;--kh2:#f9a8d4'],
         ['⏸️',fmt(counts.off),'موقوف','--kh:#94a3b8;--kh2:#cbd5e1']]
        .map(([i,v,l,st],k)=>`<div class="sh-k sh-a" style="${st};animation-delay:${k*40}ms"><i>${i}</i><b>${v}</b><span>${l}</span></div>`).join('')}
    </div>

    <div class="sh-chips">
      ${[['all','الكل',counts.all],['errors','⛔ فيهم أخطاء',counts.errors],['grade','🎓 مش لصفه',counts.grade],['nogroup','🔗 من غير مجموعة',counts.nogroup],['nograde','📋 من غير صف',counts.nograde],['off','⏸️ موقوف',counts.off]]
        .map(([k,l,n])=>`<button class="sh-chip ${state.f.status===k?'on':''}" data-st="${k}">${l}<span class="n">${n}</span></button>`).join('')}
    </div>

    <div class="sh-bar">
      <input id="shQ" placeholder="🔎 اسم ثلاثي / كود / موبايل…" value="${esc(state.f.q)}">
      <select id="shGrade"><option value="">🎓 كل الصفوف</option>${gradesList.map(g=>`<option ${state.f.grade===g?'selected':''}>${esc(g)}</option>`).join('')}</select>
      <select id="shStage"><option value="">كل المراحل</option>${STAGES.map(s=>`<option ${state.f.stage===s?'selected':''}>${esc(s)}</option>`).join('')}</select>
      <select id="shCenter"><option value="">🏢 كل السناتر</option>${centersList.map(c=>`<option ${state.f.center===c?'selected':''}>${esc(c)}</option>`).join('')}</select>
      <select id="shSort"><option value="name">الاسم</option><option value="errors" ${state.f.sort==='errors'?'selected':''}>الأكثر أخطاء</option><option value="grade" ${state.f.sort==='grade'?'selected':''}>الصف</option><option value="groups" ${state.f.sort==='groups'?'selected':''}>الأقل مجموعات</option><option value="recent" ${state.f.sort==='recent'?'selected':''}>الأحدث</option></select>
      <button class="sh-b gh" data-clear>↩️ مسح</button>
    </div>

    ${rows.length?`<div class="sh-bulk">
      <label class="sh-all"><input type="checkbox" id="shAll" ${state.picked.length&&state.picked.length===rows.length?'checked':''}><span>تحديد الكل (${fmt(rows.length)})</span></label>
      <span class="sh-pill">${state.picked.length} محدّد</span><span style="flex:1"></span>
      ${state.picked.length&&isAdmin?`<button class="sh-b amber" data-bulk-grade>🎓 غيّر الصف</button>`:''}
    </div>`:''}

    ${visible.length?`<div class="sh-tbl"><table><thead><tr>
      ${isAdmin?'<th></th>':''}<th>الطالب</th><th>الصف</th><th>المجموعات</th><th>الأخطاء</th><th>الحالة</th><th>إجراءات</th>
    </tr></thead><tbody>${visible.map(r=>rowHTML(r,isAdmin)).join('')}</tbody></table>
    ${rows.length>visible.length?`<div class="sh-more">معروض ${fmt(visible.length)} من ${fmt(rows.length)}<button class="sh-b gh" data-more>⬇️ 150 كمان</button></div>`:''}</div>`
      :'<div class="sh-tbl"><div class="sh-empty"><i>🔎</i>مفيش طالب مطابق للفلاتر</div></div>'}
  </div>`;

  const re=()=>mountStudentsHub(el,opts);
  const setF=(k,v)=>{ state.f[k]=v; state.picked=[]; state.limit=150; persist(); re(); };
  let t=0;
  const qi=el.querySelector('#shQ');
  qi.oninput=()=>{ clearTimeout(t); const v=qi.value,c=qi.selectionStart; t=setTimeout(()=>{ state.f.q=v; state.limit=150; re(); const n=el.querySelector('#shQ'); if(n){n.focus();try{n.setSelectionRange(c,c);}catch{}} },220); };
  el.querySelectorAll('[data-st]').forEach(b=>b.onclick=()=>setF('status',b.dataset.st));
  el.querySelector('#shGrade').onchange=e=>setF('grade',e.target.value);
  el.querySelector('#shStage').onchange=e=>setF('stage',e.target.value);
  el.querySelector('#shCenter').onchange=e=>setF('center',e.target.value);
  el.querySelector('#shSort').onchange=e=>setF('sort',e.target.value);
  el.querySelector('[data-clear]').onclick=()=>{ state.f={...DEF}; state.picked=[]; state.limit=150; persist(); re(); };
  el.querySelector('[data-more]')?.addEventListener('click',()=>{ state.limit+=150; re(); });
  el.querySelector('[data-only-grade]')?.addEventListener('click',()=>setF('status','grade'));
  el.querySelector('#shAll')?.addEventListener('change',e=>{ state.picked=e.target.checked?rows.map(r=>r.s.id):[]; re(); });
  el.querySelectorAll('[data-pick]').forEach(i=>i.onchange=()=>{ const id=i.dataset.pick,k=state.picked.indexOf(id); k>=0?state.picked.splice(k,1):state.picked.push(id); re(); });
  el.querySelectorAll('[data-grade-edit]').forEach(b=>b.onclick=()=>gradeModal(b.dataset.gradeEdit,re));
  el.querySelectorAll('[data-groups]').forEach(b=>b.onclick=()=>groupsModal(b.dataset.groups,re));
  el.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>deleteModal(b.dataset.del,re));
  el.querySelector('[data-bulk-grade]')?.addEventListener('click',()=>bulkGradeModal([...state.picked],()=>{ state.picked=[]; re(); }));
  el.querySelector('[data-reconcile]')?.addEventListener('click',()=>{
    openModal({ title:'🔧 تصحيح الاشتراكات', bodyHtml:modalNote('هيتم مسح الاشتراكات اليتيمة وتنظيف منصب الليدر لأي طالب مش في المجموعة.'), submitLabel:'صلّح',
      onSubmit:(d,close)=>{ let n=0; for(const r of all){ const x=reconcileStudent(r.s.id); n+=x.orphanEnrollments+x.leaderCleared; }
        close(true); confetti(80); toast.success(n?'اتصلّح '+n+' عنصر ✅':'كل حاجة سليمة'); re(); }});
  });
  el.querySelector('[data-fix-all]')?.addEventListener('click',()=>{
    const rows2=mismatchedStudents();
    openModal({ title:'🔧 شيل الاشتراكات الغلط', bodyHtml:modalNote(`هيتم شيل <b>${rows2.length}</b> اشتراك من مجموعات مش لصف الطالب. الدفعات والحضور بيفضلوا في السجل.`), submitLabel:'شيل',
      onSubmit:(d,close)=>{ let n=0; for(const r of rows2){ try{ removeStudentFromGroup(r.student.id,r.group.id); n++; }catch{} }
        close(true); confetti(90); toast.success('اتشال '+n+' اشتراك ✅'); re(); }});
  });
  el.querySelector('[data-csv]').onclick=()=>{
    const head=['الاسم','الكود','كود قديم','المرحلة','الصف','موبايل','ولي الأمر','المجموعات','مجموعات مش لصفه','الأخطاء','الحالة'];
    const body=rows.map(r=>[r.s.name,r.s.code||'',r.s.legacyCode||'',r.s.stage||'',r.s.grade||'',r.s.phone||'',r.s.parentPhone||'',
      r.gs.map(g=>g.name).join(' | '),r.bad.map(g=>g.name).join(' | '),r.errors.map(e=>e.label).join(' | '),r.active?'نشط':'موقوف']);
    const csv='\uFEFF'+[head,...body].map(x=>x.map(c=>'"'+String(c??'').replace(/"/g,'""')+'"').join(',')).join('\n');
    const u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a'); a.href=u; a.download='eduflow-students-'+new Date().toISOString().slice(0,10)+'.csv'; a.click();
    setTimeout(()=>URL.revokeObjectURL(u),1400); toast.success('اتنزّل '+rows.length+' طالب ⬇️');
  };
  paintAvatars(el).catch(()=>{});
}
function rowHTML(r,isAdmin){
  const s=r.s;
  const pick=isAdmin?`<td><input type="checkbox" class="sh-pick" data-pick="${esc(s.id)}" ${state.picked.includes(s.id)?'checked':''}></td>`:'';
  const errs=r.errors.length?r.errors.map(e=>`<span class="sh-pill ${e.tone}">${esc(e.label)}</span>`).join(' '):'<span class="sh-pill jade">سليم</span>';
  const groups=r.gs.length?r.gs.slice(0,3).map(g=>`<span class="sh-g ${gradeMismatch(s,g)?'bad':''}">${esc(g.name)}${gradeMismatch(s,g)?' ⚠️':''}</span>`).join('')+(r.gs.length>3?`<span class="sh-g">+${r.gs.length-3}</span>`:''):'<span class="sh-g none">مفيش مجموعة</span>';
  return `<tr class="${r.bad.length?'bad':''} ${!r.active?'off':''}">${pick}
    <td data-th="الطالب"><div class="sh-p">${avatarHTML(s,{size:36})}<div><b>${esc(s.name)}</b><small>${esc(s.code||'مفيش كود')}${s.legacyCode?' · '+esc(s.legacyCode):''}</small></div></div></td>
    <td data-th="الصف">${esc(s.grade||'—')}${!s.grade?' <span class="sh-pill rose">ناقص</span>':''}</td>
    <td data-th="المجموعات">${groups}</td>
    <td data-th="الأخطاء">${errs}</td>
    <td data-th="الحالة"><span class="sh-pill ${r.active?'jade':'amber'}">${r.active?'نشط':'موقوف'}</span></td>
    <td data-th="إجراءات"><div class="sh-acts">
      ${isAdmin?`<button class="sh-b amber" data-grade-edit="${esc(s.id)}">✏️ الصف</button>`:''}
      <button class="sh-b gh" data-groups="${esc(s.id)}">🗂️</button>
      <a class="sh-b gh" href="${pageUrl('student-profile.html')}?id=${encodeURIComponent(s.id)}" target="_blank" rel="noopener">📂</a>
      ${isAdmin?`<button class="sh-b rose" data-del="${esc(s.id)}">🗑️</button>`:''}
    </div></td></tr>`;
}
function gradeModal(sid,done){
  const s=repo.get('users',sid);
  if(!s){ toast.error('الطالب مش موجود'); return; }
  const gs=studentGroups(sid);
  const bad=gs.filter(g=>gradeMismatch(s,g));
  openModal({ title:'✏️ صف الطالب — '+s.name, wide:true, submitLabel:'💾 حفظ الصف',
    bodyHtml:`<div class="sh">
      ${bad.length?`<div class="sh-note rose">⛔ الطالب حالياً في <b>${bad.length}</b> مجموعة مش لصفه: ${bad.map(g=>esc(g.name)+' ('+esc(g.grade||'')+ ')').join(' · ')}</div>`:''}
      <div class="sh-2">
        <div class="sh-f"><label>المرحلة</label><select id="gmStage">${STAGES.map(x=>`<option ${s.stage===x?'selected':''}>${esc(x)}</option>`).join('')}</select></div>
        <div class="sh-f"><label>الصف</label><select id="gmGrade">${gradesOf(s.stage||'ثانوي').map(g=>`<option ${s.grade===g?'selected':''}>${esc(g)}</option>`).join('')}</select></div>
      </div>
      <label class="sh-all" style="padding:11px 13px;border:1px solid var(--line2);border-radius:11px;background:rgba(4,6,26,.5)">
        <input type="checkbox" id="gmStrip" ${bad.length?'checked':''}><span>شيل الطالب من المجموعات اللي مش لصفه الجديد (${bad.length})</span></label>
      <div class="sh-note">تغيير الصف بيأثر على الضم والحضور والتحصيلة. الدفعات القديمة بتفضل في السجل.</div>
    </div>`,
    onOpen:R=>{
      const st=R.querySelector('#gmStage'), gr=R.querySelector('#gmGrade');
      st.onchange=()=>{ gr.innerHTML=gradesOf(st.value).map(g=>`<option>${esc(g)}</option>`).join(''); };
    },
    onSubmit:(d,close,R)=>{
      const stage=R.querySelector('#gmStage').value, grade=R.querySelector('#gmGrade').value;
      const strip=R.querySelector('#gmStrip').checked;
      repo.set('users',sid,{ ...repo.get('users',sid), stage, grade, updatedAt:Date.now() });
      let removed=0;
      if(strip){
        const after=repo.get('users',sid);
        for(const g of studentGroups(sid)) if(gradeMismatch(after,g)){ try{ removeStudentFromGroup(sid,g.id); removed++; }catch{} }
      }
      EventBus.publish('users:changed',{id:sid});
      EventBus.publish('assignment:changed',{studentId:sid});
      close(true); confetti(80);
      toast.success('اتحفظ الصف ✅'+(removed?' · اتشال '+removed+' اشتراك غلط':''));
      done?.();
    }});
}
function bulkGradeModal(ids,done){
  const students=ids.map(id=>repo.get('users',id)).filter(Boolean);
  if(!students.length) return;
  openModal({ title:`🎓 تغيير صف ${students.length} طالب`, wide:true, submitLabel:'💾 طبّق',
    bodyHtml:`<div class="sh">
      <div class="sh-2">
        <div class="sh-f"><label>المرحلة</label><select id="bgStage">${STAGES.map(x=>`<option>${esc(x)}</option>`).join('')}</select></div>
        <div class="sh-f"><label>الصف</label><select id="bgGrade">${gradesOf('ثانوي').map(g=>`<option>${esc(g)}</option>`).join('')}</select></div>
      </div>
      <label class="sh-all" style="padding:11px 13px;border:1px solid var(--line2);border-radius:11px;background:rgba(4,6,26,.5)">
        <input type="checkbox" id="bgStrip" checked><span>شيلهم من المجموعات اللي مش للصف الجديد</span></label>
      <div class="sh-note amber">⚠️ هيتم تطبيق الصف على <b>${students.length}</b> طالب.</div>
    </div>`,
    onOpen:R=>{ const st=R.querySelector('#bgStage'), gr=R.querySelector('#bgGrade');
      st.onchange=()=>{ gr.innerHTML=gradesOf(st.value).map(g=>`<option>${esc(g)}</option>`).join(''); }; },
    onSubmit:(d,close,R)=>{
      const stage=R.querySelector('#bgStage').value, grade=R.querySelector('#bgGrade').value, strip=R.querySelector('#bgStrip').checked;
      let n=0,removed=0;
      for(const s of students){
        repo.set('users',s.id,{ ...repo.get('users',s.id), stage, grade, updatedAt:Date.now() }); n++;
        if(strip){ const after=repo.get('users',s.id);
          for(const g of studentGroups(s.id)) if(gradeMismatch(after,g)){ try{ removeStudentFromGroup(s.id,g.id); removed++; }catch{} } }
      }
      EventBus.publish('users:changed',{bulk:n});
      close(true); confetti(100); toast.success('اتغيّر صف '+n+' طالب ✅'+(removed?' · '+removed+' اشتراك اتشال':''));
      done?.();
    }});
}
function groupsModal(sid,done){
  const s=repo.get('users',sid);
  const me=auth.getCurrentUser();
  const canEdit=['admin','assistant','teacher'].includes(me?.role);
  const render=R=>{
    const box=R.querySelector('.efx-body')||R;
    const gs=studentGroups(sid);
    const out=repo.list('groups').filter(g=>!gs.some(x=>x.id===g.id)&&(!s.grade||!g.grade||g.grade===s.grade));
    box.innerHTML=`<div class="sh">
      <div class="sh-p" style="margin-bottom:10px">${avatarHTML(s,{size:44})}<div><b style="font-size:15px">${esc(s.name)}</b><small>${esc(s.code||'')} · ${esc(s.grade||'من غير صف')}</small></div></div>
      <div class="sh-note"><b>مجموعاته (${gs.length})</b></div>
      ${gs.length?gs.map(g=>{ const bad=gradeMismatch(s,g);
        return `<div class="sh-grow" style="${bad?'border-color:rgba(248,113,113,.45);background:rgba(239,68,68,.06)':''}">
          <div class="gt"><b>${esc(g.name)}${bad?' <span class="sh-pill rose">مش لصفه</span>':''}</b><small>${esc(g.grade||'—')} · ${esc(g.center||'—')}</small></div>
          ${canEdit?`<button class="sh-b rose" data-rm="${esc(g.id)}">➖ شيل</button>`:''}</div>`; }).join(''):'<div class="sh-empty">مش في أي مجموعة</div>'}
      ${canEdit&&out.length?`<div class="sh-note" style="margin-top:10px"><b>ضمّ لمجموعة (نفس الصف بس)</b></div>
        <div class="sh-f"><select id="gmAdd">${out.map(g=>`<option value="${esc(g.id)}">${esc(g.name)} · ${esc(g.grade||'')} · ${esc(g.center||'')}</option>`).join('')}</select></div>
        <div class="sh-acts"><button class="sh-b jade" data-add>➕ ضمّ</button></div>`:''}
      ${canEdit&&!out.length&&s.grade?'<div class="sh-note amber">مفيش مجموعة تانية لصفه — اعمل مجموعة الأول.</div>':''}
    </div>`;
    paintAvatars(box,[s]).catch(()=>{});
    box.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{
      const g=repo.get('groups',b.dataset.rm);
      openModal({ title:'➖ شيل من '+g.name, bodyHtml:modalNote('الطالب هيتشال من المجموعة ومن منصب الليدر لو كان ليدر. الدفعات والحضور بيفضلوا في السجل.'), submitLabel:'شيل',
        onSubmit:(d,close)=>{ removeStudentFromGroup(sid,g.id); close(true); toast.info('اتشال ✅'); render(R); done?.(); }});
    });
    box.querySelector('[data-add]')?.addEventListener('click',()=>{
      const gid=box.querySelector('#gmAdd').value;
      try{ addStudentToGroup(sid,gid,{source:'students-hub'}); confetti(70); toast.success('اتضمّ ✅'); render(R); done?.(); }
      catch(e){ toast.error(e.message); }
    });
  };
  openModal({ title:'🗂️ مجموعات الطالب', wide:true, submitLabel:false, bodyHtml:'<div></div>', onOpen:render });
}
function deleteModal(sid,done){
  const s=repo.get('users',sid);
  if(!s){ toast.error('الطالب مش موجود'); return; }
  const gs=studentGroups(sid);
  const counts={ pay:repo.query('payments',p=>p.studentId===sid).length, att:repo.query('attendance',a=>(a.records||[]).some(r=>r.studentId===sid)).length,
    pts:repo.query('manualPoints',p=>p.studentId===sid).length, ex:repo.query('examAttempts',a=>a.studentId===sid).length };
  openModal({ title:'🗑️ حذف '+s.name, wide:true, submitLabel:'🗑️ احذف نهائياً',
    bodyHtml: modalNote('الحذف <b>نهائي</b>. نسخة احتياطية بتتاخد الأول.')+
      `<div class="sh"><div class="sh-note">
        <b>${esc(s.name)}</b> · ${esc(s.code||'—')} · ${esc(s.grade||'—')}<br>
        هيتشال من <b>${gs.length}</b> مجموعة · ${counts.pay} دفعة و${counts.att} سجل حضور و${counts.pts} حركة نقاط و${counts.ex} محاولة امتحان بتفضل في السجل.</div>
        <div class="sh-f"><label>اكتب «حذف» للتأكيد</label><input id="dmC" placeholder="حذف"></div></div>`,
    onSubmit:async(d,close,R)=>{
      if(R.querySelector('#dmC').value.trim()!=='حذف') throw new Error('اكتب «حذف» بالظبط');
      try{ sys.makeBackup('before-student-delete-'+sid); }catch{}
      for(const g of gs){ try{ removeStudentFromGroup(sid,g.id); }catch{} }
      repo.remove('users',sid);
      try{ const im=await import('../../core/images.js'); await im.removeImage('student',sid); }catch{}
      try{ auth.auditLog('student-delete',sid,{name:s.name,code:s.code}); }catch{}
      EventBus.publish('users:changed',{deleted:sid});
      close(true); toast.success('اتحذف '+s.name+' 🗑️'); done?.();
    }});
}
export default mountStudentsHub;