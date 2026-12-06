// Center accounting — per-center ledger: registered vs unregistered collection, center share from
// ACTUAL money, teacher net, carried debt, last settlement, expandable group detail, export & print.
// In-page "changed" badges persist after opening the section.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { groupsInScope } from '../../domain/assignments.js';
import * as money from '../../domain/money.js';
import * as payments from '../../domain/payments.js';
import * as centers from '../../domain/centers.js';
import * as st from '../../domain/settlements.js';
import * as activity from '../components/activity.js';
import { countAll, reveal, bag } from '../components/motion.js';

const SECTION = 'accounting';
const state = { ym: '', center: '', teacher: '', tab: 'overview', open: {} };
const HUES = ['#6366f1', '#a78bfa', '#22c55e', '#f59e0b', '#3b82f6', '#f472b6', '#22d3ee', '#f97316'];
const fmt = n => Number(n || 0).toLocaleString('en-US');
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const pad = n => String(n).padStart(2, '0');
let fx = bag();

function monthWindow(ym){
  const [y, m] = String(ym).split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: ym + '-01', to: ym + '-' + pad(last) };
}
function build(){
  const user = auth.getCurrentUser();
  if(!state.ym) state.ym = money.nowYM();
  const { from, to } = monthWindow(state.ym);
  let groups = groupsInScope(user);
  if(state.teacher) groups = groups.filter(g => g.teacherId === state.teacher);
  if(state.center) groups = groups.filter(g => (g.center || '') === state.center);
  const names = [...new Set(groups.map(g => g.center).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const rows = names.map(name => {
    const gs = groups.filter(g => (g.center || '') === name);
    const c = centers.getCenterByName(name);
    const lines = gs.map(g => {
      const reg = payments.registeredCollectedIn(g.id, from, to);
      const unreg = payments.unregisteredCollectedIn(g.id, from, to);
      const collected = round2(reg.amount + unreg.amount);
      const share = payments.centerShareAmt(g, collected);
      const fee = payments.feeOf(g);
      const expected = Number(g.expectedStudents) || 0;
      const registered = (g.studentIds || []).length;
      return {
        g, name: g.name, grade: g.grade || '', teacher: repo.get('users', g.teacherId)?.name || '—',
        fee, sharePer: Number(g.centerShare) || 0, expected, registered,
        unregistered: Math.max(0, expected - registered),
        regAmount: reg.amount, regCount: reg.paidCount,
        unregAmount: unreg.amount, unregCount: unreg.paidCount, unregUnpaid: unreg.unpaidCount,
        collected, share, net: round2(collected - share), target: round2(expected * fee),
        changed: activity.isChanged(SECTION, g)
      };
    });
    const sum = k => round2(lines.reduce((s, l) => s + (Number(l[k]) || 0), 0));
    const debt = st.carriedDebt(name);
    const last = st.lastClosed(name);
    return {
      name, center: c, lines, debt, last,
      groups: gs.length,
      registered: lines.reduce((s, l) => s + l.registered, 0),
      unregistered: lines.reduce((s, l) => s + l.unregistered, 0),
      expected: lines.reduce((s, l) => s + l.expected, 0),
      regAmount: sum('regAmount'), unregAmount: sum('unregAmount'),
      collected: sum('collected'), share: sum('share'), net: sum('net'), target: sum('target'),
      changed: lines.some(l => l.changed) || (c && activity.isChanged(SECTION, c)) || (last && activity.isChanged(SECTION, last))
    };
  }).sort((a, b) => b.collected - a.collected);
  const totals = rows.reduce((a, r) => ({
    collected: a.collected + r.collected, share: a.share + r.share, net: a.net + r.net,
    debt: a.debt + r.debt, target: a.target + r.target,
    regAmount: a.regAmount + r.regAmount, unregAmount: a.unregAmount + r.unregAmount,
    registered: a.registered + r.registered, unregistered: a.unregistered + r.unregistered, groups: a.groups + r.groups
  }), { collected: 0, share: 0, net: 0, debt: 0, target: 0, regAmount: 0, unregAmount: 0, registered: 0, unregistered: 0, groups: 0 });
  return { rows, totals, from, to, allCenters: [...new Set(groupsInScope(user).map(g => g.center).filter(Boolean))], teachers: repo.query('users', u => u.role === 'teacher') };
}
function csv(name, rows){
  const body = '\uFEFF' + rows.map(r => r.map(c => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  toast.success('اتنزّل ⬇️');
}
export async function mountAccountingHub(el, opts = {}){
  fx.dispose(); fx = bag(); activity.ensureCss();
  const D = build();
  const user = auth.getCurrentUser();
  const tabs = [['overview', '🏢 السناتر'], ['groups', '🗂️ تفصيل المجموعات'], ['settlements', '🤝 التسويات'], ['debts', '⚠️ الديون']];
  el.innerHTML = `
    <div class="pg-head"><div><h2>🏦 حساب السناتر</h2><p class="pg-sub">حق السنتر من المحصّل فعلاً · العلامة الحمرا = اتغيّر من آخر زيارة</p></div>
      <div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-go-settle>🤝 تسوية جديدة</button><button class="btn btn-ghost btn-sm" data-csv>⬇️ CSV</button><button class="btn btn-ghost btn-sm" data-print>🖨️ طباعة</button></div></div>
    <div class="bd-bar">
      <input type="month" class="input bd-date" id="acYm" value="${state.ym}">
      <select class="input hub-f" id="acCenter"><option value="">كل السناتر</option>${D.allCenters.map(c => `<option ${c === state.center ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      ${user.role === 'admin' ? `<select class="input hub-f" id="acTeacher"><option value="">كل الأساتذة</option>${D.teachers.map(t => `<option value="${esc(t.id)}" ${state.teacher === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : ''}
    </div>
    <div class="kpi-grid">
      <div class="kpi" data-reveal><span class="ico">🏢</span><div class="v num" data-count="${D.rows.length}">0</div><div class="l">سنتر</div></div>
      <div class="kpi" data-reveal><span class="ico">🗂️</span><div class="v num" data-count="${D.totals.groups}">0</div><div class="l">مجموعة</div></div>
      <div class="kpi" data-reveal><span class="ico">💰</span><div class="v num" data-count="${D.totals.collected}">0</div><div class="l">محصّل (ج)</div></div>
      <div class="kpi" data-reveal><span class="ico">🏢</span><div class="v num" data-count="${D.totals.share}">0</div><div class="l">حق السناتر (ج)</div></div>
      <div class="kpi" data-reveal><span class="ico">🧑‍🏫</span><div class="v num" data-count="${D.totals.net}">0</div><div class="l">صافي الأساتذة (ج)</div></div>
      <div class="kpi ${D.totals.debt ? 'is-warn' : 'is-ok'}" data-reveal><span class="ico">${D.totals.debt ? '⚠️' : '✅'}</span><div class="v num" data-count="${D.totals.debt}">0</div><div class="l">ديون على السناتر</div></div>
    </div>
    <div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('')}</div></div>
    <div id="acBody" class="ac-print"></div>`;
  const rerender = () => mountAccountingHub(el, opts);
  el.querySelector('#acYm').onchange = e => { state.ym = e.target.value; rerender(); };
  el.querySelector('#acCenter').onchange = e => { state.center = e.target.value; rerender(); };
  el.querySelector('#acTeacher')?.addEventListener('change', e => { state.teacher = e.target.value; rerender(); });
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  el.querySelector('[data-go-settle]').onclick = () => { try { sessionStorage.setItem('se_center', state.center || D.rows[0]?.name || ''); } catch {} location.hash = '#settlement'; };
  el.querySelector('[data-print]').onclick = () => window.print();
  el.querySelector('[data-csv]').onclick = () => csv('center-accounting-' + state.ym + '.csv',
    [['السنتر', 'المجموعة', 'الأستاذ', 'متوقع', 'مسجلين', 'غير مسجلين', 'محصّل مسجلين', 'محصّل غير مسجلين', 'الإجمالي', 'حق السنتر', 'صافي الأستاذ', 'المستهدف'],
     ...D.rows.flatMap(r => r.lines.map(l => [r.name, l.name, l.teacher, l.expected, l.registered, l.unregistered, l.regAmount, l.unregAmount, l.collected, l.share, l.net, l.target]))]);
  const body = el.querySelector('#acBody');
  if(state.tab === 'overview') renderCenters(body, D, rerender);
  else if(state.tab === 'groups') renderGroups(body, D);
  else if(state.tab === 'settlements') renderSettlements(body, D, rerender);
  else renderDebts(body, D, rerender);
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
function renderCenters(body, D, rerender){
  if(!D.rows.length){ body.innerHTML = '<div class="card empty"><span class="ico">🏢</span>مفيش سناتر بالفلاتر دي.</div>'; return; }
  const max = Math.max(1, ...D.rows.map(r => r.collected));
  body.innerHTML = `<div class="ac-grid">${D.rows.map((r, i) => {
    const open = !!state.open[r.name];
    const rate = r.target ? Math.round(r.collected * 100 / r.target) : 0;
    return `<div class="card ac-card ${r.changed ? 'ac-changed' : ''}" data-reveal style="--gc:${HUES[i % HUES.length]}">
      <div class="ac-head">
        <button class="ac-toggle" data-toggle="${esc(r.name)}"><span class="ld-caret ${open ? 'open' : ''}">▸</span> <b>🏢 ${esc(r.name)}</b></button>
        ${r.changed ? '<span class="ac-new">جديد</span>' : ''}
        ${r.debt ? `<span class="chip warn num">دين ${fmt(r.debt)} ج</span>` : '<span class="chip ok">مفيش دين</span>'}
      </div>
      <div class="hub-muted">${esc(r.center?.manager || '—')}${r.center?.phone ? ' · <span class="num">' + esc(r.center.phone) + '</span>' : ''}</div>
      <div class="ac-nums">
        <div><span>مجموعات</span><b class="num">${r.groups}</b></div>
        <div><span>مسجلين</span><b class="num">${r.registered}</b></div>
        <div><span>غير مسجلين</span><b class="num">${r.unregistered}</b></div>
        <div><span>مستهدف</span><b class="num">${fmt(r.target)}</b></div>
      </div>
      <div class="ac-split">
        <div class="ac-sp"><span>محصّل مسجلين</span><b class="num">${fmt(r.regAmount)}</b></div>
        <div class="ac-sp"><span>محصّل غير مسجلين</span><b class="num">${fmt(r.unregAmount)}</b></div>
      </div>
      <div class="ac-bar"><i style="width:${Math.min(100, r.collected * 100 / max)}%;background:linear-gradient(90deg,${HUES[i % HUES.length]},${HUES[i % HUES.length]}88)"></i><span class="num">${rate}% من المستهدف</span></div>
      <div class="ac-money">
        <div class="hi"><span>إجمالي محصّل</span><b class="num">${fmt(r.collected)}</b></div>
        <div class="out"><span>حق السنتر</span><b class="num">− ${fmt(r.share)}</b></div>
        <div class="ok"><span>صافي الأستاذ</span><b class="num">${fmt(r.net)}</b></div>
      </div>
      ${r.last ? `<div class="hub-muted">آخر تسوية: <span class="num">${esc(r.last.to)}</span> · مستلم <span class="num">${fmt(r.last.received)}</span> ج${r.last.debt ? ' · فاضل <b class="num">' + fmt(r.last.debt) + '</b>' : ' ✅'}</div>` : '<div class="hub-muted">لسه مفيش تسوية مقفولة</div>'}
      <div class="ac-detail" ${open ? '' : 'hidden'}>
        <div class="table-wrap"><table><thead><tr><th>المجموعة</th><th>الأستاذ</th><th>مسجل/متوقع</th><th>محصّل</th><th>حق السنتر</th><th>صافي</th></tr></thead>
          <tbody>${r.lines.map(l => `<tr class="${l.changed ? 'ac-row' : ''}"><td data-th="المجموعة"><b>${esc(l.name)}</b>${l.changed ? '<span class="ac-new">جديد</span>' : ''}<div class="hub-muted">${esc(l.grade)}</div></td>
            <td data-th="الأستاذ">${esc(l.teacher)}</td>
            <td data-th="مسجل/متوقع" class="num">${l.registered}/${l.expected}${l.unregistered ? ' <span class="chip info num">+' + l.unregistered + '</span>' : ''}</td>
            <td data-th="محصّل" class="num">${fmt(l.collected)}</td><td data-th="سنتر" class="num">${fmt(l.share)}</td>
            <td data-th="صافي" class="num ah-net">${fmt(l.net)}</td></tr>`).join('')}</tbody></table></div>
      </div>
      <div class="hub-row-actions">
        <button class="btn btn-primary btn-sm" data-settle="${esc(r.name)}">🤝 تسوية</button>
        <button class="btn btn-ghost btn-sm" data-tally="${esc(r.name)}">🖨️ كشف جرد</button>
        ${r.center?.phone ? `<button class="btn btn-ghost btn-sm" data-wa="${esc(r.center.phone)}">💬</button>` : ''}
      </div></div>`;
  }).join('')}</div>`;
  body.querySelectorAll('[data-toggle]').forEach(b => b.onclick = () => { const n = b.dataset.toggle; state.open[n] = !state.open[n]; const c = D.rows.find(r => r.name === n); if(c){ activity.readItem(SECTION, n); c.lines.forEach(l => activity.readItem(SECTION, l.g.id)); } rerender(); });
  body.querySelectorAll('[data-settle]').forEach(b => b.onclick = () => { try { sessionStorage.setItem('se_center', b.dataset.settle); } catch {} location.hash = '#settlement'; });
  body.querySelectorAll('[data-tally]').forEach(b => b.onclick = () => {
    const r = D.rows.find(x => x.name === b.dataset.tally);
    try {
      const pv = st.preview({ center: r.name, from: D.from, to: D.to });
      const w = window.open('', '_blank', 'width=1000,height=760');
      if(!w) return toast.error('اسمح بالنوافذ المنبثقة');
      w.document.write(st.tallyHTML({ center: r.name, from: D.from, to: D.to, lines: pv.lines, title: 'كشف جرد ' + state.ym }));
      w.document.close(); w.focus();
    } catch(e){ toast.error(e.message); }
  });
  body.querySelectorAll('[data-wa]').forEach(b => b.onclick = () => { const ph = String(b.dataset.wa).replace(/\D/g, ''); window.open('https://wa.me/' + (ph.startsWith('0') ? '2' + ph : ph), '_blank', 'noopener'); });
}
function renderGroups(body, D){
  const lines = D.rows.flatMap(r => r.lines.map(l => ({ ...l, center: r.name })));
  body.innerHTML = lines.length ? `<div class="table-wrap" data-reveal><table><thead><tr><th>المجموعة</th><th>السنتر</th><th>الأستاذ</th><th>متوقع</th><th>مسجلين</th><th>غير مسجلين</th><th>محصّل مسجل</th><th>محصّل غير مسجل</th><th>الإجمالي</th><th>حق السنتر</th><th>صافي</th></tr></thead>
    <tbody>${lines.map(l => `<tr class="${l.changed ? 'ac-row' : ''}"><td data-th="المجموعة"><b>${esc(l.name)}</b>${l.changed ? '<span class="ac-new">جديد</span>' : ''}</td>
      <td data-th="السنتر">${esc(l.center)}</td><td data-th="الأستاذ">${esc(l.teacher)}</td>
      <td data-th="متوقع" class="num">${l.expected}</td><td data-th="مسجلين" class="num">${l.registered}</td>
      <td data-th="غير مسجلين"><span class="chip info num">${l.unregistered}</span></td>
      <td data-th="مسجل" class="num">${fmt(l.regAmount)}</td><td data-th="غير مسجل" class="num">${fmt(l.unregAmount)}</td>
      <td data-th="الإجمالي"><b class="num">${fmt(l.collected)}</b></td><td data-th="سنتر" class="num">${fmt(l.share)}</td>
      <td data-th="صافي" class="num ah-net">${fmt(l.net)}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="card empty">مفيش مجموعات</div>';
}
function renderSettlements(body, D, rerender){
  const names = D.rows.map(r => r.name);
  const list = st.list({}).filter(s => names.includes(s.center));
  body.innerHTML = list.length ? `<div class="table-wrap" data-reveal><table><thead><tr><th>السنتر</th><th>الفترة</th><th>النوع</th><th>محصّل</th><th>حق السنتر</th><th>المطلوب</th><th>مستلم</th><th>دين</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${list.map(s => `<tr class="${activity.isChanged(SECTION, s) ? 'ac-row' : ''}"><td data-th="السنتر"><b>${esc(s.center)}</b>${activity.badge(SECTION, s)}</td>
      <td data-th="الفترة" class="num">${esc(s.from)} → ${esc(s.to)}</td>
      <td data-th="النوع">${s.kind === 'pre-system' ? '<span class="chip">قبل السيستم</span>' : 'عادية'}</td>
      <td data-th="محصّل" class="num">${fmt(s.total)}</td><td data-th="سنتر" class="num">${fmt(s.centerShare)}</td>
      <td data-th="المطلوب" class="num">${fmt(s.totalDue)}</td><td data-th="مستلم" class="num">${fmt(s.received)}</td>
      <td data-th="دين"><b class="num ${s.debt ? 'ld-rem' : 'ah-net'}">${fmt(s.debt)}</b></td>
      <td data-th="الحالة"><span class="chip ${s.status === 'closed' ? 'ok' : 'warn'}">${s.status === 'closed' ? 'مقفولة' : 'مفتوحة'}</span></td>
      <td data-th="">${s.debt ? `<button class="btn btn-info btn-sm" data-pay="${esc(s.id)}">سداد</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="card empty"><span class="ico">🤝</span>مفيش تسويات لسه — ابدأ من «تسوية جديدة».</div>';
  body.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => {
    const s = st.get(b.dataset.pay);
    openModal({ title: 'سداد دين — ' + s.center, bodyHtml: modalNote('الدين <b class="num">' + fmt(s.debt) + '</b> ج') + `<div class="efx-field"><label>المستلم</label><input class="input num" id="acPay" type="number" value="${s.debt}"></div>`, submitLabel: 'سجّل',
      onSubmit: (d, close, R) => { const v = Number(R.querySelector('#acPay').value); if(!(v > 0)) throw new Error('اكتب مبلغ موجب'); const saved = st.payDebt(s.id, v); close(true); toast.success(saved.debt ? 'فاضل ' + fmt(saved.debt) + ' ج' : 'اتسدد ✅'); rerender(); } });
  });
}
function renderDebts(body, D, rerender){
  const rows = D.rows.filter(r => r.debt > 0);
  body.innerHTML = rows.length ? `<div class="ac-debts">${rows.map(r => `<div class="card ac-debt" data-reveal>
      <div class="hub-ghead"><b>🏢 ${esc(r.name)}</b><span class="chip warn num">${fmt(r.debt)} ج</span></div>
      <div class="ac-debtlines">${st.debtLines(r.name).map(d => `<div class="hub-line"><span>تسوية <span class="num">${esc(d.to)}</span>${d.kind === 'pre-system' ? ' <span class="chip">قبل السيستم</span>' : ''}</span><span><b class="num ld-rem">${fmt(d.debt)} ج</b> <button class="btn btn-info btn-sm" data-pay="${esc(d.id)}">سداد</button></span></div>`).join('')}</div>
      <button class="btn btn-primary btn-sm" data-settle="${esc(r.name)}">🤝 تسوية جديدة (الدين هيترحّل)</button></div>`).join('')}</div>`
    : '<div class="card empty"><span class="ico">🎉</span>مفيش ديون على أي سنتر.</div>';
  body.querySelectorAll('[data-settle]').forEach(b => b.onclick = () => { try { sessionStorage.setItem('se_center', b.dataset.settle); } catch {} location.hash = '#settlement'; });
  body.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => {
    const s = st.get(b.dataset.pay);
    openModal({ title: 'سداد دين', bodyHtml: modalNote('الدين <b class="num">' + fmt(s.debt) + '</b> ج') + `<div class="efx-field"><label>المستلم</label><input class="input num" id="acPay2" type="number" value="${s.debt}"></div>`, submitLabel: 'سجّل',
      onSubmit: (d, close, R) => { const v = Number(R.querySelector('#acPay2').value); if(!(v > 0)) throw new Error('اكتب مبلغ موجب'); st.payDebt(s.id, v); close(true); toast.success('اتسجّل ✅'); rerender(); } });
  });
}