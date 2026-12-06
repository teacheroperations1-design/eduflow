// Teacher boot — academic scope + the platform-wide student directory.
// NO loot box, NO rules/policy. Uses the SAME weekly board as the assistant.
import { bootPage, safeMount } from './common-page.js';
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { esc } from '../ui/components/modal.js';
import { toast } from '../ui/components/toast.js';
import { groupsInScope } from '../domain/assignments.js';
import * as points from '../domain/points.js';
import { changedSince, enterSection, paintBadge, ensureCss as actCss } from '../ui/components/activity.js';

const SECTIONS = [
  { group: 'الرئيسية', items: [
    { id: 'home', icon: '🎛️', label: 'لوحتي', mod: '../ui/portal/teacher-home.js', fn: 'mountTeacherHome' }
  ]},
  { group: 'التشغيل', items: [
    { id: 'directory', icon: '🗃️', label: 'قاعدة بيانات الطلاب', mod: '../ui/users/enroll-fix.js', fn: 'mountEnrollFix', watch: ['users','enrollments','groups'] },
    { id: 'schedule', icon: '🗓️', label: 'الجدول الأسبوعي', mod: '../ui/schedule/board.js', fn: 'mountBoard', watch: ['scheduleChangeLog','dayOverrides','cancelledSessions'] },
    { id: 'students', icon: '🧑‍🎓', label: 'طلابي', mod: '../ui/users/students-hub.js', fn: 'mountStudentsHub', watch: ['users','enrollments'] },
    { id: 'groups', icon: '🗂️', label: 'مجموعاتي', mod: '../ui/groups/groups-hub.js', fn: 'mountGroupsHub', watch: ['groups','cycles'] },
    { id: 'attendance', icon: '📸', label: 'الحضور', mod: '../ui/attendance/attendance-hub.js', fn: 'mountAttendanceHub', watch: ['attendance','checkIns'] },
    { id: 'objections', icon: '⚖️', label: 'الاعتراضات', mod: '../ui/attendance/objections-hub.js', fn: 'mountObjectionsHub', watch: ['disputes'] }
  ]},
  { group: 'التحضير', items: [
    { id: 'content', icon: '📝', label: 'الامتحانات والتقدير', mod: '../ui/content/content-hub.js', fn: 'mountContentHub', watch: ['exams','examAttempts'] },
    { id: 'posts', icon: '📋', label: 'السبورات', mod: '../ui/assistant/board-publisher.js', fn: 'mountBoardPublisher', watch: ['classPosts'] },
    { id: 'media', icon: '🎬', label: 'فيديوهات ومواد', mod: '../ui/content/media-hub.js', fn: 'mountMediaHub', watch: ['videos','materials'] },
    { id: 'games', icon: '🎮', label: 'التحديات', mod: '../ui/content/media-hub.js', fn: 'mountChallengesHub', watch: ['challenges','challengeAttempts'] }
  ]},
  { group: 'التحفيز', items: [
    { id: 'praise', icon: '🌟', label: 'ثناء على طالب', mod: '../ui/assistant/praise-hub.js', fn: 'mountPraiseHub', watch: ['manualPoints'] },
    { id: 'points', icon: '✨', label: 'نقاط طلابي', local: 'points', watch: ['manualPoints'] },
    { id: 'battles', icon: '⚔️', label: 'معارك المجموعات', mod: '../ui/challenges/battles-hub.js', fn: 'mountBattlesHub', watch: ['challenges'] }
  ]},
  { group: 'التواصل', items: [
    { id: 'composer', icon: '💬', label: 'واتساب والقوالب', mod: '../ui/notify/composer-hub.js', fn: 'mountComposerHub', watch: ['waQueue','composerLog'] },
    { id: 'report', icon: '📊', label: 'تقرير أدائي', mod: '../ui/ops/teacher-report-hub.js', fn: 'mountTeacherReportHub', watch: ['payments','attendance'] }
  ]}
];
const EVENT_MAP = {
  'users:changed': ['students','directory','home','points','praise'],
  'user:created': ['students','directory','home'], 'user:deleted': ['students','directory','home'],
  'groups:changed': ['groups','schedule','students','directory','home','attendance'],
  'centers:changed': ['groups','schedule','directory'],
  'assignment:changed': ['students','groups','directory','home'],
  'cycle:changed': ['attendance','groups','home'],
  'ledger:refresh': ['report','home'],
  'payment:recorded': ['report','students','directory'],
  'attendance:pending': ['attendance','home'], 'attendance:checkin': ['attendance','home','points','directory'],
  'schedule:changed': ['schedule','attendance','home'],
  'disputes:changed': ['objections','home'],
  'content:changed': ['content','posts','media','games'],
  'challenges:changed': ['games','battles'],
  'grades:approved': ['content','students','home'],
  'points:added': ['points','praise','students','home','directory'],
  'wa:queue': ['composer'],
  'notify:new': ['home'], 'notify:changed': ['home'],
  'seed:added': ['*'], 'sync:remote': ['*']
};
let ctx = null, active = 'home', entered = null, mounting = false, timer = 0, badgeTimer = 0;
const pending = new Set();
const root = () => document.getElementById('sectionRoot');
const flat = () => SECTIONS.flatMap(g => g.items);
const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 60));
const stampOf = d => Number(d?.updatedAt || d?.at || d?.closedAt || d?.sentAt || 0) || (d?.date ? new Date(d.date + 'T12:00:00').getTime() : 0);
window._pageReady = true;
(function shell(){ const el = root(); if(el && !el.children.length) el.innerHTML = '<div class="card"><div class="skeleton" style="height:20px;width:40%;margin-bottom:12px"></div><div class="skeleton" style="height:120px"></div></div>'; })();
main();
async function main(){
  ctx = await bootPage({ roles: ['teacher'] });
  if(!ctx) return;
  actCss(); buildNav();
  addEventListener('hashchange', fromHash);
  for(const ev of Object.keys(EVENT_MAP)){
    EventBus.subscribe(ev, () => {
      for(const s of EVENT_MAP[ev]) pending.add(s);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const hit = pending.has('*') || pending.has(active);
        pending.clear();
        if(!hit) return;
        if(document.querySelector('.efx-backdrop')){ pending.add(active); setTimeout(() => { if(!document.querySelector('.efx-backdrop')) mountActive(); }, 900); return; }
        mountActive();
      }, 600);
      clearTimeout(badgeTimer); badgeTimer = setTimeout(() => idle(paintDots), 900);
    });
  }
  await fromHash();
  idle(paintDots);
  const scan = new URLSearchParams(location.search).get('scan');
  if(scan){ const s = repo.query('users', u => u.role === 'student' && String(u.code || '').toUpperCase() === scan.toUpperCase())[0]; if(s) import('../ui/users/student-detail.js').then(m => m.openStudentProfilePage(s.id)).catch(() => {}); }
}
function paintDots(){
  if(!ctx) return;
  const cols = new Set(); for(const s of flat()) (s.watch || []).forEach(c => cols.add(c));
  const idx = new Map();
  for(const c of cols){ let rows = []; try { rows = repo.list(c); } catch {} idx.set(c, rows.map(stampOf)); }
  for(const s of flat()){
    const el = document.querySelector('[data-dot="' + s.id + '"]'); if(!el) continue;
    const w = s.watch || []; if(!w.length){ paintBadge(el, 0); continue; }
    const since = changedSince(s.id); let n = 0;
    for(const c of w){ const arr = idx.get(c) || []; for(const t of arr) if(t > since) n++; }
    paintBadge(el, n);
  }
}
function buildNav(){
  const nav = document.getElementById('sideNav'); if(!nav) return;
  const gs = groupsInScope(ctx.user);
  nav.innerHTML = `<div class="tc-navhead"><b>${esc(ctx.user.name)}</b><span>${gs.length} مجموعة</span></div>` +
    SECTIONS.map(g => `<div class="ad-navgroup">${esc(g.group)}</div>${g.items.map(i => `<button class="ad-nav" data-nav="${i.id}" title="${esc(i.label)}"><span>${i.icon}</span><b>${esc(i.label)}</b><i class="ad-dot" data-dot="${i.id}"></i></button>`).join('')}`).join('');
  nav.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => { location.hash = '#' + b.dataset.nav; });
}
async function fromHash(){ const id = (location.hash || '#home').slice(1); active = flat().some(s => s.id === id) ? id : 'home'; await mountActive(); }
async function mountActive(){
  if(mounting) return; mounting = true;
  try {
    document.dispatchEvent(new CustomEvent('ef:section-change'));
    const sec = flat().find(s => s.id === active) || flat()[0];
    document.querySelectorAll('.ad-nav').forEach(b => b.classList.toggle('active', b.dataset.nav === active));
    const t = document.getElementById('pageTitle'); if(t) t.textContent = sec.icon + ' ' + sec.label;
    if(entered !== active){ enterSection(active); entered = active; }
    const el = root(); if(!el) return;
    el.innerHTML = '<div class="card"><div class="skeleton" style="height:20px;width:40%;margin-bottom:12px"></div><div class="skeleton" style="height:120px"></div></div>';
    const opts = { user: ctx.user, teacherId: ctx.user.id, onChanged: () => mountActive() };
    if(sec.local === 'points'){ await safeMount(sec.label, () => pointsView(el), el); return; }
    try {
      const mod = await import(sec.mod);
      const fn = mod[sec.fn];
      if(typeof fn === 'function') await safeMount(sec.label, fn, el, opts);
      else { console.error('[teacher] تصدير مش موجود:', sec.mod, sec.fn, Object.keys(mod)); throw new Error('القسم مش متاح: ' + sec.fn); }
    } catch(err){ await safeMount(sec.label, () => { throw err; }, el, {}); }
  } finally { mounting = false; }
}
function pointsView(el){
  const gs = groupsInScope(ctx.user);
  const ids = new Set(); gs.forEach(g => (g.studentIds || []).forEach(id => ids.add(id)));
  const rows = [...ids].map(id => repo.get('users', id)).filter(Boolean).map(s => {
    const log = repo.query('manualPoints', p => p.studentId === s.id);
    return { s, gained: log.filter(p => p.points > 0).reduce((a, p) => a + Number(p.points || 0), 0),
      mine: log.filter(p => p.by === ctx.user.id).reduce((a, p) => a + Number(p.points || 0), 0), n: log.length };
  }).sort((a, b) => b.gained - a.gained);
  el.innerHTML = `
    <div class="pg-head"><div><h2>✨ نقاط طلابي</h2><p class="pg-sub">رصيد وسجل نقاط طلاب مجموعاتك</p></div>
      <button class="btn btn-primary btn-sm" data-go-praise>🌟 ثناء على طالب</button></div>
    <div class="kpi-grid">
      <div class="kpi"><span class="ico">🧑‍🎓</span><div class="v num">${rows.length}</div><div class="l">طالب</div></div>
      <div class="kpi is-ok"><span class="ico">✨</span><div class="v num">${rows.reduce((a, r) => a + r.gained, 0)}</div><div class="l">إجمالي النقاط</div></div>
      <div class="kpi"><span class="ico">🌟</span><div class="v num">${rows.reduce((a, r) => a + r.mine, 0)}</div><div class="l">منك إنت</div></div>
    </div>
    ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>#</th><th>الطالب</th><th>الصف</th><th>الرصيد</th><th>منك</th><th>حركات</th><th></th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td class="num">${i + 1}</td><td><b>${esc(r.s.name)}</b><div class="hub-muted num">${esc(r.s.code || '')}</div></td>
        <td>${esc(r.s.grade || '—')}</td><td><b class="num">${r.gained}</b></td><td class="num">${r.mine}</td><td class="num">${r.n}</td>
        <td><button class="btn btn-primary btn-sm" data-praise="${esc(r.s.id)}">🌟 ثناء</button></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card empty"><span class="ico">🧑‍🎓</span>مفيش طلاب في مجموعاتك</div>'}`;
  el.querySelector('[data-go-praise]')?.addEventListener('click', () => { location.hash = '#praise'; });
  el.querySelectorAll('[data-praise]').forEach(b => b.onclick = async () => {
    try { const m = await import('../ui/portal/teacher-home.js'); m.openPraiseModal(b.dataset.praise, () => mountActive()); }
    catch { location.hash = '#praise'; }
  });
}