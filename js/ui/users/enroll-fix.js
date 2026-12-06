// Student directory — platform-wide roster + enrol into my groups + missing-group repair.
// NO attendance / points / dues columns: this desk is about enrolment only.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, paintAvatars, openMessageChooser } from '../components/people.js';
import { groupsInScope, enrollStudent, unenrollStudent, getAssignment } from '../../domain/assignments.js';
import * as groups from '../../domain/groups.js';
import * as centers from '../../domain/centers.js';
import { DAYS } from '../../domain/schedule.js';
import { STAGES, gradesOf } from '../components/filters.js';

const FK = 'eduflow_dir_filters';
const defaults = { tab:'all', q:'', center:'', teacher:'', grade:'', stage:'', status:'all', sort:'name' };
const load = () => { try { return { ...defaults, ...JSON.parse(localStorage.getItem(FK)||'{}'), q:'' }; } catch { return { ...defaults }; } };
const state = { f: load(), picked: [], limit: 200 };
const persist = () => { try { const {center,teacher,grade,stage,status,sort}=state.f; localStorage.setItem(FK, JSON.stringify({center,teacher,grade,stage,status,sort})); } catch {} };
const fmt = n => Number(n||0).toLocaleString('en-US');
const num = (v,d=0) => Number.isFinite(Number(v)) ? Number(v) : d;
const dayOpts = DAYS.map(d=>({value:d.en,label:d.ar}));
const norm = s => String(s??'').toLowerCase().replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/ة/g,'ه').replace(/[\u064B-\u0652\u0640]/g,'').replace(/[^\w\u0600-\u06FF\s]/g,' ').replace(/\s+/g,' ').trim();
const matches = (name,q) => { const t=norm(q).split(' ').filter(Boolean); if(!t.length) return true; const n=norm(name); return t.every(x=>n.includes(x)); };
const archive = col => { const a=repo.get('legacyArchive',col); return Array.isArray(a?.docs)?a.docs:[]; };

const CSS = `
.dr{--ink:#05081c;--pane:#0d1531;--line:rgba(139,148,255,.17);--line2:rgba(148,163,184,.12);
 --txt:#eef2ff;--txt2:#c2cbe4;--mute:#8592b4;--iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;
 --jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;--sky:#3b82f6;
 display:flex;flex-direction:column;gap:14px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.dr *{box-sizing:border-box}
.dr ::-webkit-scrollbar{width:10px;height:10px}
.dr ::-webkit-scrollbar-track{background:rgba(124,109,242,.07);border-radius:99px;margin:3px}
.dr ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--iris),var(--iris2));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.dr ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--iris2),var(--cyan));background-clip:padding-box}
@keyframes drIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.dr-a{animation:drIn .42s cubic-bezier(.2,.85,.3,1) both}
.dr-bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:linear-gradient(135deg,rgba(13,21,49,.85),rgba(11,18,38,.7));
 border:1px solid var(--line);border-radius:16px;padding:13px 15px;backdrop-filter:blur(10px)}
.dr-search{flex:2 1 250px;min-width:190px;position:relative}
.dr-search input{width:100%;padding:12px 40px 12px 14px;border-radius:12px;border:1px solid var(--line2);
 background:rgba(5,8,26,.6);color:var(--txt);font-family:inherit;font-size:14px;font-weight:700;transition:.16s}
.dr-search input:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.dr-search .ic{position:absolute;inset-inline-end:13px;top:50%;transform:translateY(-50%);font-size:15px;opacity:.55;pointer-events:none}
.dr-bar select{padding:10px 12px;border-radius:11px;border:1px solid var(--line2);background:rgba(5,8,26,.6);color:var(--txt);font-family:inherit;font-size:12.5px;font-weight:700;max-width:180px;transition:.16s}
.dr-bar select:focus{outline:none;border-color:var(--iris)}
.dr-scope{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:800;padding:5px 13px;border-radius:99px;
 background:linear-gradient(135deg,rgba(124,109,242,.2),rgba(34,211,238,.1));border:1px solid rgba(124,109,242,.4);color:var(--iris2)}
.dr-tabs{display:flex;gap:7px;flex-wrap:wrap}
.dr-tab{padding:10px 17px;border-radius:99px;border:1px solid var(--line2);background:rgba(11,18,38,.7);color:var(--txt2);font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;transition:.16s}
.dr-tab:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.dr-tab.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent;box-shadow:0 7px 20px rgba(92,79,214,.32)}
.dr-bulk{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:linear-gradient(120deg,rgba(124,109,242,.14),rgba(34,211,238,.06));
 border:1px solid rgba(124,109,242,.38);border-radius:14px;padding:12px 15px}
.dr-all{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:800;cursor:pointer}
.dr-all input,.dr-pick{width:18px;height:18px;accent-color:var(--iris);cursor:pointer;flex:none}
.dr-tbl{border:1px solid var(--line);border-radius:16px;overflow:auto;max-height:64vh;background:rgba(5,8,26,.5);scrollbar-width:thin;scrollbar-color:var(--iris) rgba(124,109,242,.08)}
.dr-tbl table{width:100%;border-collapse:collapse;font-size:12.5px}
.dr-tbl th{background:linear-gradient(180deg,rgba(124,109,242,.22),rgba(124,109,242,.08));padding:12px 10px;text-align:start;font-size:10px;font-weight:800;position:sticky;top:0;z-index:2;white-space:nowrap}
.dr-tbl td{padding:11px 10px;border-top:1px solid var(--line2);vertical-align:middle}
.dr-tbl tbody tr{transition:background .15s}
.dr-tbl tbody tr:hover td{background:rgba(124,109,242,.06)}
.dr-tbl tr.mine td{background:rgba(16,185,129,.05)}
.dr-tbl tr.off td{opacity:.55}
.dr-p{display:flex;align-items:center;gap:10px;min-width:0}
.dr-p b{display:block;font-size:13px;font-weight:800;line-height:1.4}
.dr-p small{display:block;font-size:10px;color:var(--mute);font-family:var(--font-en,'Poppins',monospace);margin-top:1px}
.dr-g{display:inline-flex;align-items:center;gap:4px;font-size:9.5px;font-weight:800;padding:3px 9px;border-radius:99px;margin:1px;
 background:rgba(148,163,184,.13);color:var(--txt2);border:1px solid var(--line2)}
.dr-g.mine{background:rgba(16,185,129,.16);color:var(--jade2);border-color:rgba(52,211,153,.4)}
.dr-g.none{background:rgba(239,68,68,.14);color:var(--rose2);border-color:rgba(248,113,113,.35)}
.dr-pill{font-size:9.5px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(124,109,242,.16);color:var(--iris2);white-space:nowrap}
.dr-pill.jade{background:rgba(16,185,129,.16);color:var(--jade2)}
.dr-pill.amber{background:rgba(245,158,11,.16);color:var(--amber2)}
.dr-pill.rose{background:rgba(239,68,68,.16);color:var(--rose2)}
.dr-acts{display:flex;gap:6px;flex-wrap:wrap}
.dr-b{position:relative;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:9px 13px;border-radius:10px;border:none;
 background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:11px;font-weight:800;cursor:pointer;
 transition:transform .16s,box-shadow .16s;text-decoration:none!important;white-space:nowrap;box-shadow:0 4px 14px rgba(92,79,214,.26)}
.dr-b:hover{transform:translateY(-2px);box-shadow:0 9px 22px rgba(92,79,214,.4)}
.dr-b.jade{background:linear-gradient(135deg,var(--jade2),#059669);box-shadow:0 4px 14px rgba(5,150,105,.26)}
.dr-b.amber{background:linear-gradient(135deg,var(--amber2),#d97706)}
.dr-b.rose{background:linear-gradient(135deg,var(--rose2),#b91c1c)}
.dr-b.gh{background:rgba(11,18,38,.72);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.dr-b.gh:hover{border-color:rgba(167,139,250,.55);color:var(--iris2)}
.dr-b:disabled{opacity:.42;pointer-events:none}
.dr-more{display:flex;align-items:center;justify-content:center;gap:11px;padding:14px;font-size:12px;color:var(--mute);flex-wrap:wrap}
.dr-empty{text-align:center;padding:38px;color:var(--mute);font-size:13px}
.dr-empty i{font-style:normal;font-size:38px;display:block;margin-bottom:10px}
.dr-note{border-radius:13px;padding:12px 15px;font-size:12px;line-height:1.9;background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.26);color:var(--txt2)}
.dr-note b{color:var(--iris2)}
.dr-note.amber{background:rgba(245,158,11,.09);border-color:rgba(251,191,36,.3)}
.dr-chips{display:flex;gap:6px;flex-wrap:wrap}
.dr-chip{padding:7px 14px;border-radius:99px;border:1px solid var(--line2);background:rgba(5,8,26,.55);color:var(--txt2);font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;transition:.15s}
.dr-chip:hover{border-color:var(--iris);color:var(--iris2)}
.dr-chip.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent}
.dr-cand{display:inline-flex;align-items:center;gap:4px;font-size:9.5px;font-weight:800;padding:3px 9px;border-radius:99px;margin:1px}
.dr-cand.ok{background:rgba(16,185,129,.14);color:var(--jade2);border:1px solid rgba(52,211,153,.35)}
.dr-cand.bd{background:rgba(239,68,68,.14);color:var(--rose2);border:1px solid rgba(248,113,113,.35)}
.dr-cand.wn{background:rgba(245,158,11,.14);color:var(--amber2);border:1px solid rgba(251,191,36,.35)}
.dr-picklist{max-height:44vh;overflow-y:auto;display:flex;flex-direction:column;gap:7px;padding-inline-end:4px;scrollbar-width:thin;scrollbar-color:var(--iris) rgba(124,109,242,.08)}
.dr-pickrow{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line2);border-radius:11px;background:rgba(5,8,26,.5);cursor:pointer;font-size:12px;transition:.15s}
.dr-pickrow:hover{border-color:rgba(167,139,250,.5);background:rgba(124,109,242,.07)}
.dr-pickrow input{width:17px;height:17px;accent-color:var(--iris);flex:none}
@media (max-width:900px){.dr-tbl{max-height:none}}
@media (max-width:640px){.dr-bar select{max-width:100%;flex:1 1 calc(50% - 5px)}
 .dr-tbl table,.dr-tbl thead,.dr-tbl tbody,.dr-tbl tr,.dr-tbl td{display:block;width:100%}
 .dr-tbl thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
 .dr-tbl tr{border:1px solid var(--line);border-radius:14px;padding:12px;margin-bottom:10px;background:rgba(5,8,26,.4)}
 .dr-tbl td{border:none!important;padding:6px 0!important;display:flex;justify-content:space-between;gap:11px;align-items:center}
 .dr-tbl td[data-th]::before{content:attr(data-th);font-size:10px;font-weight:800;color:var(--mute);flex:none}
 .dr-acts{width:100%;justify-content:flex-end}.dr-b{flex:1 1 auto}}
`;
function css(){ if(document.getElementById('drCss')) return; const s=document.createElement('style'); s.id='drCss'; s.textContent=CSS; document.head.appendChild(s); }

function build(){
  const me = auth.getCurrentUser();
  const readOnly = me?.role === 'admin';
  const mine = groupsInScope(me);
  const mineIds = new Set(mine.map(g=>g.id));
  const all = repo.list('groups');
  const gById = new Map(all.map(g=>[g.id,g]));
  const teachers = repo.query('users',u=>u.role==='teacher');
  const tName = id => repo.get('users',id)?.name || '';
  const allCenters = [...new Set(all.map(g=>g.center).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  const allGrades = [...new Set(all.map(g=>g.grade).filter(Boolean))];
  const rows = repo.query('users',u=>u.role==='student').map(s=>{
    const gs = all.filter(g=>(g.studentIds||[]).map(String).includes(String(s.id)));
    const myGs = gs.filter(g=>mineIds.has(g.id));
    return { s, gs, myGs, inMine:myGs.length>0,
      centers:[...new Set(gs.map(g=>g.center).filter(Boolean))],
      teacherIds:[...new Set(gs.map(g=>g.teacherId).filter(Boolean))],
      active:s.active!==false };
  });
  return { me, readOnly, mine, mineIds, gById, teachers, tName, allCenters, allGrades, rows };
}
function applyFilters(D){
  const f = state.f;
  let rows = D.rows;
  if(f.center) rows = rows.filter(r=>r.centers.includes(f.center) || (!r.centers.length && (r.s.center||'')===f.center));
  if(f.teacher) rows = rows.filter(r=>r.teacherIds.includes(f.teacher));
  if(f.grade) rows = rows.filter(r=>(r.s.grade||'')===f.grade);
  if(f.stage) rows = rows.filter(r=>(r.s.stage||'')===f.stage);
  if(f.status==='mine') rows = rows.filter(r=>r.inMine);
  else if(f.status==='notmine') rows = rows.filter(r=>!r.inMine);
  else if(f.status==='nogroup') rows = rows.filter(r=>!r.gs.length);
  else if(f.status==='inactive') rows = rows.filter(r=>!r.active);
  if(f.q){ const q=f.q.trim(), k=norm(q);
    rows = rows.filter(r=>matches(r.s.name,q) || norm(r.s.code).includes(k) || norm(r.s.legacyCode).includes(k)
      || String(r.s.phone||'').includes(q) || String(r.s.parentPhone||'').includes(q) || norm(r.s.school).includes(k)); }
  const by = { name:(a,b)=>String(a.s.name).localeCompare(String(b.s.name),'ar'),
    groups:(a,b)=>a.gs.length-b.gs.length, code:(a,b)=>String(a.s.code||'').localeCompare(String(b.s.code||'')),
    grade:(a,b)=>String(a.s.grade||'').localeCompare(String(b.s.grade||''),'ar'),
    recent:(a,b)=>num(b.s.createdAt)-num(a.s.createdAt) };
  return [...rows].sort(by[f.sort]||by.name);
}
function repairRows(D){
  const liveEn = repo.list('enrollments');
  const arcEn = archive('enrollments'), arcUsers = archive('users'), arcGroups = archive('groups');
  const arcById = new Map(arcUsers.map(u=>[String(u.id),u]));
  return D.rows.filter(r=>!r.gs.length).map(r=>{
    const s = r.s, cand = new Map();
    const add = (gid,source,status) => {
      const id = String(gid||'').trim(); if(!id) return;
      const g = D.gById.get(id);
      const rec = { gid:id, name:g?.name||null, center:g?.center||'', inScope:D.mineIds.has(id), exists:!!g, source, status:status||'active' };
      const prev = cand.get(id);
      if(!prev) cand.set(id,rec); else { prev.source += ' + '+source; if(status==='removed') prev.status='removed'; }
    };
    liveEn.filter(e=>e.studentId===s.id).forEach(e=>add(e.groupId,'اشتراكات',e.status));
    arcEn.filter(e=>String(e.studentId)===s.id).forEach(e=>add(e.groupId,'أرشيف',e.status));
    const au = arcById.get(s.id);
    if(Array.isArray(au?.enrollments)) au.enrollments.forEach(e=>add(typeof e==='string'?e:e?.groupId,'مستند الطالب'));
    if(au?.groupId) add(au.groupId,'مستند الطالب');
    arcGroups.filter(g=>(Array.isArray(g.studentIds)?g.studentIds:Array.isArray(g.students)?g.students:[]).some(x=>String(typeof x==='string'?x:x?.id||x?.studentId)===s.id)).forEach(g=>add(g.id,'مستند المجموعة'));
    const list = [...cand.values()];
    const usable = list.filter(c=>c.inScope && c.status!=='removed');
    return { ...r, candidates:list, usable, reason: usable.length?'ready':list.length?(list.every(c=>c.status==='removed')?'removed':'missing'):'none' };
  });
}
const REASON = { ready:['jade','جاهز للضم'], missing:['rose','مجموعة مش موجودة'], removed:['amber','اشتراك ملغي'], none:['amber','مفيش مصدر'] };

export async function mountEnrollFix(el, opts = {}){
  css();
  const D = build();
  const isDir = state.f.tab !== 'repair';
  const rows = isDir ? applyFilters(D) : repairRows(D).filter(r=>!state.f.q || matches(r.s.name,state.f.q) || norm(r.s.code).includes(norm(state.f.q)));
  const visible = rows.slice(0, state.limit);
  const ids = new Set(rows.map(r=>r.s.id));
  state.picked = state.picked.filter(id=>ids.has(id));
  const repair = repairRows(D);
  const scope = [state.f.center&&'🏢 '+state.f.center, state.f.teacher&&'🧑‍🏫 '+D.tName(state.f.teacher), state.f.grade&&'🎓 '+state.f.grade].filter(Boolean).join(' · ') || 'كل المنصة';
  const counts = { total:D.rows.length, mine:D.rows.filter(r=>r.inMine).length, noGroup:D.rows.filter(r=>!r.gs.length).length,
    inactive:D.rows.filter(r=>!r.active).length, single:repair.filter(r=>r.reason==='ready'&&r.usable.length===1).length };

  el.innerHTML = `<div class="dr">
    <div class="pg-head"><div><h2>🗃️ قاعدة بيانات الطلاب</h2><p class="pg-sub">كل طلاب المنصة — دوّر بالاسم الثلاثي وضُمّ أي طالب لمجموعاتك</p></div>
      <div class="hub-row-actions"><span class="dr-scope">${esc(scope)}</span>
        ${!D.readOnly&&counts.single&&!isDir?'':!D.readOnly&&counts.single?`<button class="dr-b jade" data-bulk-ready>⚡ ضمّ الجاهزين (${counts.single})</button>`:''}
        ${!D.readOnly?'<button class="dr-b amber" data-new-group>🏗️ مجموعة جديدة</button>':''}
        <button class="dr-b gh" data-csv>⬇️ CSV</button></div></div>

    ${D.readOnly?'<div class="dr-note"><b>🛡️ اطلاع فقط</b> — الأدمن يشوف القاعدة كاملة. الضمّ والإزالة من حساب الأسست أو الأستاذ.</div>':''}
    ${!D.readOnly&&!D.mine.length?'<div class="dr-note amber"><b>⚠️ مفيش مجموعات في نطاقك</b> — اعمل مجموعة أو كلّم الأدمن يربطك بأستاذ.</div>':''}

    <div class="kpi-grid">
      <div class="kpi"><span class="ico">🗃️</span><div class="v num">${fmt(counts.total)}</div><div class="l">إجمالي الطلاب</div></div>
      <div class="kpi is-ok"><span class="ico">✅</span><div class="v num">${fmt(counts.mine)}</div><div class="l">في مجموعاتك</div></div>
      <div class="kpi ${counts.noGroup?'is-warn':'is-ok'}"><span class="ico">🔗</span><div class="v num">${fmt(counts.noGroup)}</div><div class="l">من غير مجموعة</div></div>
      <div class="kpi"><span class="ico">📚</span><div class="v num">${fmt(D.mine.length)}</div><div class="l">مجموعاتك</div></div>
    </div>

    <div class="dr-tabs">
      <button class="dr-tab ${isDir?'on':''}" data-tab="all">🗃️ كل الطلاب (${fmt(counts.total)})</button>
      <button class="dr-tab ${!isDir?'on':''}" data-tab="repair">🔧 محتاجين ربط (${fmt(counts.noGroup)})</button>
    </div>

    <div class="dr-bar">
      <div class="dr-search"><span class="ic">🔎</span><input id="drQ" placeholder="اكتب الاسم الثلاثي… مثال: أحمد محمد علي" value="${esc(state.f.q)}" autocomplete="off"></div>
      <select id="drCenter"><option value="">🏢 كل السناتر</option>${D.allCenters.map(c=>`<option ${state.f.center===c?'selected':''}>${esc(c)}</option>`).join('')}</select>
      <select id="drTeacher"><option value="">🧑‍🏫 كل الأساتذة</option>${D.teachers.map(t=>`<option value="${esc(t.id)}" ${state.f.teacher===t.id?'selected':''}>${esc(t.name)}</option>`).join('')}</select>
      <select id="drGrade"><option value="">🎓 كل الصفوف</option>${D.allGrades.map(g=>`<option ${state.f.grade===g?'selected':''}>${esc(g)}</option>`).join('')}</select>
      <select id="drStatus"><option value="all">كل الحالات</option>
        <option value="mine" ${state.f.status==='mine'?'selected':''}>في مجموعاتك</option>
        <option value="notmine" ${state.f.status==='notmine'?'selected':''}>مش في مجموعاتك</option>
        <option value="nogroup" ${state.f.status==='nogroup'?'selected':''}>من غير مجموعة</option>
        <option value="inactive" ${state.f.status==='inactive'?'selected':''}>موقوف</option></select>
      <select id="drSort"><option value="name">الاسم</option>
        <option value="code" ${state.f.sort==='code'?'selected':''}>الكود</option>
        <option value="grade" ${state.f.sort==='grade'?'selected':''}>الصف</option>
        <option value="groups" ${state.f.sort==='groups'?'selected':''}>الأقل مجموعات</option>
        <option value="recent" ${state.f.sort==='recent'?'selected':''}>الأحدث</option></select>
      <button class="dr-b gh" data-clear>↩️ مسح</button>
    </div>

    ${!D.readOnly&&rows.length?`<div class="dr-bulk">
      <label class="dr-all"><input type="checkbox" id="drAll" ${state.picked.length&&state.picked.length===rows.length?'checked':''}><span>تحديد الكل (${fmt(rows.length)})</span></label>
      <span class="dr-pill">${state.picked.length} محدّد</span><span style="flex:1"></span>
      ${state.picked.length?`<button class="dr-b jade" data-enrol-picked>➕ ضمّ لمجموعة</button><button class="dr-b gh" data-msg-picked>💬 رسالة</button>`:''}
    </div>`:''}

    ${visible.length?`<div class="dr-tbl"><table><thead><tr>
      ${!D.readOnly?'<th></th>':''}<th>الطالب</th><th>الصف</th>${isDir?'<th>المجموعات</th><th>السنتر / الأستاذ</th>':'<th>الحالة</th><th>المرشحون</th>'}<th>إجراءات</th>
    </tr></thead><tbody>${visible.map(r=>rowHTML(r,D,isDir)).join('')}</tbody></table>
    ${rows.length>visible.length?`<div class="dr-more">معروض ${fmt(visible.length)} من ${fmt(rows.length)}<button class="dr-b gh" data-more>⬇️ 200 كمان</button><span>أو ضيّق البحث</span></div>`:''}</div>`
      :`<div class="dr-tbl"><div class="dr-empty"><i>${isDir?'🔎':'🎉'}</i>${isDir?'مفيش طالب مطابق للبحث والفلاتر':'كل الطلاب مربوطين بمجموعات'}</div></div>`}
  </div>`;

  const re = () => mountEnrollFix(el, opts);
  const setF = (k,v) => { state.f[k]=v; state.picked=[]; state.limit=200; persist(); re(); };
  el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{ state.f.tab=b.dataset.tab; state.picked=[]; state.limit=200; re(); });
  const qi = el.querySelector('#drQ');
  let t=0;
  qi.oninput = () => { clearTimeout(t); const v=qi.value, c=qi.selectionStart; t=setTimeout(()=>{ state.f.q=v; state.limit=200; re(); const n=el.querySelector('#drQ'); if(n){n.focus({preventScroll:true});try{n.setSelectionRange(c,c);}catch{}} },210); };
  qi.onkeydown = e => { if(e.key==='Escape'){ qi.value=''; state.f.q=''; re(); } };
  el.querySelector('#drCenter').onchange = e=>setF('center',e.target.value);
  el.querySelector('#drTeacher').onchange = e=>setF('teacher',e.target.value);
  el.querySelector('#drGrade').onchange = e=>setF('grade',e.target.value);
  el.querySelector('#drStatus').onchange = e=>setF('status',e.target.value);
  el.querySelector('#drSort').onchange = e=>setF('sort',e.target.value);
  el.querySelector('[data-clear]').onclick = () => { state.f={...defaults}; state.picked=[]; state.limit=200; persist(); re(); };
  el.querySelector('[data-more]')?.addEventListener('click',()=>{ state.limit+=200; re(); });
  el.querySelector('#drAll')?.addEventListener('change',e=>{ state.picked=e.target.checked?rows.map(r=>r.s.id):[]; re(); });
  el.querySelectorAll('[data-pick]').forEach(i=>i.onchange=()=>{ const id=i.dataset.pick,k=state.picked.indexOf(id); k>=0?state.picked.splice(k,1):state.picked.push(id); re(); });
  el.querySelectorAll('[data-enrol]').forEach(b=>b.onclick=()=>enrolModal([b.dataset.enrol],D,re));
  el.querySelectorAll('[data-manage]').forEach(b=>b.onclick=()=>manageModal(b.dataset.manage,D,re));
  el.querySelectorAll('[data-newg]').forEach(b=>b.onclick=()=>createGroupModal([b.dataset.newg],D,re));
  el.querySelectorAll('[data-msg]').forEach(b=>b.onclick=()=>{
    const s = repo.get('users', b.dataset.msg);
    const g = D.mine.find(x=>(x.studentIds||[]).includes(s.id));
    try { openMessageChooser(s,{groupId:g?.id||null}); }
    catch { const ph=String(s.phone||s.parentPhone||'').replace(/\D/g,''); if(ph) window.open('https://wa.me/'+(ph.startsWith('0')?'2'+ph:ph),'_blank','noopener'); }
  });
  el.querySelector('[data-enrol-picked]')?.addEventListener('click',()=>enrolModal([...state.picked],D,()=>{ state.picked=[]; re(); }));
  el.querySelector('[data-msg-picked]')?.addEventListener('click',()=>{
    const list = state.picked.map(id=>repo.get('users',id)).filter(Boolean);
    openModal({ title:'💬 رسالة لـ'+list.length+' طالب', wide:true, submitLabel:'📨 ابعت',
      bodyHtml: modalNote('رسالة فردية لكل طالب محدّد.')+textareaField('نص الرسالة','text','أهلاً {name} 👋…',4,true),
      onSubmit:(d,close,R)=>{ if(!validateRequired(R))return;
        let n=0;
        for(const s of list){ const id='nt_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
          repo.set('notifications',id,{ id, targetUserId:s.id, title:'💬 رسالة من '+(D.me?.name||'الإدارة'), message:d.text.replace(/\{name\}/g,String(s.name||'').split(' ')[0]), type:'info', priority:'high', meta:{event:'message:custom',section:'home'}, read:false, reads:{}, at:Date.now() }); n++; }
        EventBus.publish('notify:changed',{}); close(true); confetti(60); toast.success('اتبعتت لـ'+n+' ✅'); }});
  });
  el.querySelector('[data-new-group]')?.addEventListener('click',()=>createGroupModal([],D,re));
  el.querySelector('[data-bulk-ready]')?.addEventListener('click',()=>{
    const targets = repair.filter(r=>r.reason==='ready'&&r.usable.length===1);
    openModal({ title:'⚡ ضمّ الجاهزين', bodyHtml:modalNote('هيتم ضم <b class="num">'+targets.length+'</b> طالب كل واحد لمجموعته الوحيدة وربطه بأستاذها تلقائياً.'), submitLabel:'ضمّ الكل',
      onSubmit:(d,close)=>{ let n=0; for(const r of targets){ try{ enrollStudent(r.s.id,r.usable[0].gid,{source:'dir-bulk'}); n++; }catch{} }
        close(true); confetti(130); toast.success('اتضمّ '+n+' طالب ✅'); re(); }});
  });
  el.querySelector('[data-csv]')?.addEventListener('click',()=>{
    const head = ['الاسم','الكود','كود قديم','الصف','المرحلة','موبايل','ولي الأمر','المجموعات','في مجموعاتك','السناتر','الأساتذة','الحالة'];
    const body = rows.map(r=>[r.s.name,r.s.code||'',r.s.legacyCode||'',r.s.grade||'',r.s.stage||'',r.s.phone||'',r.s.parentPhone||'',
      r.gs.map(g=>g.name).join(' | '),r.myGs.map(g=>g.name).join(' | '),r.centers.join(' | '),r.teacherIds.map(D.tName).join(' | '),r.active?'نشط':'موقوف']);
    const csv = '\uFEFF'+[head,...body].map(x=>x.map(c=>'"'+String(c??'').replace(/"/g,'""')+'"').join(',')).join('\n');
    const u = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href=u; a.download='eduflow-students-'+new Date().toISOString().slice(0,10)+'.csv'; a.click();
    setTimeout(()=>URL.revokeObjectURL(u),1400); toast.success('اتنزّل '+rows.length+' طالب ⬇️');
  });
  paintAvatars(el).catch(()=>{});
}
function rowHTML(r,D,isDir){
  const s = r.s;
  const canEnrol = !D.readOnly && D.mine.some(g=>!(g.studentIds||[]).map(String).includes(String(s.id)));
  const acts = [];
  if(!D.readOnly){
    if(canEnrol) acts.push(`<button class="dr-b jade" data-enrol="${esc(s.id)}">➕ ضمّ</button>`);
    if(r.inMine) acts.push(`<button class="dr-b gh" data-manage="${esc(s.id)}">🗂️ إدارة</button>`);
    if(!r.gs.length) acts.push(`<button class="dr-b amber" data-newg="${esc(s.id)}">🏗️</button>`);
    acts.push(`<button class="dr-b gh" data-msg="${esc(s.id)}">💬</button>`);
  }
  acts.push(`<a class="dr-b gh" href="${pageUrl('student-profile.html')}?id=${encodeURIComponent(s.id)}" target="_blank" rel="noopener">📂</a>`);
  const pick = !D.readOnly?`<td><input type="checkbox" class="dr-pick" data-pick="${esc(s.id)}" ${state.picked.includes(s.id)?'checked':''}></td>`:'';
  const person = `<td data-th="الطالب"><div class="dr-p">${avatarHTML(s,{size:36})}<div><b>${esc(s.name)}</b><small>${esc(s.code||'مفيش كود')}${s.legacyCode?' · '+esc(s.legacyCode):''}${!r.active?' · ⏸️':''}</small></div></div></td>`;
  if(!isDir){
    const [cls,label] = REASON[r.reason];
    return `<tr class="${r.inMine?'mine':''} ${!r.active?'off':''}">${pick}${person}
      <td data-th="الصف">${esc(s.grade||'—')}</td>
      <td data-th="الحالة"><span class="dr-pill ${cls}">${label}</span></td>
      <td data-th="المرشحون">${r.candidates.length?r.candidates.slice(0,4).map(c=>`<span class="dr-cand ${c.inScope?(c.status==='removed'?'wn':'ok'):'bd'}" title="${esc(c.source)}">${esc(c.name||c.gid)}${c.center?' · '+esc(c.center):''}</span>`).join(''):'<span class="dr-g none">مفيش</span>'}</td>
      <td data-th="إجراءات"><div class="dr-acts">${acts.join('')}</div></td></tr>`;
  }
  return `<tr class="${r.inMine?'mine':''} ${!r.active?'off':''}">${pick}${person}
    <td data-th="الصف">${esc(s.grade||'—')}</td>
    <td data-th="المجموعات">${r.gs.length?r.gs.slice(0,4).map(g=>`<span class="dr-g ${D.mineIds.has(g.id)?'mine':''}">${esc(g.name)}</span>`).join('')+(r.gs.length>4?`<span class="dr-g">+${r.gs.length-4}</span>`:''):'<span class="dr-g none">مفيش مجموعة</span>'}</td>
    <td data-th="السنتر / الأستاذ"><div style="font-size:11px;line-height:1.65">${r.centers.length?'🏢 '+r.centers.map(esc).join(' · '):'—'}${r.teacherIds.length?'<br>🧑‍🏫 '+r.teacherIds.map(id=>esc(D.tName(id))).join(' · '):''}</div></td>
    <td data-th="إجراءات"><div class="dr-acts">${acts.join('')}</div></td></tr>`;
}
function enrolModal(sids,D,done){
  const students = sids.map(id=>repo.get('users',id)).filter(Boolean);
  const options = D.mine.filter(g=>sids.every(id=>!(g.studentIds||[]).map(String).includes(String(id))));
  if(!D.mine.length){ toast.warning('مفيش مجموعات في نطاقك'); return; }
  if(!options.length){ toast.info('الطلاب دول في كل مجموعاتك بالفعل'); return; }
  openModal({ title:'➕ ضمّ '+(students.length===1?students[0].name:students.length+' طالب'), wide:true, submitLabel:'ضمّ ✅',
    bodyHtml: modalNote('الطالب هيتربط بأستاذ المجموعة تلقائياً وممكن يكون في أكتر من مجموعة.')+
      `<div class="dr"><input class="input" id="emQ" placeholder="🔎 اسم المجموعة / السنتر / الصف…">
        <div class="dr-picklist" id="emList">${options.map(g=>`<label class="dr-pickrow"><input type="${students.length>1?'radio':'checkbox'}" name="emg" value="${esc(g.id)}"><span style="flex:1">${esc(g.name)}</span><small style="color:var(--mute)">${esc(g.grade||'')} · ${esc(g.center||'')} · ${(g.studentIds||[]).length} طالب</small></label>`).join('')}</div></div>`,
    onOpen:R=>R.querySelector('#emQ').addEventListener('input',e=>{ const k=norm(e.target.value); R.querySelectorAll('.dr-pickrow').forEach(x=>x.style.display=norm(x.textContent).includes(k)?'':'none'); }),
    onSubmit:(d,close,R)=>{
      const gids = [...R.querySelectorAll('#emList input:checked')].map(i=>i.value);
      if(!gids.length) throw new Error('اختار مجموعة');
      let n=0,fail=0;
      for(const s of students) for(const gid of gids){ try{ enrollStudent(s.id,gid,{source:'directory'}); n++; }catch{ fail++; } }
      close(true); confetti(90);
      toast.success('اتضمّ '+n+' اشتراك ✅'+(fail?' · '+fail+' فشل':''));
      done?.();
    }});
}
function manageModal(sid,D,done){
  const s = repo.get('users',sid);
  const render = R => {
    const box = R.querySelector('.efx-body') || R;
    const cur = D.mine.filter(g=>(repo.get('groups',g.id)?.studentIds||[]).map(String).includes(String(sid)));
    const out = D.mine.filter(g=>!(repo.get('groups',g.id)?.studentIds||[]).map(String).includes(String(sid)));
    box.innerHTML = `<div class="dr">
      <div class="dr-p" style="margin-bottom:12px">${avatarHTML(s,{size:48})}<div><b style="font-size:16px">${esc(s.name)}</b><small>${esc(s.code||'')} · ${esc(s.grade||'—')}</small></div></div>
      <div class="dr-note"><b>في مجموعاتك (${cur.length})</b></div>
      ${cur.length?cur.map(g=>`<div class="dr-pickrow"><span style="flex:1"><b>${esc(g.name)}</b><br><small style="color:var(--mute)">${esc(g.center||'')} · ${esc(g.grade||'')}</small></span><button class="dr-b rose" data-rm="${esc(g.id)}">➖ إزالة</button></div>`).join(''):'<div class="dr-empty">مش في أي مجموعة من مجموعاتك</div>'}
      ${out.length?`<div class="dr-note" style="margin-top:10px"><b>ضمّ لمجموعة تانية</b></div>
        <div class="dr-picklist">${out.map(g=>`<label class="dr-pickrow"><input type="checkbox" value="${esc(g.id)}" data-add><span style="flex:1">${esc(g.name)}</span><small style="color:var(--mute)">${esc(g.grade||'')} · ${esc(g.center||'')}</small></label>`).join('')}</div>
        <div class="dr-acts" style="margin-top:10px"><button class="dr-b jade" data-do-add>➕ ضمّ للمحدد</button></div>`:''}
    </div>`;
    paintAvatars(box,[s]).catch(()=>{});
    box.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{ try{ unenrollStudent(sid,b.dataset.rm); toast.info('اتشال'); render(R); done?.(); }catch(e){ toast.error(e.message); } });
    box.querySelector('[data-do-add]')?.addEventListener('click',()=>{
      const gids = [...box.querySelectorAll('[data-add]:checked')].map(i=>i.value);
      if(!gids.length){ toast.warning('اختار مجموعة'); return; }
      let n=0; for(const gid of gids){ try{ enrollStudent(sid,gid,{source:'dir-manage'}); n++; }catch(e){ toast.error(e.message); } }
      confetti(70); toast.success('اتضمّ لـ'+n+' مجموعة ✅'); render(R); done?.();
    });
  };
  openModal({ title:'🗂️ إدارة مجموعات الطالب', wide:true, submitLabel:false, bodyHtml:'<div></div>', onOpen:render });
}
function createGroupModal(sids,D,done){
  const me = D.me;
  const cs = centers.activeCenters();
  if(!cs.length){ toast.warning('ضيف سنتر الأول'); return; }
  const first = sids.length ? repo.get('users',sids[0]) : null;
  const grade = first?.grade || state.f.grade || gradesOf('ثانوي')[0];
  const stage = first?.stage || (grade.includes('ابتدائي')?'ابتدائي':grade.includes('إعدادي')?'إعدادي':'ثانوي');
  const centerName = state.f.center || first?.center || cs[0].name;
  const teacherId = me.role==='teacher'?me.id:(me.role==='assistant'?getAssignment(me.id):(state.f.teacher||D.teachers[0]?.id||''));
  const share = centers.shareOf(centers.getCenterByName(centerName), stage);
  openModal({ title:'🏗️ مجموعة جديدة'+(sids.length?' + ضمّ '+sids.length:''), wide:true, submitLabel:sids.length?'إنشاء وضمّ ✅':'إنشاء',
    bodyHtml:(sids.length?modalNote('هتتعمل المجموعة ويتضمّ <b class="num">'+sids.length+'</b> طالب ويتربطوا بأستاذها تلقائياً.'):'')+
      textField('اسم المجموعة','name','text',grade?grade+' — ':'',true)+
      `<div class="rg-two">${selectField('السنتر','center',cs.map(c=>c.name),centerName)}${selectField('الأستاذ','teacherId',D.teachers.map(t=>({value:t.id,label:t.name})),teacherId)}</div>`+
      `<div class="rg-two">${selectField('المرحلة','stage',STAGES,stage)}${selectField('الصف','grade',gradesOf(stage),grade)}</div>`+
      `<div class="rg-two">${selectField('المدة','duration',[{value:60,label:'60 د — 8 حصص · موعدين'},{value:120,label:'120 د — 4 حصص · موعد'}],60)}${textField('سعر الطالب (ج)','fee','number',share+80,true)}</div>`+
      `<div class="hub-slots"><div class="hub-slot"><label>الموعد الأول</label>${selectField('اليوم','day1',dayOpts,'Saturday')}${textField('الساعة','time1','time','16:00',true)}</div>
        <div class="hub-slot" id="drS2"><label>الموعد التاني</label>${selectField('اليوم','day2',dayOpts,'Tuesday')}${textField('الساعة','time2','time','16:00',true)}</div></div>`+
      textField('العدد المتوقع (اختياري)','expected','number',sids.length||''),
    onOpen:R=>{
      const sync = () => { R.querySelector('#drS2').style.display = Number(R.querySelector('#f_duration').value)===60?'':'none'; };
      R.querySelector('#f_duration').onchange = sync;
      R.querySelector('#f_stage').onchange = () => { R.querySelector('#f_grade').innerHTML = gradesOf(R.querySelector('#f_stage').value).map(x=>`<option>${esc(x)}</option>`).join(''); };
      sync();
    },
    onSubmit:(d,close,R)=>{
      if(!validateRequired(R))return;
      const schedules = [{day:d.day1,time:d.time1}];
      if(Number(d.duration)===60){ if(d.day2===d.day1&&d.time2===d.time1) throw new Error('الموعدين لازم يختلفوا'); schedules.push({day:d.day2,time:d.time2}); }
      const fee = Number(d.fee)||0;
      if(!(fee>0)) throw new Error('سعر الطالب لازم أكبر من صفر');
      const saved = groups.saveGroup({ name:d.name, center:d.center, teacherId:d.teacherId, stage:d.stage, grade:d.grade,
        monthlyFee:fee, feeMode:'total', duration:Number(d.duration), expectedStudents:Number(d.expected)||sids.length||0, warnAt:4, schedules });
      let n=0; for(const id of sids){ try{ enrollStudent(id,saved.id,{source:'dir-new-group'}); n++; }catch{} }
      close(true); confetti(130);
      toast.success('اتعملت «'+saved.name+'»'+(n?' واتضمّ '+n+' طالب':'')+' ✅');
      state.picked=[]; done?.();
    }});
}
export default mountEnrollFix;