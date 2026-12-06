// Teacher reports — monthly performance per teacher with drill-down, CSV and print.
import { auth } from '../../core/auth.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import * as report from '../../domain/teacher-report.js';
import { nowYM } from '../../domain/money.js';

const state = { ym: '', teacher: '' };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const HUES = ['#6366f1', '#a78bfa', '#22c55e', '#f59e0b', '#3b82f6', '#f472b6'];

function csv(name, rows){
  const body = '\uFEFF' + rows.map(r => r.map(c => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  toast.success('اتنزّل ⬇️');
}

export async function mountTeacherReportHub(el, opts = {}){
  if(!state.ym) state.ym = nowYM();
  const all = report.reportFor(auth.getCurrentUser(), state.ym);
  const rows = state.teacher ? all.filter(r => r.teacher.id === state.teacher) : all;
  const totals = rows.reduce((a, r) => ({
    groups: a.groups + r.groups, students: a.students + r.students, collected: a.collected + r.collected,
    net: a.net + r.net, share: a.share + r.share, arrears: a.arrears + r.arrears, settle: a.settle + r.settle
  }), { groups: 0, students: 0, collected: 0, net: 0, share: 0, arrears: 0, settle: 0 });
  const max = Math.max(1, ...rows.map(r => r.collected));

  el.innerHTML = `
    <div class="bd-bar">
      <input type="month" class="input bd-date" id="trYm" value="${state.ym}">
      <select class="input hub-f" id="trTeacher"><option value="">كل الأساتذة</option>${all.map(r => `<option value="${esc(r.teacher.id)}" ${state.teacher === r.teacher.id ? 'selected' : ''}>${esc(r.teacher.name)}</option>`).join('')}</select>
      <div class="hub-meta" style="flex:1"><span class="chip num">${rows.length}</span> أستاذ</div>
      <button class="btn btn-ghost btn-sm" data-csv>⬇️ CSV</button>
      <button class="btn btn-ghost btn-sm" data-print>🖨️ طباعة</button>
    </div>
    <div class="kpi-grid">
      <div class="kpi"><span class="ico">🗂️</span><div class="v num">${totals.groups}</div><div class="l">مجموعة</div></div>
      <div class="kpi"><span class="ico">🧑‍🎓</span><div class="v num">${totals.students}</div><div class="l">طالب</div></div>
      <div class="kpi"><span class="ico">💰</span><div class="v num">${fmt(totals.collected)}</div><div class="l">محصّل</div></div>
      <div class="kpi"><span class="ico">🏢</span><div class="v num">${fmt(totals.share)}</div><div class="l">حق السناتر</div></div>
      <div class="kpi"><span class="ico">🧑‍🏫</span><div class="v num">${fmt(totals.net)}</div><div class="l">صافي الأساتذة</div></div>
      <div class="kpi"><span class="ico">⏳</span><div class="v num">${totals.settle}</div><div class="l">تسويات معلّقة</div></div>
    </div>
    ${rows.length ? `<div class="card rp-2"><div class="card-title">📊 التحصيل لكل أستاذ</div>
      ${rows.map((r, i) => `<div class="pt-simrow"><span>${esc(r.teacher.name)}</span><div class="progress"><i style="width:${r.collected * 100 / max}%;background:${HUES[i % HUES.length]}"></i></div><b class="num">${fmt(r.collected)}</b></div>`).join('')}</div>
      <div class="section-title">🧑‍🏫 التقارير</div>
      <div class="tr-grid">${rows.map(r => `<div class="card tr-card">
        <div class="hub-ghead"><span class="avatar">${esc((r.teacher.name || '?')[0])}</span><b>${esc(r.teacher.name)}</b><span class="chip info">${esc(r.teacher.subject || '—')}</span></div>
        <div class="ah-c3"><div><span>مجموعات</span><b class="num">${r.groups}</b></div><div><span>طلاب</span><b class="num">${r.students}</b></div><div><span>حضور</span><b class="num">${r.attendancePct}%</b></div></div>
        <div class="hub-line"><span>محصّل</span><b class="num">${fmt(r.collected)} ج</b></div>
        <div class="hub-line"><span>حق السناتر</span><b class="num">${fmt(r.share)} ج</b></div>
        <div class="hub-line"><span>الصافي</span><b class="num ah-net">${fmt(r.net)} ج</b></div>
        <div class="hub-line"><span>متأخرات</span><b class="num ${r.arrears ? 'ld-rem' : ''}">${fmt(r.arrears)} ج</b></div>
        <div class="hub-chips"><span class="chip num">${r.sessions} حصة</span><span class="chip num">${r.examsTaken} امتحان</span><span class="chip num">${r.posts} سبورة</span>${r.settle ? `<span class="chip warn num">${r.settle} تسوية</span>` : '<span class="chip ok">مفيش تسويات</span>'}</div>
        <button class="btn btn-ghost btn-sm" data-drill="${esc(r.teacher.id)}">تفصيل المجموعات ↗</button>
      </div>`).join('')}</div>` : '<div class="card empty"><span class="ico">🧑‍🏫</span>مفيش تقارير للفترة دي</div>'}`;

  const rerender = () => mountTeacherReportHub(el, opts);
  el.querySelector('#trYm').onchange = e => { state.ym = e.target.value; rerender(); };
  el.querySelector('#trTeacher').onchange = e => { state.teacher = e.target.value; rerender(); };
  el.querySelector('[data-print]').onclick = () => window.print();
  el.querySelector('[data-csv]').onclick = () => csv('eduflow-teachers-' + state.ym + '.csv',
    [['الأستاذ', 'المادة', 'مجموعات', 'طلاب', 'محصّل', 'حق السناتر', 'صافي', 'متأخرات', 'حضور%', 'حصص', 'امتحانات', 'سبورات', 'تسويات'],
     ...rows.map(r => [r.teacher.name, r.teacher.subject || '', r.groups, r.students, r.collected, r.share, r.net, r.arrears, r.attendancePct, r.sessions, r.examsTaken, r.posts, r.settle])]);
  el.querySelectorAll('[data-drill]').forEach(b => b.onclick = () => {
    const r = all.find(x => x.teacher.id === b.dataset.drill);
    if(!r) return;
    openModal({
      title: '🧑‍🏫 ' + r.teacher.name + ' — ' + state.ym, wide: true, submitLabel: false,
      bodyHtml: modalNote(`محصّل <b class="num">${fmt(r.collected)}</b> ج · صافي <b class="num">${fmt(r.net)}</b> ج · حضور <b class="num">${r.attendancePct}%</b>`) +
        (r.perGroup.length ? `<div class="table-wrap"><table><thead><tr><th>المجموعة</th><th>الدورة</th><th>طلاب</th><th>محصّل</th><th>متوقع</th><th>متأخرات</th><th>صافي</th></tr></thead>
          <tbody>${r.perGroup.map(g => `<tr><td data-th="المجموعة"><b>${esc(g.name)}</b><div class="hub-muted">${esc(g.group.center || '')}</div></td>
            <td data-th="الدورة" class="num">${g.cycle}</td><td data-th="طلاب" class="num">${g.students}/${g.capacity}</td>
            <td data-th="محصّل" class="num">${fmt(g.collected)}</td><td data-th="متوقع" class="num">${fmt(g.expected)}</td>
            <td data-th="متأخرات" class="num ${g.arrears ? 'ld-rem' : ''}">${fmt(g.arrears)}</td><td data-th="صافي" class="num">${fmt(g.net)}</td></tr>`).join('')}</tbody></table></div>`
          : '<div class="empty"><span class="ico">🗂️</span>مفيش مجموعات</div>')
    });
  });
}