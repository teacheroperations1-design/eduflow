// Settlement desk — center + window + optional teacher filter (admin) → tally → one demand figure
// including carried debt → close with received amount. Pre-system entry, debt payoff, printable tally.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { groupsInScope } from '../../domain/assignments.js';
import * as st from '../../domain/settlements.js';
import * as payments from '../../domain/payments.js';
import * as cycles from '../../domain/cycles.js';
import * as activity from '../components/activity.js';
import { openPayModal } from '../ledger/ledger-modals.js';

const SECTION = 'settlement';
const state = { center: '', teacher: '', from: '', to: '', picked: [], pv: null };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const on = (r, s, e, f) => { const n = r.querySelector(s); if(n) n.addEventListener(e, f); };

export async function mountSettlementHub(el, opts = {}){
  activity.ensureCss();
  const user = auth.getCurrentUser();
  let pre = '';
  try { pre = sessionStorage.getItem('se_center') || ''; sessionStorage.removeItem('se_center'); } catch {}
  const allGroups = groupsInScope(user);
  const centers = [...new Set(allGroups.map(g => g.center).filter(Boolean))];
  if(pre && centers.includes(pre)) state.center = pre;
  if(!state.center || !centers.includes(state.center)) state.center = centers[0] || '';
  const scoped = state.teacher ? allGroups.filter(g => g.teacherId === state.teacher) : allGroups;
  const cGroups = scoped.filter(g => (g.center || '') === state.center);
  if(state.center && (!state.from || pre)){ const w = st.nextWindow(state.center); state.from = w.from; state.to = w.to; state.picked = []; state.pv = null; }
  if(!state.picked.length) state.picked = cGroups.map(g => g.id);
  else state.picked = state.picked.filter(id => cGroups.some(g => g.id === id));
  const history = st.list({ center: state.center, user });
  const debt = st.carriedDebt(state.center);
  const teachers = repo.query('users', u => u.role === 'teacher');

  el.innerHTML = `
    <div class="pg-head"><div><h2>🤝 التسوية مع السنتر</h2><p class="pg-sub">دورة التحصيل منفصلة عن دورة المجموعة · حق السنتر من المحصّل فعلاً</p></div>
      <div class="hub-row-actions"><button class="btn btn-ghost btn-sm" data-pre>🕰️ قبل السيستم</button><button class="btn btn-ghost btn-sm" data-print>🖨️ كشف جرد</button></div></div>
    ${centers.length ? `
    <div class="card se-bar">
      <select class="input" id="seCenter">${centers.map(c => `<option ${c === state.center ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      ${user.role === 'admin' ? `<select class="input" id="seTeacher"><option value="">كل الأساتذة</option>${teachers.map(t => `<option value="${esc(t.id)}" ${state.teacher === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : ''}
      <div class="efx-field se-d"><label>من</label><input type="date" class="input" id="seFrom" value="${state.from}"></div>
      <div class="efx-field se-d"><label>لحد</label><input type="date" class="input" id="seTo" value="${state.to}"></div>
      <button class="btn btn-primary" id="seCalc">🧮 احسب الجرد</button>
      ${debt ? `<span class="chip warn num">دين مرحّل ${fmt(debt)} ج</span>` : ''}
    </div>
    <div class="se-groups">${cGroups.length ? cGroups.map(g => `<label class="se-gchip ${state.picked.includes(g.id) ? 'on' : ''}"><input type="checkbox" data-gp="${esc(g.id)}" ${state.picked.includes(g.id) ? 'checked' : ''}><span>${esc(g.name)}</span><small class="num">${(g.studentIds || []).length}/${g.expectedStudents || 0}</small></label>`).join('') : '<span class="hub-muted">مفيش مجموعات للفلتر ده</span>'}</div>
    <div id="seBody"></div>
    <div class="section-title">📜 التسويات السابقة</div>
    ${history.length ? `<div class="table-wrap"><table><thead><tr><th>الفترة</th><th>النوع</th><th>محصّل</th><th>حق السنتر</th><th>المطلوب</th><th>مستلم</th><th>دين</th><th>الحالة</th><th></th></tr></thead>
      <tbody>${history.map(s => `<tr class="${activity.isChanged(SECTION, s) ? 'ac-row' : ''}"><td data-th="الفترة" class="num">${esc(s.from)} → ${esc(s.to)}${activity.badge(SECTION, s)}</td>
        <td data-th="النوع">${s.kind === 'pre-system' ? '<span class="chip">قبل السيستم</span>' : 'عادية'}</td>
        <td data-th="محصّل" class="num">${fmt(s.total)}</td><td data-th="سنتر" class="num">${fmt(s.centerShare)}</td>
        <td data-th="المطلوب" class="num">${fmt(s.totalDue)}</td><td data-th="مستلم" class="num">${fmt(s.received)}</td>
        <td data-th="دين"><b class="num ${s.debt ? 'ld-rem' : 'ah-net'}">${fmt(s.debt)}</b></td>
        <td data-th="الحالة"><span class="chip ${s.status === 'closed' ? 'ok' : 'warn'}">${s.status === 'closed' ? 'مقفولة' : 'مفتوحة'}</span></td>
        <td data-th=""><div class="hub-row-actions">${s.status === 'open' ? `<button class="btn btn-success btn-sm" data-close="${esc(s.id)}">💰 المستلم</button>` : s.debt ? `<button class="btn btn-info btn-sm" data-paydebt="${esc(s.id)}">سداد</button>` : ''}
          ${user.role === 'admin' ? `<button class="btn btn-danger btn-sm" data-rm="${esc(s.id)}">🗑️</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card empty">مفيش تسويات لسه</div>'}`
      : '<div class="card empty"><span class="ico">🏢</span>مفيش سناتر في نطاقك</div>'}`;

  const rerender = () => mountSettlementHub(el, opts);
  const recalc = () => { try { state.pv = st.preview({ center: state.center, from: state.from, to: state.to, groupIds: state.picked, user }); renderTally(el.querySelector('#seBody'), state.pv, rerender); } catch(e){ toast.error(e.message); } };
  on(el, '#seCenter', 'change', e => { state.center = e.target.value; state.picked = []; state.pv = null; const w = st.nextWindow(state.center); state.from = w.from; state.to = w.to; rerender(); });
  on(el, '#seTeacher', 'change', e => { state.teacher = e.target.value; state.picked = []; state.pv = null; rerender(); });
  on(el, '#seFrom', 'change', e => { state.from = e.target.value; state.pv = null; });
  on(el, '#seTo', 'change', e => { state.to = e.target.value; state.pv = null; });
  el.querySelectorAll('[data-gp]').forEach(i => i.onchange = () => { const id = i.dataset.gp; const k = state.picked.indexOf(id); k >= 0 ? state.picked.splice(k, 1) : state.picked.push(id); state.pv = null; rerender(); });
  on(el, '#seCalc', 'click', recalc);
  on(el, '[data-pre]', 'click', () => preSystemModal(state.center, rerender));
  on(el, '[data-print]', 'click', () => printTally(state.center, state.from, state.to, state.picked, user));
  el.querySelectorAll('[data-close]').forEach(b => b.onclick = () => closeModal(b.dataset.close, rerender));
  el.querySelectorAll('[data-paydebt]').forEach(b => b.onclick = () => payDebtModal(b.dataset.paydebt, rerender));
  el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => openModal({ title: 'حذف تسوية', bodyHtml: modalNote('هتتمسح نهائياً.'), submitLabel: 'حذف', onSubmit: (d, close) => { st.remove(b.dataset.rm); close(true); rerender(); } }));
  if(state.pv) renderTally(el.querySelector('#seBody'), state.pv, rerender);
  else el.querySelector('#seBody').innerHTML = '<div class="card empty"><span class="ico">🧮</span>اختار السنتر والفترة والمجموعات وبعدين «احسب الجرد».</div>';
}
function renderTally(body, pv, rerender){
  const refresh = () => { state.pv = st.preview({ center: pv.center, from: pv.from, to: pv.to, groupIds: pv.lines.map(l => l.gid) }); renderTally(body, state.pv, rerender); };
  body.innerHTML = `
    <div class="se-summary">
      <div class="se-s"><span>محصّل مسجلين</span><b class="num">${fmt(pv.registeredCollected)}</b><small>${pv.paidRegCount} طالب</small></div>
      <div class="se-s"><span>محصّل غير مسجلين</span><b class="num">${fmt(pv.unregisteredCollected)}</b><small>${pv.paidUnregCount} شخص</small></div>
      <div class="se-s hi"><span>إجمالي محصّل</span><b class="num">${fmt(pv.total)}</b><small>من ${pv.expectedTotal} متوقع</small></div>
      <div class="se-s out"><span>حق السنتر</span><b class="num">− ${fmt(pv.centerShare)}</b><small>من المحصّل فعلاً</small></div>
      <div class="se-s ok"><span>حق الأستاذ</span><b class="num">${fmt(pv.teacherDue)}</b></div>
      ${pv.carriedDebt ? `<div class="se-s warn"><span>دين مرحّل</span><b class="num">+ ${fmt(pv.carriedDebt)}</b><small>${pv.debtLines.length} تسوية</small></div>` : ''}
      <div class="se-s demand"><span>المطلوب من السنتر</span><b class="num">${fmt(pv.totalDue)}</b><small>رقم واحد</small></div>
    </div>
    ${pv.carriedDebt ? `<div class="se-debtlines">${pv.debtLines.map(d => `<span class="chip warn num">تسوية ${esc(d.to)}: ${fmt(d.debt)} ج</span>`).join('')}</div>` : ''}
    <div class="se-lines">${pv.lines.map(l => `
      <div class="card se-line">
        <div class="hub-ghead"><b>${esc(l.name)}</b><span class="chip info">${esc(l.grade)}</span>
          <span class="chip num">متوقع ${l.expected}</span><span class="chip num">مسجلين ${l.registered}</span><span class="chip num">غير مسجلين ${l.unregistered}</span></div>
        <div class="se-mini">
          <div><span>دفعوا (مسجل)</span><b class="num">${l.paidRegCount}</b></div>
          <div><span>محصّل منهم</span><b class="num">${fmt(l.paidRegAmount)}</b></div>
          <div><span>دفعوا (غير مسجل)</span><b class="num">${l.paidUnregCount}</b></div>
          <div><span>محصّل منهم</span><b class="num">${fmt(l.paidUnregAmount)}</b></div>
          <div class="warn"><span>لسه (غير مسجل)</span><b class="num">${l.unpaidUnreg}</b></div>
          <div class="warn"><span>لسه (مسجل)</span><b class="num">${l.unpaidRegistered}</b></div>
          <div class="ok"><span>حق الأستاذ</span><b class="num">${fmt(l.due)}</b></div>
          <div><span>متأخرات سابقة</span><b class="num">${fmt(l.arrearsTotal)}</b></div>
        </div>
        ${l.carriedUnpaidUnreg ? `<div class="hub-muted">⏳ من التسوية السابقة: ${l.carriedUnpaidUnreg} غير مسجل لسه مدفعوش</div>` : ''}
        <div class="table-wrap se-students"><table><thead><tr><th>الطالب</th><th>الشهرية</th><th>المدفوع</th><th>المتبقي</th><th>متأخرات</th><th>الحالة</th><th></th></tr></thead>
          <tbody>${l.students.map(s => `<tr class="se-${s.state}"><td data-th="الطالب"><b>${esc(s.name)}</b><div class="hub-muted num">${esc(s.code)}</div></td>
            <td data-th="الشهرية" class="num">${fmt(s.fee)}</td><td data-th="المدفوع" class="num">${fmt(s.paid)}</td>
            <td data-th="المتبقي"><b class="num ${s.rem ? 'ld-rem' : 'ah-net'}">${fmt(s.rem)}</b></td>
            <td data-th="متأخرات" class="num">${fmt(s.arrears)}</td>
            <td data-th="الحالة"><span class="chip ${s.state === 'paid' ? 'ok' : s.state === 'partial' ? 'warn' : 'bad'}">${s.state === 'paid' ? 'دفع ✅' : s.state === 'partial' ? 'نص ⚠️' : 'لسه'}</span></td>
            <td data-th=""><button class="btn btn-success btn-sm" data-pay="${esc(s.id)}" data-g="${esc(l.gid)}">💵</button></td></tr>`).join('')
            || '<tr><td colspan="7">مفيش طلاب مسجلين</td></tr>'}</tbody></table></div>
        <div class="hub-row-actions"><button class="btn btn-info btn-sm" data-unreg="${esc(l.gid)}">➕ دفعة غير مسجلين</button>
          <button class="btn btn-ghost btn-sm" data-print-one="${esc(l.gid)}">🖨️ كشف المجموعة</button></div>
      </div>`).join('')}</div>
    <div class="se-acts"><button class="btn btn-primary" id="seSave">💾 سجّل التسوية</button><button class="btn btn-ghost" id="sePrint">🖨️ كشف جرد كامل</button></div>`;
  body.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => openPayModal({ studentId: b.dataset.pay, groupId: b.dataset.g, onDone: refresh }));
  body.querySelectorAll('[data-unreg]').forEach(b => b.onclick = () => unregModal(b.dataset.unreg, refresh));
  body.querySelectorAll('[data-print-one]').forEach(b => b.onclick = () => printTally(pv.center, pv.from, pv.to, [b.dataset.printOne]));
  body.querySelector('#sePrint').onclick = () => printTally(pv.center, pv.from, pv.to, pv.lines.map(l => l.gid));
  body.querySelector('#seSave').onclick = () => {
    try { const doc = st.create({ center: pv.center, from: pv.from, to: pv.to, groupIds: pv.lines.map(l => l.gid) }); toast.success('اتسجلت — المطلوب ' + fmt(doc.totalDue) + ' ج'); closeModal(doc.id, rerender); }
    catch(e){ toast.error(e.message); }
  };
}
function unregModal(gid, onDone){
  const g = repo.get('groups', gid);
  const cap = Math.max(0, (Number(g.expectedStudents) || 0) - (g.studentIds || []).length);
  const fee = payments.feeOf(g);
  openModal({
    title: '➕ دفعة غير مسجلين — ' + g.name, wide: true, submitLabel: 'تسجيل',
    bodyHtml: modalNote(`المتاح غير مسجل: <b class="num">${cap}</b> · الشهرية <b class="num">${fmt(fee)}</b> ج. الأسماء في دفتر السنتر — هنا العدد والمبلغ بس.`) +
      `<div class="rg-two">${textField('عدد اللي دفعوا', 'count', 'number', '1', true)}${textField('المبلغ المحصّل (ج)', 'amount', 'number', fee, true)}</div>` +
      `<div class="rg-two">${textField('عدد اللي لسه مدفعوش', 'unpaid', 'number', Math.max(0, cap - 1))}${textField('التاريخ', 'date', 'date', cycles.isoToday())}</div>` +
      textField('ملاحظة (مثال: واحد دفع نص)', 'note', 'text', '') +
      modalNote('اللي لسه مدفعوش هيظهر في التسوية الجاية كعدد متأخر.'),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      payments.recordUnregistered({ groupId: gid, count: Number(d.count), amount: Number(d.amount), unpaidCount: Number(d.unpaid), note: d.note, date: d.date });
      close(true); toast.success('اتسجلت ✅'); onDone?.();
    }
  });
}
function closeModal(id, onDone){
  const s = st.get(id);
  openModal({
    title: '💰 سجّل المستلم — ' + s.center, wide: true, submitLabel: 'اقفل التسوية ✅',
    bodyHtml: `<div class="se-summary"><div class="se-s"><span>محصّل</span><b class="num">${fmt(s.total)}</b></div>
      <div class="se-s out"><span>حق السنتر</span><b class="num">${fmt(s.centerShare)}</b></div>
      <div class="se-s ok"><span>حق الأستاذ</span><b class="num">${fmt(s.teacherDue)}</b></div>
      ${s.carriedDebt ? `<div class="se-s warn"><span>دين مرحّل</span><b class="num">${fmt(s.carriedDebt)}</b></div>` : ''}
      <div class="se-s demand"><span>المطلوب</span><b class="num">${fmt(s.totalDue)}</b></div></div>` +
      textField('المستلم فعلاً (ج)', 'received', 'number', s.totalDue, true) +
      textareaField('ملاحظة', 'note', 'السنتر دفع جزء والباقي الشهر الجاي…', 2) +
      modalNote('لو المستلم أقل → الباقي **دين على السنتر** يترحّل. بعد القفل مفيش تعديل بأثر رجعي.'),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const saved = st.close(id, { received: Number(d.received), note: d.note });
      close(true);
      if(saved.debt > 0) toast.warning('اتقفلت — دين ' + fmt(saved.debt) + ' ج');
      else { toast.success('اتقفلت بالكامل ✅'); confetti(110); }
      onDone?.();
    }
  });
}
function payDebtModal(id, onDone){
  const s = st.get(id);
  openModal({ title: 'سداد دين تسوية ' + s.to, bodyHtml: modalNote('الدين <b class="num">' + fmt(s.debt) + '</b> ج') + textField('المستلم', 'amount', 'number', s.debt, true), submitLabel: 'سجّل',
    onSubmit: (d, close, R) => { if(!validateRequired(R)) return; const saved = st.payDebt(id, Number(d.amount)); close(true); toast.success(saved.debt ? 'فاضل ' + fmt(saved.debt) + ' ج' : 'اتسدد ✅'); onDone?.(); } });
}
function preSystemModal(center, onDone){
  const cs = [...new Set(groupsInScope(auth.getCurrentUser()).map(g => g.center).filter(Boolean))];
  openModal({
    title: '🕰️ تسوية قبل السيستم', wide: true, submitLabel: 'سجّل',
    bodyHtml: modalNote('الفلوس اللي أخدتها من السنتر قبل المنصة، واللي فاضل عليه. بتتسجل كتسوية مقفولة والدين يترحّل عادي.') +
      selectField('السنتر', 'center', cs.map(c => ({ value: c, label: c })), center || cs[0]) +
      `<div class="rg-two">${textField('اللي أخدته فعلاً (ج)', 'taken', 'number', '0')}${textField('اللي فاضل عليه (دين)', 'owed', 'number', '0')}</div>` +
      textField('تاريخ التسوية', 'date', 'date', st.todayISO()) +
      textareaField('ملاحظة', 'note', 'تسوية شهر أكتوبر قبل السيستم…', 2),
    onSubmit: (d, close) => { st.preSystem({ center: d.center, taken: Number(d.taken), owed: Number(d.owed), date: d.date, note: d.note }); close(true); toast.success('اتسجلت 🕰️'); onDone?.(); }
  });
}
function printTally(center, from, to, groupIds, user = auth.getCurrentUser()){
  try {
    const pv = st.preview({ center, from, to, groupIds, user });
    if(!pv.lines.length) return toast.warning('مفيش مجموعات مختارة');
    const w = window.open('', '_blank', 'width=1000,height=760');
    if(!w) return toast.error('اسمح بالنوافذ المنبثقة');
    w.document.write(st.tallyHTML({ center, from, to, lines: pv.lines }));
    w.document.close(); w.focus();
  } catch(e){ toast.error(e.message); }
}