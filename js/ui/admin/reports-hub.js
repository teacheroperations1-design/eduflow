// Admin reports + read-only monitors — imports ONLY diagnose-verified modules.
// Print/download implemented inline (no board-modals dependency).
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { avatarHTML } from '../components/people.js';
import { groupsInScope, studentsOfGroup } from '../../domain/assignments.js';
import * as money from '../../domain/money.js';
import * as payments from '../../domain/payments.js';
import * as cycles from '../../domain/cycles.js';
import * as attendance from '../../domain/attendance.js';
import * as centers from '../../domain/centers.js';
import * as teacherReport from '../../domain/teacher-report.js';
import { DAYS, dayAr, fmt12, schedulesOf, durationOf, toMin, groupColor, todayEn } from '../../domain/schedule.js';
import { weekdayOf, isCancelled, timeFor, heldCount, plannedInMonth } from '../../domain/schedule-overrides.js';
import { filterBarHTML, bindFilterBar, filterGroups, emptyFilters } from '../components/filters.js';

const state = { tab: 'collection', ym: '', teacher: '', months: 6, f: emptyFilters() };
const HUES = ['#6366f1', '#a78bfa', '#22c55e', '#f59e0b', '#3b82f6', '#f472b6', '#22d3ee', '#f97316'];
const fmt = n => Number(n || 0).toLocaleString('en-US');
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const on = (r, s, e, f) => { const n = r.querySelector(s); if(n) n.addEventListener(e, f); };
const slotsOf = g => { const raw = Array.isArray(g?.schedules) ? g.schedules.filter(s => s && s.day && s.time) : []; return raw.length ? raw : (g?.day && g?.time ? [{ day: g.day, time: g.time }] : []); };

function csv(name, rows){
  const body = '\uFEFF' + rows.map(r => r.map(c => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  toast.success('اتنزّل الملف ⬇️');
}
function bars(series, key = 'total'){
  const max = Math.max(1, ...series.map(s => Number(s[key]) || 0));
  return `<div class="fn-chart">${series.map((s, i) => `<div class="fn-bar" title="${esc(s.label)}: ${fmt(s[key])}">
    <i style="height:${Math.max(4, (Number(s[key]) || 0) * 100 / max)}%;background:linear-gradient(180deg,${HUES[i % HUES.length]},${HUES[i % HUES.length]}55)"></i>
    <b class="num">${s[key] >= 1000 ? (s[key] / 1000).toFixed(1) + 'k' : s[key]}</b><span>${esc(s.label)}</span></div>`).join('')}</div>`;
}
function monthsBack(count){
  const out = [], d = new Date();
  for(let i = count - 1; i >= 0; i--){
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({ ym: m.getFullYear() + '-' + pad(m.getMonth() + 1), label: m.toLocaleDateString('ar-EG', { month: 'short' }) });
  }
  return out;
}

/* ================= admin reports ================= */
export async function mountReportsHub(el, opts = {}){
  const groups = filterGroups(groupsInScope(auth.getCurrentUser()), state.f);
  if(!state.ym) state.ym = money.nowYM();
  const tabs = [['collection', '💰 التحصيل'], ['attendance', '📸 الحضور'], ['teachers', '🧑‍🏫 الأساتذة']];
  el.innerHTML = `
    <div class="pg-head"><div><h2>📊 التقارير الإدارية</h2><p class="pg-sub">تحصيل · حضور · أداء أساتذة — مع تصدير وطباعة</p></div></div>
    ${filterBarHTML(state.f, { placeholder: '🔎 مجموعة…' })}
    <div class="bd-bar">
      <div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('')}</div>
      <select class="input rp-months" id="rpMonths">${[3, 6, 12].map(n => `<option value="${n}" ${state.months === n ? 'selected' : ''}>آخر ${n} شهور</option>`).join('')}</select>
      <input type="month" class="input bd-date" id="rpYm" value="${state.ym}">
      <button class="btn btn-ghost btn-sm" data-csv>⬇️ CSV</button>
      <button class="btn btn-ghost btn-sm" data-print>🖨️ طباعة</button>
    </div><div id="rpBody" class="rp-print"></div>`;
  const rerender = () => mountReportsHub(el, opts);
  bindFilterBar(el, state.f, rerender);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  on(el, '#rpYm', 'change', e => { state.ym = e.target.value; rerender(); });
  on(el, '#rpMonths', 'change', e => { state.months = Number(e.target.value); rerender(); });
  on(el, '[data-print]', 'click', () => window.print());
  const body = el.querySelector('#rpBody');
  const data = state.tab === 'collection' ? collectionReport(body, groups)
    : state.tab === 'attendance' ? attendanceReport(body, groups)
    : teachersReport(body);
  on(el, '[data-csv]', 'click', () => csv('eduflow-' + state.tab + '-' + state.ym + '.csv', data.csv));
}
function collectionReport(body, groups){
  let series = [], rows = [], ov = { collected: 0, expected: 0, arrears: 0, share: 0, net: 0 }, t = { balance: 0, expenses: 0 };
  try { series = money.monthlySeries(groups, state.months); } catch {}
  try { rows = money.perGroup(groups, state.ym); } catch {}
  try { ov = money.overview(groups, state.ym); } catch {}
  try { t = money.treasury(groups, state.ym); } catch {}
  const rate = ov.expected ? Math.round(ov.collected * 100 / ov.expected) : 0;
  const arrears = [];
  for(const g of groups) for(const sid of (g.studentIds || [])){
    const s = repo.get('users', sid); if(!s) continue;
    let due = 0;
    try { due = payments.dueMonths(sid, g).filter(m => m.overdue).reduce((x, m) => x + m.rem, 0); } catch {}
    if(due > 0) arrears.push({ student: s, group: g.name, due });
  }
  arrears.sort((a, b) => b.due - a.due);
  body.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><span class="ico">💰</span><div class="v num">${fmt(ov.collected)}</div><div class="l">محصّل الشهر</div></div>
      <div class="kpi"><span class="ico">🎯</span><div class="v num">${fmt(ov.expected)}</div><div class="l">المستهدف</div></div>
      <div class="kpi"><span class="ico">⚠️</span><div class="v num">${fmt(ov.arrears)}</div><div class="l">متأخرات</div></div>
      <div class="kpi"><span class="ico">🏦</span><div class="v num">${fmt(t.balance)}</div><div class="l">رصيد الخزينة</div></div>
    </div>
    <div class="grid-2 rp-2">
      <div class="card"><div class="card-title">📈 التحصيل عبر الشهور</div>${bars(series)}</div>
      <div class="card"><div class="card-title">🎯 نسبة التحصيل من المستهدف</div>
        <div class="fn-ring" style="--p:${Math.min(100, rate)};--c:${rate >= 80 ? '#22c55e' : rate >= 50 ? '#f59e0b' : '#ef4444'}"><b class="num">${rate}%</b></div>
        <div class="hub-line"><span>حق السناتر</span><b class="num">${fmt(ov.share)} ج</b></div>
        <div class="hub-line"><span>مصروفات</span><b class="num">${fmt(t.expenses)} ج</b></div>
        <div class="hub-line"><span>صافي الأساتذة</span><b class="num ah-net">${fmt(ov.net)} ج</b></div>
      </div>
    </div>
    <div class="section-title">🗂️ تفصيل المجموعات</div>
    ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>المجموعة</th><th>الأستاذ</th><th>طلاب/متوقع</th><th>محصّل</th><th>مستهدف</th><th>متأخرات</th><th>صافي</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td data-th="المجموعة"><b>${esc(r.name)}</b></td><td data-th="الأستاذ">${esc(repo.get('users', r.group?.teacherId)?.name || '—')}</td>
        <td data-th="طلاب" class="num">${r.actualStudents ?? r.students}/${r.expectedStudents ?? r.capacity}</td>
        <td data-th="محصّل" class="num">${fmt(r.collected)}</td><td data-th="مستهدف" class="num">${fmt(r.expected)}</td>
        <td data-th="متأخرات" class="num ${r.arrears ? 'ld-rem' : ''}">${fmt(r.arrears)}</td><td data-th="صافي" class="num ah-net">${fmt(r.net)}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card empty"><span class="ico">🗂️</span>مفيش مجموعات</div>'}
    <div class="section-title">⚠️ أعلى المتأخرات</div>
    ${arrears.length ? `<div class="card rp-list">${arrears.slice(0, 15).map(a => `<div class="hub-line"><span class="ld-person">${avatarHTML(a.student, { size: 30 })}<span><b>${esc(a.student.name)}</b><div class="hub-muted">${esc(a.group)}</div></span></span><b class="num ld-rem">${fmt(a.due)} ج</b></div>`).join('')}</div>`
      : '<div class="card empty"><span class="ico">🎉</span>مفيش متأخرات</div>'}`;
  return { csv: [['المجموعة', 'الأستاذ', 'طلاب', 'متوقع', 'محصّل', 'مستهدف', 'متأخرات', 'صافي'],
    ...rows.map(r => [r.name, repo.get('users', r.group?.teacherId)?.name || '', r.actualStudents ?? r.students, r.expectedStudents ?? r.capacity, r.collected, r.expected, r.arrears, r.net])] };
}
function attendanceReport(body, groups){
  const months = monthsBack(state.months);
  const series = months.map(m => {
    let present = 0, total = 0;
    for(const g of groups){
      try { const st = attendance.groupMonthStats(g.id, m.ym); present += st.present; total += st.present + st.absent; } catch {}
    }
    return { label: m.label, total: total ? Math.round(present * 100 / total) : 0 };
  });
  const rows = groups.map(g => {
    let st = { sessions: 0, present: 0, absent: 0, pct: 0 };
    try { st = attendance.groupMonthStats(g.id, state.ym); } catch {}
    let held = 0, planned = 0;
    try { held = heldCount(g, state.ym); planned = plannedInMonth(g, state.ym); } catch {}
    return { g, st, held, planned };
  });
  const tot = rows.reduce((a, r) => ({ present: a.present + r.st.present, absent: a.absent + r.st.absent, sessions: a.sessions + r.st.sessions }), { present: 0, absent: 0, sessions: 0 });
  const total = tot.present + tot.absent;
  body.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><span class="ico">📸</span><div class="v num">${total ? Math.round(tot.present * 100 / total) : 0}%</div><div class="l">نسبة الحضور</div></div>
      <div class="kpi"><span class="ico">🗓️</span><div class="v num">${tot.sessions}</div><div class="l">حصص مرصودة</div></div>
      <div class="kpi"><span class="ico">🗂️</span><div class="v num">${groups.length}</div><div class="l">مجموعة</div></div>
    </div>
    <div class="card rp-2"><div class="card-title">📈 نسبة الحضور عبر الشهور (%)</div>${bars(series)}</div>
    <div class="section-title">🗂️ الحضور لكل مجموعة — <span class="num">${state.ym}</span></div>
    ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>المجموعة</th><th>منفّذة/مخططة</th><th>حصص مرصودة</th><th>نسبة الحضور</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td data-th="المجموعة"><b>${esc(r.g.name)}</b></td><td data-th="حصص" class="num">${r.held}/${r.planned}</td>
        <td data-th="مرصودة" class="num">${r.st.sessions}</td>
        <td data-th="النسبة"><div class="at-pct"><div class="progress"><i style="width:${r.st.pct}%"></i></div><b class="num">${r.st.pct}%</b></div></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card empty">مفيش مجموعات</div>'}`;
  return { csv: [['المجموعة', 'منفذة', 'مخططة', 'حصص مرصودة', 'نسبة الحضور'], ...rows.map(r => [r.g.name, r.held, r.planned, r.st.sessions, r.st.pct + '%'])] };
}
function teachersReport(body){
  let rows = [];
  try { rows = teacherReport.allTeachersReport(state.ym); } catch {}
  const max = Math.max(1, ...rows.map(r => Number(r.net) || 0));
  body.innerHTML = rows.length ? `
    <div class="card"><div class="card-title">🧑‍🏫 صافي الأساتذة — <span class="num">${state.ym}</span></div>
      ${rows.map((r, i) => `<div class="pt-simrow"><span>${esc(r.teacher.name)}</span><div class="progress"><i style="width:${(Number(r.net) || 0) * 100 / max}%;background:${HUES[i % HUES.length]}"></i></div><b class="num">${fmt(r.net)}</b></div>`).join('')}</div>
    <div class="section-title">📋 التفصيل</div>
    <div class="table-wrap"><table><thead><tr><th>الأستاذ</th><th>مجموعات</th><th>طلاب</th><th>محصّل</th><th>صافي</th><th>حضور</th><th>حصص</th><th>تسويات</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td data-th="الأستاذ"><div class="pv-person">${avatarHTML(r.teacher, { size: 32 })}<div><b>${esc(r.teacher.name)}</b><div class="hub-muted">${esc(r.teacher.subject || '')}</div></div></div></td>
        <td data-th="مجموعات" class="num">${r.groups}</td><td data-th="طلاب" class="num">${r.students}</td>
        <td data-th="محصّل" class="num">${fmt(r.collected)}</td><td data-th="صافي" class="num ah-net">${fmt(r.net)}</td>
        <td data-th="حضور" class="num">${r.attendancePct}%</td><td data-th="حصص" class="num">${r.sessions}</td>
        <td data-th="تسويات"><span class="chip ${r.settle ? 'warn' : 'ok'} num">${r.settle}</span></td></tr>`).join('')}</tbody></table></div>`
    : '<div class="card empty"><span class="ico">🧑‍🏫</span>مفيش أساتذة</div>';
  return { csv: [['الأستاذ', 'المادة', 'مجموعات', 'طلاب', 'محصّل', 'صافي', 'حضور%', 'حصص', 'تسويات'],
    ...rows.map(r => [r.teacher.name, r.teacher.subject || '', r.groups, r.students, r.collected, r.net, r.attendancePct, r.sessions, r.settle])] };
}

/* ================= monitor: schedule ================= */
export async function mountScheduleMonitor(el, opts = {}){
  const all = groupsInScope(auth.getCurrentUser());
  const teachers = repo.query('users', u => u.role === 'teacher');
  const list = state.teacher ? all.filter(g => g.teacherId === state.teacher) : all;
  const conflicts = new Set(); const byKey = {};
  for(const g of list) slotsOf(g).forEach((s, si) => {
    const k = (g.center || '—') + '|' + s.day;
    (byKey[k] = byKey[k] || []).push({ g, si, start: toMin(s.time), end: toMin(s.time) + durationOf(g) });
  });
  for(const arr of Object.values(byKey)){
    arr.sort((a, b) => a.start - b.start);
    for(let i = 1; i < arr.length; i++) if(arr[i].start < arr[i - 1].end){ conflicts.add(arr[i].g.id + ':' + arr[i].si); conflicts.add(arr[i - 1].g.id + ':' + arr[i - 1].si); }
  }
  const td = todayEn(), d = today();
  el.innerHTML = `
    <div class="pg-head"><div><h2>🗓️ جدول الأساتذة</h2><p class="pg-sub">وضع مراقبة 👁 — التعديل من لوحة الأسست</p></div></div>
    <div class="bd-bar">
      <select class="input hub-f" id="mnTeacher"><option value="">كل الأساتذة</option>${teachers.map(t => `<option value="${esc(t.id)}" ${state.teacher === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
      <div class="hub-meta" style="flex:1"><span class="chip num">${list.length}</span> مجموعة · <span class="chip ${conflicts.size ? 'bad' : 'ok'} num">${conflicts.size / 2}</span> تعارض</div>
      <button class="btn btn-ghost btn-sm" data-print>🖨️ طباعة</button><button class="btn btn-ghost btn-sm" data-dl>⬇️ تنزيل</button>
    </div>
    ${list.length ? `<div class="bd-grid-wrap"><table class="bd-grid">
      <thead><tr><th>المجموعة / الأستاذ</th>${DAYS.map(x => `<th class="${x.en === td ? 'bd-today' : ''}">${x.ar}</th>`).join('')}</tr></thead>
      <tbody>${list.map(g => `<tr><td class="bd-gname"><i style="background:${groupColor(g.id)}"></i><b>${esc(g.name)}</b>
        <small>${esc(repo.get('users', g.teacherId)?.name || '—')} · ${esc(g.center || '')}</small></td>
        ${DAYS.map(x => `<td class="${x.en === td ? 'bd-today' : ''}">${slotsOf(g).map((s, si) => s.day === x.en ? `<span class="bd-slot ${conflicts.has(g.id + ':' + si) ? 'bd-bad' : ''}" style="--gc:${groupColor(g.id)}">${fmt12(s.time)}</span>` : '').join('')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      : '<div class="card empty"><span class="ico">🗓️</span>مفيش مجموعات</div>'}
    <div class="section-title">📅 حصص النهاردة <span class="chip num">${d}</span></div>
    <div class="card as-inbox">${list.map(g => {
      const cancelled = isCancelled(d, g.id), t = timeFor(g, d);
      if(!t && !cancelled) return '';
      return `<div class="as-irow"><div><b>${esc(g.name)}</b><div class="hub-muted">${esc(repo.get('users', g.teacherId)?.name || '—')} · ${esc(g.center || '')}</div></div>
        <span class="chip ${cancelled ? 'bad' : 'info'} num">${cancelled ? '🚫 ملغية' : fmt12(t)}</span></div>`;
    }).filter(Boolean).join('') || '<div class="empty"><span class="ico">🌙</span>مفيش حصص النهاردة</div>'}</div>`;
  on(el, '#mnTeacher', 'change', e => { state.teacher = e.target.value; mountScheduleMonitor(el, opts); });
  on(el, '[data-print]', 'click', () => printList(list));
  on(el, '[data-dl]', 'click', () => downloadList(list));
}
function boardHTML(list){
  const brand = window.EduFlow?.brand || {};
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>جدول ${esc(brand.name || 'EduFlow')}</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Cairo,Tahoma,sans-serif;background:#0a0e27;color:#f1f5f9;padding:24px}
h1{font-size:21px;margin-bottom:4px}.sub{color:#94a3b8;font-size:12px;margin-bottom:16px}
table{width:100%;border-collapse:collapse;background:#131838}th{background:#4f46e5;color:#fff;padding:10px;font-size:12.5px}
td{border:1px solid rgba(148,163,184,.15);padding:9px;text-align:center;font-size:12.5px}
td.g{text-align:right;font-weight:800;min-width:170px}td.g small{display:block;color:#94a3b8;font-size:10.5px}
.slot{display:inline-block;background:#6366f1;color:#fff;border-radius:8px;padding:3px 9px;margin:2px;font-size:11.5px;font-weight:700}
@media print{body{background:#fff;color:#000}th,.slot{-webkit-print-color-adjust:exact;print-color-adjust:exact}td{border-color:#ccc}}@page{margin:12mm}</style></head><body>
<h1>📅 جدول ${esc(brand.name || 'EduFlow')} الأسبوعي</h1><div class="sub">${list.length} مجموعة · ${new Date().toLocaleDateString('ar-EG')}</div>
<table><thead><tr><th>المجموعة</th>${DAYS.map(d => `<th>${d.ar}</th>`).join('')}</tr></thead>
<tbody>${list.map(g => `<tr><td class="g">${esc(g.name)}<small>${esc(repo.get('users', g.teacherId)?.name || '')} · ${esc(g.center || '')}</small></td>${DAYS.map(d => `<td>${slotsOf(g).filter(s => s.day === d.en).map(s => `<span class="slot">${fmt12(s.time)}</span>`).join('')}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="8">مفيش مجموعات</td></tr>'}</tbody></table>
<script>window.onload=()=>setTimeout(()=>window.print(),350)<\/script></body></html>`;
}
function printList(list){
  const w = window.open('', '_blank', 'width=1050,height=720');
  if(!w){ toast.error('اسمح بالنوافذ المنبثقة'); return; }
  w.document.write(boardHTML(list)); w.document.close(); w.focus();
}
function downloadList(list){
  const url = URL.createObjectURL(new Blob([boardHTML(list)], { type: 'text/html;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = 'eduflow-board.html'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500); toast.success('اتنزّل ⬇️');
}

/* ================= monitor: collection ================= */
export async function mountCollectionMonitor(el, opts = {}){
  const groups = groupsInScope(auth.getCurrentUser());
  if(!state.ym) state.ym = money.nowYM();
  let rows = [], ov = { collected: 0, expected: 0, arrears: 0, share: 0 }, series = [];
  try { rows = money.perGroup(groups, state.ym); } catch {}
  try { ov = money.overview(groups, state.ym); } catch {}
  try { series = money.monthlySeries(groups, 6); } catch {}
  let moves = [];
  try { moves = money.movements({ ym: state.ym, limit: 40 }); } catch {}
  el.innerHTML = `
    <div class="pg-head"><div><h2>📈 إحصائيات التحصيل</h2><p class="pg-sub">وضع مراقبة 👁 — التحصيل بيتم من دفتر الأسست</p></div></div>
    <div class="bd-bar"><input type="month" class="input bd-date" id="cmYm" value="${state.ym}">
      <button class="btn btn-ghost btn-sm" data-csv>⬇️ CSV</button><button class="btn btn-ghost btn-sm" data-print>🖨️ طباعة</button></div>
    <div class="kpi-grid">
      <div class="kpi"><span class="ico">💰</span><div class="v num">${fmt(ov.collected)}</div><div class="l">محصّل الشهر</div></div>
      <div class="kpi"><span class="ico">🎯</span><div class="v num">${fmt(ov.expected)}</div><div class="l">المستهدف</div></div>
      <div class="kpi"><span class="ico">⚠️</span><div class="v num">${fmt(ov.arrears)}</div><div class="l">متأخرات</div></div>
      <div class="kpi"><span class="ico">🏦</span><div class="v num">${fmt(ov.share)}</div><div class="l">حق السناتر</div></div>
    </div>
    <div class="card rp-2"><div class="card-title">📈 آخر 6 شهور</div>${bars(series)}</div>
    <div class="section-title">🗂️ المجموعات</div>
    ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>المجموعة</th><th>الدورة</th><th>طلاب/متوقع</th><th>محصّل</th><th>متأخرات</th><th>نسبة التحصيل</th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td data-th="المجموعة"><b>${esc(r.name)}</b></td><td data-th="الدورة" class="num">${esc(r.cycle)}</td>
        <td data-th="طلاب" class="num">${r.actualStudents ?? r.students}/${r.expectedStudents ?? r.capacity}</td>
        <td data-th="محصّل" class="num">${fmt(r.collected)}</td><td data-th="متأخرات" class="num ${r.arrears ? 'ld-rem' : ''}">${fmt(r.arrears)}</td>
        <td data-th="التحصيل"><div class="at-pct"><div class="progress"><i style="width:${Math.min(100, r.collectRate || 0)}%;background:${HUES[i % HUES.length]}"></i></div><b class="num">${r.collectRate || 0}%</b></div></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card empty">مفيش مجموعات</div>'}
    <div class="section-title">🧾 حركات الشهر</div>
    <div class="card fn-moves">${moves.length ? moves.map(m => `<div class="hub-line"><span>${esc(m.text)}<div class="hub-muted">${esc(m.groupName || 'عام')} · ${esc(m.byName || '')} · <span class="num">${new Date(m.at).toLocaleString('ar-EG')}</span></div></span>
      ${m.amount ? `<b class="num ${m.amount < 0 || m.action === 'expense' ? 'ld-rem' : 'ah-net'}">${fmt(Math.abs(m.amount))} ج</b>` : ''}</div>`).join('') : '<div class="empty"><span class="ico">🧾</span>مفيش حركات</div>'}</div>`;
  on(el, '#cmYm', 'change', e => { state.ym = e.target.value; mountCollectionMonitor(el, opts); });
  on(el, '[data-print]', 'click', () => window.print());
  on(el, '[data-csv]', 'click', () => csv('eduflow-collection-' + state.ym + '.csv',
    [['المجموعة', 'الدورة', 'طلاب', 'متوقع', 'محصّل', 'متأخرات'], ...rows.map(r => [r.name, r.cycle, r.actualStudents ?? r.students, r.expectedStudents ?? r.capacity, r.collected, r.arrears])]));
}

/* ================= monitor: finance ================= */
export async function mountFinanceMonitor(el, opts = {}){
  const groups = groupsInScope(auth.getCurrentUser());
  if(!state.ym) state.ym = money.nowYM();
  let t = { collected: 0, share: 0, expenses: 0, balance: 0 }, rows = [], expenses = [];
  try { t = money.treasury(groups, state.ym); } catch {}
  try { rows = money.perGroup(groups, state.ym); } catch {}
  try { expenses = money.listExpenses(state.ym, groups); } catch {}
  const names = [...new Set(groups.map(g => g.center).filter(Boolean))];
  const byCenter = names.map(name => {
    const rs = rows.filter(r => (r.group?.center || '') === name);
    const sum = k => rs.reduce((s, r) => s + (Number(r[k]) || 0), 0);
    return { name, c: centers.getCenterByName(name), groups: rs.length, collected: sum('collected'), share: sum('share'), net: sum('net') };
  }).sort((a, b) => b.share - a.share);
  el.innerHTML = `
    <div class="pg-head"><div><h2>💰 المركز المالي</h2><p class="pg-sub">وضع مراقبة 👁</p></div></div>
    <div class="bd-bar"><input type="month" class="input bd-date" id="fmYm" value="${state.ym}">
      <button class="btn btn-ghost btn-sm" data-csv>⬇️ CSV</button><button class="btn btn-ghost btn-sm" data-print>🖨️ طباعة</button></div>
    <div class="fn-treasury">
      <div class="fn-tcard in"><span>المحصّل</span><b class="num">${fmt(t.collected)}</b></div>
      <div class="fn-tcard out"><span>حق السناتر</span><b class="num">− ${fmt(t.share)}</b></div>
      <div class="fn-tcard out"><span>مصروفات</span><b class="num">− ${fmt(t.expenses)}</b></div>
      <div class="fn-tcard bal ${t.balance < 0 ? 'neg' : ''}"><span>رصيد الخزينة</span><b class="num">${fmt(t.balance)}</b></div>
    </div>
    <div class="section-title">🏢 حساب السناتر</div>
    ${byCenter.length ? `<div class="table-wrap"><table><thead><tr><th>السنتر</th><th>مجموعات</th><th>محصّل</th><th>حق السنتر</th><th>صافي الأستاذ</th></tr></thead>
      <tbody>${byCenter.map(r => `<tr><td data-th="السنتر"><b>${esc(r.name)}</b><div class="hub-muted">${esc(r.c?.manager || '')}</div></td>
        <td data-th="مجموعات" class="num">${r.groups}</td><td data-th="محصّل" class="num">${fmt(r.collected)}</td>
        <td data-th="حق السنتر" class="num">${fmt(r.share)}</td><td data-th="الصافي" class="num ah-net">${fmt(r.net)}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card empty"><span class="ico">🏢</span>مفيش سناتر</div>'}
    <div class="section-title">🧾 المصروفات</div>
    <div class="card rp-list">${expenses.length ? expenses.map(e => `<div class="hub-line"><span>${esc(e.text)}<div class="hub-muted"><span class="num">${esc(e.date)}</span> · ${esc(e.groupName || 'عام')}</div></span><b class="num ld-rem">${fmt(e.amount)} ج</b></div>`).join('') : '<div class="empty"><span class="ico">🧾</span>مفيش مصروفات الشهر ده</div>'}</div>`;
  on(el, '#fmYm', 'change', e => { state.ym = e.target.value; mountFinanceMonitor(el, opts); });
  on(el, '[data-print]', 'click', () => window.print());
  on(el, '[data-csv]', 'click', () => csv('eduflow-finance-' + state.ym + '.csv',
    [['السنتر', 'مجموعات', 'محصّل', 'حق السنتر', 'صافي'], ...byCenter.map(r => [r.name, r.groups, r.collected, r.share, r.net])]));
}