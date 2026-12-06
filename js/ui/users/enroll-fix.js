// Student Directory — the platform-wide student database for assistant/teacher/admin.
// Search any student by full three-part name (or code/phone), see every group he's in,
// and enrol him into YOUR groups. Second tab keeps the missing-group repair tools.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, openMessageChooser } from '../components/people.js';
import { groupsInScope, enrollStudent, unenrollStudent, getAssignment } from '../../domain/assignments.js';
import * as groups from '../../domain/groups.js';
import * as centers from '../../domain/centers.js';
import * as attendance from '../../domain/attendance.js';
import * as payments from '../../domain/payments.js';
import * as points from '../../domain/points.js';
import { DAYS, fmt12 } from '../../domain/schedule.js';
import { STAGES, gradesOf } from '../components/filters.js';

const FK = 'eduflow_directory_filters';
const defaults = { tab: 'all', q: '', center: '', teacher: '', grade: '', stage: '', status: 'all', sort: 'name' };
const load = () => { try { return { ...defaults, ...JSON.parse(localStorage.getItem(FK) || '{}'), q: '' }; } catch { return { ...defaults }; } };
const state = { f: load(), picked: [], limit: 200 };
const persist = () => { try { localStorage.setItem(FK, JSON.stringify({ center: state.f.center, teacher: state.f.teacher, grade: state.f.grade, stage: state.f.stage, status: state.f.status, sort: state.f.sort })); } catch {} };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const dayOpts = DAYS.map(d => ({ value: d.en, label: d.ar }));
const norm = s => String(s ?? '').toLowerCase()
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
  .replace(/ة/g, 'ه').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[^\w\u0600-\u06FF\s]/g, ' ').replace(/\s+/g, ' ').trim();
const tokens = s => norm(s).split(' ').filter(Boolean);
const matches = (name, q) => { const t = tokens(q); if(!t.length) return true; const n = norm(name); return t.every(x => n.includes(x)); };
const archive = col => { const a = repo.get('legacyArchive', col); return Array.isArray(a?.docs) ? a.docs : []; };

const CSS = `
.sd-dir{--a:#7b7bf3;--b:#a5a5ff;--ok:#22c55e;--wn:#f59e0b;--bd:#ef4444;--nf:#3b82f6}
.sd-dir .db-bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:var(--surface,rgba(30,41,59,.55));
  border:1px solid var(--border,rgba(148,163,184,.18));border-radius:15px;padding:12px 14px;margin-bottom:12px;backdrop-filter:blur(10px)}
.sd-dir .db-search{flex:2 1 260px;min-width:200px;position:relative}
.sd-dir .db-search input{width:100%;padding:12px 40px 12px 14px;border-radius:12px;border:1px solid var(--border,rgba(148,163,184,.22));
  background:var(--input-bg,rgba(15,23,42,.65));color:var(--text,#f1f5f9);font-family:inherit;font-size:14px;font-weight:700}
.sd-dir .db-search input:focus{outline:none;border-color:var(--a);box-shadow:0 0 0 3px rgba(123,123,243,.18)}
.sd-dir .db-search .ic{position:absolute;inset-inline-end:13px;top:50%;transform:translateY(-50%);font-size:15px;opacity:.6;pointer-events:none}
.sd-dir .db-bar select{padding:10px 12px;border-radius:11px;border:1px solid var(--border,rgba(148,163,184,.2));
  background:var(--input-bg,rgba(15,23,42,.6));color:var(--text,#f1f5f9);font-family:inherit;font-size:12.5px;font-weight:700;max-width:190px}
.sd-dir .db-tabs{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:12px}
.sd-dir .db-tab{padding:10px 17px;border-radius:99px;border:1px solid var(--border,rgba(148,163,184,.2));
  background:var(--surface-solid,#0f172a);color:var(--text-2,#cbd5e1);font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;transition:.16s}
.sd-dir .db-tab:hover{border-color:var(--a);color:var(--b)}
.sd-dir .db-tab.on{background:linear-gradient(135deg,var(--a),#6d6df2);color:#fff;border-color:transparent;box-shadow:0 8px 20px rgba(109,109,242,.28)}
.sd-dir .db-scope{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:800;padding:5px 13px;border-radius:99px;
  background:linear-gradient(135deg,rgba(123,123,243,.2),rgba(34,211,238,.1));border:1px solid rgba(123,123,243,.4);color:var(--b)}
.sd-dir .db-bulk{display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:linear-gradient(120deg,rgba(123,123,243,.13),rgba(34,211,238,.06));
  border:1px solid rgba(123,123,243,.38);border-radius:14px;padding:11px 14px;margin-bottom:12px}
.sd-dir .db-all{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:800;cursor:pointer}
.sd-dir .db-all input,.sd-dir .db-pick{width:17px;height:17px;accent-color:var(--a);cursor:pointer}
.sd-dir .db-tbl{border:1px solid var(--border,rgba(148,163,184,.18));border-radius:15px;overflow:auto;max-height:64vh;background:var(--surface-solid,#0f172a)}
.sd-dir .db-tbl::-webkit-scrollbar{width:10px;height:10px}
.sd-dir .db-tbl::-webkit-scrollbar-track{background:rgba(123,123,243,.07);border-radius:99px}
.sd-dir .db-tbl::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--a),var(--b));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.sd-dir .db-tbl::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--b),#22d3ee);background-clip:padding-box}
.sd-dir .db-tbl table{width:100%;border-collapse:collapse;font-size:12.5px}
.sd-dir .db-tbl th{background:linear-gradient(180deg,rgba(123,123,243,.2),rgba(123,123,243,.1));padding:11px 10px;text-align:start;
  font-size:10.5px;font-weight:800;position:sticky;top:0;z-index:2;white-space:nowrap;border-bottom:1px solid var(--border,rgba(148,163,184,.2))}
.sd-dir .db-tbl td{padding:10px;border-top:1px solid var(--border,rgba(148,163,184,.12));vertical-align:middle}
.sd-dir .db-tbl tr:hover td{background:rgba(123,123,243,.05)}
.sd-dir .db-tbl tr.mine td{background:rgba(34,197,94,.045)}
.sd-dir .db-tbl tr.off td{opacity:.6}
.sd-dir .db-person{display:flex;align-items:center;gap:9px;min-width:0}
.sd-dir .db-person b{display:block;font-size:13px;line-height:1.4}
.sd-dir .db-person small{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:10px;color:var(--muted,#94a3b8)}
.sd-dir .db-g{display:inline-flex;align-items:center;gap:4px;font-size:9.5px;font-weight:800;padding:2px 8px;border-radius:99px;margin:1px;
  background:rgba(148,163,184,.14);color:var(--text-2,#cbd5e1);border:1px solid var(--border,rgba(148,163,184,.2))}
.sd-dir .db-g.mine{background:rgba(34,197,94,.16);color:var(--ok);border-color:rgba(34,197,94,.4)}
.sd-dir .db-g.none{background:rgba(239,68,68,.14);color:var(--bd);border-color:rgba(239,68,68,.35)}
.sd-dir .db-n{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.sd-dir .db-acts{display:flex;gap:5px;flex-wrap:wrap}
.sd-dir .db-b{display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:7px 11px;border-radius:9px;border:none;
  background:linear-gradient(135deg,var(--a),#6d6df2);color:#fff;font-family:inherit;font-size:11px;font-weight:800;cursor:pointer;
  transition:transform .15s,box-shadow .15s;text-decoration:none!important;white-space:nowrap}
.sd-dir .db-b:hover{transform:translateY(-2px);box-shadow:0 8px 18px rgba(123,123,243,.3)}
.sd-dir .db-b.ok{background:linear-gradient(135deg,#22c55e,#16a34a)}
.sd-dir .db-b.wn{background:linear-gradient(135deg,#f59e0b,#d97706)}
.sd-dir .db-b.gh{background:var(--surface,rgba(30,41,59,.6));border:1px solid var(--border,rgba(148,163,184,.24));color:var(--text-2,#cbd5e1)}
.sd-dir .db-b.gh:hover{border-color:var(--b);color:var(--b)}
.sd-dir .db-more{display:flex;align-items:center;justify-content:center;gap:10px;padding:13px;font-size:12px;color:var(--muted,#94a3b8);flex-wrap:wrap}
.sd-dir .db-empty{text-align:center;padding:38px 18px;color:var(--muted,#94a3b8);font-size:13px}
.sd-dir .db-empty i{font-style:normal;font-size:38px;display:block;margin-bottom:9px}
.sd-dir .db-ro{display:flex;align-items:center;gap:9px;background:rgba(99,102,241,.1);border:1px solid rgba(99,102,241,.32);
  border-radius:12px;padding:10px 14px;margin-bottom:12px;font-size:12px;font-weight:700;color:var(--text-2,#cbd5e1);line-height:1.7}
.sd-dir .db-ro b{color:var(--b)}
.sd-dir .db-cand{display:inline-flex;align-items:center;gap:4px;font-size:9.5px;font-weight:800;padding:2px 8px;border-radius:99px;margin:1px}
.sd-dir .db-cand.ok{background:rgba(34,197,94,.14);color:var(--ok);border:1px solid rgba(34,197,94,.35)}
.sd-dir .db-cand.bd{background:rgba(239,68,68,.14);color:var(--bd);border:1px solid rgba(239,68,68,.35)}
.sd-dir .db-cand.wn{background:rgba(245,158,11,.14);color:var(--wn);border:1px solid rgba(245,158,11,.35)}
@media (max-width:900px){.sd-dir .db-tbl{max-height:none}}
@media (max-width:640px){
  .sd-dir .db-bar select{max-width:100%;flex:1 1 calc(50% - 5px)}
  .sd-dir .db-tbl table,.sd-dir .db-tbl thead,.sd-dir .db-tbl tbody,.sd-dir .db-tbl tr,.sd-dir .db-tbl td{display:block;width:100%}
  .sd-dir .db-tbl thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  .sd-dir .db-tbl tr{border:1px solid var(--border,rgba(148,163,184,.18));border-radius:13px;padding:11px 13px;margin-bottom:9px;background:var(--surface,rgba(30,41,59,.5))}
  .sd-dir .db-tbl td{border:none!important;padding:5px 0!important;display:flex;align-items:center;justify-content:space-between;gap:10px}
  .sd-dir .db-tbl td[data-th]::before{content:attr(data-th);font-size:10px;font-weight:800;color:var(--muted,#94a3b8);flex:none}
  .sd-dir .db-tbl td:not([data-th])::before{content:none}
  .sd-dir .db-acts{width:100%;justify-content:flex-end}
  .sd-dir .db-b{flex:1 1 auto}
}
`;
function css(){ if(document.getElementById('sdDirCss')) return; const s = document.createElement('style'); s.id = 'sdDirCss'; s.textContent = CSS; document.head.appendChild(s); }

function build(){
  const me = auth.getCurrentUser();
  const readOnly = me?.role === 'admin';
  const mine = groupsInScope(me);
  const mineIds = new Set(mine.map(g => g.id));
  const allGroups = repo.list('groups');
  const gById = new Map(allGroups.map(g => [g.id, g]));
  const teachers = repo.query('users', u => u.role === 'teacher');
  const tName = id => repo.get('users', id)?.name || '';
  const allCenters = [...new Set(allGroups.map(g => g.center).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const allGrades = [...new Set(allGroups.map(g => g.grade).filter(Boolean))];
  const students = repo.query('users', u => u.role === 'student');
  const rows = students.map(s => {
    const gs = allGroups.filter(g => Array.isArray(g.studentIds) && g.studentIds.map(String).includes(String(s.id)));
    const myGs = gs.filter(g => mineIds.has(g.id));
    const att = attendance.studentAllStats(s.id);
    let due = 0;
    for(const g of gs) for(const r of payments.dueMonths(s.id, g)) due += num(r.rem);
    return {
      s, gs, myGs,
      inMine: myGs.length > 0,
      centers: [...new Set(gs.map(g => g.center).filter(Boolean))],
      teacherIds: [...new Set(gs.map(g => g.teacherId).filter(Boolean))],
      att: num(att.pct), sessions: num(att.sessions),
      pts: points.pointsBalance(s.id), due: Math.round(due),
      active: s.active !== false
    };
  });
  return { me, readOnly, mine, mineIds, gById, teachers, tName, allCenters, allGrades, rows };
}
function applyFilters(D){
  const f = state.f;
  let rows = D.rows;
  if(f.center) rows = rows.filter(r => r.centers.includes(f.center) || (!r.centers.length && (r.s.center || '') === f.center));
  if(f.teacher) rows = rows.filter(r => r.teacherIds.includes(f.teacher));
  if(f.grade) rows = rows.filter(r => (r.s.grade || '') === f.grade);
  if(f.stage) rows = rows.filter(r => (r.s.stage || '') === f.stage);
  if(f.status === 'mine') rows = rows.filter(r => r.inMine);
  else if(f.status === 'notmine') rows = rows.filter(r => !r.inMine);
  else if(f.status === 'nogroup') rows = rows.filter(r => !r.gs.length);
  else if(f.status === 'inactive') rows = rows.filter(r => !r.active);
  else if(f.status === 'dues') rows = rows.filter(r => r.due > 0);
  if(f.q){
    const q = f.q.trim();
    const k = norm(q);
    rows = rows.filter(r => matches(r.s.name, q)
      || norm(r.s.code).includes(k) || norm(r.s.legacyCode).includes(k)
      || String(r.s.phone || '').includes(q) || String(r.s.parentPhone || '').includes(q)
      || norm(r.s.school).includes(k));
  }
  const by = {
    name: (a, b) => String(a.s.name).localeCompare(String(b.s.name), 'ar'),
    att: (a, b) => a.att - b.att,
    pts: (a, b) => b.pts - a.pts,
    due: (a, b) => b.due - a.due,
    groups: (a, b) => a.gs.length - b.gs.length,
    recent: (a, b) => num(b.s.createdAt) - num(a.s.createdAt)
  };
  return [...rows].sort(by[f.sort] || by.name);
}
function repairRows(D){
  const liveEn = repo.list('enrollments');
  const arcEn = archive('enrollments'), arcUsers = archive('users'), arcGroups = archive('groups');
  const arcById = new Map(arcUsers.map(u => [String(u.id), u]));
  return D.rows.filter(r => !r.gs.length).map(r => {
    const s = r.s;
    const cand = new Map();
    const add = (gid, source, status) => {
      const id = String(gid || '').trim(); if(!id) return;
      const g = D.gById.get(id);
      const rec = { gid: id, name: g?.name || null, center: g?.center || '', inScope: D.mineIds.has(id), exists: !!g, source, status: status || 'active' };
      const prev = cand.get(id);
      if(!prev) cand.set(id, rec); else { prev.source += ' + ' + source; if(status === 'removed') prev.status = 'removed'; }
    };
    liveEn.filter(e => e.studentId === s.id).forEach(e => add(e.groupId, 'اشتراكات', e.status));
    arcEn.filter(e => String(e.studentId) === s.id).forEach(e => add(e.groupId, 'أرشيف', e.status));
    const au = arcById.get(s.id);
    if(Array.isArray(au?.enrollments)) au.enrollments.forEach(e => add(typeof e === 'string' ? e : e?.groupId, 'مستند الطالب'));
    if(au?.groupId) add(au.groupId, 'مستند الطالب');
    arcGroups.filter(g => (Array.isArray(g.studentIds) ? g.studentIds : Array.isArray(g.students) ? g.students : []).some(x => String(typeof x === 'string' ? x : x?.id || x?.studentId) === s.id))
      .forEach(g => add(g.id, 'مستند المجموعة'));
    const list = [...cand.values()];
    const usable = list.filter(c => c.inScope && c.status !== 'removed');
    return { ...r, candidates: list, usable, reason: usable.length ? 'ready' : list.length ? (list.every(c => c.status === 'removed') ? 'removed' : 'missing') : 'none' };
  });
}
const REASON = { ready: ['ok', 'جاهز للضم'], missing: ['bd', 'مجموعة مش موجودة'], removed: ['wn', 'اشتراك ملغي'], none: ['wn', 'مفيش مصدر'] };

export async function mountEnrollFix(el, opts = {}){
  css();
  const D = build();
  const isDir = state.f.tab !== 'repair';
  const rows = isDir ? applyFilters(D) : repairRows(D).filter(r => {
    if(state.f.q) return matches(r.s.name, state.f.q) || norm(r.s.code).includes(norm(state.f.q));
    return true;
  });
  const visible = rows.slice(0, state.limit);
  const ids = new Set(rows.map(r => r.s.id));
  state.picked = state.picked.filter(id => ids.has(id));
  const repair = repairRows(D);
  const scope = [state.f.center && '🏢 ' + state.f.center, state.f.teacher && '🧑‍🏫 ' + D.tName(state.f.teacher), state.f.grade && '🎓 ' + state.f.grade].filter(Boolean).join(' · ') || 'كل المنصة';
  const counts = {
    total: D.rows.length,
    mine: D.rows.filter(r => r.inMine).length,
    noGroup: D.rows.filter(r => !r.gs.length).length,
    inactive: D.rows.filter(r => !r.active).length,
    ready: repair.filter(r => r.reason === 'ready').length,
    single: repair.filter(r => r.reason === 'ready' && r.usable.length === 1).length
  };

  el.innerHTML = `<div class="sd-dir">
    <div class="pg-head"><div><h2>🗃️ قاعدة بيانات الطلاب</h2><p class="pg-sub">كل طلاب المنصة — دوّر بالاسم الثلاثي أو الكود أو الموبايل وضُمّ أي طالب لمجموعاتك</p></div>
      <div class="hub-row-actions"><span class="db-scope">${esc(scope)}</span>
        ${!D.readOnly && counts.single && !isDir ? `<button class="db-b ok" data-bulk-ready>⚡ ضمّ الجاهزين (${counts.single})</button>` : ''}
        ${!D.readOnly ? '<button class="db-b wn" data-new-group>➕ مجموعة</button>' : ''}
        <button class="db-b gh" data-csv>⬇️ CSV</button></div></div>

    ${D.readOnly ? '<div class="db-ro"><span>🛡️</span><span><b>اطلاع فقط</b> — الأدمن يشوف قاعدة البيانات كاملة. الضمّ والإزالة من حساب الأسست أو الأستاذ.</span></div>' : ''}
    ${!D.readOnly && !D.mine.length ? '<div class="db-ro" style="background:rgba(245,158,11,.1);border-color:rgba(245,158,11,.35)"><span>⚠️</span><span>مفيش مجموعات في نطاقك — اعمل مجموعة أو كلّم الأدمن يربطك بأستاذ.</span></div>' : ''}

    <div class="kpi-grid">
      <div class="kpi"><span class="ico">🗃️</span><div class="v num">${fmt(counts.total)}</div><div class="l">إجمالي الطلاب</div></div>
      <div class="kpi is-ok"><span class="ico">✅</span><div class="v num">${fmt(counts.mine)}</div><div class="l">في مجموعاتك</div></div>
      <div class="kpi ${counts.noGroup ? 'is-warn' : 'is-ok'}"><span class="ico">🔗</span><div class="v num">${fmt(counts.noGroup)}</div><div class="l">من غير أي مجموعة</div></div>
      <div class="kpi"><span class="ico">📚</span><div class="v num">${fmt(D.mine.length)}</div><div class="l">مجموعاتك</div></div>
      <div class="kpi ${counts.inactive ? 'is-warn' : ''}"><span class="ico">⏸️</span><div class="v num">${fmt(counts.inactive)}</div><div class="l">موقوف</div></div>
    </div>

    <div class="db-tabs">
      <button class="db-tab ${isDir ? 'on' : ''}" data-tab="all">🗃️ كل الطلاب (${fmt(counts.total)})</button>
      <button class="db-tab ${!isDir ? 'on' : ''}" data-tab="repair">🔧 محتاجين ربط (${fmt(counts.noGroup)})</button>
    </div>

    <div class="db-bar">
      <div class="db-search"><span class="ic">🔎</span><input id="dbQ" placeholder="اكتب الاسم الثلاثي… مثال: أحمد محمد علي" value="${esc(state.f.q)}" autocomplete="off"></div>
      <select id="dbCenter"><option value="">🏢 كل السناتر</option>${D.allCenters.map(c => `<option ${state.f.center === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <select id="dbTeacher"><option value="">🧑‍🏫 كل الأساتذة</option>${D.teachers.map(t => `<option value="${esc(t.id)}" ${state.f.teacher === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
      <select id="dbGrade"><option value="">🎓 كل الصفوف</option>${D.allGrades.map(g => `<option ${state.f.grade === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
      <select id="dbStatus">
        <option value="all">كل الحالات</option>
        <option value="mine" ${state.f.status === 'mine' ? 'selected' : ''}>في مجموعاتك</option>
        <option value="notmine" ${state.f.status === 'notmine' ? 'selected' : ''}>مش في مجموعاتك</option>
        <option value="nogroup" ${state.f.status === 'nogroup' ? 'selected' : ''}>من غير مجموعة</option>
        <option value="dues" ${state.f.status === 'dues' ? 'selected' : ''}>عليه مستحقات</option>
        <option value="inactive" ${state.f.status === 'inactive' ? 'selected' : ''}>موقوف</option>
      </select>
      <select id="dbSort">
        <option value="name">الاسم</option>
        <option value="att" ${state.f.sort === 'att' ? 'selected' : ''}>الأقل حضور</option>
        <option value="pts" ${state.f.sort === 'pts' ? 'selected' : ''}>الأعلى نقاط</option>
        <option value="due" ${state.f.sort === 'due' ? 'selected' : ''}>الأكثر مستحقات</option>
        <option value="groups" ${state.f.sort === 'groups' ? 'selected' : ''}>الأقل مجموعات</option>
        <option value="recent" ${state.f.sort === 'recent' ? 'selected' : ''}>الأحدث تسجيلاً</option>
      </select>
      <button class="db-b gh" data-clear>↩️ مسح</button>
    </div>

    ${!D.readOnly && rows.length ? `<div class="db-bulk">
      <label class="db-all"><input type="checkbox" id="dbAll" ${state.picked.length && state.picked.length === rows.length ? 'checked' : ''}><span>تحديد الكل (${fmt(rows.length)})</span></label>
      <span class="chip info num">${state.picked.length} محدّد</span><span style="flex:1"></span>
      ${state.picked.length ? `<button class="db-b ok" data-enrol-picked>➕ ضمّ المحدّدين لمجموعة</button>
        <button class="db-b gh" data-msg-picked>💬 رسالة</button>` : ''}
    </div>` : ''}

    ${visible.length ? `<div class="db-tbl"><table><thead><tr>
      ${!D.readOnly ? '<th></th>' : ''}<th>الطالب</th><th>الصف</th>${isDir ? '<th>المجموعات</th><th>السنتر / الأستاذ</th><th>حضور</th><th>نقاط</th><th>متبقي</th>' : '<th>الحالة</th><th>المرشحون</th>'}<th>إجراءات</th>
    </tr></thead><tbody>${visible.map(r => rowHTML(r, D, isDir)).join('')}</tbody></table>
    ${rows.length > visible.length ? `<div class="db-more">معروض ${fmt(visible.length)} من ${fmt(rows.length)}<button class="db-b gh" data-more>⬇️ اعرض 200 كمان</button><span>أو ضيّق البحث</span></div>` : ''}</div>`
      : `<div class="db-tbl"><div class="db-empty"><i>${isDir ? '🔎' : '🎉'}</i>${isDir ? 'مفيش طالب مطابق للبحث والفلاتر' : 'كل الطلاب مربوطين بمجموعات'}</div></div>`}
  </div>`;

  const re = () => mountEnrollFix(el, opts);
  const setF = (k, v) => { state.f[k] = v; state.picked = []; state.limit = 200; persist(); re(); };
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.f.tab = b.dataset.tab; state.picked = []; state.limit = 200; re(); });
  const qi = el.querySelector('#dbQ');
  let t = 0;
  qi.oninput = () => {
    clearTimeout(t);
    const v = qi.value, caret = qi.selectionStart;
    t = setTimeout(() => {
      state.f.q = v; state.limit = 200; re();
      const n = el.querySelector('#dbQ');
      if(n){ n.focus({ preventScroll: true }); try { n.setSelectionRange(caret, caret); } catch {} }
    }, 200);
  };
  qi.onkeydown = e => { if(e.key === 'Escape'){ qi.value = ''; state.f.q = ''; re(); } };
  el.querySelector('#dbCenter').onchange = e => setF('center', e.target.value);
  el.querySelector('#dbTeacher').onchange = e => setF('teacher', e.target.value);
  el.querySelector('#dbGrade').onchange = e => setF('grade', e.target.value);
  el.querySelector('#dbStatus').onchange = e => setF('status', e.target.value);
  el.querySelector('#dbSort').onchange = e => setF('sort', e.target.value);
  el.querySelector('[data-clear]').onclick = () => { state.f = { ...defaults }; state.picked = []; state.limit = 200; persist(); re(); };
  el.querySelector('[data-more]')?.addEventListener('click', () => { state.limit += 200; re(); });
  el.querySelector('#dbAll')?.addEventListener('change', e => { state.picked = e.target.checked ? rows.map(r => r.s.id) : []; re(); });
  el.querySelectorAll('[data-pick]').forEach(i => i.onchange = () => { const id = i.dataset.pick; const k = state.picked.indexOf(id); k >= 0 ? state.picked.splice(k, 1) : state.picked.push(id); re(); });
  el.querySelectorAll('[data-enrol]').forEach(b => b.onclick = () => enrolModal([b.dataset.enrol], D, re));
  el.querySelectorAll('[data-manage]').forEach(b => b.onclick = () => manageModal(b.dataset.manage, D, re));
  el.querySelectorAll('[data-newg]').forEach(b => b.onclick = () => createGroupModal([b.dataset.newg], D, re));
  el.querySelectorAll('[data-msg]').forEach(b => b.onclick = () => {
    const s = repo.get('users', b.dataset.msg);
    const g = D.mine.find(x => (x.studentIds || []).includes(s.id));
    try { openMessageChooser(s, { groupId: g?.id || null }); }
    catch { const ph = String(s.phone || s.parentPhone || '').replace(/\D/g, ''); if(ph) window.open('https://wa.me/' + (ph.startsWith('0') ? '2' + ph : ph), '_blank', 'noopener'); }
  });
  el.querySelector('[data-enrol-picked]')?.addEventListener('click', () => enrolModal([...state.picked], D, () => { state.picked = []; re(); }));
  el.querySelector('[data-msg-picked]')?.addEventListener('click', () => {
    const list = state.picked.map(id => repo.get('users', id)).filter(Boolean);
    openModal({ title: '💬 رسالة لـ' + list.length + ' طالب', wide: true, submitLabel: '📨 ابعت',
      bodyHtml: modalNote('هتتبعت رسالة فردية لكل طالب محدّد (مش جروب).') + textareaField('نص الرسالة', 'text', 'أهلاً {name} 👋…', 4, true),
      onSubmit: (d, close, R) => {
        if(!validateRequired(R)) return;
        let n = 0;
        for(const s of list){
          const id = 'nt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
          repo.set('notifications', id, { id, targetUserId: s.id, title: '💬 رسالة من ' + (D.me?.name || 'الإدارة'), message: d.text.replace(/\{name\}/g, s.name.split(' ')[0]), type: 'info', priority: 'high', meta: { event: 'message:custom', section: 'home' }, read: false, reads: {}, at: Date.now() });
          n++;
        }
        EventBus.publish('notify:changed', {});
        close(true); confetti(60); toast.success('اتبعتت لـ' + n + ' طالب ✅');
      } });
  });
  el.querySelector('[data-new-group]')?.addEventListener('click', () => createGroupModal([], D, re));
  el.querySelector('[data-bulk-ready]')?.addEventListener('click', () => {
    const targets = repair.filter(r => r.reason === 'ready' && r.usable.length === 1);
    openModal({ title: '⚡ ضمّ الجاهزين', bodyHtml: modalNote('هيتم ضم <b class="num">' + targets.length + '</b> طالب كل واحد لمجموعته الوحيدة اللي لقيناها، وربطه بأستاذها تلقائياً.'), submitLabel: 'ضمّ الكل',
      onSubmit: (d, close) => {
        let n = 0;
        for(const r of targets){ try { enrollStudent(r.s.id, r.usable[0].gid, { source: 'dir-bulk' }); n++; } catch {} }
        close(true); confetti(130); toast.success('اتضمّ ' + n + ' طالب ✅'); re();
      } });
  });
  el.querySelector('[data-csv]')?.addEventListener('click', () => {
    const head = ['الاسم','الكود','كود قديم','الصف','المرحلة','موبايل','ولي الأمر','المجموعات','في مجموعاتك','السناتر','الأساتذة','حضور%','نقاط','متبقي','الحالة'];
    const body = rows.map(r => [r.s.name, r.s.code || '', r.s.legacyCode || '', r.s.grade || '', r.s.stage || '', r.s.phone || '', r.s.parentPhone || '',
      r.gs.map(g => g.name).join(' | '), r.myGs.map(g => g.name).join(' | '), r.centers.join(' | '), r.teacherIds.map(D.tName).join(' | '), r.att, r.pts, r.due, r.active ? 'نشط' : 'موقوف']);
    const csv = '\uFEFF' + [head, ...body].map(x => x.map(c => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
    const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = u; a.download = 'eduflow-students-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1400); toast.success('اتنزّل ' + rows.length + ' طالب ⬇️');
  });
}
function rowHTML(r, D, isDir){
  const s = r.s;
  const canEnrol = !D.readOnly && D.mine.some(g => !(g.studentIds || []).includes(s.id));
  const acts = [];
  if(!D.readOnly){
    if(canEnrol) acts.push(`<button class="db-b ok" data-enrol="${esc(s.id)}">➕ ضمّ</button>`);
    if(r.inMine) acts.push(`<button class="db-b gh" data-manage="${esc(s.id)}">🗂️ إدارة</button>`);
    if(!r.gs.length) acts.push(`<button class="db-b wn" data-newg="${esc(s.id)}">🏗️ مجموعة</button>`);
    acts.push(`<button class="db-b gh" data-msg="${esc(s.id)}">💬</button>`);
  }
  acts.push(`<a class="db-b gh" href="${pageUrl('student-profile.html')}?id=${encodeURIComponent(s.id)}" target="_blank" rel="noopener">📂</a>`);
  const pick = !D.readOnly ? `<td><input type="checkbox" class="db-pick" data-pick="${esc(s.id)}" ${state.picked.includes(s.id) ? 'checked' : ''}></td>` : '';
  const person = `<td data-th="الطالب"><div class="db-person">${avatarHTML(s, { size: 36 })}<div><b>${esc(s.name)}</b><small>${esc(s.code || 'مفيش كود')}${s.legacyCode ? ' · ' + esc(s.legacyCode) : ''}${!r.active ? ' · ⏸️' : ''}</small></div></div></td>`;
  if(!isDir){
    const [cls, label] = REASON[r.reason];
    return `<tr class="${r.inMine ? 'mine' : ''} ${!r.active ? 'off' : ''}">${pick}${person}
      <td data-th="الصف">${esc(s.grade || '—')}</td>
      <td data-th="الحالة"><span class="db-g ${cls === 'ok' ? 'mine' : 'none'}">${label}</span></td>
      <td data-th="المرشحون">${r.candidates.length ? r.candidates.slice(0, 4).map(c => `<span class="db-cand ${c.inScope ? (c.status === 'removed' ? 'wn' : 'ok') : 'bd'}" title="${esc(c.source)}">${esc(c.name || c.gid)}${c.center ? ' · ' + esc(c.center) : ''}</span>`).join('') : '<span class="db-g none">مفيش</span>'}</td>
      <td data-th="إجراءات"><div class="db-acts">${acts.join('')}</div></td></tr>`;
  }
  return `<tr class="${r.inMine ? 'mine' : ''} ${!r.active ? 'off' : ''}">${pick}${person}
    <td data-th="الصف">${esc(s.grade || '—')}</td>
    <td data-th="المجموعات">${r.gs.length ? r.gs.slice(0, 4).map(g => `<span class="db-g ${D.mineIds.has(g.id) ? 'mine' : ''}">${esc(g.name)}</span>`).join('') + (r.gs.length > 4 ? `<span class="db-g">+${r.gs.length - 4}</span>` : '') : '<span class="db-g none">مفيش مجموعة</span>'}</td>
    <td data-th="السنتر / الأستاذ"><div style="font-size:11px;line-height:1.6">${r.centers.length ? '🏢 ' + r.centers.map(esc).join(' · ') : '—'}${r.teacherIds.length ? '<br>🧑‍🏫 ' + r.teacherIds.map(id => esc(D.tName(id))).join(' · ') : ''}</div></td>
    <td data-th="حضور"><b class="db-n" style="color:${r.att >= 80 ? '#22c55e' : r.att >= 50 ? '#f59e0b' : '#ef4444'}">${r.att}%</b></td>
    <td data-th="نقاط"><b class="db-n">${fmt(r.pts)}</b></td>
    <td data-th="متبقي"><b class="db-n" style="color:${r.due ? '#ef4444' : '#22c55e'}">${fmt(r.due)}</b></td>
    <td data-th="إجراءات"><div class="db-acts">${acts.join('')}</div></td></tr>`;
}
function enrolModal(sids, D, done){
  const students = sids.map(id => repo.get('users', id)).filter(Boolean);
  const options = D.mine.filter(g => sids.every(id => !(g.studentIds || []).includes(id)));
  if(!D.mine.length){ toast.warning('مفيش مجموعات في نطاقك — اعمل مجموعة الأول'); return; }
  if(!options.length){ toast.info('الطلاب دول موجودين بالفعل في كل مجموعاتك'); return; }
  openModal({
    title: '➕ ضمّ ' + (students.length === 1 ? students[0].name : students.length + ' طالب'), wide: true, submitLabel: 'ضمّ ✅',
    bodyHtml: modalNote(students.length === 1
      ? 'اختار مجموعة من مجموعاتك — الطالب هيتربط بأستاذ المجموعة تلقائياً وممكن يكون في أكتر من مجموعة.'
      : 'كل المحدّدين هيتضمّوا للمجموعة اللي تختارها وهيتربطوا بأستاذها تلقائياً.') +
      `<input class="input" id="emQ" placeholder="🔎 اسم المجموعة / السنتر / الصف…">
      <div class="hub-pick" id="emList">${options.map(g => `<label class="hub-pickrow"><input type="${students.length > 1 ? 'radio' : 'checkbox'}" name="emg" value="${esc(g.id)}"><span>${esc(g.name)}</span><span class="hub-muted">${esc(g.grade || '')} · ${esc(g.center || '')} · ${(g.studentIds || []).length}${g.expectedStudents ? '/' + g.expectedStudents : ''} طالب</span></label>`).join('')}</div>`,
    onOpen: R => R.querySelector('#emQ').addEventListener('input', e => { const k = norm(e.target.value); R.querySelectorAll('.hub-pickrow').forEach(x => x.style.display = norm(x.textContent).includes(k) ? '' : 'none'); }),
    onSubmit: (d, close, R) => {
      const gids = [...R.querySelectorAll('#emList input:checked')].map(i => i.value);
      if(!gids.length) throw new Error('اختار مجموعة واحدة على الأقل');
      let n = 0, fail = 0;
      for(const s of students) for(const gid of gids){
        try { enrollStudent(s.id, gid, { source: 'directory' }); n++; } catch(e){ fail++; }
      }
      close(true); confetti(90);
      const tName = D.tName(repo.get('groups', gids[0])?.teacherId);
      toast.success('اتضمّ ' + n + ' اشتراك ✅' + (tName ? ' واتربطوا بـ' + tName : '') + (fail ? ' · ' + fail + ' فشل' : ''));
      done?.();
    }
  });
}
function manageModal(sid, D, done){
  const s = repo.get('users', sid);
  const inMine = D.mine.filter(g => (g.studentIds || []).includes(sid));
  const render = R => {
    const box = R.querySelector('.efx-body') || R;
    const cur = D.mine.filter(g => (repo.get('groups', g.id)?.studentIds || []).includes(sid));
    const out = D.mine.filter(g => !(repo.get('groups', g.id)?.studentIds || []).includes(sid));
    box.innerHTML = `<div class="sd-dir">
      <div class="db-person" style="margin-bottom:12px">${avatarHTML(s, { size: 48 })}<div><b style="font-size:16px">${esc(s.name)}</b><small>${esc(s.code || '')} · ${esc(s.grade || '—')}</small></div></div>
      <div class="hub-sub">في مجموعاتك (${cur.length})</div>
      ${cur.length ? cur.map(g => `<div class="hub-line"><span><b>${esc(g.name)}</b><div class="hub-muted">${esc(g.center || '')} · ${esc(g.grade || '')}</div></span><button class="db-b gh" data-rm="${esc(g.id)}">➖ إزالة</button></div>`).join('') : '<div class="db-empty" style="padding:14px">مش في أي مجموعة من مجموعاتك</div>'}
      ${out.length ? `<div class="hub-sub">ضمّ لمجموعة تانية</div><div class="hub-pick">${out.map(g => `<label class="hub-pickrow"><input type="checkbox" value="${esc(g.id)}" data-add><span>${esc(g.name)}</span><span class="hub-muted">${esc(g.grade || '')} · ${esc(g.center || '')}</span></label>`).join('')}</div>
        <div class="db-acts" style="margin-top:10px"><button class="db-b ok" data-do-add>➕ ضمّ للمحدد</button></div>` : ''}
    </div>`;
    box.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => {
      try { unenrollStudent(sid, b.dataset.rm); toast.info('اتشال من المجموعة'); render(R); done?.(); } catch(e){ toast.error(e.message); }
    });
    box.querySelector('[data-do-add]')?.addEventListener('click', () => {
      const gids = [...box.querySelectorAll('[data-add]:checked')].map(i => i.value);
      if(!gids.length){ toast.warning('اختار مجموعة'); return; }
      let n = 0;
      for(const gid of gids){ try { enrollStudent(sid, gid, { source: 'directory-manage' }); n++; } catch(e){ toast.error(e.message); } }
      confetti(70); toast.success('اتضمّ لـ' + n + ' مجموعة ✅'); render(R); done?.();
    });
  };
  openModal({ title: '🗂️ إدارة مجموعات الطالب', wide: true, submitLabel: false, bodyHtml: '<div></div>', onOpen: render });
}
function createGroupModal(sids, D, done){
  const me = D.me;
  const cs = centers.activeCenters();
  if(!cs.length){ toast.warning('ضيف سنتر الأول من قسم السناتر'); return; }
  const first = sids.length ? repo.get('users', sids[0]) : null;
  const grade = first?.grade || state.f.grade || gradesOf('ثانوي')[0];
  const stage = first?.stage || (grade.includes('ابتدائي') ? 'ابتدائي' : grade.includes('إعدادي') ? 'إعدادي' : 'ثانوي');
  const centerName = state.f.center || first?.center || cs[0].name;
  const teacherId = me.role === 'teacher' ? me.id : (me.role === 'assistant' ? getAssignment(me.id) : (state.f.teacher || D.teachers[0]?.id || ''));
  const share = centers.shareOf(centers.getCenterByName(centerName), stage);
  openModal({
    title: '🏗️ مجموعة جديدة' + (sids.length ? ' + ضمّ ' + sids.length : ''), wide: true, submitLabel: sids.length ? 'إنشاء وضمّ ✅' : 'إنشاء',
    bodyHtml: (sids.length ? modalNote('هتتعمل المجموعة ويتضمّ <b class="num">' + sids.length + '</b> طالب ويتربطوا بأستاذها تلقائياً.') : '') +
      textField('اسم المجموعة', 'name', 'text', grade ? grade + ' — ' : '', true) +
      `<div class="rg-two">${selectField('السنتر', 'center', cs.map(c => c.name), centerName)}${selectField('الأستاذ', 'teacherId', D.teachers.map(t => ({ value: t.id, label: t.name })), teacherId)}</div>` +
      `<div class="rg-two">${selectField('المرحلة', 'stage', STAGES, stage)}${selectField('الصف', 'grade', gradesOf(stage), grade)}</div>` +
      `<div class="rg-two">${selectField('المدة', 'duration', [{ value: 60, label: '60 د — 8 حصص · موعدين' }, { value: 120, label: '120 د — 4 حصص · موعد' }], 60)}${textField('سعر الطالب (ج)', 'fee', 'number', share + 80, true)}</div>` +
      `<div class="hub-slots"><div class="hub-slot"><label>الموعد الأول</label>${selectField('اليوم', 'day1', dayOpts, 'Saturday')}${textField('الساعة', 'time1', 'time', '16:00', true)}</div>
        <div class="hub-slot" id="emS2"><label>الموعد التاني</label>${selectField('اليوم', 'day2', dayOpts, 'Tuesday')}${textField('الساعة', 'time2', 'time', '16:00', true)}</div></div>` +
      textField('العدد المتوقع (اختياري)', 'expected', 'number', sids.length || ''),
    onOpen: R => {
      const sync = () => { R.querySelector('#emS2').style.display = Number(R.querySelector('#f_duration').value) === 60 ? '' : 'none'; };
      R.querySelector('#f_duration').onchange = sync;
      R.querySelector('#f_stage').onchange = () => { const gs = gradesOf(R.querySelector('#f_stage').value); R.querySelector('#f_grade').innerHTML = gs.map(x => `<option>${esc(x)}</option>`).join(''); };
      sync();
    },
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const schedules = [{ day: d.day1, time: d.time1 }];
      if(Number(d.duration) === 60){ if(d.day2 === d.day1 && d.time2 === d.time1) throw new Error('الموعدين لازم يختلفوا'); schedules.push({ day: d.day2, time: d.time2 }); }
      const fee = Number(d.fee) || 0;
      if(!(fee > 0)) throw new Error('سعر الطالب لازم أكبر من صفر');
      const saved = groups.saveGroup({ name: d.name, center: d.center, teacherId: d.teacherId, stage: d.stage, grade: d.grade, monthlyFee: fee, feeMode: 'total', duration: Number(d.duration), expectedStudents: Number(d.expected) || sids.length || 0, warnAt: 4, schedules });
      let n = 0;
      for(const sid of sids){ try { enrollStudent(sid, saved.id, { source: 'directory-new-group' }); n++; } catch {} }
      close(true); confetti(130);
      toast.success('اتعملت «' + saved.name + '»' + (n ? ' واتضمّ ' + n + ' طالب' : '') + ' ✅');
      state.picked = []; done?.();
    }
  });
}
export default mountEnrollFix;