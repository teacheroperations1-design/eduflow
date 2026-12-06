// Groups hub — fee = student price − center share (teacher default 80), optional expected headcount,
// incomplete badge, and a LIFETIME STATS modal per group.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { notifyScheduleChange } from '../components/people.js';
import { filterBarHTML, bindFilterBar, filterGroups, emptyFilters, STAGES, gradesOf } from '../components/filters.js';
import * as groups from '../../domain/groups.js';
import * as centers from '../../domain/centers.js';
import * as money from '../../domain/money.js';
import * as payments from '../../domain/payments.js';
import * as cycles from '../../domain/cycles.js';
import * as attendance from '../../domain/attendance.js';
import { groupGaps } from '../../domain/student-health.js';
import { studentsInScope, studentsOfGroup, getAssignment } from '../../domain/assignments.js';
import { DAYS, dayAr, fmt12 } from '../../domain/schedule.js';
import { countAll, reveal, bag } from '../components/motion.js';

const TEACHER_DEFAULT = 80;
const state = { f: emptyFilters(), sort: 'name' };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const dayOpts = DAYS.map(d => ({ value: d.en, label: d.ar }));
const slotsOf = g => { const raw = Array.isArray(g?.schedules) ? g.schedules.filter(s => s && s.day && s.time) : []; return raw.length ? raw : (g?.day && g?.time ? [{ day: g.day, time: g.time }] : []); };
let fx = bag();

/** Lifetime numbers — read only, no writes. */
function lifetime(gid){
  const g = repo.get('groups', gid);
  const doc = repo.get('cycles', gid);
  const sq = { held: 0, cancelled: 0, postponed: 0, madeup: 0, emergency: 0, total: 0 };
  let first = null, last = null;
  const cycleKeys = Object.keys(doc?.months || {}).sort();
  for(const k of cycleKeys){
    for(const e of (doc.months[k].events || [])){
      sq.total++;
      if(e.t === 'cancelled') sq.cancelled++;
      else if(e.t === 'postponed') sq.postponed++;
      else { sq.held++; if(e.t === 'madeup') sq.madeup++; if(e.t === 'emergency') sq.emergency++; }
      if(e.d){ if(!first || e.d < first) first = e.d; if(!last || e.d > last) last = e.d; }
    }
  }
  const pays = repo.query('payments', p => p.groupId === gid);
  const reg = pays.filter(p => !p.unregistered);
  const unreg = pays.filter(p => p.unregistered);
  const collected = round2(pays.reduce((s, p) => s + Number(p.amount || 0), 0));
  const share = round2(pays.reduce((s, p) => s + payments.centerShareAmt(g, p.amount), 0));
  const atts = repo.query('attendance', a => a.groupId === gid && a.status === 'approved');
  let present = 0, total = 0;
  for(const a of atts) for(const r of (a.records || [])){ total++; if(r.status !== 'absent') present++; }
  const students = studentsOfGroup(gid);
  let arrears = 0;
  for(const s of students) for(const m of payments.dueMonths(s.id, g)) if(m.overdue) arrears += m.rem;
  const exams = repo.query('examAttempts', a => a.groupId === gid && a.refType !== 'practice');
  const released = exams.filter(a => a.status === 'released');
  const posts = repo.query('classPosts', p => p.groupId === gid);
  const settlements = repo.list('settlements').filter(s => (s.groupIds || []).includes(gid));
  return {
    g, sq, cycles: cycleKeys.length, first, last,
    payCount: pays.length, regCount: reg.length, unregCount: unreg.reduce((s, p) => s + Number(p.count || 0), 0),
    regAmount: round2(reg.reduce((s, p) => s + Number(p.amount || 0), 0)),
    unregAmount: round2(unreg.reduce((s, p) => s + Number(p.amount || 0), 0)),
    collected, share, net: round2(collected - share), arrears: round2(arrears),
    students: students.length, expected: Number(g.expectedStudents) || 0,
    attSessions: atts.length, attPct: total ? Math.round(present * 100 / total) : 0,
    exams: exams.length, examAvg: released.length ? Math.round(released.reduce((s, a) => s + (a.pct || 0), 0) / released.length) : 0,
    posts: posts.length, settlements: settlements.length,
    settledReceived: round2(settlements.reduce((s, x) => s + Number(x.received || 0), 0)),
    fee: payments.feeOf(g), target: round2((Number(g.expectedStudents) || 0) * payments.feeOf(g))
  };
}
function statsModal(gid, onDone){
  const L = lifetime(gid);
  const g = L.g;
  const gaps = groupGaps(g);
  openModal({
    title: '📊 إحصائيات ' + g.name, wide: true, submitLabel: false,
    bodyHtml: `
      <div class="hub-chips" style="margin-bottom:12px"><span class="chip">🏢 ${esc(g.center || '')}</span><span class="chip info">${esc(g.grade || '')}</span><span class="chip num">${g.duration || 60} د</span><span class="chip num">${g.sessionsPerMonth || 8} حصص/دورة</span>${g.frozen ? '<span class="chip bad">🧊 مجمّدة</span>' : ''}</div>
      ${gaps.length ? `<div class="hub-settle" style="margin-bottom:12px">⚠️ بيانات ناقصة: ${gaps.map(esc).join(' · ')}</div>` : ''}
      <div class="gs-grid">
        <div class="gs-box ok"><span>حصص اتأخذت</span><b class="num">${L.sq.held}</b><small>من ${L.sq.total} مربع</small></div>
        <div class="gs-box bad"><span>حصص اتلغت</span><b class="num">${L.sq.cancelled}</b><small>+${L.sq.cancelled} مربع زيادة</small></div>
        <div class="gs-box warn"><span>اتأجلت</span><b class="num">${L.sq.postponed}</b></div>
        <div class="gs-box info"><span>تعويضية</span><b class="num">${L.sq.madeup}</b></div>
        <div class="gs-box info"><span>طوارئ</span><b class="num">${L.sq.emergency}</b></div>
        <div class="gs-box"><span>دورات</span><b class="num">${L.cycles}</b></div>
      </div>
      <div class="gs-grid" style="margin-top:10px">
        <div class="gs-box hi"><span>إجمالي محصّل</span><b class="num">${fmt(L.collected)}</b><small>ج · ${L.payCount} دفعة</small></div>
        <div class="gs-box"><span>من المسجلين</span><b class="num">${fmt(L.regAmount)}</b><small>${L.regCount} دفعة</small></div>
        <div class="gs-box"><span>من غير المسجلين</span><b class="num">${fmt(L.unregAmount)}</b><small>${L.unregCount} شخص</small></div>
        <div class="gs-box out"><span>حق السنتر</span><b class="num">${fmt(L.share)}</b><small>ج</small></div>
        <div class="gs-box ok"><span>صافي الأستاذ</span><b class="num">${fmt(L.net)}</b><small>ج</small></div>
        <div class="gs-box ${L.arrears ? 'bad' : 'ok'}"><span>متأخرات حالية</span><b class="num">${fmt(L.arrears)}</b><small>ج</small></div>
      </div>
      <div class="gs-grid" style="margin-top:10px">
        <div class="gs-box"><span>طلاب حاليين</span><b class="num">${L.students}</b><small>متوقع ${L.expected}</small></div>
        <div class="gs-box"><span>الشهرية</span><b class="num">${fmt(L.fee)}</b><small>ج</small></div>
        <div class="gs-box"><span>مستهدف/دورة</span><b class="num">${fmt(L.target)}</b><small>ج</small></div>
        <div class="gs-box ${L.attPct >= 80 ? 'ok' : 'warn'}"><span>نسبة الحضور</span><b class="num">${L.attPct}%</b><small>${L.attSessions} رصد</small></div>
        <div class="gs-box"><span>امتحانات</span><b class="num">${L.exams}</b><small>متوسط ${L.examAvg}%</small></div>
        <div class="gs-box"><span>سبورات</span><b class="num">${L.posts}</b></div>
      </div>
      <div class="gs-foot">
        <div class="hub-line"><span>أول حصة مسجّلة</span><b class="num">${esc(L.first || '—')}</b></div>
        <div class="hub-line"><span>آخر حصة مسجّلة</span><b class="num">${esc(L.last || '—')}</b></div>
        <div class="hub-line"><span>دخلت في تسويات</span><b class="num">${L.settlements}</b></div>
        <div class="hub-line"><span>مستلم من التسويات</span><b class="num">${fmt(L.settledReceived)} ج</b></div>
        <div class="hub-line"><span>المواعيد</span><b>${slotsOf(g).map(s => dayAr(s.day) + ' ' + fmt12(s.time)).join(' · ') || '—'}</b></div>
      </div>
      <div class="hub-row-actions" style="margin-top:14px">
        <button class="btn btn-ghost btn-sm" data-gs-csv>⬇️ CSV</button>
        <button class="btn btn-ghost btn-sm" data-gs-ledger>📒 الدفتر</button>
        <button class="btn btn-ghost btn-sm" data-gs-edit>✏️ تعديل</button>
      </div>`,
    onOpen: R => {
      R.querySelector('[data-gs-csv]').onclick = () => {
        const rows = [['المؤشر', 'القيمة'], ['حصص اتأخذت', L.sq.held], ['اتلغت', L.sq.cancelled], ['اتأجلت', L.sq.postponed], ['تعويضية', L.sq.madeup], ['طوارئ', L.sq.emergency], ['دورات', L.cycles], ['إجمالي محصّل', L.collected], ['من المسجلين', L.regAmount], ['من غير المسجلين', L.unregAmount], ['حق السنتر', L.share], ['صافي الأستاذ', L.net], ['متأخرات', L.arrears], ['طلاب', L.students], ['متوقع', L.expected], ['نسبة الحضور', L.attPct + '%'], ['امتحانات', L.exams], ['سبورات', L.posts], ['تسويات', L.settlements], ['أول حصة', L.first || ''], ['آخر حصة', L.last || '']];
        const csv = '\uFEFF' + rows.map(r => r.join(',')).join('\n');
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const a = document.createElement('a'); a.href = url; a.download = 'group-stats-' + g.name + '.csv'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1200); toast.success('اتنزّل ⬇️');
      };
      R.querySelector('[data-gs-ledger]').onclick = () => { R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click(); location.hash = '#ledger'; };
      R.querySelector('[data-gs-edit]').onclick = () => { R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click(); openGroupEditor({ id: gid, onDone }); };
    }
  });
}
export async function mountGroupsHub(el, opts = {}){
  fx.dispose(); fx = bag();
  const user = auth.getCurrentUser();
  const all = groups.listGroups(user);
  const list = filterGroups(all, state.f);
  const stats = new Map();
  for(const g of list){ try { stats.set(g.id, groups.groupStats(g.id)); } catch { stats.set(g.id, null); } }
  const fin = new Map();
  try { for(const r of money.perGroup(list, money.nowYM())) fin.set(r.id, r); } catch {}
  const val = (g, k) => stats.get(g.id)?.[k] ?? 0;
  list.sort((a, b) => state.sort === 'students' ? val(b, 'students') - val(a, 'students') : state.sort === 'collected' ? val(b, 'collected') - val(a, 'collected') : state.sort === 'fill' ? (fin.get(b.id)?.fillRate || 0) - (fin.get(a.id)?.fillRate || 0) : state.sort === 'gaps' ? groupGaps(b).length - groupGaps(a).length : String(a.name).localeCompare(String(b.name), 'ar'));
  const incomplete = list.filter(g => groupGaps(g).length).length;
  const totals = list.reduce((a, g) => { const s = stats.get(g.id), f = fin.get(g.id); if(s){ a.students += s.students; a.collected += s.collected; } if(f){ a.expected += f.expectedStudents; a.target += f.expected; } return a; }, { students: 0, collected: 0, expected: 0, target: 0 });
  const cs = centers.activeCenters();
  el.innerHTML = `
    <div class="pg-head"><div><h2>🗂️ إدارة المجموعات</h2><p class="pg-sub">سعر الطالب − حق السنتر = حق الأستاذ · الافتراضي للأستاذ ${TEACHER_DEFAULT} ج</p></div>
      <button class="btn btn-primary btn-sm" data-new-group ${cs.length ? '' : 'disabled'}>➕ مجموعة جديدة</button></div>
    ${filterBarHTML(state.f, { placeholder: '🔎 اسم المجموعة…', groups: all })}
    <div class="kpi-grid gh-kpis">
      <div class="kpi" data-reveal><span class="ico">🗂️</span><div class="v num" data-count="${list.length}">0</div><div class="l">مجموعة</div></div>
      <div class="kpi" data-reveal><span class="ico">🎯</span><div class="v num" data-count="${totals.expected}">0</div><div class="l">مقاعد متوقعة</div></div>
      <div class="kpi" data-reveal><span class="ico">🧑‍🎓</span><div class="v num" data-count="${totals.students}">0</div><div class="l">طالب</div></div>
      <div class="kpi" data-reveal><span class="ico">💰</span><div class="v num" data-count="${totals.collected}">0</div><div class="l">محصّل الشهر</div></div>
      <div class="kpi ${incomplete ? 'is-warn' : 'is-ok'}" data-reveal><span class="ico">${incomplete ? '⚠️' : '✅'}</span><div class="v num" data-count="${incomplete}">0</div><div class="l">بيانات ناقصة</div></div>
    </div>
    <div class="hub-meta"><select class="input hub-f" id="ghSort"><option value="name">الاسم</option><option value="gaps" ${state.sort === 'gaps' ? 'selected' : ''}>الناقصة الأول</option><option value="students" ${state.sort === 'students' ? 'selected' : ''}>الأكثر طلاب</option><option value="fill" ${state.sort === 'fill' ? 'selected' : ''}>الأعلى إشغال</option><option value="collected" ${state.sort === 'collected' ? 'selected' : ''}>الأكثر تحصيل</option></select><span class="chip num fb-count">${list.length}</span></div>
    <div id="ghBody"></div>`;
  const body = el.querySelector('#ghBody');
  if(!cs.length) body.innerHTML = `<div class="card empty"><span class="ico">🏢</span>ضيف سنتر الأول.<div style="margin-top:12px"><button class="btn btn-primary" data-go-centers>🏢 السناتر</button></div></div>`;
  else if(!all.length) body.innerHTML = `<div class="card empty"><span class="ico">🗂️</span>مفيش مجموعات.<div style="margin-top:12px"><button class="btn btn-primary" data-new-group>➕ أول مجموعة</button></div></div>`;
  else body.innerHTML = `<div class="hub-grid gh-grid">${list.map(g => cardHTML(g, stats.get(g.id), fin.get(g.id))).join('')}</div>`;
  bindFilterBar(el, state.f, () => mountGroupsHub(el, opts));
  const rerender = () => mountGroupsHub(el, opts);
  const on = (s, e, f) => { const n = el.querySelector(s); if(n) n.addEventListener(e, f); };
  on('#ghSort', 'change', e => { state.sort = e.target.value; rerender(); });
  on('[data-go-centers]', 'click', () => { location.hash = '#centers'; });
  el.querySelectorAll('[data-new-group]').forEach(b => b.onclick = () => openGroupEditor({ onDone: rerender }));
  el.querySelectorAll('[data-edit-group]').forEach(b => b.onclick = () => openGroupEditor({ id: b.dataset.editGroup, onDone: rerender }));
  el.querySelectorAll('[data-stats]').forEach(b => b.onclick = () => statsModal(b.dataset.stats, rerender));
  el.querySelectorAll('[data-members]').forEach(b => b.onclick = () => membersModal(b.dataset.members, rerender));
  el.querySelectorAll('[data-leader]').forEach(b => b.onclick = () => leaderModal(b.dataset.leader, rerender));
  el.querySelectorAll('[data-gaps]').forEach(b => b.onclick = () => statsModal(b.dataset.gaps, rerender));
  el.querySelectorAll('[data-freeze]').forEach(b => b.onclick = () => { const g = groups.getGroup(b.dataset.freeze); try { groups.setFrozen(g.id, !g.frozen); toast.info(g.frozen ? 'اتفكّ' : 'اتجمّدت'); rerender(); } catch(e){ toast.error(e.message); } });
  el.querySelectorAll('[data-wa-group]').forEach(b => b.onclick = () => { const g = groups.getGroup(b.dataset.waGroup); if(g?.whatsappLink) window.open(g.whatsappLink, '_blank', 'noopener'); });
  el.querySelectorAll('[data-del-group]').forEach(b => b.onclick = () => { const g = groups.getGroup(b.dataset.delGroup); openModal({ title: '🗑️ حذف', bodyHtml: modalNote('حذف «' + esc(g.name) + '»؟ لو عليها دفعات/حضور هيترفض.'), submitLabel: 'حذف', onSubmit: (d, close) => { groups.removeGroup(g.id); close(true); rerender(); } }); });
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
function cardHTML(g, st, f){
  const s = st || { students: (g.studentIds || []).length, held: 0, required: g.sessionsPerMonth || 8, collected: 0, warn: false, settle: 0, breakdown: groups.feeBreakdown(g) };
  const fin = f || { expectedStudents: Number(g.expectedStudents || 0), expected: 0 };
  const gaps = groupGaps(g);
  const lead = g.leaderId ? repo.get('users', g.leaderId) : null;
  return `<div class="card hub-gcard gh-card ${g.frozen ? 'is-frozen' : ''}">
    <div class="hub-ghead"><b>${esc(g.name)}</b>${g.frozen ? '<span class="chip bad">🧊</span>' : ''}${s.warn ? '<span class="chip warn">⚠️</span>' : ''}</div>
    ${gaps.length ? `<button class="gh-incomplete" data-gaps="${esc(g.id)}">⚠️ بيانات ناقصة (${gaps.length}) — ${esc(gaps.slice(0, 2).join(' · '))}${gaps.length > 2 ? '…' : ''}</button>` : ''}
    <div class="hub-chips"><span class="chip">🏢 ${esc(g.center || '')}</span><span class="chip info">${esc(g.grade || '')}</span><span class="chip num">${g.duration || 60} د</span></div>
    <div class="hub-sched">${slotsOf(g).map(x => `<span class="chip">${dayAr(x.day)} · <span class="num">${fmt12(x.time)}</span></span>`).join('') || '<span class="hub-muted">مفيش مواعيد</span>'}</div>
    <div class="hub-fee"><div><span>سعر الطالب</span><b class="num">${fmt(s.breakdown.fee)}</b></div><div><span>حق السنتر</span><b class="num">${fmt(s.breakdown.centerShare)}</b></div><div><span>حق الأستاذ</span><b class="num ok">${fmt(s.breakdown.teacherNet)}</b></div></div>
    <div class="hub-line hub-muted"><span>طلاب <b class="num">${s.students}</b>/<span class="num">${fin.expectedStudents || '—'}</span></span><span>حصص <b class="num">${s.held}</b>/<span class="num">${s.required}</span></span></div>
    <div class="hub-line hub-muted"><span>مستهدف <b class="num">${fmt(fin.expected)}</b></span><span>محصّل <b class="num">${fmt(s.collected)}</b></span></div>
    ${lead ? `<div class="hub-line"><span>👑</span><b>${esc(lead.name)}</b></div>` : ''}
    ${s.settle ? `<div class="hub-settle">⏳ ${s.settle} تسوية</div>` : ''}
    <div class="hub-row-actions gh-actions">
      <button class="btn btn-info btn-sm" data-stats="${esc(g.id)}">📊 تفاصيل</button>
      <button class="btn btn-primary btn-sm" data-members="${esc(g.id)}">👥</button>
      <button class="btn btn-ghost btn-sm" data-edit-group="${esc(g.id)}">✏️</button>
      <button class="btn btn-ghost btn-sm" data-leader="${esc(g.id)}">👑</button>
      <button class="btn btn-ghost btn-sm" data-freeze="${esc(g.id)}">${g.frozen ? '▶️' : '🧊'}</button>
      ${g.whatsappLink ? `<button class="btn btn-ghost btn-sm" data-wa-group="${esc(g.id)}">💬</button>` : ''}
      <button class="btn btn-danger btn-sm" data-del-group="${esc(g.id)}">🗑️</button>
    </div></div>`;
}
export function openGroupEditor({ id, onDone, prefill } = {}){
  const g = id ? groups.getGroup(id) : null;
  const user = auth.getCurrentUser();
  const cs = centers.activeCenters();
  if(!cs.length){ toast.warning('ضيف سنتر الأول'); return; }
  const stage = g?.stage || 'ثانوي';
  const slots = slotsOf(g);
  const s1 = slots[0] || (prefill ? { day: prefill.day, time: prefill.time } : { day: 'Saturday', time: '16:00' });
  const s2 = slots[1] || { day: 'Tuesday', time: s1.time };
  const locked = user.role === 'assistant' ? repo.get('users', getAssignment(user.id)) : (user.role === 'teacher' ? user : null);
  const startCenter = centers.shareOf(centers.getCenterByName(g?.center || cs[0].name), stage);
  const startFee = g ? Number(g.monthlyFee) || 0 : startCenter + TEACHER_DEFAULT;
  openModal({
    title: g ? '✏️ تعديل مجموعة' : '➕ مجموعة جديدة', wide: true, submitLabel: g ? 'حفظ' : 'إنشاء',
    bodyHtml: (locked ? modalNote('🔗 الأستاذ: <b>' + esc(locked.name || '') + '</b>') : '') +
      textField('اسم المجموعة', 'name', 'text', g?.name || '', true) +
      `<div class="rg-two">${selectField('السنتر', 'center', cs.map(c => c.name), g?.center || cs[0].name)}${selectField('المرحلة', 'stage', STAGES, stage)}</div>` +
      `<div class="rg-two">${selectField('الصف', 'grade', gradesOf(stage), g?.grade || gradesOf(stage)[0])}${selectField('مدة الحصة', 'duration', [{ value: 60, label: '60 د — 8 حصص · موعدين' }, { value: 120, label: '120 د — 4 حصص · موعد' }], g?.duration || 60)}</div>` +
      `<div class="gh-feebox">
        <div class="gh-feerow"><label>💵 سعر الطالب</label><input class="input num" id="f_monthlyFee" type="number" min="1" value="${startFee}"></div>
        <div class="gh-feerow"><label>🏢 حق السنتر (أوتوماتيك)</label><input class="input num" id="f_centerShare" type="number" readonly></div>
        <div class="gh-feesum" id="feeSum"></div></div>` +
      `<div class="hub-slots"><div class="hub-slot"><label>الموعد الأول</label>${selectField('اليوم', 'day1', dayOpts, s1.day)}${textField('الساعة', 'time1', 'time', s1.time, true)}</div>
        <div class="hub-slot" id="slot2"><label>الموعد التاني</label>${selectField('اليوم', 'day2', dayOpts, s2.day)}${textField('الساعة', 'time2', 'time', s2.time, true)}</div></div>` +
      `<div class="rg-two">${textField('العدد المتوقع (اختياري)', 'expectedStudents', 'number', g?.expectedStudents ?? '')}${textField('تنبيه المتبقي', 'warnAt', 'number', g?.warnAt ?? 4)}</div>` +
      textField('رابط جروب واتساب', 'whatsappLink', 'url', g?.whatsappLink || '') +
      `<div class="gh-rule" id="rulePreview"></div>`,
    onOpen: R => {
      const $ = n => R.querySelector('#f_' + n);
      const stageSel = $('stage'), gradeSel = $('grade'), dur = $('duration'), slot2 = R.querySelector('#slot2');
      const cIn = R.querySelector('#f_centerShare'), total = R.querySelector('#f_monthlyFee');
      const paint = () => {
        const c = centers.shareOf(centers.getCenterByName($('center').value), stageSel.value);
        cIn.value = c;
        const p = Number(total.value) || 0, t = Math.max(0, p - c);
        R.querySelector('#feeSum').innerHTML = `<div class="hi"><span>💵 الطالب</span><b class="num">${fmt(p)}</b></div><span class="gh-plus">−</span><div><span>🏢 السنتر</span><b class="num">${fmt(c)}</b></div><span class="gh-plus">=</span><div><span>🧑‍🏫 الأستاذ</span><b class="num ok">${fmt(t)}</b></div>`;
        R.querySelector('#rulePreview').innerHTML = Number(dur.value) === 60 ? '⏱️ 60 د → <b class="num">8</b> حصص على موعدين.' : '⏱️ 120 د → <b class="num">4</b> حصص على موعد.';
      };
      const fillGrades = () => { const gs = gradesOf(stageSel.value), cur = gradeSel.value; gradeSel.innerHTML = gs.map(x => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join(''); if(!gs.includes(cur) && gs[0]) gradeSel.value = gs[0]; };
      const syncDur = rb => { const two = Number(dur.value) === 60; slot2.style.display = two ? '' : 'none'; if(two && rb){ const i = DAYS.findIndex(d => d.en === $('day1').value); $('day2').value = DAYS[(Math.max(0, i) + 3) % 7].en; $('time2').value = $('time1').value; } paint(); };
      stageSel.onchange = () => { fillGrades(); paint(); };
      $('center').onchange = paint; dur.onchange = () => syncDur(true); total.oninput = paint;
      $('day1').onchange = () => { if(Number(dur.value) === 60) syncDur(true); };
      $('time1').onchange = () => { if(Number(dur.value) === 60) $('time2').value = $('time1').value; };
      fillGrades(); syncDur(false);
    },
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const schedules = [{ day: d.day1, time: d.time1 }];
      if(Number(d.duration) === 60){ if(d.day2 === d.day1 && d.time2 === d.time1) throw new Error('الموعدين لازم يختلفوا'); schedules.push({ day: d.day2, time: d.time2 }); }
      const fee = Number(R.querySelector('#f_monthlyFee').value) || 0;
      if(!(fee > 0)) throw new Error('سعر الطالب لازم أكبر من صفر');
      const before = g ? JSON.stringify(slotsOf(g)) : '';
      const saved = groups.saveGroup({ id: g?.id, name: d.name, center: d.center, stage: d.stage, grade: d.grade, monthlyFee: fee, feeMode: 'total', duration: Number(d.duration), expectedStudents: Number(d.expectedStudents) || 0, warnAt: Number(d.warnAt), whatsappLink: d.whatsappLink, schedules });
      close(true); toast.success('اتحفظت ✅'); onDone?.();
      if(g && before !== JSON.stringify(slotsOf(saved))) notifyScheduleChange(saved, 'المواعيد بقت: ' + slotsOf(saved).map(s => dayAr(s.day) + ' ' + fmt12(s.time)).join(' · '));
    }
  });
}
function membersModal(gid, onDone){
  const g = groups.getGroup(gid);
  const members = studentsOfGroup(gid);
  const cand = studentsInScope(auth.getCurrentUser()).filter(s => !(g.studentIds || []).includes(s.id));
  openModal({ title: '👥 طلاب ' + g.name, wide: true, submitLabel: cand.length ? 'ضمّ ➕' : false,
    bodyHtml: modalNote(`الإشغال <b class="num">${members.length}</b>${g.expectedStudents ? ' من <b class="num">' + g.expectedStudents + '</b> متوقع' : ''}`) +
      `<div class="hub-sub">الأعضاء</div>${members.length ? members.map(s => `<div class="hub-line"><span>${esc(s.name)} <span class="num hub-code">${esc(s.code || '')}</span></span><button class="btn btn-ghost btn-sm" data-remove="${esc(s.id)}">إزالة</button></div>`).join('') : '<div class="hub-muted">مفيش</div>'}
      <div class="hub-sub">ضمّ</div>${cand.length ? `<input class="input" id="mbQ" placeholder="🔎"><div class="hub-pick">${cand.map(s => `<label class="hub-pickrow"><input type="checkbox" value="${esc(s.id)}"><span>${esc(s.name)}</span><span class="num hub-code">${esc(s.code || '')}</span></label>`).join('')}</div>` : '<div class="hub-muted">كل طلابك موجودين</div>'}`,
    onOpen: R => { R.querySelector('#mbQ')?.addEventListener('input', e => { const k = e.target.value.toLowerCase(); R.querySelectorAll('.hub-pickrow').forEach(r => r.style.display = r.textContent.toLowerCase().includes(k) ? '' : 'none'); });
      R.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => { try { groups.removeStudent(gid, b.dataset.remove); b.closest('.hub-line')?.remove(); onDone?.(); } catch(e){ toast.error(e.message); } }); },
    onSubmit: (d, close, R) => { const ids = [...R.querySelectorAll('.hub-pick input:checked')].map(i => i.value); if(!ids.length) throw new Error('اختار طالب'); groups.addStudents(gid, ids); close(true); toast.success('اتضمّ ' + ids.length); onDone?.(); } });
}
function leaderModal(gid, onDone){
  const g = groups.getGroup(gid);
  const members = studentsOfGroup(gid);
  if(!members.length){ toast.warning('ضمّ طلاب الأول'); return; }
  openModal({ title: '👑 ليدر ' + g.name, bodyHtml: selectField('الليدر', 'leaderId', [{ value: '', label: '— من غير —' }, ...members.map(s => ({ value: s.id, label: s.name }))], g.leaderId || ''), submitLabel: 'حفظ', onSubmit: (d, close) => { groups.setLeader(gid, d.leaderId || null); close(true); onDone?.(); } });
}