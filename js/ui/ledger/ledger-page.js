// Ledger — filters, KPIs, late panel, group accordion, dated squares, settle round,
// with per-group "changed" badges that persist inside the page.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { toast } from '../components/toast.js';
import { groupsInScope, studentsOfGroup } from '../../domain/assignments.js';
import * as cycles from '../../domain/cycles.js';
import * as payments from '../../domain/payments.js';
import { avatarHTML, openMessageChooser } from '../components/people.js';
import { mountSquaresStrip } from './squares-strip.js';
import { openPayModal, openHistoryModal, openAddStudentModal, openConfirmSessionModal, openCountControl, openFreezeModal, openRetroDueModal, openWaQueueModal, openSettleRound, openSeenReportModal, openStudentDetails } from './ledger-modals.js';
import { filterBarHTML, bindFilterBar, filterGroups, emptyFilters } from '../components/filters.js';
import { countAll, reveal, bag } from '../components/motion.js';
import * as activity from '../components/activity.js';

const SECTION = 'ledger';
const state = { f: emptyFilters(), open: {}, cycle: {} };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let fx = bag();

export async function mountLedgerPage(el, opts = {}){
  fx.dispose(); fx = bag(); activity.ensureCss();
  const user = auth.getCurrentUser();
  const list = filterGroups(groupsInScope(user), state.f).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
  list.forEach(g => { try { cycles.normalizeCycles(g); } catch {} });
  const late = payments.lateStudents(list);
  const totals = list.reduce((a, g) => { const key = state.cycle[g.id] || cycles.openRangeOf(g).key; const net = payments.teacherNet(g.id, key); a.collected += net.collected; a.net += net.net; return a; }, { collected: 0, net: 0 });
  const totalArrears = list.reduce((s, g) => s + studentsOfGroup(g.id).reduce((x, st) => x + payments.dueMonths(st.id, g).filter(r => r.overdue).reduce((y, r) => y + r.rem, 0), 0), 0);
  const changedCount = list.filter(g => activity.isChanged(SECTION, g)).length;
  el.innerHTML = `
    <div class="pg-head"><div><h2>📒 دفتر التحصيل</h2><p class="pg-sub">مربعات بالتواريخ · تسوية · رجعي · متأخرين${changedCount ? ' · <b>' + changedCount + '</b> مجموعة اتغيّرت' : ''}</p></div>
      <a class="btn btn-primary btn-sm" href="#settlement">🤝 التسوية مع السنتر</a></div>
    ${filterBarHTML(state.f, { placeholder: '🔎 مجموعة / طالب / كود…' })}
    <div class="kpi-grid">
      <div class="kpi" data-reveal><span class="ico">💰</span><div class="v num" data-count="${totals.collected}">0</div><div class="l">محصّل الدورات</div></div>
      <div class="kpi" data-reveal><span class="ico">⚠️</span><div class="v num" data-count="${totalArrears}">0</div><div class="l">متأخرات</div></div>
      <div class="kpi" data-reveal><span class="ico">🕰️</span><div class="v num" data-count="${late.length}">0</div><div class="l">مدفعوش الشهر اللي فات</div></div>
      <div class="kpi" data-reveal><span class="ico">🧑‍🏫</span><div class="v num" data-count="${totals.net}">0</div><div class="l">صافي الأساتذة</div></div>
    </div>
    <div class="ld-bar"><button class="btn btn-ghost btn-sm" data-count-ctl>🎛️ العدّ</button><button class="btn btn-info btn-sm" data-settle>🌙 جولة آخر اليوم</button><button class="btn btn-info btn-sm" data-wq>📦 طابور واتساب</button><button class="btn btn-ghost btn-sm" data-seen>👁️ المشاهدة</button><button class="btn btn-ghost btn-sm" data-retro>🧾 رجعي</button><a class="btn btn-ghost btn-sm" href="#money">💰 المالي</a></div>
    <div class="card ld-late"><button class="ld-collapse" data-toggle-late><span class="ld-caret ${state.open.__late ? 'open' : ''}">▸</span> 🕰️ المتأخرين <span class="chip warn num">${late.length}</span></button>
      <div class="ld-latebody" ${state.open.__late ? '' : 'hidden'}>${late.length ? late.map(r => `<div class="hub-line"><span class="ld-person">${avatarHTML(r.student, { size: 32 })}<span><b>${esc(r.student.name)}</b><div class="hub-muted">${esc(r.group.name)} · <span class="num">${r.cycle}</span></div></span></span><span class="hub-row-actions"><b class="num ld-rem">${fmt(r.rem)} ج</b><button class="btn btn-success btn-sm" data-late-pay="${esc(r.student.id)}|${esc(r.group.id)}|${esc(r.cycle)}">💵</button><button class="btn btn-ghost btn-sm" data-msg="${esc(r.student.id)}|${esc(r.group.id)}">💬</button></span></div>`).join('') : '<div class="hub-muted">🎉 مفيش متأخرين</div>'}</div></div>
    <div id="ldGroups">${list.length ? list.map(g => groupBlock(g)).join('') : '<div class="card empty">📒 مفيش مجموعات بالفلاتر دي.</div>'}</div>`;
  bindFilterBar(el, state.f, () => mountLedgerPage(el, opts));
  const rerender = () => mountLedgerPage(el, opts);
  const on = (s, e, f) => { const n = el.querySelector(s); if(n) n.addEventListener(e, f); };
  on('[data-count-ctl]', 'click', () => openCountControl({ onDone: rerender }));
  on('[data-settle]', 'click', () => openSettleRound(list, { onDone: rerender }));
  on('[data-wq]', 'click', () => openWaQueueModal({ onDone: rerender, groupsList: list }));
  on('[data-seen]', 'click', () => openSeenReportModal({}));
  on('[data-retro]', 'click', () => { const g = list[0]; if(!g) return toast.info('مفيش مجموعات'); openRetroDueModal({ groupId: g.id, onDone: rerender }); });
  on('[data-toggle-late]', 'click', () => { state.open.__late = !state.open.__late; rerender(); });
  el.querySelectorAll('[data-late-pay]').forEach(b => b.onclick = () => { const [sid, gid, cyc] = b.dataset.latePay.split('|'); openPayModal({ studentId: sid, groupId: gid, cycle: cyc, onDone: rerender }); });
  el.querySelectorAll('[data-msg]').forEach(b => b.onclick = () => { const [sid, gid] = b.dataset.msg.split('|'); const s = repo.get('users', sid); const g = repo.get('groups', gid); const rem = g ? payments.dueMonths(sid, g).filter(r => r.rem > 0).reduce((x, r) => x + r.rem, 0) : 0; openMessageChooser(s, { groupId: gid, title: '💰 تذكير دفعة', text: 'أهلاً {name} 👋\nالمتبقي على مجموعة ' + (g?.name || '') + ' ' + rem + ' ج.' }); });
  el.querySelectorAll('[data-toggle-group]').forEach(b => b.onclick = () => { const gid = b.dataset.toggleGroup; state.open[gid] = !state.open[gid]; activity.readItem(SECTION, gid); rerender(); });
  el.querySelectorAll('[data-cycle]').forEach(b => b.onclick = () => { state.cycle[b.dataset.g] = b.dataset.cycle; rerender(); });
  el.querySelectorAll('[data-freeze]').forEach(b => b.onclick = () => openFreezeModal(b.dataset.freeze, { onDone: rerender }));
  el.querySelectorAll('[data-add]').forEach(b => b.onclick = () => openAddStudentModal(b.dataset.add, { onDone: rerender }));
  el.querySelectorAll('[data-retro-g]').forEach(b => b.onclick = () => openRetroDueModal({ groupId: b.dataset.retroG, onDone: rerender }));
  el.querySelectorAll('[data-settle-g]').forEach(b => b.onclick = () => { const g = repo.get('groups', b.dataset.settleG); const p = cycles.pendingSessionDates(g); if(!p.length) return toast.info('مفيش تسويات'); openConfirmSessionModal(g.id, p[0].date, { onDone: rerender }); });
  el.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => openPayModal({ studentId: b.dataset.pay, groupId: b.dataset.g, cycle: state.cycle[b.dataset.g], onDone: rerender }));
  el.querySelectorAll('[data-hist]').forEach(b => b.onclick = () => openHistoryModal(b.dataset.hist, b.dataset.g, { onDone: rerender }));
  el.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => openStudentDetails(b.dataset.detail, { onChanged: rerender }));
  el.querySelectorAll('[data-sq-mount]').forEach(m => mountSquaresStrip(m, m.dataset.g, state.cycle[m.dataset.g] || cycles.openRangeOf(repo.get('groups', m.dataset.g)).key, { onChange: rerender }));
  fx.add(countAll(el)); fx.add(reveal(el));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
function groupBlock(g){
  const key = state.cycle[g.id] || cycles.openRangeOf(g).key;
  const open = cycles.openRangeOf(g); const v = cycles.squaresView(g.id, key);
  const net = payments.teacherNet(g.id, key); const fee = payments.feeOf(g);
  const students = studentsOfGroup(g.id).map(s => { const rows = payments.dueMonths(s.id, g); const row = rows.find(r => r.month === key) || { paid: 0, rem: fee, overdue: false }; return { s, row, arrears: rows.filter(r => r.overdue).reduce((x, r) => x + r.rem, 0) }; });
  const isOpen = !!state.open[g.id];
  const cycleOpts = Array.from({ length: open.n }, (_, i) => cycles.cycKey(i + 1));
  const warn = !v.complete && v.remaining <= v.warnAt;
  const changed = activity.isChanged(SECTION, g);
  const unreg = Math.max(0, (Number(g.expectedStudents) || 0) - (g.studentIds || []).length);
  return `<div class="card ld-group ${g.frozen ? 'is-frozen' : ''} ${warn ? 'is-warn' : ''} ${changed ? 'ac-card' : ''}" data-reveal>
    <div class="ld-ghead"><button class="ld-collapse" data-toggle-group="${esc(g.id)}"><span class="ld-caret ${isOpen ? 'open' : ''}">▸</span> <b>${esc(g.name)}</b></button>
      ${activity.badge(SECTION, g)}
      <div class="hub-chips"><span class="chip">🏢 ${esc(g.center || '')}</span><span class="chip info">${esc(g.grade || '')}</span>${unreg ? `<span class="chip num">غير مسجلين ${unreg}</span>` : ''}${g.frozen ? '<span class="chip bad">🧊</span>' : ''}${warn ? `<span class="chip warn">⚠️ فاضل ${v.remaining}</span>` : ''}</div>
      <div class="ld-gstats"><span>💰 <b class="num">${fmt(net.collected)}</b></span><span>⚠️ <b class="num">${fmt(students.reduce((s, r) => s + r.arrears, 0))}</b></span><span class="num">${v.done}/${v.required}</span></div>
      <div class="hub-row-actions"><button class="btn btn-ghost btn-sm" data-freeze="${esc(g.id)}">${g.frozen ? '▶️' : '🧊'}</button><button class="btn btn-ghost btn-sm" data-settle-g="${esc(g.id)}">🌙</button><button class="btn btn-ghost btn-sm" data-retro-g="${esc(g.id)}">🧾</button><button class="btn btn-primary btn-sm" data-add="${esc(g.id)}">➕</button></div></div>
    <div class="ld-gbody" ${isOpen ? '' : 'hidden'}>
      <div class="ld-cycles">${cycleOpts.map(c => `<button class="tab ${c === key ? 'active' : ''}" data-cycle="${c}" data-g="${esc(g.id)}"><span class="num">${c.replace('cycle-', 'دورة ')}</span></button>`).join('')}</div>
      <div data-sq-mount data-g="${esc(g.id)}"></div>
      <div class="table-wrap ld-table"><table><thead><tr><th>الطالب</th><th>مسدد</th><th>المتبقي</th><th>متأخرات</th><th>الحالة</th><th>إجراءات</th></tr></thead>
        <tbody>${students.map(r => `<tr class="${r.row.rem && (r.row.overdue || warn) ? 'is-due' : ''}"><td data-th="الطالب"><div class="ld-person">${avatarHTML(r.s, { size: 34 })}<div><b>${esc(r.s.name)}</b><span class="num hub-code">${esc(r.s.code || '')}</span></div></div></td>
          <td data-th="مسدد"><b class="num">${fmt(r.row.paid)}</b></td><td data-th="المتبقي"><b class="num ${r.row.rem ? 'ld-rem' : 'ld-clear'}">${fmt(r.row.rem)}</b></td><td data-th="متأخرات"><b class="num">${fmt(r.arrears)}</b></td>
          <td data-th="الحالة">${r.row.rem === 0 ? '<span class="chip ok">خالص</span>' : r.row.overdue ? '<span class="chip bad">متأخر</span>' : warn ? '<span class="chip warn">إنذار</span>' : '<span class="chip info">جاري</span>'}</td>
          <td data-th="إجراءات"><div class="hub-row-actions"><button class="btn btn-success btn-sm" data-pay="${esc(r.s.id)}" data-g="${esc(g.id)}">💵</button><button class="btn btn-ghost btn-sm" data-msg="${esc(r.s.id)}|${esc(g.id)}">💬</button><button class="btn btn-ghost btn-sm" data-hist="${esc(r.s.id)}" data-g="${esc(g.id)}">📜</button><button class="btn btn-ghost btn-sm" data-detail="${esc(r.s.id)}">👤</button></div></td></tr>`).join('') || '<tr><td colspan="6">مفيش طلاب مسجلين</td></tr>'}</tbody></table></div></div></div>`;
}