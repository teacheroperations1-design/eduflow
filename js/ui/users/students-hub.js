// Students hub — compact problems strip (incl. DUPLICATES), per-student badge with fix drawer,
// merge duplicates, review same-name pairs, live duplicate detection while typing, bulk roster.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { qrDataURI } from '../../core/qr.js';
import { openModal, textField, selectField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, openMessageChooser } from '../components/people.js';
import { createUsersService, findDuplicateStudent, signupLink } from '../../domain/users.js';
import { groupsInScope, enrollMapFor, enrollStudent, unenrollStudent, getAssignment } from '../../domain/assignments.js';
import * as health from '../../domain/student-health.js';
import * as points from '../../domain/points.js';
import * as attendance from '../../domain/attendance.js';
import { openStudentProfilePage } from './student-detail.js';
import { filterBarHTML, bindFilterBar, filterStudents, emptyFilters, STAGES, gradesOf, allGrades } from '../components/filters.js';

const CSS = `
.sh-strip{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:9px 13px;border:1px solid var(--border);border-radius:12px;background:var(--surface);margin-bottom:10px}
.sh-strip.has-critical{border-color:rgba(239,68,68,.45)}
.sh-strip.has-warn{border-color:rgba(245,158,11,.4)}
.sh-strip.is-clean{border-color:rgba(34,197,94,.35)}
.sh-strip .sh-t{font-size:13px;font-weight:800;display:inline-flex;align-items:center;gap:6px}
.sh-strip .sh-sp{flex:1}
.sh-mini{display:inline-flex;align-items:center;gap:4px;padding:2px 9px;border-radius:99px;font-size:10.5px;font-weight:800;font-family:var(--font-en)}
.sh-mini.bad{background:rgba(239,68,68,.14);color:var(--danger)}
.sh-mini.warn{background:rgba(245,158,11,.14);color:var(--warning)}
.sh-mini.ok{background:rgba(34,197,94,.14);color:var(--success)}
.sh-drop{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,235px),1fr));gap:7px;max-height:250px;overflow-y:auto;padding:9px;border:1px dashed var(--border);border-radius:12px;background:var(--surface-solid);margin-bottom:10px}
.sh-card{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--border);border-radius:9px;background:var(--surface);font-size:11.5px}
.sh-card.critical{border-inline-start:3px solid var(--danger)}
.sh-card.important{border-inline-start:3px solid var(--warning)}
.sh-card .sh-n{flex:1;min-width:0;font-weight:800}
.sh-card .sh-c{font-family:var(--font-en);font-weight:800;color:var(--accent)}
.sh-badge{display:inline-flex;align-items:center;gap:3px;margin-inline-start:6px;padding:1px 7px;border-radius:99px;border:1px solid var(--border);background:var(--surface);font-size:10.5px;cursor:pointer;vertical-align:middle}
.sh-badge i{font-style:normal;font-family:var(--font-en);font-size:9px;font-weight:800}
.sh-badge.critical{border-color:rgba(239,68,68,.55);background:rgba(239,68,68,.14);color:var(--danger)}
.sh-badge.important{border-color:rgba(245,158,11,.5);background:rgba(245,158,11,.14);color:var(--warning)}
.sh-ok{display:inline-grid;place-items:center;width:16px;height:16px;border-radius:50%;background:rgba(34,197,94,.16);color:var(--success);font-size:9px;font-weight:900;margin-inline-start:6px;vertical-align:middle}
.sh-row-bad td{background:rgba(239,68,68,.05)}
.sh-row-warn td{background:rgba(245,158,11,.04)}
.sh-modalhead{display:flex;align-items:center;gap:12px;margin-bottom:12px}
.sh-modalhead b{font-size:16px;display:block}
.sh-fixrow{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-solid);margin-bottom:7px;flex-wrap:wrap}
.sh-fixrow.critical{border-inline-start:3px solid var(--danger)}
.sh-fixrow.important{border-inline-start:3px solid var(--warning)}
.sh-fico{font-size:16px;flex:none}
.sh-fmain{flex:1;min-width:150px}
.sh-fmain b{font-size:13px;display:block;margin-bottom:2px}
.sh-fact{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.sh-sel{max-width:190px;padding:6px 9px;font-size:12px}
.sh-listmodal{max-height:52vh;overflow-y:auto}
.sh-cmp{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px}
.sh-cmpc{border:1px solid var(--border);border-radius:var(--radius-sm);padding:12px;background:var(--surface-solid)}
.sh-cmpc.keep{border-color:rgba(34,197,94,.5);background:rgba(34,197,94,.07)}
.sh-cmpc b{font-size:13.5px;display:block;margin-bottom:6px}
.sh-cmpc .r{display:flex;justify-content:space-between;gap:8px;font-size:11.5px;padding:3px 0;border-bottom:1px dashed var(--border)}
.sh-cmpc .r:last-child{border:none}
@media (max-width:640px){.sh-sel{max-width:100%;flex:1}.sh-fact{width:100%}.sh-drop,.sh-cmp{grid-template-columns:1fr}}
`;
function ensureCss(){ if(document.getElementById('shCssV3')) return; const s = document.createElement('style'); s.id = 'shCssV3'; s.textContent = CSS; document.head.appendChild(s); }
const svc = () => createUsersService();
const state = { f: emptyFilters(), problemsOpen: false, onlyIssues: false };
const digits = s => String(s ?? '').replace(/\D/g, '');
const siblingsOf = u => { const p = digits(u.parentPhone).slice(-10); return p.length < 10 ? [] : repo.query('users', x => x.role === 'student' && x.id !== u.id && digits(x.parentPhone).slice(-10) === p); };
const ICON = { critical: '⛔', important: '⚠️' };

export async function mountStudentsHub(el, opts = {}){
  ensureCss();
  const user = auth.getCurrentUser();
  const groups = groupsInScope(user);
  const { map } = enrollMapFor(user);
  const all = svc().listStudents({});
  const audit = health.audit(all);
  let list = filterStudents(all, state.f, groups);
  if(state.onlyIssues){ const ids = new Set(audit.rows.map(r => r.student.id)); list = list.filter(s => ids.has(s.id)); }
  const issueMap = new Map(audit.rows.map(r => [r.student.id, r]));
  el.innerHTML = `
    <div class="pg-head"><div><h2>🧑‍🎓 الطلاب</h2><p class="pg-sub">إضافة · كشف مجمّع · رابط · نقل · فحص ودمج المكررين</p></div>
      <div class="hub-actions"><button class="btn btn-primary btn-sm" data-new>➕ طالب</button><button class="btn btn-info btn-sm" data-bulk>📋 كشف</button><button class="btn btn-ghost btn-sm" data-link>🔗 رابط</button></div></div>
    <div class="sh-strip ${audit.counts.critical ? 'has-critical' : audit.counts.affected ? 'has-warn' : 'is-clean'}">
      <span class="sh-t">${audit.counts.affected ? '⚠️ مشاكل البيانات' : '✅ البيانات سليمة'}</span>
      ${audit.counts.critical ? `<span class="sh-mini bad">${audit.counts.critical} حرج</span>` : ''}
      ${audit.counts.important ? `<span class="sh-mini warn">${audit.counts.important} مهم</span>` : ''}
      ${audit.counts.duplicates ? `<span class="sh-mini bad">🔁 ${audit.counts.duplicates} تكرار</span>` : ''}
      <span class="sh-mini ok">${audit.counts.clean} سليم</span>
      <span class="sh-sp"></span>
      ${audit.counts.duplicates ? '<button class="btn btn-danger btn-sm" data-dups>🔁 مراجعة المكررين</button>' : ''}
      ${audit.counts.affected ? `<button class="btn btn-ghost btn-sm" data-toggle-problems>${state.problemsOpen ? 'إخفاء ▲' : 'تفاصيل ▼'}</button>
      <button class="btn ${state.onlyIssues ? 'btn-primary' : 'btn-ghost'} btn-sm" data-only-issues>${state.onlyIssues ? 'كل الطلاب' : 'المتأثرين بس'}</button>` : ''}
    </div>
    ${state.problemsOpen && audit.counts.affected ? `<div class="sh-drop">${audit.groups.map(g => `<div class="sh-card ${g.level}">
      <span>${ICON[g.level]}</span><span class="sh-n">${esc(g.label)}</span><span class="sh-c">${g.students.length}</span>
      ${health.BULKABLE[g.key] ? `<button class="btn btn-primary btn-sm" data-bulk-fix="${esc(g.key)}">🔧</button>` : ''}
      <button class="btn btn-ghost btn-sm" data-list-issue="${esc(g.key)}">👀</button></div>`).join('')}</div>` : ''}
    ${filterBarHTML(state.f, { placeholder: '🔎 اسم / كود / موبايل…', groups })}
    <div class="hub-meta"><span class="chip num fb-count">${list.length}</span> طالب${state.onlyIssues ? ' (المتأثرين)' : ''}</div>
    ${list.length ? `<div class="table-wrap"><table><thead><tr><th>الطالب</th><th>الصف</th><th>الموبايل</th><th>ولي الأمر</th><th>مجموعات</th><th>نقاط</th><th>حضور</th><th>إجراءات</th></tr></thead>
      <tbody>${list.map(u => {
        const gs = (map[u.id] || []).map(id => repo.get('groups', id)).filter(Boolean);
        const sib = siblingsOf(u); const st = attendance.studentMonthStats(u.id);
        const h = issueMap.get(u.id);
        const isDup = h?.issues.some(i => i.key === 'dupStudent' || i.key === 'dupCode');
        return `<tr class="${h?.level === 'critical' ? 'sh-row-bad' : h?.level === 'important' ? 'sh-row-warn' : ''}">
          <td data-th="الطالب"><div class="hub-person">${avatarHTML(u, { size: 36 })}<div><b>${esc(u.name)}</b>
            <span class="num hub-code">${esc(u.code || 'مفيش كود')}</span>
            ${h ? `<button class="sh-badge ${h.level}" data-health="${esc(u.id)}" title="${esc(h.issues.map(i => i.label).join(' · '))}">${isDup ? '🔁' : ICON[h.level]}<i>${h.issues.length}</i></button>` : '<span class="sh-ok">✓</span>'}
            ${sib.length ? `<span class="chip ok hub-sib">👨‍👩‍👧 ${sib.length}</span>` : ''}</div></div></td>
          <td data-th="الصف">${esc(u.grade || '—')}</td><td data-th="الموبايل"><span class="num">${esc(u.phone || '—')}</span></td>
          <td data-th="ولي الأمر"><span class="num">${esc(u.parentPhone || '—')}</span></td>
          <td data-th="مجموعات">${gs.map(g => `<span class="chip">${esc(g.name)}</span>`).join(' ') || '<span class="chip bad">مفيش</span>'}</td>
          <td data-th="نقاط"><b class="num">${points.pointsBalance(u.id)}</b></td><td data-th="حضور"><b class="num">${st.pct}%</b></td>
          <td data-th="إجراءات"><div class="hub-row-actions">
            <button class="btn btn-primary btn-sm" data-profile="${esc(u.id)}">📂</button>
            <button class="btn btn-ghost btn-sm" data-details="${esc(u.id)}">تفاصيل</button>
            <button class="btn btn-ghost btn-sm" data-msg="${esc(u.id)}">💬</button>
            <button class="btn btn-ghost btn-sm" data-edit="${esc(u.id)}">✏️</button>
            <button class="btn btn-ghost btn-sm" data-qr="${esc(u.id)}">QR</button>
          </div></td></tr>`;
      }).join('')}</tbody></table></div>` : '<div class="card empty"><span class="ico">🧑‍🎓</span>مفيش طلاب بالفلاتر دي.</div>'}`;

  bindFilterBar(el, state.f, () => mountStudentsHub(el, opts));
  const rerender = () => mountStudentsHub(el, opts);
  el.querySelector('[data-toggle-problems]')?.addEventListener('click', () => { state.problemsOpen = !state.problemsOpen; rerender(); });
  el.querySelector('[data-only-issues]')?.addEventListener('click', () => { state.onlyIssues = !state.onlyIssues; rerender(); });
  el.querySelector('[data-dups]')?.addEventListener('click', () => duplicatesModal(audit, rerender));
  el.querySelector('[data-new]').onclick = () => openStudentEditor({ onDone: rerender });
  el.querySelector('[data-bulk]').onclick = () => openBulkRoster({ onDone: rerender });
  el.querySelector('[data-link]').onclick = () => openLinkModal(groups);
  el.querySelectorAll('[data-health]').forEach(b => b.onclick = () => healthModal(b.dataset.health, rerender));
  el.querySelectorAll('[data-profile]').forEach(b => b.onclick = () => openStudentProfilePage(b.dataset.profile));
  el.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openStudentEditor({ id: b.dataset.edit, onDone: rerender }));
  el.querySelectorAll('[data-details]').forEach(b => b.onclick = async () => { const m = await import('./student-detail.js'); m.openStudentDetail(b.dataset.details, { onChanged: rerender }); });
  el.querySelectorAll('[data-msg]').forEach(b => b.onclick = () => { const s = repo.get('users', b.dataset.msg); const g = groups.find(x => (x.studentIds || []).includes(s.id)); openMessageChooser(s, { groupId: g?.id || null }); });
  el.querySelectorAll('[data-qr]').forEach(b => b.onclick = () => openQr(b.dataset.qr));
  el.querySelectorAll('[data-bulk-fix]').forEach(b => b.onclick = () => {
    const key = b.dataset.bulkFix;
    const g = audit.groups.find(x => x.key === key);
    openModal({ title: '🔧 ' + health.BULKABLE[key], bodyHtml: modalNote('هيتطبّق على <b class="num">' + g.students.length + '</b> طالب. الأكواد القديمة بتتحفظ فالباركودات تفضل شغالة.'), submitLabel: 'نفّذ',
      onSubmit: (d, close) => { const n = health.bulkFix(key, g.students); close(true); toast.success('اتصلّح ' + n + ' ✅'); rerender(); } });
  });
  el.querySelectorAll('[data-list-issue]').forEach(b => b.onclick = () => {
    const g = audit.groups.find(x => x.key === b.dataset.listIssue);
    openModal({ title: ICON[g.level] + ' ' + g.label, wide: true, submitLabel: false,
      bodyHtml: modalNote(g.why) + `<div class="sh-listmodal">${g.students.map(s => `<div class="hub-line"><span class="hub-person">${avatarHTML(s, { size: 30 })}<span><b>${esc(s.name)}</b><div class="hub-muted num">${esc(s.code || 'مفيش كود')} · ${esc(s.grade || '—')}</div></span></span>
        <button class="btn btn-primary btn-sm" data-open-fix="${esc(s.id)}">🔧 حل</button></div>`).join('')}</div>`,
      onOpen: R => R.querySelectorAll('[data-open-fix]').forEach(x => x.onclick = () => { R.closest('.efx-backdrop').querySelector('.efx-x').click(); healthModal(x.dataset.openFix, rerender); }) });
  });
}
/* ---------- duplicates review ---------- */
function duplicatesModal(audit, onDone){
  const dupGroups = audit.groups.filter(g => g.key === 'dupStudent' || g.key === 'dupCode');
  const pairs = [];
  const seen = new Set();
  for(const g of dupGroups) for(const s of g.students){
    const issues = health.issuesOf(s, { dupIndex: health.buildDupIndex(repo.query('users', u => u.role === 'student')) });
    for(const i of issues.filter(x => x.key === 'dupStudent' || x.key === 'dupCode')){
      const others = repo.query('users', u => u.role === 'student' && u.id !== s.id && (String(u.code || '').toUpperCase() === String(s.code || '').toUpperCase() || (u.name === s.name && digits(u.parentPhone).slice(-10) === digits(s.parentPhone).slice(-10))));
      for(const o of others){
        const key = [s.id, o.id].sort().join('|');
        if(seen.has(key)) continue;
        seen.add(key); pairs.push([s, o]);
      }
    }
  }
  openModal({ title: '🔁 مراجعة المكررين', wide: true, submitLabel: false,
    bodyHtml: pairs.length ? modalNote('اختار أنهي حساب <b>يفضل</b> — التاني هتتنقل كل بياناته له (مجموعات · دفعات · نقاط · حضور · امتحانات) وبعدين يتمسح. <b>الأكواد الاتنين بيتحفظوا فالباركودات تفضل شغالة.</b>') +
      `<div class="sh-listmodal">${pairs.map(([a, b], i) => `<div class="sh-fixrow critical"><div class="sh-fmain"><b>${esc(a.name)}</b><div class="hub-muted num">${esc(a.code || 'بدون كود')} ⇄ ${esc(b.code || 'بدون كود')}</div></div>
        <button class="btn btn-primary btn-sm" data-pair="${esc(a.id)}|${esc(b.id)}">🔀 دمج</button></div>`).join('')}</div>`
      : modalNote('مفيش أزواج مكررة واضحة — راجع «اسم مطابق» من بانل المشاكل.'),
    onOpen: R => R.querySelectorAll('[data-pair]').forEach(x => x.onclick = () => { const [a, b] = x.dataset.pair.split('|'); R.closest('.efx-backdrop').querySelector('.efx-x').click(); mergeModal(a, b, onDone); }) });
}
function mergeModal(aId, bId, onDone){
  const a = repo.get('users', aId), b = repo.get('users', bId);
  const gsOf = id => repo.query('groups', g => (g.studentIds || []).includes(id));
  const payOf = id => repo.query('payments', p => p.studentId === id).reduce((s, p) => s + Number(p.amount || 0), 0);
  const card = (s, keep) => `<div class="sh-cmpc ${keep ? 'keep' : ''}">
    <b>${keep ? '✅ هيفضل' : '🗑️ هيتمسح'} — ${esc(s.name)}</b>
    <div class="r"><span>الكود</span><b class="num">${esc(s.code || '—')}</b></div>
    <div class="r"><span>الصف</span><b>${esc(s.grade || '—')}</b></div>
    <div class="r"><span>ولي الأمر</span><b class="num">${esc(s.parentPhone || '—')}</b></div>
    <div class="r"><span>مجموعات</span><b class="num">${gsOf(s.id).length}</b></div>
    <div class="r"><span>مدفوعات</span><b class="num">${payOf(s.id)} ج</b></div>
    <div class="r"><span>نقاط</span><b class="num">${points.pointsBalance(s.id)}</b></div>
    <div class="r"><span>حضور</span><b class="num">${attendance.studentAllStats(s.id).pct}%</b></div></div>`;
  let keep = aId;
  openModal({ title: '🔀 دمج طالبين', wide: true, submitLabel: 'ادمج ✅',
    bodyHtml: modalNote('اختار الحساب اللي هيفضل. كل بيانات التاني هتتنقل له والأكواد الاتنين هتتحفظ.') +
      `<div class="sh-cmp" id="mgCmp">${card(a, true)}${card(b, false)}</div>
      <div class="hub-row-actions"><button class="btn btn-ghost btn-sm" type="button" data-swap>🔄 اعكس</button></div>`,
    onOpen: R => {
      R.querySelector('[data-swap]').onclick = () => { keep = keep === aId ? bId : aId; R.querySelector('#mgCmp').innerHTML = card(a, keep === aId) + card(b, keep === bId); };
    },
    onSubmit: (d, close) => {
      const dup = keep === aId ? bId : aId;
      const res = health.mergeDuplicate(keep, dup);
      close(true); confetti(110); toast.success('اتدمج ✅ واتنقل ' + res.moved + ' سجل'); onDone?.();
    } });
}
/* ---------- per-student drawer ---------- */
function healthModal(sid, onDone){
  const render = R => {
    const s = repo.get('users', sid); if(!s) return;
    const all = repo.query('users', u => u.role === 'student');
    const issues = health.issuesOf(s, { dupIndex: health.buildDupIndex(all) });
    const groups = groupsInScope(auth.getCurrentUser());
    const box = R.querySelector('.efx-body') || R;
    box.innerHTML = `
      <div class="sh-modalhead">${avatarHTML(s, { size: 46 })}<div><b>${esc(s.name)}</b><div class="hub-muted num">${esc(s.code || 'مفيش كود')} · ${esc(s.grade || '—')}</div></div></div>
      ${issues.length ? issues.map(i => `<div class="sh-fixrow ${i.level}">
        <span class="sh-fico">${ICON[i.level]}</span>
        <div class="sh-fmain"><b>${esc(i.label)}</b><div class="hub-muted">${esc(i.why)}</div></div>
        <div class="sh-fact">
          ${i.action.kind === 'fix' ? `<button class="btn btn-primary btn-sm" data-fix="${esc(i.action.fix)}">${esc(i.action.label)}</button>`
            : i.action.kind === 'merge' ? `<button class="btn btn-danger btn-sm" data-merge="${esc(s.id)}">🔀 دمج</button>`
            : i.action.kind === 'review' ? `<button class="btn btn-ghost btn-sm" data-review="${esc(s.id)}">👀 راجع</button>`
            : i.action.kind === 'enroll' ? `<select class="input sh-sel" id="shEnroll">${groups.map(g => `<option value="${esc(g.id)}">${esc(g.name)} · ${esc(g.grade || '')}</option>`).join('')}</select><button class="btn btn-primary btn-sm" data-enroll>ضمّ</button>`
            : i.action.kind === 'field' ? (i.action.type === 'grade'
              ? `<select class="input sh-sel" id="shField">${allGrades().map(g => `<option ${g === s.grade ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select><button class="btn btn-primary btn-sm" data-field="${esc(i.action.field)}">حفظ</button>`
              : `<input class="input sh-sel" id="shField" value="${esc(s[i.action.field] || '')}"><button class="btn btn-primary btn-sm" data-field="${esc(i.action.field)}">حفظ</button>`)
            : ''}
        </div></div>`).join('') : '<div class="empty" style="padding:16px">🎉 بياناته كاملة وسليمة</div>'}
      <div class="hub-row-actions" style="margin-top:12px">
        <button class="btn btn-ghost btn-sm" data-full-profile>📂 الملف الكامل</button>
        <button class="btn btn-ghost btn-sm" data-edit-student>✏️ تعديل</button>
        <button class="btn btn-ghost btn-sm" data-refresh-health>🔄</button>
      </div>`;
    const close = () => R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click();
    box.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => { try { toast.success(health.applyFix(sid, b.dataset.fix)); render(R); onDone?.(); } catch(e){ toast.error(e.message); } });
    box.querySelector('[data-enroll]')?.addEventListener('click', () => { try { toast.success(health.applyFix(sid, 'enroll', box.querySelector('#shEnroll').value)); render(R); onDone?.(); } catch(e){ toast.error(e.message); } });
    box.querySelectorAll('[data-field]').forEach(b => b.onclick = () => { try { toast.success(health.applyFix(sid, b.dataset.field, box.querySelector('#shField').value)); render(R); onDone?.(); } catch(e){ toast.error(e.message); } });
    box.querySelector('[data-merge]')?.addEventListener('click', () => {
      const others = all.filter(x => x.id !== sid && (String(x.code || '').toUpperCase() === String(s.code || '').toUpperCase() || (x.name === s.name && digits(x.parentPhone).slice(-10) === digits(s.parentPhone).slice(-10))));
      if(!others.length) return toast.info('مفيش طالب تاني مطابق');
      close(); mergeModal(sid, others[0].id, onDone);
    });
    box.querySelector('[data-review]')?.addEventListener('click', () => {
      const others = all.filter(x => x.id !== sid && x.name === s.name);
      if(!others.length) return toast.info('مفيش مطابقة');
      close(); mergeModal(sid, others[0].id, onDone);
    });
    box.querySelector('[data-full-profile]')?.addEventListener('click', () => openStudentProfilePage(sid));
    box.querySelector('[data-edit-student]')?.addEventListener('click', () => { close(); openStudentEditor({ id: sid, onDone }); });
    box.querySelector('[data-refresh-health]')?.addEventListener('click', () => render(R));
  };
  openModal({ title: '🔧 مشاكل ونقص البيانات', wide: true, submitLabel: false, bodyHtml: '<div></div>', onOpen: render });
}
/* ---------- editor ---------- */
function dupCandidates({ name, phone, parentPhone }){
  const out = [];
  const d = findDuplicateStudent({ name, phone, parentPhone });
  if(!d) return out;
  if(d.student) out.push({ s: d.student, why: d.level === 'phone' ? 'نفس موبايل الطالب' : d.level === 'grandfather' ? 'نفس الاسم لحد الجد' : 'نفس الاسم والأب' });
  else if(d.candidates) d.candidates.slice(0, 6).forEach(s => out.push({ s, why: 'اسم مطابق' }));
  else if(d.siblings && name?.trim().length >= 3) d.siblings.slice(0, 6).forEach(s => out.push({ s, why: 'نفس رقم ولي الأمر (أخ محتمل)' }));
  return out;
}
const readForm = R => ({ name: R.querySelector('#f_name').value, phone: R.querySelector('#f_phone').value, parentPhone: R.querySelector('#f_parentPhone').value });
function paintDup(R, editing){
  const box = R.querySelector('#dupList'), hint = R.querySelector('#dupHint');
  const cands = editing ? [] : dupCandidates(readForm(R));
  if(!box) return;
  if(!cands.length){ box.innerHTML = ''; if(hint) hint.innerHTML = editing ? '✏️ وضع التعديل — الحفظ هيحدّث بياناته.' : '✅ مفيش تكرار.'; return; }
  if(hint) hint.innerHTML = '⚠️ في طلاب مطابقين — دوس على أي واحد تتملي بياناته وتعدّل:';
  box.innerHTML = cands.map(c => `<button type="button" class="dup-chip" data-dup="${esc(c.s.id)}"><span class="avatar" style="width:24px;height:24px;font-size:10px">${esc((c.s.name || '?')[0])}</span><b>${esc(c.s.name)}</b><small class="num">${esc(c.s.code || '')}</small><em>${esc(c.why)}</em></button>`).join('');
  box.querySelectorAll('[data-dup]').forEach(b => b.onclick = () => loadIntoForm(R, repo.get('users', b.dataset.dup)));
}
function loadIntoForm(R, s){
  if(!s) return;
  R.dataset.editing = s.id;
  R.querySelector('#f_name').value = s.name || '';
  R.querySelector('#f_phone').value = s.phone || '';
  R.querySelector('#f_parentPhone').value = s.parentPhone || '';
  const pn = R.querySelector('#f_parentName'); if(pn) pn.value = s.parentName || '';
  const st = R.querySelector('#f_stage'); if(st && s.stage){ st.value = s.stage; st.onchange?.(); }
  const gr = R.querySelector('#f_grade'); if(gr && s.grade) gr.value = s.grade;
  const banner = R.querySelector('#editBanner');
  if(banner){ banner.hidden = false; banner.innerHTML = `✏️ <b>بتعدل طالب موجود:</b> ${esc(s.name)} (<span class="num">${esc(s.code || '')}</span>)`; }
  paintDup(R, true);
  toast.info('اتملّت بيانات ' + s.name);
}
export function openStudentEditor({ id, onDone } = {}){
  const u = id ? repo.get('users', id) : null;
  const user = auth.getCurrentUser();
  const teacher = user.role === 'assistant' ? repo.get('users', getAssignment(user.id)) : (user.role === 'teacher' ? user : null);
  const all = groupsInScope(user);
  const selected = u ? all.filter(g => (g.studentIds || []).includes(u.id)).map(g => g.id) : [];
  let stage = u?.stage || 'ثانوي';
  openModal({
    title: u ? '✏️ تعديل طالب' : '➕ إضافة كطالب جديد', wide: true, submitLabel: u ? 'حفظ التعديلات' : 'إنشاء الطالب',
    bodyHtml: `<div class="sm-banner" id="editBanner" ${u ? '' : 'hidden'}>${u ? '✏️ <b>بتعدل:</b> ' + esc(u.name) : ''}</div>
      ${textField('الاسم الكامل (ثلاثي) *', 'name', 'text', u?.name || '', true)}
      <div class="rg-two">${textField('هاتف ولي الأمر *', 'parentPhone', 'tel', u?.parentPhone || '', true)}${textField('هاتف الطالب (اختياري)', 'phone', 'tel', u?.phone || '')}</div>
      <div class="rg-two">${textField('اسم ولي الأمر', 'parentName', 'text', u?.parentName || '')}${textField('الكود القديم المطبوع', 'legacyCode', 'text', u?.legacyCode || '')}</div>
      <div class="sm-block"><div class="sm-btitle">🎓 بيانات الطالب</div>
        <div class="rg-two">${selectField('المرحلة', 'stage', STAGES, stage)}${selectField('الصف', 'grade', gradesOf(stage), u?.grade || gradesOf(stage)[0])}</div></div>
      ${teacher ? `<div class="sm-teacher">🔗 مربوط بالأستاذ: <b>${esc(teacher.name)}</b></div>` : ''}
      <div class="sm-block"><div class="sm-btitle">👥 المجموعات المطابقة</div><div class="sm-glist" id="smGroups"></div></div>
      <div class="gh-rule" id="dupHint"></div><div class="dup-list" id="dupList"></div>`,
    onOpen: R => {
      if(u) R.dataset.editing = u.id;
      const stageSel = R.querySelector('#f_stage'), gradeSel = R.querySelector('#f_grade'), box = R.querySelector('#smGroups');
      const paintGroups = () => {
        const list = all.filter(g => g.stage === stageSel.value);
        box.innerHTML = list.length ? list.map(g => `<button type="button" class="sm-chip ${selected.includes(g.id) ? 'on' : ''}" data-gchip="${esc(g.id)}">${esc(g.name)} · ${esc(g.grade || '')} · ${esc(g.center || '')}</button>`).join('') : '<span class="hub-muted">مفيش مجموعات للمرحلة دي</span>';
        box.querySelectorAll('[data-gchip]').forEach(c => c.onclick = () => { const gid = c.dataset.gchip; const i = selected.indexOf(gid); i >= 0 ? selected.splice(i, 1) : selected.push(gid); c.classList.toggle('on', selected.includes(gid)); });
      };
      stageSel.onchange = () => { const gs = gradesOf(stageSel.value), cur = gradeSel.value; gradeSel.innerHTML = gs.map(g => `<option ${g === cur ? 'selected' : ''}>${esc(g)}</option>`).join(''); paintGroups(); };
      paintGroups();
      ['#f_name', '#f_phone', '#f_parentPhone'].forEach(sel => R.querySelector(sel).addEventListener('input', () => paintDup(R, !!R.dataset.editing)));
      paintDup(R, !!R.dataset.editing);
    },
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      if(!d.parentPhone) throw new Error('هاتف ولي الأمر مطلوب');
      const payload = { name: d.name, phone: d.phone, parentPhone: d.parentPhone, parentName: d.parentName, grade: d.grade };
      const editingId = R.dataset.editing || u?.id;
      if(editingId){
        svc().updateStudent(editingId, payload);
        if(d.legacyCode){ const cur = repo.get('users', editingId); repo.set('users', editingId, { ...cur, legacyCode: d.legacyCode.trim(), legacyCodes: [...new Set([...(cur.legacyCodes || []), d.legacyCode.trim()])] }); }
        const cur = all.filter(g => (g.studentIds || []).includes(editingId)).map(g => g.id);
        for(const g of all){ const want = selected.includes(g.id), has = cur.includes(g.id); if(want && !has) enrollStudent(editingId, g.id); if(!want && has) unenrollStudent(editingId, g.id); }
        toast.success('اتحدّث ✅');
      } else {
        try { const res = svc().createStudent({ ...payload, legacyCode: d.legacyCode }); for(const gid of selected) enrollStudent(res.student.id, gid); toast.success('اتعمل ' + res.student.name + ' — ' + res.student.code); }
        catch(e){ if(e.existing){ toast.warning('في تكرار — حمّلنا بياناته'); close(true); openStudentEditor({ id: e.existing.id, onDone }); return; } throw e; }
      }
      close(true); onDone?.();
    }
  });
}
export function openBulkRoster({ onDone } = {}){
  const user = auth.getCurrentUser();
  const teacher = user.role === 'assistant' ? repo.get('users', getAssignment(user.id)) : (user.role === 'teacher' ? user : null);
  const all = groupsInScope(user);
  let stage = 'ثانوي', selected = [], roster = [];
  const render = R => {
    const list = all.filter(g => g.stage === stage);
    R.querySelector('#smGList').innerHTML = list.map(g => `<button type="button" class="sm-chip ${selected.includes(g.id) ? 'on' : ''}" data-gchip="${esc(g.id)}">${esc(g.name)} · ${esc(g.grade || '')}</button>`).join('') || '<span class="hub-muted">مفيش</span>';
    R.querySelectorAll('#smGList [data-gchip]').forEach(c => c.onclick = () => { const gid = c.dataset.gchip; const i = selected.indexOf(gid); i >= 0 ? selected.splice(i, 1) : selected.push(gid); c.classList.toggle('on', selected.includes(gid)); });
    R.querySelector('#rosterList').innerHTML = roster.length ? roster.map((r, i) => `<div class="hub-line"><span><b>${esc(r.name)}</b><div class="hub-muted num">${esc(r.phone || '—')} · أب: ${esc(r.parentPhone || '—')}</div>
      ${r.dup ? `<button type="button" class="dup-chip sm" data-load-dup="${esc(r.dup.id)}">⚠️ مكرر: ${esc(r.dup.name)} — دوس للتعديل</button>` : '<span class="chip ok">جديد</span>'}</span>
      <button class="btn btn-danger btn-sm" data-rm-row="${i}">✕</button></div>`).join('') : '<div class="hub-muted">الكشف فاضي</div>';
    R.querySelector('#rosterCount').textContent = roster.length;
    R.querySelectorAll('[data-rm-row]').forEach(b => b.onclick = () => { roster.splice(+b.dataset.rmRow, 1); render(R); });
    R.querySelectorAll('[data-load-dup]').forEach(b => b.onclick = () => { R.closest('.efx-backdrop').querySelector('.efx-x').click(); openStudentEditor({ id: b.dataset.loadDup, onDone }); });
  };
  openModal({
    title: '📋 كشف مجمّع', wide: true, submitLabel: 'اعتمد الكشف ✅',
    bodyHtml: `<div class="sm-block"><div class="rg-two">${selectField('المرحلة', 'stage', STAGES, stage)}${selectField('الصف', 'grade', gradesOf(stage), gradesOf(stage)[0])}</div></div>
      ${teacher ? `<div class="sm-teacher">🔗 ${esc(teacher.name)}</div>` : ''}
      <div class="sm-block"><div class="sm-btitle">👥 المجموعات</div><div class="sm-glist" id="smGList"></div></div>
      <div class="sm-block"><div class="sm-btitle">➕ بيانات طالب</div>
        <div class="rg-three"><input class="input" id="rwName" placeholder="الاسم * ثلاثي"><input class="input num" id="rwParent" placeholder="موبايل ولي الأمر *"><input class="input num" id="rwPhone" placeholder="موبايل الطالب"></div>
        <div class="dup-list" id="rwDup"></div>
        <div class="hub-row-actions"><button class="btn btn-info btn-sm" type="button" data-add-row>➕ للكشف</button><button class="btn btn-ghost btn-sm" type="button" data-paste>📋 لصق جماعي</button></div></div>
      <div class="hub-meta">الكشف (<span class="num" id="rosterCount">0</span>)</div><div id="rosterList" class="hub-pick"></div>`,
    onOpen: R => {
      render(R);
      R.querySelector('#f_stage').onchange = e => { stage = e.target.value; selected = []; R.querySelector('#f_grade').innerHTML = gradesOf(stage).map(g => `<option>${esc(g)}</option>`).join(''); render(R); };
      const live = () => { const c = dupCandidates({ name: R.querySelector('#rwName').value, phone: R.querySelector('#rwPhone').value, parentPhone: R.querySelector('#rwParent').value });
        R.querySelector('#rwDup').innerHTML = c.map(x => `<button type="button" class="dup-chip sm" data-rw-dup="${esc(x.s.id)}">⚠️ ${esc(x.s.name)} — ${esc(x.why)}</button>`).join('');
        R.querySelectorAll('[data-rw-dup]').forEach(b => b.onclick = () => { R.closest('.efx-backdrop').querySelector('.efx-x').click(); openStudentEditor({ id: b.dataset.rwDup, onDone }); }); };
      ['#rwName', '#rwPhone', '#rwParent'].forEach(s => R.querySelector(s).addEventListener('input', live));
      R.querySelector('[data-add-row]').onclick = () => {
        const name = R.querySelector('#rwName').value.trim(), parentPhone = R.querySelector('#rwParent').value.trim(), phone = R.querySelector('#rwPhone').value.trim();
        if(name.length < 3) return toast.warning('اكتب الاسم ثلاثي');
        if(!parentPhone) return toast.warning('موبايل ولي الأمر مطلوب');
        const d = findDuplicateStudent({ name, phone, parentPhone });
        roster.push({ name, phone, parentPhone, grade: R.querySelector('#f_grade').value, dup: d?.student || null });
        R.querySelector('#rwName').value = ''; R.querySelector('#rwPhone').value = ''; R.querySelector('#rwDup').innerHTML = '';
        render(R); R.querySelector('#rwName').focus();
      };
      R.querySelector('[data-paste]').onclick = () => openModal({ title: '📋 لصق جماعي', bodyHtml: modalNote('سطر لكل طالب: الاسم ، موبايل ولي الأمر ، موبايل الطالب') + '<textarea class="input" id="pasteBox" rows="6"></textarea>', submitLabel: 'ضيف',
        onSubmit: (d, close, RR) => { const lines = RR.querySelector('#pasteBox').value.split('\n').map(l => l.trim()).filter(Boolean); for(const l of lines){ const p = l.split(/[،,]/).map(x => x.trim()); if(p[0] && p[1]) roster.push({ name: p[0], parentPhone: p[1], phone: p[2] || '', grade: R.querySelector('#f_grade').value, dup: findDuplicateStudent({ name: p[0], phone: p[2], parentPhone: p[1] })?.student || null }); } close(true); render(R); toast.success('اتضاف ' + lines.length); } });
    },
    onSubmit: (d, close) => {
      if(!roster.length) throw new Error('الكشف فاضي');
      if(!selected.length) throw new Error('اختار مجموعة');
      let created = 0, dup = 0, fail = 0;
      for(const row of roster){ try { const res = svc().createStudent({ ...row, source: 'bulk' }); for(const gid of selected) enrollStudent(res.student.id, gid); created++; } catch(e){ if(e.existing){ for(const gid of selected) enrollStudent(e.existing.id, gid); dup++; } else fail++; } }
      close(true); toast.success('اتضاف ' + created + ' ✅' + (dup ? ' · مكرر اتضمّ ' + dup : '') + (fail ? ' · فشل ' + fail : '')); onDone?.();
    }
  });
}
function openLinkModal(groups){
  if(!groups.length){ toast.warning('اعمل مجموعة الأول'); return; }
  openModal({ title: '🔗 رابط تسجيل', wide: true, submitLabel: false,
    bodyHtml: selectField('المجموعة', 'gid', groups.map(g => ({ value: g.id, label: g.name })), groups[0].id) + `<div class="rq-link"><input class="input num" id="lkUrl" readonly><button class="btn btn-primary btn-sm" data-copy>📋</button></div><div class="rq-qr"><img id="lkQr"></div>`,
    onOpen: R => { const sync = () => { const url = signupLink(R.querySelector('#f_gid').value); R.querySelector('#lkUrl').value = url; R.querySelector('#lkQr').src = qrDataURI(url); }; R.querySelector('#f_gid').onchange = sync; sync(); R.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(R.querySelector('#lkUrl').value); toast.success('اتنسخ 📋'); } catch {} }; } });
}
function openQr(sid){
  const u = repo.get('users', sid);
  const url = new URL('student-qr.html?code=' + encodeURIComponent(u.code || ''), location.href).href.replace('/pages/', '/');
  const uri = qrDataURI(url);
  openModal({ title: '🏷️ ' + u.name, bodyHtml: `<div class="hub-qr"><img src="${uri}"><div><b>${esc(u.name)}</b><div class="num hub-code">${esc(u.code || '')}</div></div></div>`, submitLabel: 'تنزيل',
    onSubmit: (d, close) => { const svg = decodeURIComponent(uri.split(',')[1]); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); a.download = (u.code || u.id) + '.svg'; a.click(); close(true); } });
}