// Group cards — student mode (actions) vs parent mode (stats only).
// EXPORTS every name any portal file may import, so no version mismatch can break a dashboard.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import * as cycles from '../../domain/cycles.js';
import * as payments from '../../domain/payments.js';
import * as attendance from '../../domain/attendance.js';
import * as disputes from '../../domain/disputes.js';
import { dayAr, fmt12, schedulesOf } from '../../domain/schedule.js';

const fmt = n => Number(n || 0).toLocaleString('en-US');
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const JS_DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const CSS = `
.gc-card{display:flex;flex-direction:column;gap:11px;position:relative;overflow:hidden}
.gc-card::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--stu-card-a,#7b7bf3),var(--stu-card-b,#9494f7))}
.gc-head{display:flex;align-items:flex-start;gap:9px;flex-wrap:wrap}
.gc-head b{flex:1;min-width:120px;font-size:14.5px;font-weight:900;line-height:1.45}
.gc-meta,.gc-sched{display:flex;gap:5px;flex-wrap:wrap}
.gc-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:99px;background:rgba(123,123,243,.12);border:1px solid rgba(123,123,243,.28);color:var(--accent);font-size:10.5px;font-weight:800}
.gc-chip.ok{background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.35);color:var(--success)}
.gc-chip.warn{background:rgba(245,158,11,.14);border-color:rgba(245,158,11,.4);color:var(--warning)}
.gc-chip.bad{background:rgba(239,68,68,.14);border-color:rgba(239,68,68,.4);color:var(--danger)}
.gc-sched span{font-size:10.5px;background:var(--surface-solid);border:1px solid var(--border);border-radius:99px;padding:3px 9px;font-weight:700;color:var(--text-2)}
.gc-due{background:var(--surface-solid);border:1px solid var(--border);border-radius:var(--radius-sm);padding:11px 13px}
.gc-due.warn{border-color:rgba(245,158,11,.45);background:rgba(245,158,11,.07)}
.gc-due.bad{border-color:rgba(239,68,68,.45);background:rgba(239,68,68,.07)}
.gc-due.ok{border-color:rgba(34,197,94,.4);background:rgba(34,197,94,.06)}
.gc-duerow{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap}
.gc-duerow span{font-size:11.5px;color:var(--muted);font-weight:700}
.gc-duerow b{font-family:var(--font-en);font-size:20px;font-weight:800}
.gc-warnnote{margin-top:7px;padding-top:7px;border-top:1px dashed var(--border);font-size:11px;line-height:1.75;color:var(--text-2)}
.gc-warnnote b{color:var(--warning)}
.gc-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:7px}
.gc-stat{background:var(--surface-solid);border:1px solid var(--border);border-radius:var(--radius-xs);padding:9px 6px;text-align:center}
.gc-stat span{display:block;font-size:9.5px;color:var(--muted);font-weight:700;line-height:1.35}
.gc-stat b{display:block;font-family:var(--font-en);font-size:17px;font-weight:800;margin-top:2px}
.gc-stat.ok b{color:var(--success)}.gc-stat.warn b{color:var(--warning)}.gc-stat.bad b{color:var(--danger)}
.gc-acts{display:flex;gap:6px;flex-wrap:wrap}
.gc-acts .btn{flex:1 1 auto;min-width:104px;font-size:11.5px}
.gc-fault{display:inline-flex;align-items:center;gap:5px;background:transparent;border:1px dashed rgba(245,158,11,.5);color:var(--warning);border-radius:99px;padding:3px 11px;font-family:inherit;font-size:10.5px;font-weight:800;cursor:pointer;transition:.15s}
.gc-fault:hover{background:rgba(245,158,11,.12);transform:translateY(-1px)}
.gc-maphead{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:4px}
.gc-maphead span{font-size:8.5px;text-align:center;color:var(--muted);font-weight:800}
.gc-map{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}
.gc-day{aspect-ratio:1;border-radius:7px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border:1px solid var(--border);background:var(--surface-solid);font-size:9px;font-weight:800;color:var(--muted);min-width:0}
.gc-day.blank{border:none;background:transparent}
.gc-day.has{border-color:rgba(148,163,184,.4);color:var(--text-2)}
.gc-day.present{background:linear-gradient(135deg,#22c55e,#16a34a);border-color:transparent;color:#fff}
.gc-day.absent{background:linear-gradient(135deg,#ef4444,#dc2626);border-color:transparent;color:#fff}
.gc-day.pending{background:rgba(245,158,11,.18);border-color:rgba(245,158,11,.45);color:var(--warning)}
.gc-day.cancelled{background:repeating-linear-gradient(45deg,rgba(148,163,184,.14),rgba(148,163,184,.14) 3px,transparent 3px,transparent 6px);opacity:.7}
.gc-day.today{box-shadow:0 0 0 2px var(--accent)}
.gc-day i{font-style:normal;font-family:var(--font-en);font-size:10px;line-height:1}
.gc-day em{font-style:normal;font-size:7px;line-height:1;opacity:.92}
.gc-legend{display:flex;gap:8px;flex-wrap:wrap;margin-top:7px;font-size:9.5px;color:var(--muted);font-weight:700}
.gc-legend span{display:inline-flex;align-items:center;gap:4px}
.gc-legend i{width:9px;height:9px;border-radius:3px;display:inline-block;flex:none}
.gc-team{font-size:10.5px;color:var(--muted);display:flex;align-items:center;gap:5px;flex-wrap:wrap;line-height:1.6}
.gc-team b{color:var(--accent)}
.gc-sq{display:flex;gap:4px;flex-wrap:wrap}
.gc-sq i{width:30px;height:30px;border-radius:7px;display:grid;place-items:center;font-style:normal;border:1px solid var(--border);background:var(--surface-solid);font-family:var(--font-en);font-size:10px;font-weight:800;color:var(--muted)}
.gc-sq i.present{background:linear-gradient(135deg,#22c55e,#16a34a);border-color:transparent;color:#fff}
.gc-sq i.absent{background:linear-gradient(135deg,#ef4444,#dc2626);border-color:transparent;color:#fff}
.gc-sq i.done{background:rgba(99,102,241,.2);border-color:rgba(99,102,241,.4);color:var(--accent)}
.gc-sq i.cancelled{background:repeating-linear-gradient(45deg,rgba(239,68,68,.2),rgba(239,68,68,.2) 3px,transparent 3px,transparent 6px);border-color:rgba(239,68,68,.4)}
.gc-sq i.postponed{background:rgba(245,158,11,.2);border-color:rgba(245,158,11,.45);color:var(--warning)}
@media (max-width:640px){.gc-stats{grid-template-columns:repeat(2,1fr)}.gc-acts .btn{flex:1 1 calc(50% - 3px);min-width:0}.gc-day{font-size:8px}.gc-day em{font-size:6.5px}.gc-sq i{width:26px;height:26px;font-size:9px}}
`;
function ensureCss(){ if(document.getElementById('gcCss')) return; const s = document.createElement('style'); s.id = 'gcCss'; s.textContent = CSS; document.head.appendChild(s); }

export function teamName(g){
  const t = repo.get('users', g?.teacherId);
  return t?.name ? 'تيم ' + t.name : 'تيم الأستاذ';
}
export function groupsOfStudent(sid){ return repo.query('groups', g => (g.studentIds || []).includes(sid)); }

/** Which session number the fee becomes due + its real (or projected) date. */
export function warnInfo(g){
  if(!g) return { key: 'cycle-01', required: 8, warnAt: 4, warnSession: 5, held: 0, date: null, reached: false, remaining: 5 };
  const key = cycles.openRangeOf(g).key;
  const v = cycles.groupSessions(g.id, key);
  const required = num(v.required, num(g.sessionsPerMonth, 8));
  const warnAt = num(g.warnAt, 4);
  const warnSession = Math.max(1, required - warnAt + 1);
  const held = num(v.done);
  const doc = repo.get('cycles', g.id);
  const events = [...((doc?.months?.[key]?.events) || [])].filter(e => e.d && e.t !== 'cancelled' && e.t !== 'postponed').sort((a, b) => String(a.d).localeCompare(String(b.d)));
  let date = events[warnSession - 1]?.d || null;
  if(!date){
    const slots = schedulesOf(g);
    if(slots.length){
      const start = events.length ? new Date(events[events.length - 1].d + 'T12:00:00') : new Date();
      let count = held, guard = 0;
      for(let d = new Date(start); guard < 220; d.setDate(d.getDate() + 1), guard++){
        const ds = iso(d);
        if(events.some(e => e.d === ds)) continue;
        if((repo.get('cancelledSessions', 'cs_' + ds)?.groups || []).includes(g.id)) continue;
        if(!slots.some(s => s.day === JS_DAYS[d.getDay()])) continue;
        count++;
        if(count >= warnSession){ date = ds; break; }
      }
    }
  }
  return { key, required, warnAt, warnSession, held, date, reached: held >= warnSession, remaining: Math.max(0, warnSession - held) };
}
export function attendanceSummary(g, sid){
  const atts = repo.query('attendance', a => a.groupId === g.id && a.status === 'approved');
  let present = 0, absent = 0, last = null, lastRec = null;
  for(const a of atts){
    const r = (a.records || []).find(x => x.studentId === sid);
    if(!r) continue;
    if(r.status === 'absent') absent++; else present++;
    if(!last || String(a.date) > String(last.date)){ last = a; lastRec = r; }
  }
  const total = present + absent;
  return { present, absent, total, pct: total ? Math.round(present * 100 / total) : 0, last, lastRec, lastDate: last?.date || null };
}
export function duesSummary(g, sid){
  const student = repo.get('users', sid);
  const key = cycles.openRangeOf(g).key;
  const rows = payments.dueMonths(sid, g);
  const cur = rows.find(r => r.month === key) || { fee: payments.effFee(student, g), paid: 0, rem: payments.effFee(student, g) };
  const arrears = rows.filter(r => r.month !== key && num(r.rem) > 0).reduce((s, r) => s + num(r.rem), 0);
  return { key, cur, arrears: Math.round(arrears), total: Math.round(num(cur.rem) + arrears), rows };
}
export function groupStatsFor(g, sid){
  const v = cycles.groupSessions(g.id, cycles.openRangeOf(g).key);
  return { ...attendanceSummary(g, sid), ...duesSummary(g, sid), warn: warnInfo(g), held: num(v.done), required: num(v.required, 8) };
}
/** Monthly attendance map — every session day numbered and colour-coded. */
export function monthMapHTML(g, sid, ym){
  ensureCss();
  const month = ym || iso(new Date()).slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const firstDow = (new Date(y, m - 1, 1).getDay() + 1) % 7;
  const slots = schedulesOf(g);
  const today = iso(new Date());
  const atts = new Map(repo.query('attendance', a => a.groupId === g.id && String(a.date || '').startsWith(month)).map(a => [a.date, a]));
  const ins = new Set(repo.query('checkIns', c => c.studentId === sid && c.groupId === g.id && String(c.date || '').startsWith(month)).map(c => c.date));
  const cells = [];
  for(let i = 0; i < firstDow; i++) cells.push('<div class="gc-day blank"></div>');
  for(let d = 1; d <= days; d++){
    const ds = month + '-' + pad(d);
    const dow = JS_DAYS[new Date(y, m - 1, d).getDay()];
    const cancelled = (repo.get('cancelledSessions', 'cs_' + ds)?.groups || []).includes(g.id);
    const extra = (repo.get('dayOverrides', ds)?.extra || []).some(e => e.gid === g.id);
    const has = slots.some(s => s.day === dow) || extra;
    if(!has){ cells.push(`<div class="gc-day"><i>${d}</i></div>`); continue; }
    if(cancelled){ cells.push(`<div class="gc-day cancelled" title="${ds} · ملغية"><i>${d}</i><em>ملغية</em></div>`); continue; }
    const a = atts.get(ds);
    const rec = (a?.records || []).find(r => r.studentId === sid);
    let cls = 'has', label = 'جاية';
    if(a && a.status === 'approved' && rec){ cls = rec.status === 'absent' ? 'absent' : 'present'; label = rec.status === 'absent' ? 'غايب' : 'حاضر'; }
    else if(ins.has(ds)){ cls = 'pending'; label = 'مستني'; }
    else if(ds < today){ cls = 'pending'; label = '—'; }
    cells.push(`<div class="gc-day ${cls} ${ds === today ? 'today' : ''}" title="${ds} · ${label}"><i>${d}</i><em>${label}</em></div>`);
  }
  return `<div class="gc-maphead">${['سبت','حد','اثنين','ثلاثاء','أربعاء','خميس','جمعة'].map(d => `<span>${d}</span>`).join('')}</div>
    <div class="gc-map">${cells.join('')}</div>
    <div class="gc-legend">
      <span><i style="background:#22c55e"></i>حاضر</span><span><i style="background:#ef4444"></i>غايب</span>
      <span><i style="background:rgba(245,158,11,.5)"></i>مستني/غير مرصود</span>
      <span><i style="background:repeating-linear-gradient(45deg,#94a3b8,#94a3b8 2px,transparent 2px,transparent 4px)"></i>ملغية</span>
    </div>`;
}
export function mountMonthMap(el, g, sid, ym){ if(el) el.innerHTML = monthMapHTML(g, sid, ym); }
export function squaresHTML(g, sid){
  ensureCss();
  const key = cycles.openRangeOf(g).key;
  const v = cycles.squaresView(g.id, key);
  const atts = new Map(repo.query('attendance', a => a.groupId === g.id && a.status === 'approved').map(a => [a.date, a]));
  return `<div class="gc-sq">${v.cells.map(c => {
    const rec = (atts.get(c.date)?.records || []).find(r => r.studentId === sid);
    const cls = c.state === 'cancelled' ? 'cancelled' : c.state === 'postponed' ? 'postponed' : c.state === 'empty' ? '' : rec ? (rec.status === 'absent' ? 'absent' : 'present') : 'done';
    const label = c.date ? c.date.slice(8) : String(c.i + 1);
    const title = (c.date || 'لسه') + ' · ' + (cls === 'present' ? 'حاضر' : cls === 'absent' ? 'غايب' : cls === 'cancelled' ? 'ملغية' : cls === 'postponed' ? 'مؤجلة' : cls === 'done' ? 'اتأخذت' : 'جاية');
    return `<i class="${cls}" title="${esc(title)}">${label}</i>`;
  }).join('')}</div>`;
}
export function cycleSquaresHTML(g, sid){ return squaresHTML(g, sid); }
export function groupCardHTML(g, sid, opts = {}){
  ensureCss();
  if(!g) return '';
  const mode = opts.mode || (opts.readOnly ? 'parent' : 'student');
  const S = groupStatsFor(g, sid);
  const { key, cur, arrears, total } = S;
  const w = S.warn;
  const dueClass = total <= 0 ? 'ok' : w.reached ? 'bad' : 'warn';
  const feeLine = total <= 0
    ? `<div class="gc-duerow"><span>الشهرية ${esc(key.replace('cycle-', 'دورة '))}</span><b style="color:var(--success)">خالص ✅</b></div>`
    : `<div class="gc-duerow"><span>متبقي ${fmt(cur.rem)} ج من الشهرية${arrears ? ' + ' + fmt(arrears) + ' متأخرات' : ''}</span><b>${fmt(total)} ج</b></div>
       <div class="gc-warnnote">${w.reached
         ? `🔔 <b>المطالبة بدأت</b> — عدّينا الحصة <b>${w.warnSession}</b> من ${w.required}${w.date ? ' بتاريخ <b class="num">' + esc(w.date) + '</b>' : ''}. المفروض الدفع دلوقتي.`
         : `⏳ المطالبة تبدأ عند <b>الحصة ${w.warnSession}</b> من ${w.required}${w.date ? ' — المتوقّع <b class="num">' + esc(w.date) + '</b>' : ''} · فاضل <b class="num">${w.remaining}</b> حصة. تقدر تدفع بدري عادي.`}</div>`;
  const sched = schedulesOf(g).map(s => `<span>${dayAr(s.day)} · <span class="num">${fmt12(s.time)}</span></span>`).join('') || '<span class="gc-chip warn">مفيش مواعيد</span>';

  if(mode === 'parent'){
    return `<div class="card gc-card">
      <div class="gc-head"><b>${esc(g.name)}</b><span class="gc-chip">${esc(g.grade || '')}</span></div>
      <div class="gc-team">🧑‍🏫 <b>${esc(teamName(g))}</b>${g.center ? ' · 🏢 ' + esc(g.center) : ''}</div>
      <div class="gc-stats">
        <div class="gc-stat ${S.pct >= 80 ? 'ok' : S.pct >= 50 ? 'warn' : 'bad'}"><span>نسبة الحضور</span><b>${S.pct}%</b></div>
        <div class="gc-stat ok"><span>حضر</span><b>${S.present}</b></div>
        <div class="gc-stat ${S.absent ? 'bad' : ''}"><span>غاب</span><b>${S.absent}</b></div>
        <div class="gc-stat"><span>حصص الدورة</span><b>${S.held}/${S.required}</b></div>
        <div class="gc-stat ${total ? 'warn' : 'ok'}"><span>المتبقي</span><b>${fmt(total)}</b></div>
        <div class="gc-stat"><span>الشهرية</span><b>${fmt(cur.fee)}</b></div>
      </div>
      <div class="gc-due ${dueClass}">${feeLine}</div>
      ${S.lastDate ? `<div class="gc-team">📅 آخر حصة <b class="num">${esc(S.lastDate)}</b> — ${S.lastRec?.status === 'absent' ? '<span style="color:var(--danger)">غايب ❌</span>' : '<span style="color:var(--success)">حاضر ✅</span>'}</div>` : ''}
      <div class="gc-sched">${sched}</div>
      <div class="hub-sub" style="margin:4px 0 6px">🗓️ خريطة الشهر</div>
      ${monthMapHTML(g, sid, opts.ym)}
      <div class="gc-team">ℹ️ للمتابعة فقط — الاعتراض على الحضور أو الدفع من حساب الطالب أو بالتواصل مع <b>${esc(teamName(g))}</b>.</div>
    </div>`;
  }
  const canObjAtt = S.lastDate && S.lastRec?.status === 'absent';
  return `<div class="card gc-card">
    <div class="gc-head"><b>${esc(g.name)}</b><span class="gc-chip">${esc(key.replace('cycle-', 'دورة '))}</span>
      <button class="gc-fault" data-fault="${esc(g.id)}">⚠️ غلطة في المجموعة؟ بلّغ</button></div>
    <div class="gc-team">🧑‍🏫 <b>${esc(teamName(g))}</b>${g.center ? ' · 🏢 ' + esc(g.center) : ''}</div>
    <div class="gc-sched">${sched}</div>
    <div class="gc-due ${dueClass}">${feeLine}</div>
    ${squaresHTML(g, sid)}
    <div class="gc-stats">
      <div class="gc-stat ${S.pct >= 80 ? 'ok' : 'warn'}"><span>حضوري</span><b>${S.pct}%</b></div>
      <div class="gc-stat"><span>حصص</span><b>${S.held}/${S.required}</b></div>
      <div class="gc-stat ${S.absent ? 'bad' : ''}"><span>غياب</span><b>${S.absent}</b></div>
      <div class="gc-stat"><span>الشهرية</span><b>${fmt(cur.fee)}</b></div>
    </div>
    <div class="gc-acts">
      ${total > 0 && w.reached ? `<button class="btn btn-success btn-sm" data-paid="${esc(g.id)}">💵 أنا دفعت</button>` : ''}
      ${canObjAtt ? `<button class="btn btn-info btn-sm" data-att-obj="${esc(g.id)}" data-date="${esc(S.lastDate)}">📸 حضرت فعلياً</button>` : ''}
      <button class="btn btn-ghost btn-sm" data-map="${esc(g.id)}">🗓️ خريطة الشهر</button>
      <button class="btn btn-ghost btn-sm" data-msg-team="${esc(g.id)}">💬 ${esc(teamName(g))}</button>
    </div>
    ${canObjAtt ? `<div class="gc-team">📅 آخر حصة <b class="num">${esc(S.lastDate)}</b> اتسجّلت <span style="color:var(--danger)">غايب</span> — لو حضرت دوس «حضرت فعلياً».</div>` : ''}
  </div>`;
}
export function cycleCardHTML(g, sid, opts){ return groupCardHTML(g, sid, opts); }
/* ---------------- modals (all exported) ---------------- */
export function paidDisputeModal(gid, sid, onDone){
  const g = repo.get('groups', gid);
  if(!g) return;
  const { key, cur } = duesSummary(g, sid);
  openModal({
    title: '💵 أنا دفعت — ' + g.name, wide: true, submitLabel: '📨 ابعت البلاغ',
    bodyHtml: modalNote('لو دفعت لـ<b>' + esc(teamName(g)) + '</b> ولسه متسجّلتش، ابعت بلاغ. التيم هيراجع دفتر السنتر ويعلّم الدفع — <b>مش هيتسجّل تلقائي</b>.') +
      `<div class="rg-two">${textField('المبلغ اللي دفعته (ج)', 'amount', 'number', cur.rem, true)}${textField('تاريخ الدفع', 'date', 'date', iso(new Date()), true)}</div>` +
      selectField('دفعت لمين؟', 'to', [{ value: 'center', label: 'السنتر / تيم الأستاذ' }, { value: 'leader', label: 'الليدر' }, { value: 'online', label: 'أونلاين / تحويل' }], 'center') +
      textField('ملاحظة (رقم تحويل / اسم اللي استلم)', 'note', 'text', '') +
      modalNote('المتبقي المسجّل حالياً: <b class="num">' + fmt(cur.rem) + '</b> ج عن ' + key.replace('cycle-', 'دورة ')),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      disputes.createPaymentDispute({ studentId: sid, groupId: gid, cycle: key, amount: Number(d.amount), date: d.date, to: d.to, note: d.note });
      close(true); confetti(70); toast.success('وصل بلاغك لـ' + teamName(g) + ' ✅'); onDone?.();
    }
  });
}
export function attendanceDisputeModal(gid, sid, date, onDone){
  const g = repo.get('groups', gid);
  if(!g) return;
  const target = date || attendanceSummary(g, sid).lastDate;
  if(!target){ toast.info('مفيش حصة مرصودة لسه'); return; }
  openModal({
    title: '📸 حضرت فعلياً — ' + target, wide: true, submitLabel: '📨 ابعت الاعتراض',
    bodyHtml: modalNote('اتسجّلت <b>غايب</b> في حصة <b>' + esc(g.name) + '</b> يوم <b class="num">' + esc(target) + '</b>. لو حضرت فعلاً ابعت اعتراض و<b>' + esc(teamName(g)) + '</b> هيراجع ويعدّل.<br><b>الاعتراض على آخر حصة بس</b> — الأقدم كلّم التيم فيها.') +
      textField('إثبات / ملاحظة (كنت فين، مين شافك)', 'reason', 'text', '', true) +
      textField('وقت وصولك التقريبي', 'time', 'time', ''),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      disputes.createAttendanceDispute({ studentId: sid, groupId: gid, date: target, reason: d.reason + (d.time ? ' — وصلت حوالي ' + d.time : '') });
      close(true); confetti(70); toast.success('وصل اعتراضك ✅'); onDone?.();
    }
  });
}
export function reportGroupModal(gid, sid, onDone){
  const g = repo.get('groups', gid);
  if(!g){ toast.error('المجموعة مش موجودة'); return; }
  const student = sid ? repo.get('users', sid) : auth.getCurrentUser();
  openModal({
    title: '⚠️ إبلاغ عن عطل — ' + g.name, wide: true, submitLabel: '📨 ابعت البلاغ',
    bodyHtml: modalNote('في حاجة غلط في بيانات المجموعة؟ بلّغ <b>' + esc(teamName(g)) + '</b> وهيصلحها.') +
      selectField('نوع الغلطة', 'kind', [
        { value: 'schedule', label: '🗓️ المواعيد غلط' },
        { value: 'fee', label: '💵 الشهرية غلط' },
        { value: 'grade', label: '🎓 الصف/المجموعة غلط' },
        { value: 'center', label: '🏢 السنتر غلط' },
        { value: 'squares', label: '🟩 عدد الحصص غلط' },
        { value: 'other', label: '❓ حاجة تانية' }
      ], 'schedule') +
      textareaField('اكتب الغلطة بالظبط', 'reason', 'مثال: ميعاد الحصة السبت 4 مش 5…', 3, true),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      disputes.createGroupDispute({ studentId: student?.id, groupId: gid, kind: d.kind, reason: d.reason });
      close(true); toast.success('وصل البلاغ لـ' + teamName(g) + ' ✅'); onDone?.();
    }
  });
}
export const faultModal = reportGroupModal;
export const paidModal = paidDisputeModal;
export const attendanceModal = attendanceDisputeModal;
export function bindGroupCards(root, sid, { onChanged, ym } = {}){
  if(!root) return;
  const rerender = () => onChanged?.();
  root.querySelectorAll('[data-paid]').forEach(b => b.onclick = () => paidDisputeModal(b.dataset.paid, sid, rerender));
  root.querySelectorAll('[data-att-obj]').forEach(b => b.onclick = () => attendanceDisputeModal(b.dataset.attObj, sid, b.dataset.date, rerender));
  root.querySelectorAll('[data-fault]').forEach(b => b.onclick = () => reportGroupModal(b.dataset.fault, sid, rerender));
  root.querySelectorAll('[data-map]').forEach(b => b.onclick = () => {
    const g = repo.get('groups', b.dataset.map);
    openModal({ title: '🗓️ ' + g.name, wide: true, submitLabel: false, bodyHtml: monthMapHTML(g, sid, ym) });
  });
  root.querySelectorAll('[data-msg-team]').forEach(b => b.onclick = async () => {
    const g = repo.get('groups', b.dataset.msgTeam);
    try { const m = await import('../components/people.js'); m.openMessageChooser(repo.get('users', sid), { groupId: g.id, title: '💬 ' + teamName(g) }); }
    catch { toast.info('كلّم ' + teamName(g) + ' على رقم السنتر'); }
  });
}
export async function mountGroupCards(el, sid, opts = {}){
  ensureCss();
  const gs = groupsOfStudent(sid);
  if(!gs.length){ el.innerHTML = '<div class="card empty"><span class="ico">🗂️</span>لسه مش متسجّل في مجموعة</div>'; return; }
  el.innerHTML = `<div class="sd-grid">${gs.map(g => groupCardHTML(g, sid, opts)).join('')}</div>`;
  bindGroupCards(el, sid, opts);
}
export default { groupCardHTML, mountGroupCards, squaresHTML, monthMapHTML, warnInfo, reportGroupModal, paidDisputeModal, attendanceDisputeModal, bindGroupCards, teamName };