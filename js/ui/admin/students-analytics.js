// Platform-wide student analytics — distributions, leaderboards, payment/attendance bands,
// growth, siblings, dormant students, and a full searchable/exportable registry.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { avatarHTML } from '../components/people.js';
import { studentsInScope, groupsInScope } from '../../domain/assignments.js';
import * as attendance from '../../domain/attendance.js';
import * as payments from '../../domain/payments.js';
import * as health from '../../domain/student-health.js';
import * as profile from '../../domain/profile.js';
import { STAGES } from '../components/filters.js';
import { countAll, reveal, bag } from '../components/motion.js';

const CSS = `
.sa-tabs{margin-bottom:14px}
.sa-dist{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:14px}
.sa-bars{display:flex;flex-direction:column;gap:7px}
.sa-br{display:flex;align-items:center;gap:9px;font-size:12px}
.sa-br .lb{flex:0 0 40%;min-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}
.sa-br .bar{flex:1;height:9px;border-radius:99px;background:rgba(148,163,184,.16);overflow:hidden;min-width:40px}
.sa-br .bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--color-primary),var(--accent));transition:width .8s}
.sa-br .n{font-family:var(--font-en);font-weight:800;color:var(--accent);flex:none;min-width:34px;text-align:end}
.sa-band{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}
.sa-bb{background:var(--surface-solid);border:1px solid var(--border);border-radius:var(--radius-sm);padding:11px;text-align:center}
.sa-bb b{display:block;font-family:var(--font-en);font-size:20px;font-weight:800}
.sa-bb span{font-size:10px;color:var(--muted);font-weight:700;line-height:1.4;display:block}
.sa-bb.ok{border-color:rgba(34,197,94,.45)}.sa-bb.ok b{color:var(--success)}
.sa-bb.warn{border-color:rgba(245,158,11,.45)}.sa-bb.warn b{color:var(--warning)}
.sa-bb.bad{border-color:rgba(239,68,68,.5)}.sa-bb.bad b{color:var(--danger)}
.sa-bb.info{border-color:rgba(59,130,246,.4)}.sa-bb.info b{color:var(--info)}
.sa-podium{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:12px}
.sa-lb{display:flex;align-items:center;gap:10px;padding:9px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-solid);margin-bottom:6px;flex-wrap:wrap}
.sa-lb .rk{font-family:var(--font-en);font-weight:800;font-size:13px;min-width:26px;text-align:center;color:var(--muted)}
.sa-lb .nm{flex:1;min-width:120px}
.sa-lb .nm b{font-size:12.5px;display:block}
.sa-lb .vl{font-family:var(--font-en);font-size:15px;font-weight:800;color:var(--accent);flex:none}
.sa-growth{display:flex;align-items:flex-end;gap:5px;height:130px;padding-top:8px}
.sa-gb{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:4px;min-width:0}
.sa-gb i{display:block;width:100%;max-width:26px;border-radius:5px 5px 2px 2px;background:linear-gradient(180deg,#22c55e,#16a34a);transition:height .7s}
.sa-gb b{font-family:var(--font-en);font-size:10px;font-weight:800}
.sa-gb span{font-size:8.5px;color:var(--muted);white-space:nowrap}
.sa-tools{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.sa-tools .input{flex:1;min-width:150px}
.sa-reg{max-height:62vh;overflow:auto}
.sa-note{background:rgba(59,130,246,.1);border:1px solid rgba(59,130,246,.3);color:var(--text-2);border-radius:var(--radius-sm);padding:10px 14px;font-size:12.5px;line-height:1.8;margin-bottom:12px}
@media (max-width:640px){.sa-dist,.sa-podium{grid-template-columns:1fr}.sa-band{grid-template-columns:repeat(2,1fr)}.sa-br .lb{flex:0 0 44%}}
`;
function ensureCss(){ if(document.getElementById('saCss')) return; const s = document.createElement('style'); s.id = 'saCss'; s.textContent = CSS; document.head.appendChild(s); }
const fmt = n => Number(n || 0).toLocaleString('en-US');
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const pad = n => String(n).padStart(2, '0');
const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const digits = s => String(s ?? '').replace(/\D/g, '');
const state = { tab: 'overview', q: '', stage: '', band: '', sort: 'name' };
let fx = bag();

function pointsOf(sid){
  const g = repo.query('manualPoints', p => p.studentId === sid).reduce((s, p) => s + Number(p.points || 0), 0);
  const sp = repo.query('storeOrders', o => o.studentId === sid && ['approved', 'delivered'].includes(o.status)).reduce((s, o) => s + Number(o.points || 0), 0);
  return g - sp;
}
function build(){
  const user = auth.getCurrentUser();
  const students = studentsInScope(user);
  const groups = groupsInScope(user);
  const gById = new Map(groups.map(g => [g.id, g]));
  const enrolled = new Map();
  groups.forEach(g => (g.studentIds || []).forEach(id => { if(!enrolled.has(id)) enrolled.set(id, []); enrolled.get(id).push(g); }));
  const rows = students.map(s => {
    const gs = enrolled.get(s.id) || [];
    const att = attendance.studentAllStats(s.id);
    const month = attendance.studentMonthStats(s.id);
    let due = 0, paid = 0, fee = 0;
    for(const g of gs){
      const ms = payments.dueMonths(s.id, g);
      fee += ms.reduce((x, m) => x + m.fee, 0);
      paid += ms.reduce((x, m) => x + m.paid, 0);
      due += ms.reduce((x, m) => x + m.rem, 0);
    }
    const attempts = repo.query('examAttempts', a => a.studentId === s.id && a.status === 'released' && a.refType !== 'practice');
    const avg = attempts.length ? Math.round(attempts.reduce((x, a) => x + (a.pct || 0), 0) / attempts.length) : 0;
    const lastSeen = repo.query('checkIns', c => c.studentId === s.id).reduce((m, c) => Math.max(m, c.at || 0), 0);
    const issues = health.issuesOf(s, { codeMap: health.buildCodeMap(students) });
    return {
      s, gs, att: att.pct, month: month.pct, sessions: att.sessions,
      due: round2(due), paid: round2(paid), fee: round2(fee),
      pts: pointsOf(s.id), exams: attempts.length, avg,
      lastSeen, daysIdle: lastSeen ? Math.floor((Date.now() - lastSeen) / 86400000) : null,
      issues, level: health.worstLevel(issues), completion: profile.completion(s),
      payState: due <= 0 && fee > 0 ? 'clear' : paid > 0 ? 'partial' : fee > 0 ? 'unpaid' : 'none'
    };
  });
  const byStage = STAGES.map(st => ({ label: st, n: rows.filter(r => (r.s.stage || '') === st).length }));
  const gradeMap = new Map();
  rows.forEach(r => { const k = r.s.grade || 'غير محدد'; gradeMap.set(k, (gradeMap.get(k) || 0) + 1); });
  const byGrade = [...gradeMap.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  const centerMap = new Map();
  rows.forEach(r => { const set = new Set(r.gs.map(g => g.center).filter(Boolean)); if(!set.size) centerMap.set('بدون سنتر', (centerMap.get('بدون سنتر') || 0) + 1); else set.forEach(c => centerMap.set(c, (centerMap.get(c) || 0) + 1)); });
  const byCenter = [...centerMap.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  const teacherMap = new Map();
  rows.forEach(r => { const set = new Set(r.gs.map(g => g.teacherId).filter(Boolean)); set.forEach(t => teacherMap.set(t, (teacherMap.get(t) || 0) + 1)); });
  const byTeacher = [...teacherMap.entries()].map(([id, n]) => ({ label: repo.get('users', id)?.name || id, n })).sort((a, b) => b.n - a.n);
  const attBands = [
    { label: 'ممتاز 90%+', n: rows.filter(r => r.att >= 90).length, cls: 'ok' },
    { label: 'جيد 75–89%', n: rows.filter(r => r.att >= 75 && r.att < 90).length, cls: 'info' },
    { label: 'متوسط 50–74%', n: rows.filter(r => r.att >= 50 && r.att < 75).length, cls: 'warn' },
    { label: 'ضعيف <50%', n: rows.filter(r => r.sessions > 0 && r.att < 50).length, cls: 'bad' },
    { label: 'مفيش سجل', n: rows.filter(r => !r.sessions).length, cls: '' }
  ];
  const payBands = [
    { label: 'خالص ✅', n: rows.filter(r => r.payState === 'clear').length, cls: 'ok' },
    { label: 'دفع جزء ⚠️', n: rows.filter(r => r.payState === 'partial').length, cls: 'warn' },
    { label: 'مدفعش ⛔', n: rows.filter(r => r.payState === 'unpaid').length, cls: 'bad' },
    { label: 'بدون مجموعة', n: rows.filter(r => r.payState === 'none').length, cls: '' }
  ];
  const srcMap = new Map();
  rows.forEach(r => { const k = r.s.source === 'link' ? 'رابط تسجيل' : r.s.source === 'bulk' ? 'كشف مجمّع' : r.s.source === 'legacy-import' ? 'من المنصة القديمة' : 'إضافة يدوية'; srcMap.set(k, (srcMap.get(k) || 0) + 1); });
  const bySource = [...srcMap.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  const growth = [];
  for(let i = 11; i >= 0; i--){
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
    const key = d.getFullYear() + '-' + pad(d.getMonth() + 1);
    growth.push({ label: d.toLocaleDateString('ar-EG', { month: 'short' }), key, n: rows.filter(r => isoOf(new Date(r.s.createdAt || 0)).startsWith(key)).length });
  }
  const sibMap = new Map();
  rows.forEach(r => { const p = digits(r.s.parentPhone).slice(-10); if(p.length >= 10){ if(!sibMap.has(p)) sibMap.set(p, []); sibMap.get(p).push(r); } });
  const families = [...sibMap.entries()].filter(([, arr]) => arr.length > 1).map(([p, arr]) => ({ phone: p, members: arr })).sort((a, b) => b.members.length - a.members.length);
  const dormant = rows.filter(r => r.daysIdle === null || r.daysIdle >= 21).sort((a, b) => (b.daysIdle ?? 999) - (a.daysIdle ?? 999));
  const totals = {
    students: rows.length,
    active: rows.filter(r => r.s.active !== false).length,
    suspended: rows.filter(r => r.s.active === false).length,
    inGroups: rows.filter(r => r.gs.length).length,
    noGroup: rows.filter(r => !r.gs.length).length,
    avgAtt: rows.filter(r => r.sessions).length ? Math.round(rows.filter(r => r.sessions).reduce((s, r) => s + r.att, 0) / rows.filter(r => r.sessions).length) : 0,
    avgGrade: rows.filter(r => r.exams).length ? Math.round(rows.filter(r => r.exams).reduce((s, r) => s + r.avg, 0) / rows.filter(r => r.exams).length) : 0,
    points: rows.reduce((s, r) => s + r.pts, 0),
    due: round2(rows.reduce((s, r) => s + r.due, 0)),
    paid: round2(rows.reduce((s, r) => s + r.paid, 0)),
    critical: rows.filter(r => r.level === 'critical').length,
    avgCompletion: rows.length ? Math.round(rows.reduce((s, r) => s + r.completion, 0) / rows.length) : 0,
    families: families.length,
    dormant: dormant.length
  };
  return { rows, byStage, byGrade, byCenter, byTeacher, attBands, payBands, bySource, growth, families, dormant, totals };
}
function barsHtml(list, max){
  const m = max || Math.max(1, ...list.map(x => x.n));
  return `<div class="sa-bars">${list.map(x => `<div class="sa-br"><span class="lb" title="${esc(x.label)}">${esc(x.label)}</span><span class="bar"><i style="width:${Math.round(x.n * 100 / m)}%"></i></span><span class="n">${fmt(x.n)}</span></div>`).join('') || '<div class="empty">مفيش بيانات</div>'}</div>`;
}
function csv(name, rows){
  const body = '\uFEFF' + rows.map(r => r.map(c => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200); toast.success('اتنزّل ⬇️');
}
export async function mountStudentsAnalytics(el, opts = {}){
  ensureCss(); fx.dispose(); fx = bag();
  const D = build();
  const T = D.totals;
  const tabs = [['overview', '📊 نظرة عامة'], ['dist', '🗺️ التوزيعات'], ['top', '🏆 الترتيب'], ['risk', '⚠️ متابعة'], ['registry', '📋 السجل الكامل']];
  el.innerHTML = `
    <div class="pg-head"><div><h2>📊 إحصائيات الطلاب</h2><p class="pg-sub">كل طلاب المنصة — توزيعات · ترتيب · شرائح حضور ودفع · نمو · سجل قابل للتصدير</p></div>
      <div class="hub-row-actions"><button class="btn btn-ghost btn-sm" data-csv-all>⬇️ CSV كامل</button><button class="btn btn-ghost btn-sm" data-print>🖨️ طباعة</button></div></div>
    <div class="kpi-grid">
      <div class="kpi" data-reveal><span class="ico">🧑‍🎓</span><div class="v num" data-count="${T.students}">0</div><div class="l">إجمالي الطلاب</div></div>
      <div class="kpi is-ok" data-reveal><span class="ico">✅</span><div class="v num" data-count="${T.active}">0</div><div class="l">نشط</div></div>
      <div class="kpi ${T.suspended ? 'is-warn' : ''}" data-reveal><span class="ico">⏸️</span><div class="v num" data-count="${T.suspended}">0</div><div class="l">موقوف</div></div>
      <div class="kpi ${T.noGroup ? 'is-warn' : 'is-ok'}" data-reveal><span class="ico">🔗</span><div class="v num" data-count="${T.noGroup}">0</div><div class="l">من غير مجموعة</div></div>
      <div class="kpi ${T.avgAtt >= 80 ? 'is-ok' : 'is-warn'}" data-reveal><span class="ico">📸</span><div class="v num">${T.avgAtt}%</div><div class="l">متوسط الحضور</div></div>
      <div class="kpi" data-reveal><span class="ico">📝</span><div class="v num">${T.avgGrade}%</div><div class="l">متوسط الدرجات</div></div>
      <div class="kpi" data-reveal><span class="ico">✨</span><div class="v num" data-count="${T.points}">0</div><div class="l">إجمالي النقاط</div></div>
      <div class="kpi ${T.due ? 'is-warn' : 'is-ok'}" data-reveal><span class="ico">💰</span><div class="v num" data-count="${T.due}">0</div><div class="l">متأخرات (ج)</div></div>
      <div class="kpi" data-reveal><span class="ico">👨‍👩‍👧</span><div class="v num" data-count="${T.families}">0</div><div class="l">أس فيها إخوة</div></div>
      <div class="kpi ${T.critical ? 'is-warn' : 'is-ok'}" data-reveal><span class="ico">⛔</span><div class="v num" data-count="${T.critical}">0</div><div class="l">بيانات حرجة</div></div>
    </div>
    <div class="bd-bar sa-tabs"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('')}</div></div>
    <div id="saBody" class="sa-print"></div>`;
  const rerender = () => mountStudentsAnalytics(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  el.querySelector('[data-print]').onclick = () => window.print();
  el.querySelector('[data-csv-all]').onclick = () => csv('students-analytics.csv', [
    ['الاسم', 'الكود', 'الصف', 'المرحلة', 'مجموعات', 'حضور%', 'حصص', 'امتحانات', 'متوسط%', 'نقاط', 'مسدد', 'متبقي', 'بروفايل%', 'حالة الدفع', 'آخر نشاط', 'مشاكل'],
    ...D.rows.map(r => [r.s.name, r.s.code || '', r.s.grade || '', r.s.stage || '', r.gs.length, r.att, r.sessions, r.exams, r.avg, r.pts, r.paid, r.due, r.completion, r.payState, r.daysIdle === null ? '' : r.daysIdle + ' يوم', r.issues.map(i => i.label).join(' | ')])
  ]);
  const body = el.querySelector('#saBody');
  if(state.tab === 'overview') renderOverview(body, D);
  else if(state.tab === 'dist') renderDist(body, D);
  else if(state.tab === 'top') renderTop(body, D, rerender);
  else if(state.tab === 'risk') renderRisk(body, D, rerender);
  else renderRegistry(body, D, rerender);
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
function renderOverview(body, D){
  const maxG = Math.max(1, ...D.growth.map(g => g.n));
  body.innerHTML = `
    <div class="sa-dist">
      <div class="card" data-reveal><div class="card-title">📸 شرائح الحضور</div>
        <div class="sa-band">${D.attBands.map(b => `<div class="sa-bb ${b.cls}"><b class="num">${fmt(b.n)}</b><span>${b.label}</span></div>`).join('')}</div></div>
      <div class="card" data-reveal><div class="card-title">💰 شرائح الدفع</div>
        <div class="sa-band">${D.payBands.map(b => `<div class="sa-bb ${b.cls}"><b class="num">${fmt(b.n)}</b><span>${b.label}</span></div>`).join('')}</div>
        <div class="hub-line" style="margin-top:10px"><span>إجمالي المسدد</span><b class="num ah-net">${fmt(D.totals.paid)} ج</b></div>
        <div class="hub-line"><span>إجمالي المتبقي</span><b class="num ld-rem">${fmt(D.totals.due)} ج</b></div></div>
      <div class="card" data-reveal><div class="card-title">🎓 المراحل</div>${barsHtml(D.byStage)}</div>
      <div class="card" data-reveal><div class="card-title">📚 الصفوف</div>${barsHtml(D.byGrade.slice(0, 12))}</div>
      <div class="card" data-reveal><div class="card-title">📈 التسجيلات — آخر 12 شهر</div>
        <div class="sa-growth">${D.growth.map(g => `<div class="sa-gb" data-tip="${esc(g.key)}: ${g.n} طالب"><i style="height:${Math.max(3, g.n * 100 / maxG)}%"></i><b class="num">${g.n}</b><span>${esc(g.label)}</span></div>`).join('')}</div></div>
      <div class="card" data-reveal><div class="card-title">🔗 مصدر التسجيل</div>${barsHtml(D.bySource)}
        <div class="hub-line" style="margin-top:10px"><span>متوسط اكتمال البروفايل</span><b class="num">${D.totals.avgCompletion}%</b></div></div>
    </div>`;
}
function renderDist(body, D){
  body.innerHTML = `<div class="sa-dist">
    <div class="card" data-reveal><div class="card-title">🏢 السناتر</div>${barsHtml(D.byCenter)}</div>
    <div class="card" data-reveal><div class="card-title">🧑‍🏫 الأساتذة</div>${barsHtml(D.byTeacher)}</div>
    <div class="card" data-reveal><div class="card-title">📚 كل الصفوف</div>${barsHtml(D.byGrade)}</div>
    <div class="card" data-reveal><div class="card-title">🎓 المراحل</div>${barsHtml(D.byStage)}</div>
  </div>`;
}
function lbHtml(list, valFn, unit = ''){
  return list.map((r, i) => `<div class="sa-lb"><span class="rk">${['🥇', '🥈', '🥉'][i] || i + 1}</span>${avatarHTML(r.s, { size: 32 })}
    <div class="nm"><b>${esc(r.s.name)}</b><div class="hub-muted">${esc(r.s.grade || '—')} · <span class="num">${esc(r.s.code || '')}</span></div></div>
    <span class="vl">${valFn(r)}${unit}</span>
    <button class="btn btn-ghost btn-sm" data-profile="${esc(r.s.id)}">📂</button></div>`).join('') || '<div class="empty">مفيش بيانات</div>';
}
function renderTop(body, D, rerender){
  const withAtt = D.rows.filter(r => r.sessions > 0);
  const withExams = D.rows.filter(r => r.exams > 0);
  body.innerHTML = `<div class="sa-podium">
    <div class="card" data-reveal><div class="card-title">✨ الأعلى نقاط</div>${lbHtml([...D.rows].sort((a, b) => b.pts - a.pts).slice(0, 10), r => fmt(r.pts))}</div>
    <div class="card" data-reveal><div class="card-title">📸 الأعلى حضور</div>${lbHtml([...withAtt].sort((a, b) => b.att - a.att || b.sessions - a.sessions).slice(0, 10), r => r.att, '%')}</div>
    <div class="card" data-reveal"><div class="card-title">📝 الأعلى درجات</div>${lbHtml([...withExams].sort((a, b) => b.avg - a.avg || b.exams - a.exams).slice(0, 10), r => r.avg, '%')}</div>
    <div class="card" data-reveal><div class="card-title">💰 الأعلى متأخرات</div>${lbHtml([...D.rows].filter(r => r.due > 0).sort((a, b) => b.due - a.due).slice(0, 10), r => fmt(r.due), ' ج')}</div>
    <div class="card" data-reveal><div class="card-title">🗂️ الأكثر مجموعات</div>${lbHtml([...D.rows].sort((a, b) => b.gs.length - a.gs.length).slice(0, 10), r => r.gs.length)}</div>
    <div class="card" data-reveal><div class="card-title">🎯 الأكثر امتحانات</div>${lbHtml([...withExams].sort((a, b) => b.exams - a.exams).slice(0, 10), r => r.exams)}</div>
  </div>`;
  body.querySelectorAll('[data-profile]').forEach(b => b.onclick = async () => { try { const m = await import('../users/student-detail.js'); m.openStudentProfilePage(b.dataset.profile); } catch { toast.error('مش متاح'); } });
}
function renderRisk(body, D, rerender){
  const critical = D.rows.filter(r => r.level === 'critical');
  body.innerHTML = `
    <div class="sa-note">الطلاب اللي محتاجين متابعة: بيانات حرجة · خاملين (مفيش حضور من 21 يوم) · متأخرات · حضور ضعيف. كل زر يفتح الملف أو أداة الإصلاح.</div>
    <div class="sa-dist">
      <div class="card" data-reveal><div class="card-title">⛔ بيانات حرجة <span class="chip bad num">${critical.length}</span><a class="btn btn-primary btn-sm" href="#enroll" style="margin-inline-start:auto">أداة الربط ↗</a></div>
        ${lbHtml(critical.slice(0, 15), r => r.issues.length + ' مشكلة')}</div>
      <div class="card" data-reveal><div class="card-title">😴 خاملين <span class="chip warn num">${D.dormant.length}</span></div>
        ${lbHtml(D.dormant.slice(0, 15), r => r.daysIdle === null ? 'مفيش حضور' : r.daysIdle + ' يوم')}</div>
      <div class="card" data-reveal><div class="card-title">📉 حضور ضعيف <span class="chip bad num">${D.rows.filter(r => r.sessions > 0 && r.att < 50).length}</span></div>
        ${lbHtml(D.rows.filter(r => r.sessions > 0 && r.att < 50).sort((a, b) => a.att - b.att).slice(0, 15), r => r.att, '%')}</div>
      <div class="card" data-reveal><div class="card-title">👨‍👩‍👧 أسر فيها إخوة <span class="chip num">${D.families.length}</span></div>
        ${D.families.slice(0, 12).map(f => `<div class="sa-lb"><div class="nm"><b class="num">${esc(f.phone)}</b><div class="hub-muted">${f.members.map(m => esc(m.s.name)).join(' · ')}</div></div><span class="vl">${f.members.length}</span></div>`).join('') || '<div class="empty">مفيش</div>'}</div>
    </div>`;
  body.querySelectorAll('[data-profile]').forEach(b => b.onclick = async () => { try { const m = await import('../users/student-detail.js'); m.openStudentProfilePage(b.dataset.profile); } catch { toast.error('مش متاح'); } });
}
function renderRegistry(body, D, rerender){
  let rows = D.rows;
  if(state.stage) rows = rows.filter(r => (r.s.stage || '') === state.stage);
  if(state.band) rows = rows.filter(r => r.payState === state.band);
  if(state.q){ const k = state.q.toLowerCase(); rows = rows.filter(r => [r.s.name, r.s.code, r.s.phone, r.s.parentPhone, r.s.grade].some(v => String(v || '').toLowerCase().includes(k))); }
  rows = [...rows].sort((a, b) => state.sort === 'pts' ? b.pts - a.pts : state.sort === 'due' ? b.due - a.due : state.sort === 'att' ? a.att - b.att : state.sort === 'avg' ? b.avg - a.avg : String(a.s.name).localeCompare(String(b.s.name), 'ar'));
  body.innerHTML = `
    <div class="sa-tools">
      <input class="input" id="saQ" placeholder="🔎 اسم / كود / موبايل / صف…" value="${esc(state.q)}">
      <select class="input" id="saStage"><option value="">كل المراحل</option>${STAGES.map(s => `<option ${state.stage === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <select class="input" id="saBand"><option value="">كل حالات الدفع</option><option value="clear" ${state.band === 'clear' ? 'selected' : ''}>خالص</option><option value="partial" ${state.band === 'partial' ? 'selected' : ''}>جزئي</option><option value="unpaid" ${state.band === 'unpaid' ? 'selected' : ''}>مدفعش</option><option value="none" ${state.band === 'none' ? 'selected' : ''}>بدون مجموعة</option></select>
      <select class="input" id="saSort"><option value="name">الاسم</option><option value="pts" ${state.sort === 'pts' ? 'selected' : ''}>النقاط</option><option value="due" ${state.sort === 'due' ? 'selected' : ''}>المتأخرات</option><option value="att" ${state.sort === 'att' ? 'selected' : ''}>الأقل حضور</option><option value="avg" ${state.sort === 'avg' ? 'selected' : ''}>الأعلى درجات</option></select>
      <span class="chip num">${rows.length}</span>
    </div>
    <div class="table-wrap sa-reg"><table><thead><tr><th>الطالب</th><th>الصف</th><th>مجموعات</th><th>حضور</th><th>درجات</th><th>نقاط</th><th>مسدد</th><th>متبقي</th><th>بروفايل</th><th>حالة</th><th></th></tr></thead>
      <tbody>${rows.slice(0, 300).map(r => `<tr class="${r.level === 'critical' ? 'sh-row-bad' : ''}">
        <td data-th="الطالب"><div class="ld-person">${avatarHTML(r.s, { size: 32 })}<div><b>${esc(r.s.name)}</b><div class="hub-muted num">${esc(r.s.code || 'مفيش كود')}${r.s.active === false ? ' · موقوف' : ''}</div></div></div></td>
        <td data-th="الصف">${esc(r.s.grade || '—')}</td>
        <td data-th="مجموعات"><span class="chip ${r.gs.length ? 'info' : 'bad'} num">${r.gs.length}</span></td>
        <td data-th="حضور"><div class="at-pct"><div class="progress"><i style="width:${r.att}%"></i></div><b class="num">${r.att}%</b></div></td>
        <td data-th="درجات"><b class="num">${r.exams ? r.avg + '%' : '—'}</b></td>
        <td data-th="نقاط"><b class="num">${fmt(r.pts)}</b></td>
        <td data-th="مسدد" class="num">${fmt(r.paid)}</td>
        <td data-th="متبقي"><b class="num ${r.due ? 'ld-rem' : 'ah-net'}">${fmt(r.due)}</b></td>
        <td data-th="بروفايل"><b class="num">${r.completion}%</b></td>
        <td data-th="حالة"><span class="chip ${r.payState === 'clear' ? 'ok' : r.payState === 'partial' ? 'warn' : r.payState === 'unpaid' ? 'bad' : ''}">${r.payState === 'clear' ? 'خالص' : r.payState === 'partial' ? 'جزئي' : r.payState === 'unpaid' ? 'مدفعش' : 'بدون مجموعة'}</span></td>
        <td data-th=""><button class="btn btn-ghost btn-sm" data-profile="${esc(r.s.id)}">📂</button></td></tr>`).join('') || '<tr><td colspan="11">مفيش نتائج</td></tr>'}</tbody></table></div>
    ${rows.length > 300 ? `<div class="hub-muted" style="margin-top:8px">معروض أول 300 من ${rows.length} — استخدم البحث أو التصدير للكل.</div>` : ''}`;
  let t = 0;
  body.querySelector('#saQ').oninput = e => { clearTimeout(t); const v = e.target.value; t = setTimeout(() => { state.q = v; rerender(); }, 260); };
  body.querySelector('#saStage').onchange = e => { state.stage = e.target.value; rerender(); };
  body.querySelector('#saBand').onchange = e => { state.band = e.target.value; rerender(); };
  body.querySelector('#saSort').onchange = e => { state.sort = e.target.value; rerender(); };
  body.querySelectorAll('[data-profile]').forEach(b => b.onclick = async () => { try { const m = await import('../users/student-detail.js'); m.openStudentProfilePage(b.dataset.profile); } catch { toast.error('مش متاح'); } });
}