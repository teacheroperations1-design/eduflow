// Assistant boot — SELF-SUFFICIENT: today's roster, cancel-state and undo are computed locally,
// so it works even if session-actions / schedule-overrides / cycles are older versions.
import { bootPage, safeMount } from './common-page.js';
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { register, unregister } from '../core/scheduler.js';
import { openModal, textField, esc } from '../ui/components/modal.js';
import { toast } from '../ui/components/toast.js';
import * as ops from '../domain/ops.js';
import * as requests from '../domain/requests.js';
import * as disputes from '../domain/disputes.js';
import * as leaders from '../domain/leaders.js';
import * as barcode from '../domain/barcode-requests.js';
import * as store from '../domain/store-shop.js';
import * as attendance from '../domain/attendance.js';
import * as health from '../domain/student-health.js';
import * as st from '../domain/settlements.js';
import { dayAr, fmt12, toMin, durationOf, schedulesOf } from '../domain/schedule.js';
import { groupsInScope, studentsInScope } from '../domain/assignments.js';
import { openWaQueueModal } from '../ui/ledger/ledger-modals.js';
import { openScanShortcut } from '../ui/assistant/scanner.js';
import { openCustomNotify } from '../ui/components/people.js';
import { changedSince, enterSection, paintBadge, ensureCss as actCss } from '../ui/components/activity.js';

window._pageReady = true;
(function shell(){
  const el = document.getElementById('sectionRoot');
  if(el && !el.children.length) el.innerHTML = '<div class="card"><div class="skeleton" style="height:20px;width:38%;margin-bottom:14px"></div><div class="skeleton" style="height:110px;margin-bottom:10px"></div><div class="skeleton" style="height:70px"></div></div>';
})();

/* ================= local date helpers (no external deps) ================= */
const JS_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = n => String(n).padStart(2, '0');
const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const todayISO = () => isoOf(new Date());
const weekdayOf = date => /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? JS_DAYS[new Date(date + 'T00:00:00').getDay()] : JS_DAYS[new Date().getDay()];
const csDoc = date => repo.get('cancelledSessions', 'cs_' + date) || null;
const ovDoc = date => repo.get('dayOverrides', date) || null;
const extraFor = (date, gid) => (ovDoc(date)?.extra || []).filter(e => e.gid === gid);
function isCancelled(date, gid){ return (csDoc(date)?.groups || []).includes(gid); }
/** scheduled time ignoring cancellation */
function plannedTime(g, date){
  const ex = extraFor(date, g.id);
  if(ex.length) return ex[ex.length - 1].time;
  const ov = ovDoc(date);
  if(ov?.times?.[g.id]) return ov.times[g.id];
  return schedulesOf(g).find(s => s.day === weekdayOf(date))?.time || null;
}
function dayStatus(date, gid){
  const cs = csDoc(date);
  const meta = (cs?.details || {})[gid];
  if(isCancelled(date, gid)){
    if(meta?.kind === 'postponed') return { status: 'postponed', reason: meta.reason || cs?.reason || '', toDate: meta.toDate || null, toTime: meta.toTime || null };
    return { status: 'cancelled', reason: meta?.reason || cs?.reason || '', toDate: null, toTime: null };
  }
  const ex = extraFor(date, gid);
  if(ex.length) return { status: 'extra', reason: ex[ex.length - 1].reason || '', kind: ex[ex.length - 1].kind };
  return { status: 'normal', reason: '' };
}
function dayRoster(groups, date){
  return (groups || []).map(g => {
    const t = plannedTime(g, date);
    if(!t) return null;
    return { group: g, date, time: t, ...dayStatus(date, g.id) };
  }).filter(Boolean).sort((a, b) => String(a.time).localeCompare(String(b.time)));
}
/** Undo a cancel: remove from the day's list AND drop the ledger square (any cycles version). */
async function undoCancelLocal(gid, date){
  const cs = csDoc(date);
  if(cs){
    const left = (cs.groups || []).filter(id => id !== gid);
    const details = { ...(cs.details || {}) }; delete details[gid];
    if(left.length) repo.set('cancelledSessions', cs.id, { ...cs, groups: left, details });
    else repo.remove('cancelledSessions', cs.id);
  }
  try {
    const cycles = await import('../domain/cycles.js');
    if(typeof cycles.unstampDate === 'function') cycles.unstampDate(gid, date);
    else {
      const doc = repo.get('cycles', gid);
      for(const k of Object.keys(doc?.months || {})){
        const i = (doc.months[k].events || []).findIndex(e => e.d === date);
        if(i >= 0){ cycles.removeSquareAt(gid, k, i); break; }
      }
    }
  } catch(e){ console.info('[undo-square]', e?.message); }
  EventBus.publish('schedule:changed', { date, uncancelled: [gid] });
  EventBus.publish('cycle:changed', { date });
  EventBus.publish('ledger:refresh', { date });
  return true;
}
/* lazily load the action modals so an older file can never break the boot */
async function cancelModal(opts){
  try { const m = await import('../ui/assistant/session-actions.js'); return m.openCancelSessionsModal(opts); }
  catch(e){ toast.error('مودال الإلغاء مش متاح: ' + e.message); }
}
async function emergencyModal(opts){
  try { const m = await import('../ui/assistant/session-actions.js'); return m.openEmergencySessionModal(opts); }
  catch(e){ toast.error('مودال الطوارئ مش متاح: ' + e.message); }
}

/* ================= sections ================= */
const SECTIONS = [
  { group: 'الرئيسية', items: [{ id: 'home', icon: '🎛️', label: 'مركز العمليات' }, { id: 'inbox', icon: '📥', label: 'صندوق الوارد', watch: ['requests', 'disputes', 'leaderPayments', 'barcodeRequests', 'storeOrders', 'attendance'] }] },
  { group: 'التشغيل', items: [
    { id: 'students', icon: '🧑‍🎓', label: 'الطلاب', mod: '../ui/users/students-hub.js', fn: 'mountStudentsHub', watch: ['users', 'enrollments'] },
    { id: 'enroll', icon: '🔗', label: 'ربط الطلاب', mod: '../ui/users/enroll-fix.js', fn: 'mountEnrollFix', watch: ['enrollments', 'legacyArchive'] },
    { id: 'groups', icon: '🗂️', label: 'إدارة المجموعات', mod: '../ui/groups/groups-hub.js', fn: 'mountGroupsHub', watch: ['groups', 'cycles', 'cancelledSessions'] },
    { id: 'ledger', icon: '📒', label: 'دفتر التحصيل', mod: '../ui/ledger/ledger-page.js', fn: 'mountLedgerPage', watch: ['payments', 'legacyDue', 'cycles', 'ledgerLog', 'cancelledSessions'] },
    { id: 'schedule', icon: '🗓️', label: 'الجدول الأسبوعي', mod: '../ui/schedule/board.js', fn: 'mountBoard', watch: ['scheduleChangeLog', 'dayOverrides', 'cancelledSessions'] },
    { id: 'attendance', icon: '📸', label: 'الحضور', mod: '../ui/attendance/attendance-hub.js', fn: 'mountAttendanceHub', watch: ['attendance', 'checkIns', 'cancelledSessions'] },
    { id: 'objections', icon: '⚖️', label: 'الاعتراضات', mod: '../ui/attendance/objections-hub.js', fn: 'mountObjectionsHub', watch: ['disputes'] },
    { id: 'leaders', icon: '👑', label: 'ليدرز', mod: '../ui/assistant/leaders-hub.js', fn: 'mountLeadersHub', watch: ['leaderPayments', 'classPosts'] },
    { id: 'centers', icon: '🏢', label: 'السناتر', mod: '../ui/assistant/centers-hub.js', fn: 'mountCentersHub', watch: ['centers'] },
    { id: 'requests', icon: '📝', label: 'طلبات التسجيل', mod: '../ui/users/requests-hub.js', fn: 'mountRequestsHub', watch: ['requests'] },
    { id: 'barcode', icon: '🏷️', label: 'طلبات الباركود', mod: '../ui/assistant/barcode-requests-hub.js', fn: 'mountBarcodeRequestsHub', watch: ['barcodeRequests', 'printLog'] }
  ]},
  { group: 'المالية', items: [
    { id: 'calendar', icon: '📆', label: 'التقويم المالي', mod: '../ui/money/finance-calendar.js', fn: 'mountFinanceCalendar', watch: ['settlements', 'payments'] },
    { id: 'settlement', icon: '🤝', label: 'التسوية مع السنتر', mod: '../ui/money/settlement-hub.js', fn: 'mountSettlementHub', watch: ['settlements', 'payments'] },
    { id: 'money', icon: '💰', label: 'المركز المالي', mod: '../ui/money/money-page.js', fn: 'mountMoneyPage', watch: ['payments', 'ledgerLog', 'virtualDue'] },
    { id: 'accounting', icon: '🏦', label: 'حساب السناتر', mod: '../ui/money/accounting-hub.js', fn: 'mountAccountingHub', watch: ['ledgerLog', 'centers', 'settlements'] }
  ]},
  { group: 'التحضير', items: [
    { id: 'content', icon: '📝', label: 'الإنشاء والتقدير', mod: '../ui/content/content-hub.js', fn: 'mountContentHub', watch: ['exams', 'examAttempts'] },
    { id: 'posts', icon: '📋', label: 'بوستات وسبورات', mod: '../ui/assistant/board-publisher.js', fn: 'mountBoardPublisher', watch: ['classPosts'] },
    { id: 'videos', icon: '🎬', label: 'فيديوهات', mod: '../ui/content/media-hub.js', fn: 'mountMediaHub', opts: { tab: 'videos' }, watch: ['videos'] },
    { id: 'materials', icon: '📚', label: 'مواد وملازم', mod: '../ui/content/media-hub.js', fn: 'mountMediaHub', opts: { tab: 'materials' }, watch: ['materials'] },
    { id: 'games', icon: '🎮', label: 'مصنع الألعاب', mod: '../ui/content/media-hub.js', fn: 'mountChallengesHub', watch: ['challenges', 'challengeAttempts'] }
  ]},
  { group: 'التحفيز', items: [
    { id: 'points', icon: '✨', label: 'النقاط والترتيب', mod: '../ui/points/points-hub.js', fn: 'mountPointsHub', watch: ['manualPoints', 'lootHistory'] },
    { id: 'praise', icon: '🌟', label: 'ثناء على الطالب', mod: '../ui/assistant/praise-hub.js', fn: 'mountPraiseHub' },
    { id: 'battles', icon: '⚔️', label: 'التحديات والتصفيات', mod: '../ui/challenges/battles-hub.js', fn: 'mountBattlesHub', watch: ['challenges'] },
    { id: 'store', icon: '🎁', label: 'متجر النقاط', mod: '../ui/store/store-hub.js', fn: 'mountStoreHub', watch: ['storeOrders', 'storeCatalog'] }
  ]},
  { group: 'التواصل', items: [{ id: 'composer', icon: '💬', label: 'واتساب والقوالب', mod: '../ui/notify/composer-hub.js', fn: 'mountComposerHub', watch: ['waQueue', 'composerLog'] }] },
  { group: 'المتابعة', items: [{ id: 'ops', icon: '🤖', label: 'الأتمتة والتقارير', mod: '../ui/ops/ops-hub.js', fn: 'mountOpsHub', watch: ['followUps', 'notifications'] }] }
];
const EVENT_MAP = {
  'users:changed': ['students', 'enroll', 'inbox', 'home'], 'user:created': ['students', 'enroll', 'inbox', 'home'], 'user:deleted': ['students', 'enroll', 'inbox', 'home'],
  'groups:changed': ['groups', 'ledger', 'schedule', 'money', 'accounting', 'calendar', 'home', 'students', 'attendance'],
  'centers:changed': ['centers', 'groups', 'accounting', 'money', 'calendar', 'settlement'],
  'assignment:changed': ['students', 'enroll', 'groups', 'ledger', 'home'],
  'cycle:changed': ['ledger', 'attendance', 'money', 'home', 'inbox', 'groups', 'schedule'],
  'ledger:refresh': ['ledger', 'money', 'accounting', 'settlement', 'calendar', 'home', 'groups'],
  'payment:recorded': ['ledger', 'money', 'accounting', 'settlement', 'calendar', 'home', 'students', 'groups'],
  'attendance:pending': ['attendance', 'inbox', 'home'], 'attendance:checkin': ['attendance', 'home', 'inbox'],
  'schedule:changed': ['schedule', 'attendance', 'home', 'ledger', 'groups'],
  'requests:changed': ['requests', 'inbox', 'home'], 'disputes:changed': ['objections', 'inbox', 'home'],
  'leaders:changed': ['leaders', 'inbox', 'home'], 'barcode:changed': ['barcode', 'inbox', 'home'],
  'store:changed': ['store', 'inbox', 'home', 'points'], 'points:added': ['points', 'students', 'home'],
  'content:changed': ['content', 'posts', 'videos', 'materials', 'games'], 'challenges:changed': ['games', 'battles'],
  'grades:approved': ['content', 'students'], 'wa:queue': ['composer', 'ledger'],
  'notify:changed': ['ops', 'inbox'], 'notify:new': ['ops', 'inbox'], 'notify:policy': ['ops', 'calendar'],
  'sync:remote': ['*']
};
let ctx = null, active = 'home', entered = null, mounting = false;
let refreshTimer = 0, badgeTimer = 0; const pendingSections = new Set();
const root = () => document.getElementById('sectionRoot');
const flat = () => SECTIONS.flatMap(g => g.items);
const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 60));
const cache = new Map();
function memo(key, fn, ttl = 2500){ const h = cache.get(key); if(h && Date.now() - h.at < ttl) return h.v; let v; try { v = fn(); } catch(e){ console.error('[memo]', key, e); v = null; } cache.set(key, { at: Date.now(), v }); return v; }
const bustCache = () => cache.clear();
const EMPTY = { groups: 0, students: 0, collectedMonth: 0, next: null, pending: { settle: 0 }, pendingTotal: 0 };
const brief = () => memo('brief', () => ops.briefing(ctx.user)) || EMPTY;
const dueSoon = () => memo('due', () => st.dueBoard(ctx.user).filter(x => x.soon), 5000) || [];
const stampOf = d => Number(d?.updatedAt || d?.at || d?.closedAt || d?.resolvedAt || d?.sentAt || 0) || (d?.date ? new Date(d.date + 'T12:00:00').getTime() : 0);

main();
async function main(){
  ctx = await bootPage({ roles: ['assistant'] });
  if(!ctx) return;
  actCss(); buildNav();
  addEventListener('hashchange', mountFromHash);
  for(const ev of Object.keys(EVENT_MAP)){
    EventBus.subscribe(ev, () => {
      bustCache();
      for(const s of EVENT_MAP[ev]) pendingSections.add(s);
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        const hit = pendingSections.has('*') || pendingSections.has(active);
        pendingSections.clear();
        if(!hit) return;
        if(document.querySelector('.efx-backdrop')){ pendingSections.add(active); setTimeout(() => { if(!document.querySelector('.efx-backdrop')) mountActive(); }, 900); return; }
        mountActive();
      }, 550);
      clearTimeout(badgeTimer); badgeTimer = setTimeout(() => idle(paintDots), 900);
    });
  }
  await mountFromHash();
  idle(paintDots);
  const scan = new URLSearchParams(location.search).get('scan');
  if(scan){ const s = repo.query('users', u => u.role === 'student' && String(u.code || '').toUpperCase() === scan.toUpperCase())[0]; if(s) import('../ui/users/student-detail.js').then(m => m.openStudentProfilePage(s.id)).catch(() => {}); }
}
function paintDots(){
  if(!ctx) return;
  const cols = new Set(); for(const s of flat()) (s.watch || []).forEach(c => cols.add(c));
  const index = new Map();
  for(const col of cols){ let rows = []; try { rows = repo.list(col); } catch {} index.set(col, rows.map(stampOf)); }
  for(const s of flat()){
    const el = document.querySelector('[data-dot="' + s.id + '"]'); if(!el) continue;
    const w = s.watch || []; if(!w.length){ paintBadge(el, 0); continue; }
    const since = changedSince(s.id); let n = 0;
    for(const col of w){ const arr = index.get(col) || []; for(const t of arr) if(t > since) n++; }
    paintBadge(el, n);
  }
}
function buildNav(){
  const nav = document.getElementById('sideNav'); if(!nav) return;
  nav.innerHTML = SECTIONS.map(g => `<div class="as-navgroup">${esc(g.group)}</div>${g.items.map(i => `<button class="as-nav" data-nav="${i.id}" title="${esc(i.label)}"><span>${i.icon}</span><b>${esc(i.label)}</b><i class="as-dot" data-dot="${i.id}"></i></button>`).join('')}`).join('');
  nav.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => { location.hash = '#' + b.dataset.nav; });
}
async function mountFromHash(){ const id = (location.hash || '#home').slice(1); active = flat().some(s => s.id === id) ? id : 'home'; await mountActive(); }
async function mountActive(){
  if(mounting) return; mounting = true;
  try {
    document.dispatchEvent(new CustomEvent('ef:section-change'));
    const sec = flat().find(s => s.id === active) || flat()[0];
    document.querySelectorAll('.as-nav').forEach(b => b.classList.toggle('active', b.dataset.nav === active));
    const t = document.getElementById('pageTitle'); if(t) t.textContent = sec.icon + ' ' + sec.label;
    unregister('as-countdown');
    if(entered !== active){ enterSection(active); entered = active; }
    const el = root(); if(!el) return;
    if(active === 'home' || active === 'inbox'){ await safeMount(sec.label, () => (active === 'home' ? renderHome(el) : renderInbox(el)), el); }
    else {
      el.innerHTML = '<div class="card"><div class="skeleton" style="height:18px;width:40%;margin-bottom:12px"></div><div class="skeleton" style="height:120px"></div></div>';
      try { const mod = await import(sec.mod); await safeMount(sec.label, mod[sec.fn], el, sec.opts || {}); }
      catch(err){ await safeMount(sec.label, () => { throw err; }, el, {}); }
    }
  } finally { mounting = false; }
}
/* ================= HOME ================= */
function renderHome(el){
  const b = brief(), due = dueSoon(), d = todayISO();
  const groups = groupsInScope(ctx.user);
  const roster = memo('roster-' + d, () => dayRoster(groups, d), 1200) || [];
  const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
  const sc = [['التقويم المالي', '📆', 'calendar'], ['التسوية', '🤝', 'settlement'], ['دفتر التحصيل', '📒', 'ledger'], ['الجدول', '🗓️', 'schedule'], ['الحضور', '📸', 'attendance'], ['الطلاب', '🧑‍🎓', 'students'], ['ربط الطلاب', '🔗', 'enroll'], ['المجموعات', '🗂️', 'groups'], ['إلغاء حصص', '🚫', 'cancel'], ['حصة طوارئ', '🚨', 'emergency'], ['امتحان', '📝', 'content'], ['سبورة', '📋', 'posts'], ['ثناء', '🌟', 'praise'], ['نقاط', '✨', 'points'], ['واتساب', '💬', 'composer'], ['مالي', '💰', 'money']];
  let liveN = 0, cancelN = 0;
  const rows = roster.map(r => {
    const start = toMin(r.time), end = start + durationOf(r.group);
    const cancelled = r.status === 'cancelled', postponed = r.status === 'postponed', extra = r.status === 'extra';
    const live = !cancelled && !postponed && nowMin >= start && nowMin <= end;
    const done = !cancelled && !postponed && nowMin > end;
    if(live) liveN++;
    if(cancelled || postponed) cancelN++;
    const chip = postponed ? 'warn' : cancelled ? 'bad' : extra ? 'info' : live ? 'ok' : done ? '' : 'info';
    const label = postponed ? '📅 اتأجلت' : cancelled ? '🚫 اتلغت' : extra ? (r.kind === 'makeup' ? '🔵 تعويضية' : '🚨 طوارئ') : live ? '🟢 الآن' : done ? '✔ انتهت' : '⏳ قادمة';
    const note = postponed && r.toDate ? 'لـ ' + esc(r.toDate) + (r.toTime ? ' · ' + esc(fmt12(r.toTime)) : '') : r.reason ? esc(r.reason) : '';
    return `<div class="as-trow ${cancelled ? 'is-cancelled' : postponed ? 'is-postponed' : ''}">
      <span class="chip ${chip}">${label}</span>
      <b>${esc(r.group.name)}</b>
      <span class="num as-time">${fmt12(r.time)}</span>
      <span class="hub-muted as-center">${esc(r.group.center || '')}</span>
      ${note ? `<span class="hub-muted as-note">${note}</span>` : ''}
      ${cancelled || postponed
        ? `<button class="btn btn-success btn-sm" data-undo="${esc(r.group.id)}">↩️ رجّعها</button>`
        : done ? '' : `<button class="btn btn-ghost btn-sm" data-early="${esc(r.group.id)}">🚫 إلغاء/تأجيل</button>`}
    </div>`;
  }).join('');
  el.innerHTML = `
    <div class="pg-head"><div><h2>🎛️ مركز العمليات</h2><p class="pg-sub">حصص اليوم كاملة — الملغية والمؤجلة ظاهرة ومربوطة بالدفتر</p></div>
      <div class="hub-row-actions"><button class="btn btn-primary" data-scan>📸 مسح باركود</button><button class="btn btn-ghost btn-sm" data-wq>📦 طابور الواتساب</button><button class="btn btn-info btn-sm" data-notify>📣 إشعار مخصص</button></div></div>
    ${due.length ? `<div class="as-pending"><span>📆 <b class="num">${due.length}</b> تسوية قربت: ${due.map(x => esc(x.center) + ' (' + esc(x.next) + ')').join(' · ')}</span><button class="btn btn-sm" data-go="calendar">التقويم</button></div>` : ''}
    <div class="kpi-grid">
      <div class="kpi"><span class="ico">🗂️</span><div class="v num">${b.groups}</div><div class="l">مجموعة</div></div>
      <div class="kpi"><span class="ico">🧑‍🎓</span><div class="v num">${b.students}</div><div class="l">طالب</div></div>
      <div class="kpi"><span class="ico">💰</span><div class="v num">${b.collectedMonth}</div><div class="l">محصّل الشهر</div></div>
      <div class="kpi ${cancelN ? 'is-warn' : ''}"><span class="ico">🚫</span><div class="v num">${cancelN}</div><div class="l">ملغية/مؤجلة النهاردة</div></div>
    </div>
    <div class="card as-next">${b.next ? `<div><div class="as-next-l">⏭️ الحصة الجاية</div><b>${esc(b.next.group.name)}</b><div class="hub-chips"><span class="chip">${dayAr(weekdayOf(b.next.date))} · <span class="num">${fmt12(b.next.time)}</span></span><span class="chip info">${esc(b.next.group.center || '')}</span></div></div><div class="as-count num" id="asCountdown">--:--:--</div>` : '<div class="empty">📅 مفيش حصص جاية</div>'}</div>
    <div class="as-shortcuts">${sc.map(([l, i, g]) => `<button class="as-sc" data-go="${g}"><span>${i}</span><b>${l}</b></button>`).join('')}</div>
    ${(b.pendingTotal || b.pending.settle) ? `<div class="as-pending"><span>🔔 <b class="num">${b.pendingTotal}</b> مستنية مراجعة${b.pending.settle ? ' + <b class="num">' + b.pending.settle + '</b> حصة محتاجة تسوية' : ''}</span><span class="hub-row-actions">${b.pending.settle ? '<button class="btn btn-sm" data-settle>🌙 سوّي الحصص</button>' : ''}<button class="btn btn-sm" data-go="inbox">مراجعة</button></span></div>` : ''}
    <div class="section-title">📅 حصص اليوم <span class="chip num">${roster.length}</span>${liveN ? `<span class="chip ok num">🟢 ${liveN} الآن</span>` : ''}${cancelN ? `<span class="chip bad num">🚫 ${cancelN}</span>` : ''}</div>
    ${rows ? `<div class="card as-today">${rows}</div>` : '<div class="card empty">🌙 مفيش حصص النهاردة</div>'}`;
  el.querySelectorAll('[data-go]').forEach(x => x.onclick = () => {
    const g = x.dataset.go;
    if(g === 'cancel') return cancelModal({ onDone: () => { bustCache(); mountActive(); } });
    if(g === 'emergency') return emergencyModal({ onDone: () => { bustCache(); mountActive(); } });
    location.hash = '#' + g;
  });
  el.querySelectorAll('[data-early]').forEach(x => x.onclick = () => cancelModal({ date: d, gid: x.dataset.early, onDone: () => { bustCache(); mountActive(); } }));
  el.querySelectorAll('[data-undo]').forEach(x => x.onclick = async () => {
    try { await undoCancelLocal(x.dataset.undo, d); bustCache(); toast.success('رجعت الحصة ✅ والمربع اتشال والنصاب رجع'); mountActive(); }
    catch(e){ toast.error(e.message); }
  });
  el.querySelector('[data-scan]').onclick = () => openScanShortcut({ camera: true });
  el.querySelector('[data-wq]').onclick = () => openWaQueueModal({ groupsList: groups, onDone: () => { bustCache(); mountActive(); } });
  el.querySelector('[data-notify]').onclick = () => openCustomNotify();
  el.querySelector('[data-settle]')?.addEventListener('click', async () => { const m = await import('../ui/ledger/ledger-modals.js'); m.openSettleRound(groups, { onDone: () => { bustCache(); mountActive(); } }); });
  if(b.next){ const target = new Date(b.next.date + 'T' + b.next.time + ':00').getTime(); const tick = () => { const o = document.getElementById('asCountdown'); if(!o) return unregister('as-countdown'); const s = Math.max(0, Math.floor((target - Date.now()) / 1000)); o.textContent = pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); }; tick(); register('as-countdown', tick, 1000); }
}
/* ================= INBOX ================= */
function renderInbox(el){
  const reqs = memo('reqs', () => requests.listRegRequests('pending'), 3000) || [];
  const disp = memo('disp', () => disputes.listDisputes(ctx.user, { status: 'pending' }), 3000) || [];
  const lp = memo('lp', () => leaders.listLeaderPayments('pending'), 3000) || [];
  const bq = memo('bq', () => barcode.listBarcodeRequests('pending', ctx.user), 3000) || [];
  const so = memo('so', () => store.listOrders().filter(o => o.status === 'pending'), 3000) || [];
  const att = memo('att', () => attendance.listPending(ctx.user), 3000) || [];
  const b = brief();
  const groups = groupsInScope(ctx.user), students = studentsInScope(ctx.user);
  const audit = memo('audit', () => health.audit(students), 4000) || { counts: { critical: 0 } };
  const enrolled = new Set(); groups.forEach(g => (g.studentIds || []).forEach(id => enrolled.add(id)));
  const noGroup = students.filter(s => !enrolled.has(s.id)).length;
  const gapGroups = groups.filter(g => health.groupGaps(g).length).length;
  const due = dueSoon();
  const total = reqs.length + disp.length + lp.length + bq.length + so.length + att.length;
  const block = (t, rows, go) => rows.length ? `<div class="section-title">${t} <span class="chip num">${rows.length}</span>${go ? `<button class="btn btn-ghost btn-sm" data-go="${go}" style="margin-inline-start:auto">افتح ↗</button>` : ''}</div><div class="card as-inbox">${rows.join('')}</div>` : '';
  const row = (x, s, a) => `<div class="as-irow"><div><b>${x}</b><div class="hub-muted">${s}</div></div><div class="hub-row-actions">${a}</div></div>`;
  const problems = [];
  if(due.length) problems.push(row('📆 ' + due.length + ' تسوية قربت', due.map(x => x.center + ' · ' + x.next).join(' · '), '<button class="btn btn-primary btn-sm" data-go="calendar">التقويم</button>'));
  if(audit.counts.critical) problems.push(row('⛔ ' + audit.counts.critical + ' طالب فيه مشكلة حرجة', 'كود ناقص/مكرر · مفيش مجموعة · مفيش صف', '<button class="btn btn-primary btn-sm" data-go="students">حل</button>'));
  if(noGroup) problems.push(row('🔗 ' + noGroup + ' طالب من غير مجموعة', 'شوف السبب واضمّه بضغطة', '<button class="btn btn-primary btn-sm" data-go="enroll">ربط</button>'));
  if(gapGroups) problems.push(row('⚠️ ' + gapGroups + ' مجموعة بياناتها ناقصة', 'أستاذ · مواعيد · شهرية · عدد متوقع', '<button class="btn btn-ghost btn-sm" data-go="groups">افتح</button>'));
  if(b.pending.settle) problems.push(row('🌙 ' + b.pending.settle + ' حصة محتاجة تسوية', 'اتاخدت / اتلغت / اتأجلت', '<button class="btn btn-ghost btn-sm" data-att-go>سوّي</button>'));
  el.innerHTML = [
    problems.length ? `<div class="section-title">⚠️ مشاكل ومواعيد <span class="chip warn num">${problems.length}</span></div><div class="card as-inbox">${problems.join('')}</div>` : '',
    total ? [
      block('📝 تسجيل', reqs.map(r => row(esc(r.name), esc(r.grade), `<button class="btn btn-success btn-sm" data-req-ok="${esc(r.id)}">قبول</button><button class="btn btn-danger btn-sm" data-req-no="${esc(r.id)}">رفض</button>`)), 'requests'),
      block('📸 حضور', att.map(a => row(esc(a.groupName), esc(a.date), `<button class="btn btn-ghost btn-sm" data-att-go>اعتماد</button>`)), 'attendance'),
      block('⚖️ اعتراضات', disp.map(x => row(esc(x.studentName), esc(x.typeLabel || x.type), `<button class="btn btn-ghost btn-sm" data-go="objections">مراجعة</button>`)), 'objections'),
      block('💰 ليدر', lp.map(p => row(esc(repo.get('users', p.studentId)?.name || ''), p.amount + ' ج', `<button class="btn btn-success btn-sm" data-lp-ok="${esc(p.id)}">تسجيل</button>`)), 'leaders'),
      block('🎁 استبدال', so.map(o => row(esc(repo.get('users', o.studentId)?.name || ''), esc(o.title), `<button class="btn btn-success btn-sm" data-so-ok="${esc(o.id)}">اعتماد</button>`)), 'store'),
      block('🏷️ باركود', bq.map(r => row(esc(r.studentName), esc(r.reason || ''), `<button class="btn btn-success btn-sm" data-bq-ok="${esc(r.id)}">قبول</button>`)), 'barcode')
    ].join('') : ''
  ].join('') || '<div class="card empty">🎉 كله سليم — مفيش طلبات ولا مشاكل</div>';
  el.querySelectorAll('[data-go]').forEach(x => x.onclick = () => { location.hash = '#' + x.dataset.go; });
  el.querySelectorAll('[data-att-go]').forEach(x => x.onclick = async () => { const m = await import('../ui/attendance/attendance-hub.js'); m.gotoAttendanceTab('approval'); location.hash = '#attendance'; });
  const run = (f, m) => { try { f(); bustCache(); toast.success(m); mountActive(); } catch(e){ toast.error(e.message); } };
  const ask = (t, f) => openModal({ title: t, bodyHtml: textField('السبب', 'reason', 'text', ''), submitLabel: 'تأكيد', onSubmit: (d, close) => { f(d.reason || ''); close(true); bustCache(); mountActive(); } });
  el.querySelectorAll('[data-req-ok]').forEach(x => x.onclick = () => run(() => requests.approveRegRequest(x.dataset.reqOk), 'اتقبل ✅'));
  el.querySelectorAll('[data-req-no]').forEach(x => x.onclick = () => ask('رفض', r => requests.rejectRegRequest(x.dataset.reqNo, r)));
  el.querySelectorAll('[data-lp-ok]').forEach(x => x.onclick = () => run(() => leaders.approveLeaderPayment(x.dataset.lpOk), 'اتسجلت 💰'));
  el.querySelectorAll('[data-so-ok]').forEach(x => x.onclick = () => run(() => store.setOrderStatus(x.dataset.soOk, 'approved'), 'اتقبل 🎁'));
  el.querySelectorAll('[data-bq-ok]').forEach(x => x.onclick = () => run(() => barcode.approveBarcodeRequest(x.dataset.bqOk), 'اتقبل 🏷️'));
}