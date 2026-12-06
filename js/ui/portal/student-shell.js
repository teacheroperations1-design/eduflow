// Student shell — settings resolves through 3 fallbacks so it can never be dead.
// Leader section only for an explicitly assigned leader.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { safeMount } from '../../boot/common-page.js';
import * as points from '../../domain/points.js';

const BASE = [
  { id: 'home', icon: '🏠', label: 'الرئيسية', mod: './student-home.js', fns: ['mountStudentHome'] },
  { id: 'attendance', icon: '📸', label: 'حضوري', mod: './portal-content.js', fns: ['mountAttendanceView'] },
  { id: 'grades', icon: '📊', label: 'درجاتي', mod: './portal-content.js', fns: ['mountGradesView'] },
  { id: 'exams', icon: '📝', label: 'امتحاناتي', mod: './learn-pages.js', fns: ['mountExamsPage', 'mountStudentExams'] },
  { id: 'myschedule', icon: '🗓️', label: 'جدولي', mod: './learn-pages.js', fns: ['mountMySchedule', 'mountSchedulePage'] },
  { id: 'posts', icon: '📋', label: 'السبورات', mod: './portal-content.js', fns: ['mountPostsView'] },
  { id: 'payments', icon: '💰', label: 'مدفوعاتي', mod: './portal-content.js', fns: ['mountPaymentsView'] },
  { id: 'points', icon: '✨', label: 'نقاطي', local: 'points' },
  { id: 'store', icon: '🎁', label: 'المتجر', mod: '../store/store-hub.js', fns: ['mountStudentStore', 'mountStoreHub'] },
  { id: 'challenges', icon: '🎮', label: 'التحديات', mod: '../challenges/challenges.js', fns: ['mountChallenge', 'mountChallenges', 'mountStudentChallenges'] },
  { id: 'teachers', icon: '🧑‍🏫', label: 'أساتذتي', mod: './learn-pages.js', fns: ['mountTeachersPage'] },
  { id: 'settings', icon: '⚙️', label: 'إعداداتي', chain: [
      { mod: './portal-content.js', fns: ['mountAccountSettings'] },
      { mod: './settings-page.js', fns: ['mountSettingsPage', 'mountStudentSettings'] }
    ] }
];
const LEADER = { id: 'leader', icon: '👑', label: 'الليدر', mod: './leader-panel.js', fns: ['mountLeaderPanel'] };
let me = null, sections = [], active = 'home', mounting = false, timer = 0;
const root = () => document.getElementById('sectionRoot');
const fmt = n => Number(n || 0).toLocaleString('en-US');
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const myGroups = sid => repo.list('groups').filter(g => Array.isArray(g.studentIds) && g.studentIds.map(String).includes(String(sid)));
export function leaderGroupsOf(sid){ return sid ? repo.list('groups').filter(g => String(g.leaderId || '') === String(sid)) : []; }
function buildSections(){
  const lead = leaderGroupsOf(me.id);
  sections = lead.length ? [...BASE.slice(0, 8), LEADER, ...BASE.slice(8)] : [...BASE];
  return lead;
}
export async function mountStudentShell(el, opts = {}){
  me = opts.user || auth.getCurrentUser();
  if(!me){ el.innerHTML = '<div class="card empty">سجّل دخول الأول</div>'; return; }
  if(me.role !== 'student'){
    el.innerHTML = `<div class="card empty"><span class="ico">🎓</span>الحساب ده مش طالب.<div style="margin-top:12px"><a class="btn btn-primary" href="${pageUrl(auth.routeFor(me.role).replace(/^pages\//, ''))}">افتح لوحتك</a></div></div>`;
    return;
  }
  buildSections(); buildNav();
  addEventListener('hashchange', fromHash);
  ['users:changed','groups:changed','assignment:changed','attendance:checkin','attendance:pending','payment:recorded','cycle:changed','grades:approved','content:changed','points:added','store:changed','disputes:changed','sync:remote']
    .forEach(ev => EventBus.subscribe(ev, () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if(document.querySelector('.efx-backdrop')) return;
        const before = sections.some(s => s.id === 'leader');
        buildSections();
        if(before !== sections.some(s => s.id === 'leader')){ buildNav(); if(active === 'leader' && !sections.some(s => s.id === 'leader')){ location.hash = '#home'; return; } }
        mountActive();
      }, 500);
    }));
  await fromHash();
}
function buildNav(){
  const nav = document.getElementById('sideNav'); if(!nav) return;
  const gs = myGroups(me.id), lead = leaderGroupsOf(me.id);
  nav.innerHTML = `<div class="sd-navhead"><b>${esc(me.name)}</b><span class="num">${esc(me.code || '')}</span>${gs.length ? `<em>${gs.length} مجموعة</em>` : '<em class="warn">مفيش مجموعة</em>'}${lead.length ? `<em class="crown">👑 ليدر ${lead.length}</em>` : ''}</div>` +
    sections.map(s => `<button class="sd-nav" data-nav="${s.id}" title="${esc(s.label)}"><span>${s.icon}</span><b>${esc(s.label)}</b>${s.id === 'leader' ? '<i class="sd-crown">👑</i>' : ''}</button>`).join('');
  nav.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => { location.hash = '#' + b.dataset.nav; });
}
async function fromHash(){
  let id = (location.hash || '#home').slice(1);
  if(id === 'leader' && !sections.some(s => s.id === 'leader')){ toast.info('قسم الليدر بيظهر بس لو تيم الأستاذ عيّنك ليدر 👑'); id = 'home'; location.hash = '#home'; }
  active = sections.some(s => s.id === id) ? id : 'home';
  await mountActive();
}
async function tryChain(el, list, opts){
  for(const item of list){
    try {
      const mod = await import(item.mod);
      const fn = item.fns.map(n => mod[n]).find(f => typeof f === 'function');
      if(fn){ await safeMount('قسم', fn, el, opts); return true; }
      console.error('[shell] الملف اتحمّل بس مفيش تصدير مطابق:', item.mod, 'المطلوب:', item.fns, 'الموجود:', Object.keys(mod));
    } catch(e){ console.error('[shell] فشل تحميل', item.mod, '→', e?.message || e); }
  }
  return false;
}
async function mountActive(){
  if(mounting || !me) return;
  mounting = true;
  try {
    document.dispatchEvent(new CustomEvent('ef:section-change'));
    const sec = sections.find(s => s.id === active) || sections[0];
    document.querySelectorAll('.sd-nav').forEach(b => b.classList.toggle('active', b.dataset.nav === active));
    const t = document.getElementById('pageTitle'); if(t) t.textContent = sec.icon + ' ' + sec.label;
    const el = root(); if(!el) return;
    el.innerHTML = '<div class="card"><div class="skeleton" style="height:20px;width:40%;margin-bottom:12px"></div><div class="skeleton" style="height:120px"></div></div>';
    const opts = { user: me, studentId: me.id, sid: me.id, onChanged: () => mountActive() };
    if(sec.local === 'points'){ await safeMount(sec.label, () => pointsView(el), el); return; }
    const chain = sec.chain || [{ mod: sec.mod, fns: sec.fns }];
    const ok = await tryChain(el, chain, opts);
    if(!ok) await safeMount(sec.label, () => fallback(el, sec), el);
  } finally { mounting = false; }
}
function pointsView(el){
  const bal = points.pointsBalance(me.id);
  const log = repo.query('manualPoints', p => p.studentId === me.id).sort((a, b) => (b.at || 0) - (a.at || 0));
  const orders = repo.query('storeOrders', o => o.studentId === me.id).sort((a, b) => (b.at || 0) - (a.at || 0));
  const gained = log.filter(p => p.points > 0).reduce((s, p) => s + num(p.points), 0);
  const spent = orders.filter(o => ['approved', 'delivered'].includes(o.status)).reduce((s, o) => s + num(o.points), 0);
  const all = repo.query('users', u => u.role === 'student' && u.active !== false).map(u => ({ u, p: points.pointsBalance(u.id) })).sort((a, b) => b.p - a.p);
  const rank = all.findIndex(x => x.u.id === me.id) + 1;
  el.innerHTML = `
    <div class="sd-hero"><div class="sd-hrow"><div class="sd-hmain">
      <div class="sd-eyebrow">✨ نقاطي</div><h2 class="num">${fmt(bal)}</h2>
      <div class="sd-sub">ترتيبك <b class="num">${rank || '—'}</b> من ${all.length}</div></div></div></div>
    <div class="kpi-grid">
      <div class="kpi is-ok"><span class="ico">⬆️</span><div class="v num">${fmt(gained)}</div><div class="l">مكتسبة</div></div>
      <div class="kpi"><span class="ico">⬇️</span><div class="v num">${fmt(spent)}</div><div class="l">مستبدلة</div></div>
      <div class="kpi"><span class="ico">🎁</span><div class="v num">${orders.length}</div><div class="l">طلب استبدال</div></div>
    </div>
    <div class="section-title">🧾 سجل النقاط</div>
    ${log.length ? `<div class="card sd-list">${log.slice(0, 40).map(p => `<div class="sd-row"><span class="chip ${p.points > 0 ? 'ok' : 'bad'} num">${p.points > 0 ? '+' : ''}${p.points}</span><div class="sd-grow"><b>${esc(p.reason || 'حركة نقاط')}</b><div class="sd-muted num">${new Date(p.at).toLocaleDateString('ar-EG')}</div></div></div>`).join('')}</div>` : '<div class="card empty">مفيش حركات</div>'}
    ${orders.length ? `<div class="section-title">🎁 طلباتي</div><div class="card sd-list">${orders.map(o => `<div class="sd-row"><span class="chip ${o.status === 'delivered' ? 'ok' : o.status === 'approved' ? 'info' : o.status === 'rejected' ? 'bad' : 'warn'}">${o.status === 'delivered' ? 'اتسلّم' : o.status === 'approved' ? 'اتقبل' : o.status === 'rejected' ? 'اترفض' : 'مستني'}</span><div class="sd-grow"><b>${esc(o.title)}</b><div class="sd-muted num">${o.points} نقطة</div></div></div>`).join('')}</div>` : ''}
    <div class="sd-acts" style="margin-top:14px"><button class="btn btn-primary" data-go-store>🎁 روح المتجر</button></div>`;
  el.querySelector('[data-go-store]')?.addEventListener('click', () => { location.hash = '#store'; });
}
function fallback(el, sec){
  const gs = myGroups(me.id);
  el.innerHTML = `<div class="card empty"><span class="ico">${sec.icon}</span><b>قسم «${esc(sec.label)}» مش متاح دلوقتي</b>
    <div class="sd-muted" style="margin-top:8px">الملف المسؤول محتاج تحديث — باقي الأقسام شغالة.</div>
    <div class="sd-acts" style="justify-content:center;margin-top:12px"><button class="btn btn-primary btn-sm" data-h>🏠 الرئيسية</button><button class="btn btn-ghost btn-sm" data-r>🔄 إعادة</button></div>
    ${gs.length ? `<div class="sd-muted" style="margin-top:10px">مجموعاتك: ${gs.map(g => esc(g.name)).join(' · ')}</div>` : ''}</div>`;
  el.querySelector('[data-h]')?.addEventListener('click', () => { location.hash = '#home'; });
  el.querySelector('[data-r]')?.addEventListener('click', () => mountActive());
}