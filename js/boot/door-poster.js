// Central control room — everything live: active students today, barcode scans, sessions,
// collection, exams, points, disputes, per-teacher & per-center boards, unified activity feed.
// Assistant → his teacher's scope. Admin → all teachers or one selected. Focus mode for wall screens.
import { initCore, initDatabase, applyBranding } from '../core/init.js';
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { register, unregister } from '../core/scheduler.js';
import { pageUrl, indexUrl } from '../core/paths.js';
import { groupsInScope } from '../domain/assignments.js';
import * as ops from '../domain/ops.js';
import * as attendance from '../domain/attendance.js';
import * as money from '../domain/money.js';
import { fmt12, toMin } from '../domain/schedule.js';
import { esc } from '../ui/components/modal.js';

const CLOCK = 'dp-clock', FEED = 'dp-feed';
const state = { teacher: '', center: '', focus: false, feed: 'all' };
let user = null, lastPaint = 0;
const pad = n => String(n).padStart(2, '0');
const fmt = n => Number(n || 0).toLocaleString('en-US');
const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const dayOf = t => { const d = new Date(t || 0); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const clock = t => { const d = new Date(t || 0); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };

window._pageReady = true;
main().catch(err => {
  document.getElementById('dpRoot').innerHTML = `<div class="dp-gate"><h1>⚠️ مشكلة في التحميل</h1><p>${esc(err?.message || err)}</p><a class="dp-btn" href="${indexUrl()}">الرئيسية</a></div>`;
});

async function main(){
  initCore(); await initDatabase(); await applyBranding();
  user = auth.getCurrentUser();
  const root = document.getElementById('dpRoot');
  if(!user || !['admin', 'assistant', 'teacher'].includes(user.role)){
    root.innerHTML = `<div class="dp-gate"><h1>🖥️ غرفة المتابعة المركزية</h1><p>الشاشة دي بتعرض كل بيانات المنصة لايف — لازم تكون مسجّل دخول كموظف على الجهاز ده الأول.</p>
      <div class="dp-gateacts"><a class="dp-btn" href="${indexUrl()}">🔑 تسجيل الدخول</a><a class="dp-btn ghost" href="${pageUrl('assistant.html')}">🛠️ لوحة الأسست</a></div></div>`;
    return;
  }
  const params = new URLSearchParams(location.search);
  state.teacher = params.get('teacher') || '';
  state.center = params.get('center') || '';
  state.focus = params.get('focus') === '1';
  buildControls();
  paint();
  register(CLOCK, tick, 1000);
  register(FEED, paint, 12000, { skipHidden: true });
  addEventListener('pagehide', () => { unregister(CLOCK); unregister(FEED); }, { once: true });
}

function buildControls(){
  const box = document.getElementById('dpFilters');
  if(!box) return;
  const isAdmin = user.role === 'admin';
  const teachers = isAdmin ? repo.query('users', u => u.role === 'teacher' && u.active !== false) : [];
  const centers = [...new Set(groupsInScope(user).map(g => g.center).filter(Boolean))];
  box.innerHTML = `
    ${isAdmin ? `<select class="dp-sel" id="dpTeacher"><option value="">🧑‍🏫 كل الأساتذة</option>${teachers.map(t => `<option value="${esc(t.id)}" ${state.teacher === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : ''}
    <select class="dp-sel" id="dpCenter"><option value="">🏢 كل السناتر</option>${centers.map(c => `<option ${state.center === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <button class="dp-btn ghost" id="dpFocus" title="وضع التركيز">${state.focus ? '📊 كل التفاصيل' : '🎯 وضع التركيز'}</button>`;
  document.getElementById('dpTeacher')?.addEventListener('change', e => { state.teacher = e.target.value; paint(); });
  document.getElementById('dpCenter')?.addEventListener('change', e => { state.center = e.target.value; paint(); });
  document.getElementById('dpFocus')?.addEventListener('click', () => {
    state.focus = !state.focus;
    document.getElementById('dpFocus').textContent = state.focus ? '📊 كل التفاصيل' : '🎯 وضع التركيز';
    paint();
  });
  document.getElementById('dpFull')?.addEventListener('click', () => {
    if(document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  });
  document.getElementById('dpRefresh')?.addEventListener('click', paint);
}

/* ---------------- data collection ---------------- */
function collect(){
  const d = todayISO();
  let groups = groupsInScope(user);
  if(state.teacher) groups = groups.filter(g => g.teacherId === state.teacher);
  if(state.center) groups = groups.filter(g => (g.center || '') === state.center);
  const gids = new Set(groups.map(g => g.id));
  const studentIds = new Set(); groups.forEach(g => (g.studentIds || []).forEach(s => studentIds.add(s)));
  const inScope = gid => !gid || gids.has(gid);
  const mine = sid => studentIds.has(sid);
  const todayAt = t => dayOf(t) === d;

  const ins = repo.list('checkIns').filter(c => c.date === d && gids.has(c.groupId));
  const scannedStudents = new Set(ins.map(c => c.studentId));
  const pays = repo.list('payments').filter(p => todayAt(p.at) && gids.has(p.groupId));
  const attempts = repo.list('examAttempts').filter(a => todayAt(a.at) && gids.has(a.groupId));
  const chs = repo.list('challengeAttempts').filter(a => todayAt(a.at) && mine(a.studentId));
  const pts = repo.list('manualPoints').filter(p => todayAt(p.at) && mine(p.studentId) && p.points > 0);
  const orders = repo.list('storeOrders').filter(o => todayAt(o.at) && mine(o.studentId));
  const disp = repo.list('disputes').filter(x => todayAt(x.at) && (gids.has(x.groupId) || x.type === 'group'));
  const reqs = repo.list('requests').filter(r => todayAt(r.at));
  const bcs = repo.list('barcodeRequests').filter(b => todayAt(b.at) && mine(b.studentId));
  const lps = repo.list('leaderPayments').filter(p => todayAt(p.at) && gids.has(p.groupId));
  const atts = repo.list('attendance').filter(a => a.date === d && gids.has(a.groupId));
  const approved = atts.filter(a => a.status === 'approved');
  const schedChanges = repo.list('scheduleChangeLog').filter(s => todayAt(s.at) && (inScope(s.a?.gid) || inScope(s.b?.gid)));

  // active students = anyone who did anything today
  const active = new Set();
  ins.forEach(c => active.add(c.studentId));
  attempts.forEach(a => active.add(a.studentId));
  chs.forEach(a => active.add(a.studentId));
  pts.forEach(p => active.add(p.studentId));
  orders.forEach(o => active.add(o.studentId));
  disp.forEach(x => active.add(x.studentId));
  bcs.forEach(b => active.add(b.studentId));

  let brief = { today: [], next: null, pending: {}, pendingTotal: 0, collectedToday: 0, arrears: 0 };
  try { brief = ops.briefing(user); } catch {}
  let today = brief.today.filter(s => gids.has(s.group.id));
  const live = today.filter(s => s.status === 'live');
  const next = today.filter(s => s.status === 'upcoming');
  const done = today.filter(s => s.status === 'done');
  const cancelled = today.filter(s => s.status === 'cancelled');

  let attPresent = 0, attTotal = 0;
  for(const a of approved) for(const r of (a.records || [])){ if(!mine(r.studentId)) continue; attTotal++; if(r.status !== 'absent') attPresent++; }

  // unified feed
  const feed = [];
  ins.forEach(c => feed.push({ at: c.at, ico: c.via === 'self' ? '📱' : '🚪', kind: 'scan', text: (repo.get('users', c.studentId)?.name || 'طالب') + ' حضّر', sub: repo.get('groups', c.groupId)?.name || '', tone: 'ok' }));
  pays.forEach(p => feed.push({ at: p.at, ico: '💵', kind: 'pay', text: 'دفعة ' + fmt(p.amount) + ' ج', sub: (repo.get('users', p.studentId)?.name || '') + ' · ' + (repo.get('groups', p.groupId)?.name || ''), tone: 'ok' }));
  attempts.forEach(a => feed.push({ at: a.at, ico: '📝', kind: 'exam', text: 'تسليم امتحان' + (a.refType === 'practice' ? ' (تدريب)' : ''), sub: (repo.get('users', a.studentId)?.name || '') + ' · ' + a.examTitle + (a.status === 'released' ? ' · ' + a.pct + '%' : ''), tone: a.autoSubmitted ? 'bad' : 'info' }));
  chs.forEach(a => feed.push({ at: a.at, ico: '🎮', kind: 'game', text: 'تحدي ' + a.correct + '/' + a.total, sub: repo.get('users', a.studentId)?.name || '', tone: 'info' }));
  pts.forEach(p => feed.push({ at: p.at, ico: '✨', kind: 'points', text: '+' + p.points + ' نقطة', sub: (repo.get('users', p.studentId)?.name || '') + ' · ' + (p.reason || ''), tone: 'ok' }));
  orders.forEach(o => feed.push({ at: o.at, ico: '🎁', kind: 'store', text: 'طلب استبدال: ' + o.title, sub: repo.get('users', o.studentId)?.name || '', tone: 'warn' }));
  disp.forEach(x => feed.push({ at: x.at, ico: '⚖️', kind: 'dispute', text: 'اعتراض ' + (x.typeLabel || x.type), sub: x.studentName || '', tone: 'warn' }));
  reqs.forEach(r => feed.push({ at: r.at, ico: '📝', kind: 'request', text: 'طلب تسجيل: ' + r.name, sub: r.grade || '', tone: 'warn' }));
  bcs.forEach(b => feed.push({ at: b.at, ico: '🏷️', kind: 'barcode', text: 'طلب باركود', sub: b.studentName || '', tone: 'warn' }));
  lps.forEach(p => feed.push({ at: p.at, ico: '👑', kind: 'leader', text: 'بلاغ دفعة من ليدر ' + fmt(p.amount) + ' ج', sub: repo.get('users', p.studentId)?.name || '', tone: 'warn' }));
  approved.forEach(a => feed.push({ at: a.updatedAt || a.at || Date.now(), ico: '✅', kind: 'att', text: 'اعتماد حضور ' + a.groupName, sub: (a.records || []).filter(r => r.status !== 'absent').length + ' حاضر', tone: 'ok' }));
  schedChanges.forEach(s => feed.push({ at: s.at, ico: '🗓️', kind: 'sched', text: 'تغيير موعد', sub: repo.get('groups', s.a?.gid)?.name || '', tone: 'info' }));
  feed.sort((a, b) => (b.at || 0) - (a.at || 0));

  // hourly activity (last 12h)
  const nowH = new Date().getHours();
  const hourly = [];
  for(let i = 11; i >= 0; i--){
    const h = (nowH - i + 24) % 24;
    const n = feed.filter(f => new Date(f.at).getHours() === h && dayOf(f.at) === d).length;
    hourly.push({ h, n });
  }
  // top active students
  const perStudent = new Map();
  for(const f of feed){
    const sid = f.kind === 'scan' ? null : null;
  }
  const counts = new Map();
  const bump = sid => { if(sid && mine(sid)) counts.set(sid, (counts.get(sid) || 0) + 1); };
  ins.forEach(c => bump(c.studentId)); attempts.forEach(a => bump(a.studentId)); chs.forEach(a => bump(a.studentId));
  pts.forEach(p => bump(p.studentId)); orders.forEach(o => bump(o.studentId));
  const top = [...counts.entries()].map(([sid, n]) => ({ s: repo.get('users', sid), n })).filter(x => x.s).sort((a, b) => b.n - a.n).slice(0, 10);

  // per-teacher board
  const teacherIds = [...new Set(groups.map(g => g.teacherId).filter(Boolean))];
  const teachers = teacherIds.map(tid => {
    const t = repo.get('users', tid); if(!t) return null;
    const gs = groups.filter(g => g.teacherId === tid);
    const ids = new Set(); gs.forEach(g => (g.studentIds || []).forEach(s => ids.add(s)));
    const tIns = ins.filter(c => gs.some(g => g.id === c.groupId));
    const tPays = pays.filter(p => gs.some(g => g.id === p.groupId));
    let p2 = 0, t2 = 0;
    for(const a of approved.filter(x => gs.some(g => g.id === x.groupId))) for(const r of (a.records || [])){ t2++; if(r.status !== 'absent') p2++; }
    const liveNow = live.filter(s => s.group.teacherId === tid).length;
    return { t, groups: gs.length, students: ids.size, scans: tIns.length, active: new Set(tIns.map(c => c.studentId)).size, collected: tPays.reduce((s, p) => s + (Number(p.amount) || 0), 0), attPct: t2 ? Math.round(p2 * 100 / t2) : 0, live: liveNow };
  }).filter(Boolean).sort((a, b) => b.collected - a.collected);

  // per-center board
  const centerNames = [...new Set(groups.map(g => g.center).filter(Boolean))];
  const centersBoard = centerNames.map(name => {
    const gs = groups.filter(g => (g.center || '') === name);
    const ids = new Set(); gs.forEach(g => (g.studentIds || []).forEach(s => ids.add(s)));
    const cIns = ins.filter(c => gs.some(g => g.id === c.groupId));
    const cPays = pays.filter(p => gs.some(g => g.id === p.groupId));
    return { name, groups: gs.length, students: ids.size, scans: cIns.length, collected: cPays.reduce((s, p) => s + (Number(p.amount) || 0), 0), live: live.filter(s => (s.group.center || '') === name).length };
  }).sort((a, b) => b.scans - a.scans);

  return {
    d, groups, studentIds, ins, scannedStudents, active, pays, attempts, chs, pts, orders, disp, reqs, bcs, lps,
    live, next, done, cancelled, brief, feed, hourly, top, teachers, centersBoard,
    attPct: attTotal ? Math.round(attPresent * 100 / attTotal) : 0,
    collected: pays.reduce((s, p) => s + (Number(p.amount) || 0), 0),
    pointsGiven: pts.reduce((s, p) => s + p.points, 0)
  };
}

/* ---------------- paint ---------------- */
function paint(){
  const root = document.getElementById('dpRoot');
  if(!root) return;
  const D = collect();
  lastPaint = Date.now();
  const brand = window.EduFlow?.brand || {};
  const scopeLabel = state.teacher ? (repo.get('users', state.teacher)?.name || 'أستاذ') : (user.role === 'admin' ? 'كل الأساتذة' : 'أستاذك');
  const totalStudents = D.studentIds.size;
  const scanPct = totalStudents ? Math.round(D.scannedStudents.size * 100 / totalStudents) : 0;
  const activePct = totalStudents ? Math.round(D.active.size * 100 / totalStudents) : 0;

  const kpis = [
    ['🟢', D.active.size, 'طالب نشط النهاردة', activePct + '% من ' + totalStudents, 'ok'],
    ['📸', D.ins.length, 'باركود اتسكان', D.scannedStudents.size + ' طالب فريد · ' + scanPct + '%', 'ok'],
    ['📊', D.attPct + '%', 'نسبة الحضور المعتمد', D.live.length + ' حصة شغالة', ''],
    ['💵', fmt(D.collected), 'محصّل النهاردة (ج)', D.pays.length + ' دفعة', 'ok'],
    ['📝', D.attempts.length, 'امتحان اتسلّم', D.attempts.filter(a => a.status === 'released').length + ' ظهرت نتيجته', ''],
    ['✨', fmt(D.pointsGiven), 'نقاط ممنوحة', D.pts.length + ' حركة', ''],
    ['🎮', D.chs.length, 'تحدي اتلعب', '', ''],
    ['🎁', D.orders.length, 'طلب استبدال', D.orders.filter(o => o.status === 'pending').length + ' مستني', D.orders.filter(o => o.status === 'pending').length ? 'warn' : ''],
    ['⚖️', D.disp.length, 'اعتراض جديد', D.disp.filter(x => x.status === 'pending').length + ' مستني', D.disp.filter(x => x.status === 'pending').length ? 'warn' : ''],
    ['📥', D.reqs.length, 'طلب تسجيل', D.reqs.filter(r => r.status === 'pending').length + ' مستني', D.reqs.filter(r => r.status === 'pending').length ? 'warn' : ''],
    ['🏷️', D.bcs.length, 'طلب باركود', '', ''],
    ['🗓️', D.done.length + '/' + (D.live.length + D.next.length + D.done.length), 'حصص خلصت', D.cancelled.length + ' ملغية', '']
  ];

  root.innerHTML = `
    <div class="dp-scopebar">
      <span class="dp-scope">👁 النطاق: <b>${esc(scopeLabel)}</b>${state.center ? ' · 🏢 ' + esc(state.center) : ''}</span>
      <span class="dp-scope num">${D.groups.length} مجموعة · ${totalStudents} طالب</span>
      <span class="dp-updated">آخر تحديث <b class="num" id="dpAgo">الآن</b></span>
    </div>

    <div class="dp-kpirow">${kpis.map(([ico, v, label, sub, tone]) => `
      <div class="dp-kpi ${tone}"><span class="dp-kico">${ico}</span><b class="num">${v}</b><small>${label}</small>${sub ? `<em class="num">${sub}</em>` : ''}</div>`).join('')}</div>

    <section class="dp-live">
      <div class="dp-sechead"><span class="dp-pulse"></span><b>الحصص الشغالة دلوقتي</b><span class="dp-count num">${D.live.length}</span></div>
      ${D.live.length ? `<div class="dp-livegrid">${D.live.map(s => {
        const w = attendance.sessionWindow(s.group.id, D.d);
        const gi = D.ins.filter(c => c.groupId === s.group.id);
        const total = (s.group.studentIds || []).length;
        const pct = total ? Math.round(gi.length * 100 / total) : 0;
        const t = repo.get('users', s.group.teacherId);
        const att = attendance.attendanceFor(s.group.id, D.d);
        return `<article class="dp-card is-live">
          <div class="dp-chead"><b>${esc(s.group.name)}</b><span class="dp-time num">${fmt12(s.time)}</span></div>
          <div class="dp-csub">${esc(s.group.center || '')} · ${esc(t?.name || '')}${att ? ` · <span class="dp-att ${att.status === 'approved' ? 'ok' : 'warn'}">${att.status === 'approved' ? 'معتمد ✅' : 'مستني اعتماد'}</span>` : ''}</div>
          <div class="dp-ring" style="--p:${pct}"><b class="num">${pct}%</b><small>حضروا</small></div>
          <div class="dp-cnums"><span class="num">${gi.length}</span> من <span class="num">${total}</span> طالب</div>
          ${w ? `<div class="dp-win"><i data-winbar data-start="${w.start}" data-end="${w.end}"></i></div><div class="dp-csub">نافذة الحضور ±15 دقيقة</div>` : ''}
          ${gi.length ? `<div class="dp-minifeed">${gi.slice(-4).reverse().map(c => `<span>${esc((repo.get('users', c.studentId)?.name || '').split(' ')[0])} <b class="num">${clock(c.at)}</b>${c.via === 'self' ? '📱' : '🚪'}</span>`).join('')}</div>` : ''}
        </article>`;
      }).join('')}</div>` : `<div class="dp-idle"><span>🌙</span><b>مفيش حصص شغالة دلوقتي</b><p>أول ما حصة تبدأ هتظهر هنا تلقائي.</p></div>`}
    </section>

    ${state.focus ? '' : `
    <div class="dp-cols">
      <div class="dp-col">
        <div class="dp-box">
          <div class="dp-sechead"><b>⏭️ الجاية النهاردة</b><span class="dp-count num">${D.next.length}</span></div>
          ${D.next.length ? D.next.map(s => {
            const target = new Date(s.date + 'T' + s.time + ':00').getTime();
            return `<div class="dp-nextrow"><div><b>${esc(s.group.name)}</b><div class="dp-csub num">${fmt12(s.time)} · ${esc(s.group.center || '')} · ${s.students} طالب</div></div><span class="dp-cd num" data-countdown="${target}">--:--:--</span></div>`;
          }).join('') : '<div class="dp-csub" style="padding:10px">مفيش حصص جاية النهاردة</div>'}
        </div>
        ${(D.brief.pendingTotal || D.brief.pending?.settle) ? `<div class="dp-box dp-alerts">
          <div class="dp-sechead"><b>⏳ محتاجة قرار</b></div>
          ${[['attendance', '📸 حضور مستني اعتماد'], ['settle', '🌙 حصص محتاجة تسوية'], ['requests', '📝 طلبات تسجيل'], ['disputes', '⚖️ اعتراضات'], ['leaderPayments', '👑 بلاغات ليدر'], ['barcode', '🏷️ طلبات باركود'], ['store', '🎁 طلبات استبدال']]
            .filter(([k]) => D.brief.pending?.[k]).map(([k, l]) => `<div class="dp-alertrow"><span>${l}</span><b class="num">${D.brief.pending[k]}</b></div>`).join('')}
        </div>` : ''}
        <div class="dp-box">
          <div class="dp-sechead"><b>📈 النشاط آخر 12 ساعة</b><span class="dp-count num">${D.feed.length} حدث</span></div>
          <div class="dp-bars">${D.hourly.map(x => { const max = Math.max(1, ...D.hourly.map(y => y.n)); return `<div class="dp-bar" title="${pad(x.h)}:00 — ${x.n} حدث"><i style="height:${Math.max(3, x.n * 100 / max)}%"></i><span class="num">${pad(x.h)}</span></div>`; }).join('')}</div>
        </div>
        ${D.top.length ? `<div class="dp-box">
          <div class="dp-sechead"><b>🏆 الأكثر نشاطاً النهاردة</b></div>
          ${D.top.map((x, i) => `<div class="dp-toprow"><span class="dp-rank num">${['🥇', '🥈', '🥉'][i] || i + 1}</span><div><b>${esc(x.s.name)}</b><div class="dp-csub num">${esc(x.s.code || '')}</div></div><b class="num">${x.n}</b></div>`).join('')}
        </div>` : ''}
      </div>

      <div class="dp-col">
        <div class="dp-box dp-feedbox">
          <div class="dp-sechead"><b>📡 فيد الأحداث لايف</b><span class="dp-count num">${D.feed.length}</span></div>
          <div class="dp-feedtabs">${[['all', 'الكل'], ['scan', '📸 حضور'], ['pay', '💵 تحصيل'], ['exam', '📝 امتحانات'], ['points', '✨ نقاط'], ['warn', '⚠️ مستني']].map(([k, l]) => `<button class="dp-ft ${state.feed === k ? 'on' : ''}" data-feed="${k}">${l}</button>`).join('')}</div>
          <div class="dp-feed">${(() => {
            let f = D.feed;
            if(state.feed === 'warn') f = f.filter(x => x.tone === 'warn');
            else if(state.feed !== 'all') f = f.filter(x => x.kind === state.feed);
            return f.length ? f.slice(0, 40).map(x => `<div class="dp-feedrow ${x.tone}"><span class="dp-fico">${x.ico}</span><div><b>${esc(x.text)}</b><div class="dp-csub">${esc(x.sub)}</div></div><span class="num">${clock(x.at)}</span></div>`).join('') : '<div class="dp-csub" style="padding:12px">مفيش أحداث في الفلتر ده</div>';
          })()}</div>
        </div>
      </div>
    </div>

    ${user.role === 'admin' && D.teachers.length ? `<section class="dp-board">
      <div class="dp-sechead"><b>🧑‍🏫 لوحة الأساتذة</b><span class="dp-count num">${D.teachers.length}</span></div>
      <div class="dp-boardgrid">${D.teachers.map(x => `<div class="dp-tcard ${x.live ? 'has-live' : ''}">
        <div class="dp-chead"><b>${esc(x.t.name)}</b>${x.live ? `<span class="dp-livebadge">🟢 ${x.live} شغالة</span>` : ''}</div>
        <div class="dp-csub">${esc(x.t.subject || '—')}</div>
        <div class="dp-tstats">
          <div><span>مجموعات</span><b class="num">${x.groups}</b></div>
          <div><span>طلاب</span><b class="num">${x.students}</b></div>
          <div><span>سكان</span><b class="num">${x.scans}</b></div>
          <div><span>حضور</span><b class="num">${x.attPct}%</b></div>
        </div>
        <div class="dp-tmoney">محصّل النهاردة <b class="num">${fmt(x.collected)}</b> ج</div>
        <button class="dp-btn ghost sm" data-pick-teacher="${esc(x.t.id)}">🔍 ركّز عليه</button>
      </div>`).join('')}</div>
    </section>` : ''}

    ${D.centersBoard.length ? `<section class="dp-board">
      <div class="dp-sechead"><b>🏢 السناتر</b><span class="dp-count num">${D.centersBoard.length}</span></div>
      <div class="dp-boardgrid">${D.centersBoard.map(c => `<div class="dp-tcard ${c.live ? 'has-live' : ''}">
        <div class="dp-chead"><b>🏢 ${esc(c.name)}</b>${c.live ? `<span class="dp-livebadge">🟢 ${c.live}</span>` : ''}</div>
        <div class="dp-tstats">
          <div><span>مجموعات</span><b class="num">${c.groups}</b></div>
          <div><span>طلاب</span><b class="num">${c.students}</b></div>
          <div><span>سكان</span><b class="num">${c.scans}</b></div>
          <div><span>محصّل</span><b class="num">${fmt(c.collected)}</b></div>
        </div>
        <button class="dp-btn ghost sm" data-pick-center="${esc(c.name)}">🔍 ركّز عليه</button>
      </div>`).join('')}</div>
    </section>` : ''}
    `}
    <footer class="dp-foot">
      <span>${esc(brand.name || 'EduFlow')} · ${esc(brand.company || 'Habbash Group')}</span>
      <span>الشاشة بتتحدّث لوحدها كل 12 ثانية · دعم <b class="num">${esc(brand.supportPhone || '01505497845')}</b></span>
    </footer>`;

  root.querySelectorAll('[data-feed]').forEach(b => b.onclick = () => { state.feed = b.dataset.feed; paint(); });
  root.querySelectorAll('[data-pick-teacher]').forEach(b => b.onclick = () => { state.teacher = b.dataset.pickTeacher; buildControls(); paint(); });
  root.querySelectorAll('[data-pick-center]').forEach(b => b.onclick = () => { state.center = b.dataset.pickCenter; buildControls(); paint(); });
  tick();
}
function tick(){
  const t = document.getElementById('dpTime');
  if(!t) return unregister(CLOCK);
  const d = new Date();
  t.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  const ago = document.getElementById('dpAgo');
  if(ago){ const s = Math.floor((Date.now() - lastPaint) / 1000); ago.textContent = s < 5 ? 'الآن' : 'من ' + s + 'ث'; }
  document.querySelectorAll('[data-countdown]').forEach(el => {
    const s = Math.max(0, Math.floor((Number(el.dataset.countdown) - Date.now()) / 1000));
    el.textContent = pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
  });
  document.querySelectorAll('[data-winbar]').forEach(el => {
    const start = Number(el.dataset.start), end = Number(el.dataset.end);
    const n = new Date(); const m = n.getHours() * 60 + n.getMinutes();
    el.style.width = Math.max(0, Math.min(100, (m - start) * 100 / Math.max(1, end - start))) + '%';
  });
}
