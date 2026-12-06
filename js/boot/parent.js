// Parent dashboard boot — accepts a REAL parent, and also a student opening
// parent.html?child=<own id> (the "افتح لوحة ولي الأمر" button) so it never bounces back.
import { bootPage, safeMount, bindRefresh } from './common-page.js';
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { EventBus } from '../core/bus.js';
import { esc } from '../ui/components/modal.js';
import * as notify from '../domain/notify.js';
import { childrenOf } from '../domain/assignments.js';

const SECTIONS = [
  { group: 'المتابعة', items: [
    { id: 'home', icon: '🏠', label: 'نظرة عامة', mod: '../ui/portal/parent-home.js', fn: 'mountParentHome' },
    { id: 'attendance', icon: '📸', label: 'الحضور', mod: '../ui/portal/portal-content.js', fn: 'mountAttendanceView' },
    { id: 'grades', icon: '📊', label: 'الدرجات', mod: '../ui/portal/portal-content.js', fn: 'mountGradesView' },
    { id: 'payments', icon: '💰', label: 'المدفوعات', mod: '../ui/portal/portal-content.js', fn: 'mountPaymentsView' },
    { id: 'posts', icon: '📋', label: 'السبورات', mod: '../ui/portal/portal-content.js', fn: 'mountPostsView' }
  ]},
  { group: 'حسابي', items: [{ id: 'settings', icon: '⚙️', label: 'الإعدادات', mod: '../ui/portal/portal-content.js', fn: 'mountAccountSettings' }] }
];
let ctx = null, kids = [], active = 'home', mounting = false, timer = 0;
const root = () => document.getElementById('sectionRoot');
const flat = () => SECTIONS.flatMap(g => g.items);
window._pageReady = true;
main();
async function main(){
  ctx = await bootPage({ roles: ['parent', 'student'] });
  if(!ctx) return;
  const me = ctx.user;
  const q = new URLSearchParams(location.search);
  const asked = q.get('child') || q.get('student') || '';
  if(me.role === 'parent'){
    kids = childrenOf(me);
    if(asked && kids.some(k => k.id === asked)) kids = [repo.get('users', asked), ...kids.filter(k => k.id !== asked)];
  } else {
    // student previewing his own parent view — only himself, never another student
    const target = asked && asked === me.id ? me : me;
    kids = [repo.get('users', target.id) || me];
  }
  if(!kids.length){
    root().innerHTML = '<div class="card empty"><span class="ico">👨‍👩‍👦</span>مفيش أبناء مربوطين برقمك. كلّم تيم الأستاذ يربط رقمك في ملف الطالب.</div>';
    return;
  }
  window.__efParentKids = kids;
  window.__efParentViewer = me.role;
  fixBell(me); buildNav();
  addEventListener('hashchange', fromHash);
  bindRefresh(['users:changed','groups:changed','assignment:changed','attendance:pending','attendance:checkin','payment:recorded','grades:approved','content:changed','disputes:changed','notify:new','notify:changed','cycle:changed','ledger:refresh'], () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if(!document.querySelector('.efx-backdrop')){ mountActive(); fixBell(me); } }, 500);
  });
  await fromHash();
}
function fixBell(user){
  const bell = document.querySelector('[data-bell]'); if(!bell) return;
  const paint = () => {
    const c = notify.listFor(user).filter(n => !notify.isRead(n, user.id)).length;
    bell.innerHTML = '🔔' + (c ? `<span class="cp-badge num">${c > 99 ? '99+' : c}</span>` : '');
    bell.title = c ? c + ' إشعار جديد' : 'الإشعارات';
  };
  paint();
  EventBus.subscribe('notify:new', paint);
  EventBus.subscribe('notify:changed', paint);
}
function buildNav(){
  const nav = document.getElementById('sideNav'); if(!nav) return;
  nav.innerHTML = (kids.length ? `<div class="ps-kids">${kids.map(k => `<span class="ps-kid">${esc(k.name)}</span>`).join('')}</div>` : '') +
    SECTIONS.map(g => `<div class="ps-navgroup">${esc(g.group)}</div>${g.items.map(i => `<button class="ps-nav" data-nav="${i.id}"><span>${i.icon}</span><b>${esc(i.label)}</b></button>`).join('')}`).join('');
  nav.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => { location.hash = '#' + b.dataset.nav; });
}
async function fromHash(){ const id = (location.hash || '#home').slice(1); active = flat().some(s => s.id === id) ? id : 'home'; await mountActive(); }
async function mountActive(){
  if(mounting) return; mounting = true;
  try {
    document.dispatchEvent(new CustomEvent('ef:section-change'));
    const sec = flat().find(s => s.id === active) || flat()[0];
    document.querySelectorAll('.ps-nav').forEach(b => b.classList.toggle('active', b.dataset.nav === active));
    const t = document.getElementById('pageTitle'); if(t) t.textContent = sec.icon + ' ' + sec.label;
    const el = root(); if(!el) return;
    el.innerHTML = '<div class="card"><div class="skeleton" style="height:20px;width:40%;margin-bottom:12px"></div><div class="skeleton" style="height:120px"></div></div>';
    const opts = { user: ctx.user, kids, viewerRole: ctx.user.role, parent: true, readOnly: true };
    try { const mod = await import(sec.mod); await safeMount(sec.label, mod[sec.fn], el, opts); }
    catch(err){ await safeMount(sec.label, () => { throw err; }, el, {}); }
  } finally { mounting = false; }
}