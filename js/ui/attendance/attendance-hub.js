// Attendance hub — LIVE / APPROVAL (approve session OR approve attendance, even empty group) /
// MANUAL / END-OF-DAY settlement (only AFTER session ended: took / cancelled / postponed) / STATS.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML } from '../components/people.js';
import * as attendance from '../../domain/attendance.js';
import * as cycles from '../../domain/cycles.js';
import * as points from '../../domain/points.js';
import { groupsInScope } from '../../domain/assignments.js';
import { fmt12 } from '../../domain/schedule.js';
import { nowYM } from '../../domain/money.js';
import { filterBarHTML, bindFilterBar, filterGroups, emptyFilters } from '../components/filters.js';
import { openPostponeModal, openCancelSessionsModal } from '../assistant/session-actions.js';

const state = { tab: 'live', gid: '', date: '', ym: '', f: emptyFilters() };
export function gotoAttendanceTab(t){ state.tab = t; }
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const on = (r, s, e, f) => { const n = r.querySelector(s); if(n) n.addEventListener(e, f); };
const clock = t => t ? new Date(t).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '';

export async function mountAttendanceHub(el, opts = {}){
  const user = auth.getCurrentUser();
  if(!state.date) state.date = today();
  if(!state.ym) state.ym = nowYM();
  const groups = filterGroups(groupsInScope(user), state.f);
  if(!state.gid || !groups.some(g => g.id === state.gid)) state.gid = groups[0]?.id || '';
  const pending = attendance.listPending(user);
  const settle = groups.flatMap(g => cycles.pendingSessionDates(g).map(p => ({ g, ...p })));
  const roster = attendance.todayRoster(user).filter(r => cycles.sessionEnded(r.group, r.date));
  const tabs = [['live', '🟢 لايف'], ['approval', '✅ الاعتماد'], ['manual', '✍️ يدوي'], ['roster', '🌙 آخر اليوم'], ['stats', '📊 إحصائيات']];
  el.innerHTML = `
    ${filterBarHTML(state.f, { placeholder: '🔎 مجموعة…' })}
    <div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}${t === 'approval' && (pending.length + settle.length) ? ' <span class="badge num">' + (pending.length + settle.length) + '</span>' : t === 'roster' && roster.length ? ' <span class="badge num">' + roster.length + '</span>' : ''}</button>`).join('')}</div>
      <span class="chip info num">✨ نقاط الحضور: ${points.getRules().attendance}</span>
      <span class="chip ${attendance.geoSettings().enabled ? 'ok' : ''}">${attendance.geoSettings().enabled ? '📍 الجيوفنس مفعّل' : '📍 الجيوفنس مقفول'}</span>
      <button class="btn btn-ghost btn-sm" data-cancel-modal>🚫 إلغاء/تأجيل</button></div>
    <div id="atBody"></div>`;
  bindFilterBar(el, state.f, () => mountAttendanceHub(el, opts));
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; mountAttendanceHub(el, opts); });
  el.querySelector('[data-cancel-modal]').onclick = () => openCancelSessionsModal({ onDone: () => mountAttendanceHub(el, opts) });
  const body = el.querySelector('#atBody');
  const rerender = () => mountAttendanceHub(el, opts);
  if(state.tab === 'live') renderLive(body, groups, rerender);
  else if(state.tab === 'approval') renderApproval(body, pending, settle, rerender);
  else if(state.tab === 'manual') renderManual(body, groups, rerender);
  else if(state.tab === 'roster') renderRoster(body, roster, rerender);
  else renderStats(body, groups, rerender);
}
function renderLive(body, groups, rerender){
  const d = today(); const now = nowMin();
  const rows = groups.map(g => ({ g, w: attendance.sessionWindow(g.id, d) })).filter(x => x.w);
  body.innerHTML = rows.length ? modalNote('«لايف» = الحصص اللي نافذتها مفتوحة دلوقتي (±15 دقيقة).') +
    `<div class="hub-grid">${rows.map(({ g, w }) => {
      const ins = attendance.listCheckIns({ groupId: g.id, date: d });
      const att = attendance.attendanceFor(g.id, d);
      const open = now >= w.start && now <= w.end;
      const pct = Math.max(0, Math.min(100, Math.round((now - w.start) * 100 / (w.end - w.start))));
      const total = (g.studentIds || []).length;
      return `<div class="card at-live ${open ? 'is-open' : ''}">
        <div class="hub-ghead"><b>${esc(g.name)}</b><span class="chip ${open ? 'ok' : now > w.end ? '' : 'info'}">${open ? '🟢 شغالة دلوقتي' : now > w.end ? '🔒 قفلت' : '⏳ لسه بدري'}</span></div>
        <div class="hub-chips"><span class="chip num">⏰ ${fmt12(w.time)}</span><span class="chip ok num">📸 ${total ? Math.round(ins.length * 100 / total) : 0}% حضّروا</span>${att ? `<span class="chip ${att.status === 'approved' ? 'ok' : 'warn'}">${att.status === 'approved' ? 'معتمد' : 'مستني'}</span>` : ''}</div>
        <div class="at-window"><div class="progress"><i style="width:${open ? pct : now > w.end ? 100 : 0}%"></i></div><span class="hub-muted">${open ? 'فاضل ' + (w.end - now) + ' دقيقة على القفل' : now > w.end ? 'النافذة قفلت' : 'بتفتح بعد ' + (w.start - now) + ' دقيقة'}</span></div>
        ${ins.length ? `<div class="at-livefeed">${ins.slice(0, 8).map(c => `<span class="at-chip">${esc(repo.get('users', c.studentId)?.name || '')} <b class="num">${clock(c.at)}</b> ${c.via === 'self' ? '📱' : '🚪'}</span>`).join('')}</div>` : ''}
        <div class="hub-row-actions"><button class="btn btn-ghost btn-sm" data-ap="${esc(g.id)}">✅ اعتماد حضور</button><button class="btn btn-ghost btn-sm" data-cancel-one="${esc(g.id)}">🚫 إلغاء</button></div></div>`;
    }).join('')}</div>` : '<div class="card empty"><span class="ico">🌙</span>مفيش حصص النهاردة بالفلاتر دي.</div>';
  body.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => openApproveModal(b.dataset.ap, d, rerender));
  body.querySelectorAll('[data-cancel-one]').forEach(b => b.onclick = () => openCancelSessionsModal({ date: d, gid: b.dataset.cancelOne, onDone: rerender }));
}
function renderApproval(body, pending, settle, rerender){
  body.innerHTML = modalNote('حصص <b>اتاخدت</b> ومستنية قرار. «اعتمد الحصة» بيعلّم المربع أخضر في الدفتر حتى لو المجموعة فاضية. «اعتمد الحضور» بيفتح كشف الطلاب.') +
    (settle.length ? `<div class="section-title" style="margin-top:0">⏳ حصص عدّت من غير قرار (${settle.length})</div>` +
      settle.map(p => `<div class="card at-pending"><div class="hub-ghead"><b>${esc(p.g.name)}</b><span class="chip num">${esc(p.date)}</span><span class="chip warn">مستنية تسوية</span></div>
        <div class="hub-row-actions">
          <button class="btn btn-success btn-sm" data-session="${esc(p.g.id)}" data-date="${esc(p.date)}">✅ اعتمد الحصة</button>
          <button class="btn btn-primary btn-sm" data-ap="${esc(p.g.id)}" data-date="${esc(p.date)}">👥 اعتمد الحضور</button>
          <button class="btn btn-info btn-sm" data-post="${esc(p.g.id)}" data-date="${esc(p.date)}">📅 اتأجلت</button>
          <button class="btn btn-danger btn-sm" data-cancel="${esc(p.g.id)}" data-date="${esc(p.date)}">🚫 اتلغت</button>
        </div></div>`).join('') : '') +
    (pending.length ? `<div class="section-title">📋 رصد مستني اعتماد (${pending.length})</div>` + pending.map(a => {
      const total = (a.records || []).length, p = (a.records || []).filter(r => r.status !== 'absent').length;
      return `<div class="card at-pending"><div class="hub-ghead"><b>${esc(a.groupName)}</b><span class="chip num">${esc(a.date)}</span><span class="chip info">${esc(a.source)}</span><span class="chip ok num">${total ? Math.round(p * 100 / total) : 0}% حاضر</span></div>
        <div class="hub-row-actions"><button class="btn btn-success btn-sm" data-ap="${esc(a.groupId)}" data-date="${esc(a.date)}">👥 اعتمد الحضور</button><button class="btn btn-danger btn-sm" data-cancel="${esc(a.groupId)}" data-date="${esc(a.date)}">🚫 اتلغت</button></div></div>`;
    }).join('') : '') +
    (!settle.length && !pending.length ? '<div class="card empty"><span class="ico">🎉</span>مفيش حاجة مستنية — كله متحسم.</div>' : '');
  body.querySelectorAll('[data-session]').forEach(b => b.onclick = () => { try { cycles.approveSessionNoAtt(b.dataset.session, b.dataset.date); toast.success('الحصة اتعتمدت والمربع أخضر ✅'); rerender(); } catch(e){ toast.error(e.message); } });
  body.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => openApproveModal(b.dataset.ap, b.dataset.date, rerender));
  body.querySelectorAll('[data-post]').forEach(b => b.onclick = () => openPostponeModal(b.dataset.post, b.dataset.date, { onDone: rerender }));
  body.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => cancelModal(b.dataset.cancel, b.dataset.date, rerender));
}
function openApproveModal(gid, date, onDone){
  const g = repo.get('groups', gid); if(!g) return;
  const d = date || today();
  const detail = attendance.rosterDetail(gid, d);
  openModal({
    title: '👥 اعتماد حضور — ' + g.name, wide: true, submitLabel: 'اعتماد الحصة والحضور ✅',
    bodyHtml: `<div class="ap-head"><div><b>${esc(g.name)}</b><div class="hub-muted num">${esc(d)} · ${detail.length} طالب</div></div>
        <div class="hub-row-actions"><button class="btn btn-success btn-sm" type="button" data-all="present">✅ تحضير الكل</button><button class="btn btn-danger btn-sm" type="button" data-all="absent">❌ غياب الكل</button><button class="btn btn-ghost btn-sm" type="button" data-all="ci">🚪 من التشيك-إن</button></div></div>
      ${detail.length ? modalNote('جنب كل طالب: حضر إزاي وامتى بالظبط.') : modalNote('المجموعة فاضية — تقدر تعتمد الحصة بس من زر «اعتمد الحصة» في القائمة، أو اعتمد هنا وهتتحسب الحصة في الدفتر.')}
      <div class="ap-list">${detail.map(r => `<div class="ap-row">${avatarHTML(r.student, { size: 34 })}
        <div class="ap-name"><b>${esc(r.student.name)}</b><div class="hub-muted num">${esc(r.student.code || '')}</div></div>
        <div class="ap-src">${r.via ? `<span class="chip ${r.via === 'door' || r.via === 'self' ? 'ok' : 'info'}">${esc(attendance.VIA[r.via] || r.via)}</span>` : '<span class="chip">لسه متسجلش</span>'}${r.at ? `<span class="ap-time num">${clock(r.at)}</span>` : ''}</div>
        <select class="input ap-status" data-sid="${esc(r.student.id)}"><option value="present" ${r.status === 'present' ? 'selected' : ''}>✅ حاضر</option><option value="absent" ${r.status === 'absent' ? 'selected' : ''}>❌ غايب</option></select></div>`).join('') || '<div class="hub-muted">مفيش طلاب</div>'}</div>
      <div class="ap-foot">نسبة الحضور: <b class="num" id="apPct">0%</b></div>`,
    onOpen: R => {
      const calc = () => { const v = [...R.querySelectorAll('.ap-status')].map(s => s.value); const p = v.filter(x => x === 'present').length; R.querySelector('#apPct').textContent = (v.length ? Math.round(p * 100 / v.length) : 0) + '%'; };
      R.querySelectorAll('.ap-status').forEach(s => s.addEventListener('change', calc));
      R.querySelectorAll('[data-all]').forEach(b => b.onclick = () => { const m = b.dataset.all; R.querySelectorAll('.ap-status').forEach(s => { if(m === 'ci'){ const row = detail.find(x => x.student.id === s.dataset.sid); s.value = row?.checkIn ? 'present' : 'absent'; } else s.value = m; }); calc(); });
      calc();
    },
    onSubmit: (dd, close, R) => {
      const records = [...R.querySelectorAll('.ap-status')].map(s => ({ studentId: s.dataset.sid, status: s.value }));
      const user = auth.getCurrentUser();
      if(records.length){
        const doc = attendance.saveManualAttendance({ groupId: gid, date: d, records, by: user.id, source: user.role === 'teacher' ? 'teacher' : 'settle', status: 'approved', via: user.role });
        attendance.approveAttendance(doc.id, user.id);
      }
      cycles.markSessionByDate(gid, d, 'normal');
      close(true); toast.success('اتاعتمدت الحصة والحضور ✅'); confetti(70); onDone?.();
    }
  });
}
function cancelModal(gid, date, onDone){
  openModal({ title: '🚫 الحصة اتلغت', bodyHtml: modalNote('المربع أحمر والنصاب +1، والطلاب هيتبلّغوا لو الحصة لسه جاية.') + textField('سبب الإلغاء', 'reason', 'text', '', true) + textField('ملاحظة', 'note', 'text', ''), submitLabel: 'إلغاء 🚫',
    onSubmit: (d, close) => { if(!d.reason) throw new Error('اكتب السبب'); cycles.markSessionByDate(gid, date, 'cancelled', d.reason, d.note); const att = attendance.attendanceFor(gid, date); if(att?.status === 'pending') attendance.rejectAttendance(att.id, d.reason); close(true); toast.info('اتلغت'); onDone?.(); } });
}
function renderManual(body, groups, rerender){
  if(!groups.length || !state.gid){ body.innerHTML = '<div class="card empty"><span class="ico">🗂️</span>مفيش مجموعات.</div>'; return; }
  const g = repo.get('groups', state.gid) || groups[0];
  body.innerHTML = `<div class="card"><div class="bd-bar">
      <select class="input" id="atGroup">${groups.map(x => `<option value="${esc(x.id)}" ${x.id === g.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <input type="date" class="input bd-date" id="atDate" value="${state.date}">
      <button class="btn btn-primary btn-sm" data-open>👥 افتح مودال الحضور</button>
      <button class="btn btn-success btn-sm" data-session-only>✅ اعتمد الحصة بس</button></div>
    ${modalNote('«اعتمد الحصة بس» بيعلّم المربع أخضر في الدفتر حتى لو مفيش طلاب.')}</div>`;
  on(body, '#atGroup', 'change', e => { state.gid = e.target.value; rerender(); });
  on(body, '#atDate', 'change', e => { state.date = e.target.value; rerender(); });
  on(body, '[data-open]', 'click', () => openApproveModal(g.id, state.date, rerender));
  on(body, '[data-session-only]', 'click', () => { try { cycles.approveSessionNoAtt(g.id, state.date); toast.success('الحصة اتعتمدت ✅'); rerender(); } catch(e){ toast.error(e.message); } });
}
function renderRoster(body, roster, rerender){
  body.innerHTML = modalNote('آخر اليوم: الحصص اللي <b>خلص وقتها</b> بس. قرارك: اتاخدت / اتلغت / اتأجلت لموعد كذا.') +
    (roster.length ? roster.map(r => {
      const done = r.attendance?.status === 'approved';
      const sq = cycles.squaresView(r.group.id, cycles.openRangeOf(r.group).key).cells.find(c => c.date === r.date);
      const present = r.detail.filter(x => x.checkIn).length; const total = r.students.length;
      return `<div class="card at-roster ${done ? 'is-done' : ''}">
        <div class="hub-ghead"><b>${esc(r.group.name)}</b><span class="chip num">${fmt12(r.time)}</span>
          ${sq ? `<span class="chip ${sq.state === 'cancelled' ? 'bad' : sq.state === 'madeup' ? 'info' : sq.state === 'postponed' ? 'warn' : 'ok'}">المربع: ${esc(cycles.SQUARE_STATES[sq.state]?.label || sq.state)}</span>` : ''}
          <span class="chip ok num">📸 ${total ? Math.round(present * 100 / total) : 0}% حضّروا بنفسهم</span>
          ${done ? '<span class="chip ok">معتمد ✅</span>' : '<span class="chip warn">مستني قرار</span>'}</div>
        <div class="hub-row-actions" style="margin-top:10px">
          <button class="btn btn-success btn-sm" data-session="${esc(r.group.id)}">✅ اعتمد الحصة</button>
          <button class="btn btn-primary btn-sm" data-tok="${esc(r.group.id)}">👥 اعتمد الحضور</button>
          <button class="btn btn-info btn-sm" data-post="${esc(r.group.id)}">📅 اتأجلت</button>
          <button class="btn btn-danger btn-sm" data-can="${esc(r.group.id)}">🚫 اتلغت</button></div></div>`;
    }).join('') : '<div class="card empty"><span class="ico">🌙</span>مفيش حصص خلص وقتها النهاردة.</div>');
  const d = today();
  body.querySelectorAll('[data-session]').forEach(b => b.onclick = () => { try { cycles.approveSessionNoAtt(b.dataset.session, d); toast.success('الحصة اتعتمدت ✅'); rerender(); } catch(e){ toast.error(e.message); } });
  body.querySelectorAll('[data-tok]').forEach(b => b.onclick = () => openApproveModal(b.dataset.tok, d, rerender));
  body.querySelectorAll('[data-post]').forEach(b => b.onclick = () => openPostponeModal(b.dataset.post, d, { onDone: rerender }));
  body.querySelectorAll('[data-can]').forEach(b => b.onclick = () => cancelModal(b.dataset.can, d, rerender));
}
function renderStats(body, groups, rerender){
  const rows = groups.map(g => ({ g, st: attendance.groupMonthStats(g.id, state.ym) }));
  body.innerHTML = `<div class="bd-bar"><input type="month" class="input bd-date" id="atYm" value="${state.ym}"></div>
    <div class="table-wrap"><table><thead><tr><th>المجموعة</th><th>حصص مرصودة</th><th>نسبة الحضور</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td data-th="المجموعة"><b>${esc(r.g.name)}</b></td><td data-th="حصص" class="num">${r.st.sessions}</td><td data-th="النسبة"><div class="at-pct"><div class="progress"><i style="width:${r.st.pct}%"></i></div><b class="num">${r.st.pct}%</b></div></td></tr>`).join('')}</tbody></table></div>`;
  on(body, '#atYm', 'change', e => { state.ym = e.target.value; rerender(); });
}