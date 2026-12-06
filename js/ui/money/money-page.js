// Financial center — tooltips + glossary + donuts + capacity seats, with per-row "changed" badges
// that persist inside the page after you open it.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { groupsInScope } from '../../domain/assignments.js';
import * as money from '../../domain/money.js';
import * as payments from '../../domain/payments.js';
import * as cycles from '../../domain/cycles.js';
import * as st from '../../domain/settlements.js';
import { filterBarHTML, bindFilterBar, filterGroups, emptyFilters } from '../components/filters.js';
import { countAll, reveal, bag } from '../components/motion.js';
import * as activity from '../components/activity.js';

const SECTION = 'money';
const state = { tab: 'overview', ym: '', f: emptyFilters() };
const HUES = ['#6366f1', '#a78bfa', '#22c55e', '#f59e0b', '#3b82f6', '#f472b6', '#22d3ee', '#f97316'];
const fmt = n => Number(n || 0).toLocaleString('en-US');
let fx = bag();

const TIPS = {
  collected: 'الفلوس اللي اتحصّلت فعلاً في الفترة (مسجلين + غير مسجلين).',
  expected: 'المستهدف = العدد المتوقع (الإجمالي) × الشهرية. رقم تخطيطي للمالية.',
  gap: 'الفجوة = المستهدف − المحصّل. اللي لسه ماجتش من خطة الشهر.',
  arrears: 'المتأخرات = المتبقي على الطلاب في دورات خلصت أو عدّت.',
  share: 'حق السناتر = المحصّل × (حق السنتر ÷ الشهرية). من اللي اتحصّل فعلاً.',
  net: 'صافي الأساتذة = المحصّل − حق السناتر.',
  expectedShare: 'حق السنتر لو كل المقاعد المتوقعة دفعت.',
  expectedNet: 'صافي الأستاذ لو كل المقاعد المتوقعة دفعت.',
  balance: 'رصيد الخزينة = المحصّل − حق السناتر − المصروفات.',
  projected: 'الخزينة المتوقعة = المستهدف − حق السنتر المتوقع − المصروفات.',
  fill: 'الإشغال = المسجلين ÷ العدد المتوقع.',
  seats: 'مقاعد غير مسجلة = المتوقع − المسجلين. بتتقل تلقائي لما تضم طالب.',
  lost: 'الإيراد الضائع = المقاعد غير المسجلة × الشهرية (لو مفيش تحصيل منها).',
  potential: 'إيراد المسجلين = عددهم × الشهرية.',
  unreg: 'غير المسجلين: ناس حقيقية بتدفع في السنتر بس مش على المنصة — بيتسجلوا عدد ومبلغ.'
};
const tip = (label, key) => `<span class="fn-lbl" data-tip="${esc(TIPS[key] || '')}">${label}<i>ⓘ</i></span>`;
function csv(name, rows){
  const body = '\uFEFF' + rows.map(r => r.map(c => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200); toast.success('اتنزّل ⬇️');
}
export async function mountMoneyPage(el, opts = {}){
  fx.dispose(); fx = bag(); activity.ensureCss();
  const groups = filterGroups(groupsInScope(auth.getCurrentUser()), state.f);
  if(!state.ym) state.ym = money.nowYM();
  const tabs = [['overview', '📊 نظرة عامة'], ['capacity', '🎯 الطاقة'], ['treasury', '🏦 الخزينة'], ['groups', '🗂️ المجموعات'], ['expenses', '🧾 مصروفات'], ['fees', '💵 رسوم'], ['glossary', '📖 قاموس']];
  el.innerHTML = `
    <div class="pg-head"><div><h2>💰 المركز المالي</h2><p class="pg-sub">مرّر على أي رقم فيه ⓘ تفهم معناه · العلامة الحمرا = اتغيّر من آخر زيارة</p></div>
      <div class="hub-actions"><a class="btn btn-primary btn-sm" href="#settlement">🤝 التسوية</a><a class="btn btn-ghost btn-sm" href="#ledger">📒 الدفتر</a></div></div>
    ${filterBarHTML(state.f, { placeholder: '🔎 مجموعة…' })}
    <div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('')}</div>
      <input type="month" class="input bd-date" id="fnYm" value="${state.ym}">
      <button class="btn btn-ghost btn-sm" data-csv>⬇️ CSV</button><button class="btn btn-ghost btn-sm" data-print>🖨️</button></div>
    <div id="fnBody"></div>`;
  bindFilterBar(el, state.f, () => mountMoneyPage(el, opts));
  const rerender = () => mountMoneyPage(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  el.querySelector('#fnYm').onchange = e => { state.ym = e.target.value; rerender(); };
  el.querySelector('[data-print]').onclick = () => window.print();
  const body = el.querySelector('#fnBody');
  const rows = money.perGroup(groups, state.ym);
  el.querySelector('[data-csv]').onclick = () => csv('eduflow-finance-' + state.ym + '.csv',
    [['المجموعة', 'الدورة', 'متوقع', 'مسجلين', 'غير مسجلين', 'إشغال%', 'الشهرية', 'مستهدف', 'محصّل', 'فجوة', 'حق سنتر', 'صافي', 'متأخرات'],
     ...rows.map(r => [r.name, r.cycle, r.expectedStudents, r.actualStudents, r.unregistered ?? Math.max(0, r.expectedStudents - r.actualStudents), r.fillRate, r.fee, r.expected, r.collected, r.gap, r.share, r.net, r.arrears])]);
  if(state.tab === 'overview') renderOverview(body, groups, rows);
  else if(state.tab === 'capacity') renderCapacity(body, rows, rerender);
  else if(state.tab === 'treasury') renderTreasury(body, groups, rerender);
  else if(state.tab === 'groups') body.innerHTML = rowsTable(rows);
  else if(state.tab === 'expenses') renderExpenses(body, groups, rerender);
  else if(state.tab === 'fees') renderFees(body, groups, rerender);
  else renderGlossary(body);
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
function renderOverview(body, groups, rows){
  const ov = money.overview(groups, state.ym);
  const t = money.treasury(groups, state.ym);
  const series = money.monthlySeries(groups, 6);
  const max = Math.max(1, ...series.map(s => Math.max(s.total, s.expected)));
  const centers = [...new Set(groups.map(g => g.center).filter(Boolean))];
  const debts = centers.map(c => ({ c, debt: st.carriedDebt(c) })).filter(x => x.debt > 0);
  body.innerHTML = `
    <div class="fn-plan" data-reveal>
      <div class="fn-plan-head"><b>🎯 خطة الشهر</b><span class="chip info num">${ov.expectedStudents} مقعد إجمالي</span></div>
      <div class="fn-plan-grid">
        <div class="hi">${tip('الإيراد المتوقع', 'expected')}<b class="num" data-count="${ov.expected}">0</b><small>متوقع × الشهرية</small></div>
        <div>${tip('حق السنتر المتوقع', 'expectedShare')}<b class="num" data-count="${ov.expectedShare}">0</b><small>ج</small></div>
        <div class="ok">${tip('الصافي المتوقع', 'expectedNet')}<b class="num" data-count="${ov.expectedNet}">0</b><small>ج</small></div>
        <div>${tip('إيراد المسجلين', 'potential')}<b class="num" data-count="${ov.potential}">0</b><small>فعلي × الشهرية</small></div>
      </div>
      <div class="fn-plan-bar"><i style="width:${Math.min(100, ov.collectRate)}%"></i><span class="num">${ov.collectRate}% من المستهدف</span></div>
    </div>
    ${debts.length ? `<div class="fn-debt" data-reveal><b>⚠️ ديون على السناتر:</b> ${debts.map(d => `<span class="chip warn num">${esc(d.c)}: ${fmt(d.debt)} ج</span>`).join('')}<a class="btn btn-ghost btn-sm" href="#settlement">سجّل سداد ↗</a></div>` : ''}
    <div class="kpi-grid">
      <div class="kpi" data-reveal><span class="ico">💰</span><div class="v num" data-count="${ov.collected}">0</div><div class="l">${tip('محصّل الشهر', 'collected')}</div></div>
      <div class="kpi" data-reveal><span class="ico">🎯</span><div class="v num" data-count="${ov.expected}">0</div><div class="l">${tip('المستهدف', 'expected')}</div></div>
      <div class="kpi ${ov.gap ? 'is-warn' : 'is-ok'}" data-reveal><span class="ico">${ov.gap ? '📉' : '✅'}</span><div class="v num" data-count="${ov.gap}">0</div><div class="l">${tip('الفجوة', 'gap')}</div></div>
      <div class="kpi" data-reveal><span class="ico">⚠️</span><div class="v num" data-count="${ov.arrears}">0</div><div class="l">${tip('متأخرات', 'arrears')}</div></div>
      <div class="kpi" data-reveal><span class="ico">🏢</span><div class="v num" data-count="${ov.share}">0</div><div class="l">${tip('حق السناتر', 'share')}</div></div>
      <div class="kpi" data-reveal><span class="ico">🧑‍🏫</span><div class="v num" data-count="${ov.net}">0</div><div class="l">${tip('صافي الأساتذة', 'net')}</div></div>
    </div>
    <div class="grid-2 rp-2">
      <div class="card" data-reveal><div class="card-title">📈 المحصّل مقابل المستهدف</div>
        <div class="fn-chart2">${series.map((s, i) => `<div class="fn-bar2" data-tip="${esc(s.ym)}: ${fmt(s.total)} / ${fmt(s.expected)}">
          <div class="fn-stack"><i class="exp" style="height:${Math.max(3, s.expected * 100 / max)}%"></i><i class="got" style="height:${Math.max(3, s.total * 100 / max)}%;background:linear-gradient(180deg,${HUES[i % HUES.length]},${HUES[i % HUES.length]}66)"></i></div>
          <b class="num">${s.total >= 1000 ? (s.total / 1000).toFixed(1) + 'k' : s.total}</b><span>${esc(s.label)}</span></div>`).join('')}</div>
        <div class="fn-legend"><span><i class="got"></i>محصّل</span><span><i class="exp"></i>مستهدف</span></div></div>
      <div class="card" data-reveal><div class="card-title">🍩 النسب</div>
        <div class="fn-donutwrap">
          <div class="fn-donut" style="--p:${Math.min(100, ov.collectRate)};--c:${ov.collectRate >= 80 ? '#22c55e' : ov.collectRate >= 50 ? '#f59e0b' : '#ef4444'}"><b class="num">${ov.collectRate}%</b><small>تحصيل</small></div>
          <div class="fn-donut" style="--p:${ov.fillRate};--c:#6366f1"><b class="num">${ov.fillRate}%</b><small>إشغال</small></div>
        </div>
        <div class="hub-line"><span>${tip('محصّل', 'collected')}</span><b class="num">${fmt(ov.collected)} ج</b></div>
        <div class="hub-line"><span>${tip('فجوة', 'gap')}</span><b class="num ${ov.gap ? 'ld-rem' : 'ah-net'}">${fmt(ov.gap)} ج</b></div>
        <div class="hub-line"><span>${tip('مقاعد غير مسجلة', 'seats')}</span><b class="num">${ov.seatsLeft}</b></div>
        <div class="hub-line"><span>${tip('رصيد الخزينة', 'balance')}</span><b class="num">${fmt(t.balance)} ج</b></div></div>
    </div>
    <div class="section-title">🗂️ أداء المجموعات</div>${rowsTable(rows)}`;
}
function rowsTable(rows){
  if(!rows.length) return '<div class="card empty"><span class="ico">🗂️</span>مفيش مجموعات بالفلاتر دي.</div>';
  return `<div class="table-wrap" data-reveal><table><thead><tr><th>المجموعة</th><th>متوقع/مسجلين</th><th>غير مسجلين</th><th>إشغال</th><th>مستهدف</th><th>محصّل</th><th>فجوة</th><th>صافي</th></tr></thead>
    <tbody>${rows.map((r, i) => {
      const g = repo.get('groups', r.id);
      const changed = activity.isChanged(SECTION, g);
      const unreg = Math.max(0, (r.expectedStudents || 0) - (r.actualStudents ?? r.students ?? 0));
      return `<tr class="${changed ? 'ac-row' : ''}"><td data-th="المجموعة"><b>${esc(r.name)}</b>${activity.badge(SECTION, g)}<div class="hub-muted num">${r.cycle} · ${fmt(r.fee)} ج</div></td>
        <td data-th="متوقع/مسجلين"><b class="num">${r.expectedStudents}</b> / <span class="num">${r.actualStudents ?? r.students}</span></td>
        <td data-th="غير مسجلين"><span class="chip info num">${unreg}</span></td>
        <td data-th="إشغال"><div class="at-pct"><div class="progress"><i style="width:${Math.min(100, r.fillRate)}%;background:${HUES[i % HUES.length]}"></i></div><b class="num">${r.fillRate}%</b></div></td>
        <td data-th="مستهدف" class="num">${fmt(r.expected)}</td><td data-th="محصّل" class="num">${fmt(r.collected)}</td>
        <td data-th="فجوة"><b class="num ${r.gap ? 'ld-rem' : 'ah-net'}">${fmt(r.gap)}</b></td><td data-th="صافي" class="num ah-net">${fmt(r.net)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
}
function renderCapacity(body, rows, rerender){
  const totals = rows.reduce((a, r) => { const un = Math.max(0, (r.expectedStudents || 0) - (r.actualStudents ?? 0)); return { exp: a.exp + (r.expectedStudents || 0), act: a.act + (r.actualStudents ?? 0), un: a.un + un, money: a.money + un * r.fee }; }, { exp: 0, act: 0, un: 0, money: 0 });
  body.innerHTML = modalNote('العدد المتوقع = إجمالي طلاب المجموعة. غير المسجلين = المتوقع − المسجلين، وبيقل تلقائي لما تضم طالب. لو المسجلين زادوا عن المتوقع، المتوقع بيرتفع لوحده.') +
    `<div class="kpi-grid">
      <div class="kpi" data-reveal><span class="ico">🎯</span><div class="v num" data-count="${totals.exp}">0</div><div class="l">${tip('إجمالي متوقع', 'expected')}</div></div>
      <div class="kpi" data-reveal><span class="ico">🧑‍🎓</span><div class="v num" data-count="${totals.act}">0</div><div class="l">مسجلين</div></div>
      <div class="kpi" data-reveal><span class="ico">👥</span><div class="v num" data-count="${totals.un}">0</div><div class="l">${tip('غير مسجلين', 'unreg')}</div></div>
      <div class="kpi is-warn" data-reveal><span class="ico">💸</span><div class="v num" data-count="${totals.money}">0</div><div class="l">${tip('إيراد غير محصّل', 'lost')}</div></div>
    </div>
    <div class="fn-cap">${rows.map(r => { const un = Math.max(0, (r.expectedStudents || 0) - (r.actualStudents ?? 0)); const g = repo.get('groups', r.id);
      return `<div class="card fn-capcard ${activity.isChanged(SECTION, g) ? 'ac-card' : ''}" data-reveal>
        <div class="hub-ghead"><b>${esc(r.name)}</b>${activity.badge(SECTION, g)}<span class="chip ${r.fillRate >= 100 ? 'ok' : r.fillRate >= 70 ? 'info' : 'warn'} num">إشغال ${r.fillRate}%</span></div>
        <div class="hub-muted">${esc(r.group?.center || '')} · ${esc(r.group?.grade || '')} · الشهرية <span class="num">${fmt(r.fee)}</span> ج</div>
        <div class="fn-seats">${Array.from({ length: Math.min(40, r.expectedStudents || 0) }, (_, i) => `<i class="${i < (r.actualStudents ?? 0) ? 'on' : ''}"></i>`).join('')}${(r.expectedStudents || 0) > 40 ? `<span class="hub-muted num">+${r.expectedStudents - 40}</span>` : ''}</div>
        <div class="fn-capgrid">
          <div><span>متوقع</span><b class="num">${r.expectedStudents}</b></div><div><span>مسجلين</span><b class="num">${r.actualStudents ?? 0}</b></div><div><span>غير مسجلين</span><b class="num">${un}</b></div>
          <div><span>مستهدف</span><b class="num">${fmt(r.expected)}</b></div><div><span>محصّل</span><b class="num">${fmt(r.collected)}</b></div><div class="${r.gap ? 'warn' : 'ok'}"><span>فجوة</span><b class="num">${fmt(r.gap)}</b></div>
        </div>
        <div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-set-exp="${esc(r.id)}">🎯 العدد المتوقع</button><a class="btn btn-ghost btn-sm" href="#settlement">🤝 تسوية</a><a class="btn btn-ghost btn-sm" href="#students">🧑‍🎓 ضمّ</a></div></div>`;
    }).join('') || '<div class="card empty">مفيش مجموعات</div>'}</div>`;
  body.querySelectorAll('[data-set-exp]').forEach(b => b.onclick = () => {
    const r = rows.find(x => x.id === b.dataset.setExp);
    openModal({ title: '🎯 العدد المتوقع — ' + r.name, bodyHtml: modalNote(`المسجلين <b class="num">${r.actualStudents ?? 0}</b>. المتوقع لازم يكون ≥ المسجلين. الشهرية <b class="num">${fmt(r.fee)}</b> ج.`) + textField('العدد المتوقع (الإجمالي)', 'count', 'number', r.expectedStudents, true), submitLabel: 'حفظ',
      onSubmit: (d, close, R) => { if(!validateRequired(R)) return; money.setExpectedStudents(r.id, Number(d.count)); close(true); toast.success('اتحدّث 🎯'); rerender(); } });
  });
}
function renderTreasury(body, groups, rerender){
  const t = money.treasury(groups, state.ym);
  const exp = money.listExpenses(state.ym, groups);
  body.innerHTML = `
    <div class="fn-treasury">
      <div class="fn-tcard in" data-reveal><span>${tip('المحصّل', 'collected')}</span><b class="num" data-count="${t.collected}">0</b></div>
      <div class="fn-tcard out" data-reveal><span>${tip('حق السناتر', 'share')}</span><b class="num">− <span data-count="${t.share}">0</span></b></div>
      <div class="fn-tcard out" data-reveal><span>مصروفات</span><b class="num">− <span data-count="${t.expenses}">0</span></b></div>
      <div class="fn-tcard bal ${t.balance < 0 ? 'neg' : ''}" data-reveal><span>${tip('الرصيد', 'balance')}</span><b class="num" data-count="${t.balance}">0</b></div>
    </div>
    <div class="card" style="margin-top:16px" data-reveal><div class="card-title">🧾 مصروفات الشهر <button class="btn btn-primary btn-sm" data-add-exp style="margin-inline-start:auto">➕</button></div>
      ${exp.length ? exp.map(e => `<div class="hub-line"><span><b>${esc(e.text)}</b><div class="hub-muted"><span class="num">${esc(e.date)}</span>${e.groupName ? ' · ' + esc(e.groupName) : ' · عام'}</div></span><span><b class="num ld-rem">${fmt(e.amount)} ج</b> <button class="btn btn-danger btn-sm" data-del-exp="${esc(e.id)}">✕</button></span></div>`).join('') : '<div class="empty">🧾 مفيش</div>'}</div>`;
  body.querySelector('[data-add-exp]').onclick = () => openModal({ title: '🧾 مصروف', bodyHtml: textField('الاسم', 'title', 'text', '', true) + textField('المبلغ', 'amount', 'number', '', true) + textField('التاريخ', 'date', 'date', cycles.isoToday()) + selectField('مجموعة', 'groupId', [{ value: '', label: '— عام —' }, ...groups.map(g => ({ value: g.id, label: g.name }))], '') + textareaField('ملاحظة', 'note', '', 2), submitLabel: 'تسجيل',
    onSubmit: (d, close, R) => { if(!validateRequired(R)) return; money.addExpense({ title: d.title, amount: Number(d.amount), date: d.date, note: d.note, groupId: d.groupId || null }); close(true); toast.success('اتسجّل 🧾'); rerender(); } });
  body.querySelectorAll('[data-del-exp]').forEach(b => b.onclick = () => openModal({ title: 'حذف', bodyHtml: modalNote('الرصيد هيزيد.'), submitLabel: 'حذف', onSubmit: (d, close) => { money.removeExpense(b.dataset.delExp); close(true); rerender(); } }));
}
function renderExpenses(body, groups, rerender){
  const all = money.listExpenses(null, groups).slice(0, 80);
  body.innerHTML = `<div class="card" data-reveal><div class="card-title">🧾 كل المصروفات <span class="chip num">${fmt(all.reduce((s, e) => s + Number(e.amount || 0), 0))} ج</span></div>
    ${all.length ? all.map(e => `<div class="hub-line"><span><b>${esc(e.text)}</b><div class="hub-muted"><span class="num">${esc(e.date)}</span> · ${esc(e.groupName || 'عام')}</div></span><b class="num">${fmt(e.amount)} ج</b></div>`).join('') : '<div class="empty">🧾 مفيش</div>'}</div>`;
}
function renderFees(body, groups, rerender){
  body.innerHTML = `<div class="table-wrap" data-reveal><table><thead><tr><th>المجموعة</th><th>السنتر</th><th>سعر الطالب</th><th>حق السنتر</th><th>حق الأستاذ</th><th>متوقع</th><th>مستهدف</th></tr></thead>
    <tbody>${groups.map(g => { const fee = payments.feeOf(g), cs = Number(g.centerShare) || 0, exp = Number(g.expectedStudents || 0);
      return `<tr><td data-th="المجموعة"><b>${esc(g.name)}</b>${activity.badge(SECTION, g)}</td><td data-th="السنتر">${esc(g.center || '')}</td>
        <td data-th="الطالب" class="num">${fmt(fee)}</td><td data-th="السنتر" class="num">${fmt(cs)}</td>
        <td data-th="الأستاذ" class="num ah-net">${fmt(Math.max(0, fee - cs))}</td><td data-th="متوقع" class="num">${exp}</td><td data-th="مستهدف" class="num">${fmt(exp * fee)}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function renderGlossary(body){
  const items = [['المحصّل', 'collected'], ['المستهدف', 'expected'], ['الفجوة', 'gap'], ['المتأخرات', 'arrears'], ['حق السناتر', 'share'], ['صافي الأساتذة', 'net'], ['الإشغال', 'fill'], ['غير المسجلين', 'unreg'], ['مقاعد غير مسجلة', 'seats'], ['الرصيد', 'balance']];
  body.innerHTML = `<div class="fn-gloss">${items.map(([l, k], i) => `<div class="fn-glosscard" data-reveal style="--i:${i}"><b>${l}</b><p>${TIPS[k]}</p></div>`).join('')}</div>
    <div class="card" data-reveal style="margin-top:14px"><div class="card-title">🧮 المعادلات</div>
      <div class="fn-eq">غير المسجلين = العدد المتوقع − المسجلين</div>
      <div class="fn-eq">المستهدف = العدد المتوقع × سعر الطالب</div>
      <div class="fn-eq">حق السنتر = المحصّل فعلاً × (حق السنتر ÷ سعر الطالب)</div>
      <div class="fn-eq">حق الأستاذ = المحصّل − حق السنتر</div>
      <div class="fn-eq">المطلوب من السنتر = حق الأستاذ + دين مرحّل</div>
      <div class="fn-eq">الفجوة = المستهدف − المحصّل</div></div>`;
}