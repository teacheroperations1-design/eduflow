// Operations — briefing, follow-ups, full automation console (rules + preview + run now + run log),
// date-range reports with charts/CSV/print, and the notification seen report.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { avatarHTML } from '../components/people.js';
import { groupsInScope, studentsOfGroup } from '../../domain/assignments.js';
import * as ops from '../../domain/ops.js';
import * as notify from '../../domain/notify.js';
import * as teacherReport from '../../domain/teacher-report.js';
import { nowYM } from '../../domain/money.js';
import { dayAr, fmt12 } from '../../domain/schedule.js';
import { weekdayOf } from '../../domain/schedule-overrides.js';
import { openStudentDetail } from '../users/student-detail.js';
import { countAll, reveal, bag } from '../components/motion.js';

const state = { tab: 'brief', ym: '', from: '', to: '', follow: '' };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const HUES = ['#6366f1', '#a78bfa', '#22c55e', '#f59e0b', '#3b82f6', '#f472b6', '#22d3ee', '#f97316'];
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
let fx = bag();

function csv(name, rows){
  const body = '\uFEFF' + rows.map(r => r.map(c => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  toast.success('اتنزّل الملف ⬇️');
}
export async function mountOpsHub(el, opts = {}){
  fx.dispose(); fx = bag();
  if(!state.ym) state.ym = nowYM();
  if(!state.to) state.to = iso(new Date());
  if(!state.from) state.from = iso(new Date(Date.now() - 29 * 86400000));
  const tabs = [['brief', '📊 البريفينج'], ['follow', '📌 المتابعات'], ['auto', '🤖 الأتمتة'], ['reports', '📈 التقارير'], ['teachers', '🧑‍🏫 الأساتذة'], ['seen', '👁️ المشاهدة']];
  el.innerHTML = `<div class="pg-head"><div><h2>🤖 الأتمتة والتقارير</h2><p class="pg-sub">قواعد بتشتغل لوحدها · تشغيل يدوي بمعاينة · تقارير على أي مدى تاريخي</p></div></div>
    <div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('')}</div>
      ${state.tab === 'teachers' ? `<input type="month" class="input bd-date" id="opYm" value="${state.ym}">` : ''}</div>
    <div id="opBody"></div>`;
  const rerender = () => mountOpsHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  el.querySelector('#opYm')?.addEventListener('change', e => { state.ym = e.target.value; rerender(); });
  const body = el.querySelector('#opBody');
  if(state.tab === 'brief') renderBrief(body, rerender);
  else if(state.tab === 'follow') renderFollow(body, rerender);
  else if(state.tab === 'auto') renderAuto(body, rerender);
  else if(state.tab === 'reports') renderReports(body, rerender);
  else if(state.tab === 'teachers') renderTeachers(body);
  else renderSeen(body);
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
function renderBrief(body, rerender){
  const b = ops.briefing(auth.getCurrentUser());
  const items = [['attendance', '📸 حضور مستني', 'attendance'], ['settle', '⏳ تسوية حصص', 'ledger'], ['requests', '📝 طلبات تسجيل', 'requests'], ['disputes', '⚖️ اعتراضات', 'objections'], ['leaderPayments', '💰 بلاغات ليدر', 'leaders'], ['barcode', '🏷️ باركود', 'barcode'], ['store', '🎁 استبدال', 'store']].filter(([k]) => b.pending[k]);
  body.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi" data-reveal><span class="ico">🗂️</span><div class="v num" data-count="${b.groups}">0</div><div class="l">مجموعة</div></div>
      <div class="kpi" data-reveal><span class="ico">🧑‍🎓</span><div class="v num" data-count="${b.students}">0</div><div class="l">طالب</div></div>
      <div class="kpi" data-reveal><span class="ico">💵</span><div class="v num" data-count="${b.collectedToday}">0</div><div class="l">محصّل النهاردة</div></div>
      <div class="kpi" data-reveal><span class="ico">💰</span><div class="v num" data-count="${b.collectedMonth}">0</div><div class="l">محصّل الشهر</div></div>
      <div class="kpi" data-reveal><span class="ico">⚠️</span><div class="v num" data-count="${b.arrears}">0</div><div class="l">متأخرات</div></div>
    </div>
    <div class="grid-2" style="margin-top:16px">
      <div class="card" data-reveal><div class="card-title">📅 حصص اليوم</div>
        ${b.today.length ? b.today.map(s => `<div class="hub-line"><span><b>${esc(s.group.name)}</b><div class="hub-muted num">${fmt12(s.time)} · ${s.students} طالب</div></span><span class="chip ${s.status === 'live' ? 'ok' : s.status === 'cancelled' ? 'bad' : s.status === 'done' ? '' : 'info'}">${({ live: 'الآن', upcoming: 'قادمة', done: 'انتهت', cancelled: 'ملغية' })[s.status]}</span></div>`).join('') : '<div class="hub-muted">مفيش حصص النهاردة</div>'}
        ${b.next ? `<div class="op-next">⏭️ الجاية: <b>${esc(b.next.group.name)}</b> — ${dayAr(weekdayOf(b.next.date))} <span class="num">${fmt12(b.next.time)}</span></div>` : ''}</div>
      <div class="card" data-reveal><div class="card-title">⏳ محتاج قرار</div>
        ${items.length ? items.map(([k, label, sec]) => `<div class="hub-line"><span>${label}</span><span><b class="num">${b.pending[k]}</b> <button class="btn btn-ghost btn-sm" data-goto="${sec}">افتح</button></span></div>`).join('') : '<div class="empty"><span class="ico">🎉</span>كل حاجة متحسمة</div>'}
        <button class="btn btn-info btn-sm" data-digest style="margin-top:12px">📊 ابعتلي بريفينج دلوقتي</button></div>
    </div>`;
  body.querySelectorAll('[data-goto]').forEach(x => x.onclick = () => { location.hash = '#' + x.dataset.goto; });
  body.querySelector('[data-digest]').onclick = () => { const r = ops.runRuleNow('digest'); toast[r.ok ? 'success' : 'info'](r.message); };
}
function renderFollow(body, rerender){
  const user = auth.getCurrentUser();
  let list = ops.listFollowUps(user);
  if(state.follow) list = list.filter(f => f.status === state.follow);
  const open = list.filter(f => f.status === 'open');
  body.innerHTML = `<div class="bd-bar">
      <select class="input hub-f" id="fuStatus"><option value="">كل الحالات</option><option value="open" ${state.follow === 'open' ? 'selected' : ''}>مفتوحة</option><option value="done" ${state.follow === 'done' ? 'selected' : ''}>خلصت</option></select>
      <div class="hub-meta" style="flex:1"><span class="chip num">${open.length}</span> متابعة مفتوحة</div>
      <button class="btn btn-primary btn-sm" data-new>➕ متابعة</button></div>
    ${list.length ? `<div class="card as-inbox">${list.map(f => {
      const s = f.studentId ? repo.get('users', f.studentId) : null;
      const late = f.dueAt && f.status === 'open' && f.dueAt < Date.now();
      return `<div class="as-irow"><div><b>${esc(f.note)}</b><div class="hub-muted">${esc(repo.get('groups', f.groupId)?.name || '')}${s ? ' · ' + esc(s.name) : ''}${f.dueAt ? ' · استحقاق <span class="num">' + new Date(f.dueAt).toLocaleDateString('ar-EG') + '</span>' : ''} ${late ? '<span class="chip bad">متأخرة</span>' : ''}</div></div>
        <div class="hub-row-actions"><span class="chip ${f.status === 'done' ? 'ok' : 'warn'}">${f.status === 'done' ? 'خلصت' : 'مفتوحة'}</span>
          ${s ? `<button class="btn btn-ghost btn-sm" data-detail="${esc(s.id)}">👤</button>` : ''}
          ${f.status === 'open' ? `<button class="btn btn-success btn-sm" data-done="${esc(f.id)}">✓ تم</button>` : `<button class="btn btn-ghost btn-sm" data-reopen="${esc(f.id)}">رجوع</button>`}
          <button class="btn btn-danger btn-sm" data-rm="${esc(f.id)}">✕</button></div></div>`;
    }).join('')}</div>` : '<div class="card empty"><span class="ico">📌</span>مفيش متابعات — ضيف تذكير لمتابعة طالب أو دفعة.</div>'}`;
  body.querySelector('#fuStatus').onchange = e => { state.follow = e.target.value; rerender(); };
  body.querySelector('[data-new]').onclick = () => {
    const gs = groupsInScope(user);
    if(!gs.length){ toast.warning('اعمل مجموعة الأول'); return; }
    openModal({ title: '📌 متابعة جديدة', wide: true, submitLabel: 'إضافة',
      bodyHtml: selectField('المجموعة', 'groupId', gs.map(g => ({ value: g.id, label: g.name })), gs[0].id) +
        `<div class="efx-field"><label>الطالب (اختياري)</label><select class="input" id="f_studentId"></select></div>` +
        textField('الملاحظة', 'note', 'text', '', true) + textField('تاريخ الاستحقاق', 'due', 'date', ''),
      onOpen: R => { const gSel = R.querySelector('#f_groupId'), sSel = R.querySelector('#f_studentId');
        const fill = () => sSel.innerHTML = '<option value="">— من غير طالب —</option>' + studentsOfGroup(gSel.value).map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
        gSel.onchange = fill; fill(); },
      onSubmit: (d, close, R) => { if(!validateRequired(R)) return; ops.addFollowUp({ groupId: d.groupId, studentId: d.studentId || null, note: d.note, dueAt: d.due ? new Date(d.due + 'T09:00:00').getTime() : null }); close(true); toast.success('اتضافت 📌'); rerender(); } });
  };
  body.querySelectorAll('[data-done]').forEach(b => b.onclick = () => { ops.setFollowUpStatus(b.dataset.done, 'done'); toast.success('خلصت ✅'); rerender(); });
  body.querySelectorAll('[data-reopen]').forEach(b => b.onclick = () => { ops.setFollowUpStatus(b.dataset.reopen, 'open'); rerender(); });
  body.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { ops.removeFollowUp(b.dataset.rm); toast.info('اتمسحت'); rerender(); });
  body.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => openStudentDetail(b.dataset.detail, { onChanged: rerender }));
}
function renderAuto(body, rerender){
  const r = ops.getAutoRules();
  const log = ops.autoLog(20);
  const rules = [
    ['digest', '📊 بريفينج يومي للموظفين', 'يبعتلك ملخص اليوم في الجرس كل يوم في الساعة المحددة.', [['hour', 'ساعة الإرسال', 'number', r.digest.hour, 0, 23]], r.digest.enabled],
    ['sessionReminder', '⏰ تذكير الطلاب قبل الحصة', 'يبعت تنبيه لكل طلاب المجموعة قبل حصتها بالمدة المحددة.', [['minutesBefore', 'قبل كام دقيقة', 'number', r.sessionReminder.minutesBefore, 5, 240]], r.sessionReminder.enabled],
    ['paymentReminder', '💰 تذكير الدفعات شهرياً', 'يعمّر طابور الواتساب للمتأخرين في اليوم المحدد من الشهر.', [['day', 'يوم في الشهر', 'number', r.paymentReminder.day, 1, 28]], r.paymentReminder.enabled]
  ];
  body.innerHTML = `
    <div class="op-rules">${rules.map(([key, title, desc, fields, on]) => {
      const pv = ops.previewRule(key);
      return `<div class="card op-rulecard ${on ? 'is-on' : ''}" data-reveal>
        <div class="op-rhead"><div><b>${title}</b><div class="hub-muted">${desc}</div></div>
          <label class="op-switch"><input type="checkbox" data-on="${key}" ${on ? 'checked' : ''}><span></span></label></div>
        <div class="op-rfields">${fields.map(([f, label, type, val, min, max]) => `<div class="efx-field"><label>${label}</label><input class="input num" data-field="${key}.${f}" type="${type}" value="${val}" min="${min}" max="${max}"></div>`).join('')}
          ${key === 'paymentReminder' ? `<div class="efx-field efx-check"><label for="opOnlyWarn">بعد الإنذار بس</label><input id="opOnlyWarn" type="checkbox" data-field="paymentReminder.onlyWarnPassed" ${r.paymentReminder.onlyWarnPassed ? 'checked' : ''}></div>` : ''}</div>
        <div class="op-preview">هيوصل دلوقتي لـ <b class="num">${pv.count}</b> ${key === 'digest' ? 'موظف' : key === 'sessionReminder' ? 'طالب' : 'رسالة'}${pv.sample.length ? ' · <span class="hub-muted">' + pv.sample.map(esc).join(' · ') + '</span>' : ''}</div>
        <div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-run="${key}">▶️ شغّل دلوقتي</button><button class="btn btn-ghost btn-sm" data-pv="${key}">👁️ معاينة</button></div>
      </div>`;
    }).join('')}</div>
    <div class="hub-row-actions" style="margin:14px 0"><button class="btn btn-primary" data-save>💾 حفظ كل القواعد</button><span class="hub-muted">الأتمتة بتشتغل والصفحة مفتوحة (فحص كل دقيقة) وبتستخدم منع تكرار فمفيش رسايل مكررة.</span></div>
    <div class="card"><div class="card-title">🧾 سجل التشغيل <span class="chip num">${log.length}</span></div>
      ${log.length ? `<div class="table-wrap"><table><thead><tr><th>القاعدة</th><th>النتيجة</th><th>المستهدفين</th><th>النوع</th><th>الوقت</th></tr></thead>
        <tbody>${log.map(l => `<tr><td data-th="القاعدة"><b>${esc(({ digest: '📊 بريفينج', sessionReminder: '⏰ تذكير حصة', paymentReminder: '💰 تذكير دفعات' })[l.rule] || l.rule)}</b><div class="hub-muted">${esc(l.text)}</div></td>
          <td data-th="النتيجة"><span class="chip ${l.ok ? 'ok' : 'bad'}">${l.ok ? 'تم' : 'فشل'}</span></td>
          <td data-th="المستهدفين" class="num">${l.targets}</td>
          <td data-th="النوع"><span class="chip ${l.manual ? 'info' : ''}">${l.manual ? 'يدوي' : 'تلقائي'}</span></td>
          <td data-th="الوقت" class="num">${new Date(l.at).toLocaleString('ar-EG')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="hub-muted">لسه مفيش تشغيل — دوس «شغّل دلوقتي» في أي قاعدة.</div>'}</div>`;
  body.querySelector('[data-save]').onclick = () => {
    const patch = { digest: { ...r.digest }, sessionReminder: { ...r.sessionReminder }, paymentReminder: { ...r.paymentReminder } };
    body.querySelectorAll('[data-on]').forEach(i => { patch[i.dataset.on].enabled = i.checked; });
    body.querySelectorAll('[data-field]').forEach(i => { const [rule, field] = i.dataset.field.split('.'); patch[rule][field] = i.type === 'checkbox' ? i.checked : Number(i.value); });
    ops.saveAutoRules(patch); toast.success('اتحفظت القواعد 🤖'); rerender();
  };
  body.querySelectorAll('[data-run]').forEach(b => b.onclick = () => { try { const res = ops.runRuleNow(b.dataset.run); toast[res.ok ? 'success' : 'info'](res.message); rerender(); } catch(e){ toast.error(e.message); } });
  body.querySelectorAll('[data-pv]').forEach(b => b.onclick = () => { const pv = ops.previewRule(b.dataset.pv);
    openModal({ title: '👁️ معاينة — ' + pv.label, submitLabel: false, bodyHtml: modalNote('دي معاينة بس — مفيش حاجة اتبعتت.') + `<div class="op-pvcount"><b class="num">${pv.count}</b><span>مستهدف دلوقتي</span></div>` + (pv.sample.length ? pv.sample.map(s => `<div class="hub-line"><span>${esc(s)}</span></div>`).join('') : '<div class="hub-muted">مفيش حد مطابق للشروط دلوقتي.</div>') }); });
}
function renderReports(body, rerender){
  const user = auth.getCurrentUser();
  const rep = ops.rangeReport({ from: state.from, to: state.to, user });
  const series = ops.dailySeries({ from: state.from, to: state.to, user });
  const max = Math.max(1, ...series.map(s => s.total));
  const quick = [['الشهر ده', () => { const d = new Date(); state.from = iso(new Date(d.getFullYear(), d.getMonth(), 1)); state.to = iso(d); }],
    ['آخر 30 يوم', () => { state.to = iso(new Date()); state.from = iso(new Date(Date.now() - 29 * 86400000)); }],
    ['آخر 90 يوم', () => { state.to = iso(new Date()); state.from = iso(new Date(Date.now() - 89 * 86400000)); }],
    ['السنة دي', () => { const d = new Date(); state.from = d.getFullYear() + '-01-01'; state.to = iso(d); }]];
  body.innerHTML = `
    <div class="bd-bar">
      <div class="efx-field op-date"><label>من</label><input type="date" class="input" id="rpFrom" value="${state.from}"></div>
      <div class="efx-field op-date"><label>لحد</label><input type="date" class="input" id="rpTo" value="${state.to}"></div>
      <div class="op-quick">${quick.map(([l], i) => `<button class="btn btn-ghost btn-sm" data-q="${i}">${l}</button>`).join('')}</div>
      <button class="btn btn-ghost btn-sm" data-csv>⬇️ CSV</button>
      <button class="btn btn-ghost btn-sm" data-print>🖨️ طباعة</button>
    </div>
    <div class="op-rangehead">📈 تقرير من <b class="num">${rep.from}</b> إلى <b class="num">${rep.to}</b> · <span class="num">${rep.days}</span> يوم · <span class="num">${rep.groups}</span> مجموعة · <span class="num">${rep.students}</span> طالب</div>
    <div class="kpi-grid">
      <div class="kpi" data-reveal><span class="ico">💰</span><div class="v num" data-count="${rep.collected}">0</div><div class="l">محصّل في المدى (ج)</div></div>
      <div class="kpi" data-reveal><span class="ico">🏢</span><div class="v num" data-count="${rep.share}">0</div><div class="l">حق السناتر (ج)</div></div>
      <div class="kpi" data-reveal><span class="ico">🧑‍🏫</span><div class="v num" data-count="${rep.net}">0</div><div class="l">صافي الأساتذة (ج)</div></div>
      <div class="kpi" data-reveal><span class="ico">🧾</span><div class="v num" data-count="${rep.expenses}">0</div><div class="l">مصروفات (ج)</div></div>
      <div class="kpi ${rep.balance < 0 ? 'is-warn' : 'is-ok'}" data-reveal><span class="ico">🏦</span><div class="v num" data-count="${rep.balance}">0</div><div class="l">رصيد الفترة (ج)</div></div>
      <div class="kpi" data-reveal><span class="ico">📸</span><div class="v num" data-count="${rep.attendancePct}" data-suffix="%">0</div><div class="l">نسبة الحضور</div></div>
      <div class="kpi" data-reveal><span class="ico">📝</span><div class="v num" data-count="${rep.exams}">0</div><div class="l">امتحان متصحح</div></div>
      <div class="kpi" data-reveal><span class="ico">✨</span><div class="v num" data-count="${rep.pointsGiven}">0</div><div class="l">نقاط ممنوحة</div></div>
    </div>
    <div class="card rp-chart" data-reveal><div class="card-title">📊 التحصيل اليومي <span class="chip num">${rep.paymentsCount} دفعة</span></div>
      <div class="op-bars">${series.map((s, i) => `<div class="op-bar" title="${s.date}: ${fmt(s.total)} ج"><i style="height:${Math.max(2, s.total * 100 / max)}%;background:linear-gradient(180deg,${HUES[i % HUES.length]},${HUES[i % HUES.length]}55)"></i>${series.length <= 31 ? `<span class="num">${s.label}</span>` : ''}</div>`).join('')}</div>
      <div class="hub-muted">أعلى يوم: <b class="num">${fmt(Math.max(...series.map(s => s.total)))}</b> ج · متوسط يومي: <b class="num">${fmt(Math.round(rep.collected / rep.days))}</b> ج</div></div>
    <div class="section-title">🗂️ تفصيل المجموعات</div>
    ${rep.perGroup.length ? `<div class="table-wrap" data-reveal><table><thead><tr><th>المجموعة</th><th>الأستاذ</th><th>طلاب/متوقع</th><th>دفعات</th><th>محصّل</th><th>حق سنتر</th><th>حصص</th><th>حضور</th><th>امتحانات</th></tr></thead>
      <tbody>${rep.perGroup.map(g => `<tr><td data-th="المجموعة"><b>${esc(g.name)}</b><div class="hub-muted">${esc(g.center)}</div></td>
        <td data-th="الأستاذ">${esc(g.teacher)}</td><td data-th="طلاب" class="num">${g.students}/${g.expected}</td>
        <td data-th="دفعات" class="num">${g.payments}</td><td data-th="محصّل" class="num">${fmt(g.collected)}</td>
        <td data-th="حق سنتر" class="num">${fmt(g.share)}</td><td data-th="حصص" class="num">${g.sessions}</td>
        <td data-th="حضور"><div class="at-pct"><div class="progress"><i style="width:${g.attendancePct}%"></i></div><b class="num">${g.attendancePct}%</b></div></td>
        <td data-th="امتحانات" class="num">${g.exams}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card empty">مفيش مجموعات</div>'}
    <div class="section-title">⚠️ أعلى المتأخرات دلوقتي <span class="chip warn num">${fmt(rep.arrearsTotal)} ج</span></div>
    ${rep.arrears.length ? `<div class="card op-arrears" data-reveal>${rep.arrears.slice(0, 20).map(a => `<div class="hub-line"><span class="ld-person">${avatarHTML(a.student, { size: 32 })}<span><b>${esc(a.student.name)}</b><div class="hub-muted">${esc(a.group.name)} · <span class="num">${esc(a.student.phone || '—')}</span></div></span></span><span><b class="num ld-rem">${fmt(a.rem)} ج</b> <button class="btn btn-ghost btn-sm" data-detail="${esc(a.student.id)}">👤</button></span></div>`).join('')}</div>` : '<div class="card empty"><span class="ico">🎉</span>مفيش متأخرات</div>'}`;
  const on = (s, e, f) => { const n = body.querySelector(s); if(n) n.addEventListener(e, f); };
  on('#rpFrom', 'change', e => { state.from = e.target.value; rerender(); });
  on('#rpTo', 'change', e => { state.to = e.target.value; rerender(); });
  body.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { quick[Number(b.dataset.q)][1](); rerender(); });
  on('[data-print]', 'click', () => window.print());
  on('[data-csv]', 'click', () => csv('eduflow-report-' + rep.from + '_' + rep.to + '.csv',
    [['المجموعة', 'الأستاذ', 'السنتر', 'طلاب', 'متوقع', 'دفعات', 'محصّل', 'حق سنتر', 'حصص', 'حضور%', 'امتحانات'],
     ...rep.perGroup.map(g => [g.name, g.teacher, g.center, g.students, g.expected, g.payments, g.collected, g.share, g.sessions, g.attendancePct, g.exams])]));
  body.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => openStudentDetail(b.dataset.detail, { onChanged: rerender }));
}
function renderTeachers(body){
  const rows = teacherReport.reportFor(auth.getCurrentUser(), state.ym);
  body.innerHTML = rows.length ? rows.map(r => `<div class="card op-report" data-reveal>
    <div class="hub-ghead">${avatarHTML(r.teacher, { size: 44 })}<div style="flex:1"><b>${esc(r.teacher.name)}</b><div class="hub-muted">${esc(r.teacher.subject || '—')}</div></div><span class="chip num">${state.ym}</span></div>
    <div class="kpi-grid" style="margin-top:12px">
      <div class="kpi"><div class="v num">${r.groups}</div><div class="l">مجموعة</div></div>
      <div class="kpi"><div class="v num">${r.students}</div><div class="l">طالب</div></div>
      <div class="kpi"><div class="v num">${fmt(r.collected)}</div><div class="l">محصّل</div></div>
      <div class="kpi"><div class="v num">${fmt(r.net)}</div><div class="l">صافي</div></div>
      <div class="kpi"><div class="v num">${r.attendancePct}%</div><div class="l">حضور</div></div>
      <div class="kpi ${r.settle ? 'is-warn' : ''}"><div class="v num">${r.settle}</div><div class="l">تسويات</div></div>
    </div>
    ${r.perGroup.length ? `<div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>المجموعة</th><th>محصّل</th><th>متوقع</th><th>متأخرات</th><th>صافي</th></tr></thead>
      <tbody>${r.perGroup.map(g => `<tr><td data-th="المجموعة">${esc(g.name)}</td><td data-th="محصّل" class="num">${fmt(g.collected)}</td><td data-th="متوقع" class="num">${fmt(g.expected)}</td><td data-th="متأخرات" class="num">${fmt(g.arrears)}</td><td data-th="صافي" class="num ah-net">${fmt(g.net)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  </div>`).join('') : '<div class="card empty"><span class="ico">🧑‍🏫</span>مفيش تقارير للفترة دي</div>';
}
function renderSeen(body){
  const rows = notify.seenReport({ event: 'payment:reminder' });
  const totalSeen = rows.reduce((s, r) => s + r.seen, 0);
  const totalAll = rows.reduce((s, r) => s + r.total, 0);
  body.innerHTML = `<div class="kpi-grid" style="margin-bottom:14px">
      <div class="kpi"><span class="ico">🔔</span><div class="v num">${rows.length}</div><div class="l">إشعار تأخير</div></div>
      <div class="kpi"><span class="ico">👁️</span><div class="v num">${totalSeen}</div><div class="l">شافوا</div></div>
      <div class="kpi ${totalAll - totalSeen ? 'is-warn' : 'is-ok'}"><span class="ico">🙈</span><div class="v num">${totalAll - totalSeen}</div><div class="l">لسه مشافوش</div></div>
    </div>
    ${rows.length ? rows.map(r => `<div class="card" style="margin-bottom:12px" data-reveal>
      <div class="hub-line"><b>${esc(r.notif.title)}</b><span class="chip ${r.seen === r.total && r.total ? 'ok' : 'warn'} num">${r.seen}/${r.total} شافوا</span></div>
      <div class="hub-muted num">${new Date(r.notif.at).toLocaleString('ar-EG')}</div>
      ${r.rows.map(x => `<div class="hub-line"><span class="ld-person">${avatarHTML(x.user, { size: 30 })}<span>${esc(x.user.name)} <span class="num hub-code">${esc(x.user.code || '')}</span></span></span>${x.seen ? `<span class="chip ok">👁️ شاف · <span class="num">${new Date(x.at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</span></span>` : '<span class="chip bad">لسه مشافش</span>'}</div>`).join('')}
    </div>`).join('') : '<div class="card empty"><span class="ico">👁️</span>مفيش إشعارات تأخير لسه — بتتعمل تلقائي من طابور الواتساب أو من قاعدة تذكير الدفعات.</div>'}`;
}