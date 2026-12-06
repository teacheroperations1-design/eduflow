// Student home — percentage-only attendance, guaranteed horizontal countdown on phones,
// self check-in card, synced group cards, monthly attendance map, warn-date in alerts,
// goal, 6 achievements. FIXED: group-card binding + fault-report signature.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { register, unregister } from '../../core/scheduler.js';
import { pageUrl } from '../../core/paths.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { esc, openModal, textField, selectField, textareaField, modalNote, validateRequired } from '../components/modal.js';
import { groupsOfStudent } from '../../domain/assignments.js';
import * as cycles from '../../domain/cycles.js';
import * as points from '../../domain/points.js';
import * as attendance from '../../domain/attendance.js';
import * as payments from '../../domain/payments.js';
import * as profile from '../../domain/profile.js';
import * as notify from '../../domain/notify.js';
import * as ops from '../../domain/ops.js';
import * as examEngine from '../../domain/exam-engine.js';
import { leaderGroups } from '../../domain/leaders.js';
import { listPosts } from '../../domain/content.js';
import { groupCardHTML, bindGroupCards, monthMapHTML, warnInfo } from '../family/cycles-cards.js';
import { mountSelfAttendance } from '../family/self-attendance.js';
import { schedulesOf, durationOf, fmt12 } from '../../domain/schedule.js';
import { countAll, reveal, tiltAll, spotlight, parallax, ring, stagger, sound, bag } from '../components/motion.js';

const JOB = 'sd-home-clock';
const TIPS = ['الحضور في ميعادك بيديك نقاط كل حصة ✨', 'كمّل بروفايلك مرة واحدة وخد 10 نقاط 🎯', 'صندوق الحظ بيفتح بعد العصر — جرّب حظك 🎁', 'حل التحدي اليومي واكسب نقاط إضافية 🎮', 'لو غبت بالغلط، ابعت اعتراض من كارت المجموعة 📸', 'راجع سبورة الحصة قبل ما تنام 📋', 'سلسلة حضورك بتكبر كل حصة — متقطعهاش 🔥'];
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const JS_DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const greet = () => { const h = new Date().getHours(); return h < 5 ? ['🌙', 'ليلة موفقة'] : h < 12 ? ['🌅', 'صباح الخير'] : h < 17 ? ['☀️', 'نهارك سعيد'] : h < 21 ? ['🌆', 'مساء الخير'] : ['🌙', 'ليلة موفقة']; };
let fx = bag(), celebrated = false, stopSelf = null;
const state = { ym: '' };

/* ---- isolated CSS for the month map (never clashes with student-pro.css) ---- */
const MAP_CSS = `
.shm-wrap{display:flex;flex-direction:column;gap:14px}
.shm-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.shm-bar .shm-t{flex:1;min-width:150px;font-size:16px;font-weight:900;display:flex;align-items:center;gap:8px}
.shm-month{max-width:158px;padding:8px 12px;border-radius:11px;border:1px solid var(--border,rgba(148,163,184,.2));background:var(--input-bg,rgba(15,23,42,.6));color:var(--text,#f1f5f9);font-family:var(--font-en,'Poppins',monospace);font-size:13px;font-weight:700}
.shm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:13px;align-items:start}
.shm-card{background:var(--surface,rgba(30,41,59,.55));border:1px solid var(--border,rgba(148,163,184,.18));border-radius:16px;padding:15px;backdrop-filter:blur(10px)}
.shm-ch{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.shm-ch b{flex:1;min-width:120px;font-size:14px;font-weight:900;line-height:1.45}
.shm-pill{font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;font-weight:800;padding:3px 10px;border-radius:99px;background:rgba(123,123,243,.16);color:#a5a5ff}
.shm-pill.ok{background:rgba(34,197,94,.16);color:#22c55e}
.shm-pill.warn{background:rgba(245,158,11,.16);color:#f59e0b}
.shm-pill.bad{background:rgba(239,68,68,.16);color:#ef4444}
.shm-head{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:4px}
.shm-head span{font-size:8.5px;text-align:center;color:var(--muted,#94a3b8);font-weight:800}
.shm-map{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}
.shm-d{aspect-ratio:1;border-radius:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border:1px solid var(--border,rgba(148,163,184,.16));background:var(--surface-solid,#0f172a);font-size:9.5px;font-weight:800;color:var(--muted,#94a3b8);min-width:0;transition:transform .15s}
.shm-d:hover{transform:scale(1.09)}
.shm-d.blank{border:none;background:transparent}
.shm-d.has{border-color:rgba(148,163,184,.42);color:var(--text-2,#cbd5e1)}
.shm-d.p{background:linear-gradient(135deg,#22c55e,#16a34a);border-color:transparent;color:#fff}
.shm-d.a{background:linear-gradient(135deg,#ef4444,#dc2626);border-color:transparent;color:#fff}
.shm-d.w{background:rgba(245,158,11,.2);border-color:rgba(245,158,11,.45);color:#f59e0b}
.shm-d.c{background:repeating-linear-gradient(45deg,rgba(148,163,184,.16),rgba(148,163,184,.16) 3px,transparent 3px,transparent 6px);opacity:.72}
.shm-d.today{box-shadow:0 0 0 2px #a5a5ff}
.shm-d i{font-style:normal;font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;line-height:1}
.shm-d em{font-style:normal;font-size:6.5px;line-height:1;opacity:.94}
.shm-legend{display:flex;gap:9px;flex-wrap:wrap;margin-top:8px;font-size:9px;color:var(--muted,#94a3b8);font-weight:700}
.shm-legend span{display:inline-flex;align-items:center;gap:4px}
.shm-legend i{width:9px;height:9px;border-radius:3px;flex:none}
.shm-foot{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}
.shm-foot button{flex:1 1 auto;min-width:100px;padding:8px 12px;border-radius:10px;border:1px solid var(--border,rgba(148,163,184,.24));background:var(--surface-solid,#0f172a);color:var(--text-2,#cbd5e1);font-family:inherit;font-size:11px;font-weight:800;cursor:pointer;transition:.16s}
.shm-foot button:hover{border-color:#a5a5ff;color:#a5a5ff}
.shm-foot button.info{background:linear-gradient(135deg,#3b82f6,#2563eb);color:#fff;border-color:transparent}
.shm-note{font-size:10.5px;color:var(--muted,#94a3b8);line-height:1.7;margin-top:8px}
.shm-note b{color:#f59e0b}
.shm-alert{display:flex;align-items:center;gap:11px;padding:12px 15px;border-radius:14px;background:rgba(59,130,246,.1);border:1px solid rgba(59,130,246,.36);font-size:12.5px;font-weight:700;line-height:1.75;flex-wrap:wrap;color:var(--text-2,#cbd5e1)}
.shm-alert .ai{font-size:19px;flex:none}
.shm-alert .at{flex:1;min-width:160px}
.shm-alert button{flex:0 0 auto;padding:9px 15px;border-radius:10px;border:none;background:linear-gradient(135deg,#3b82f6,#2563eb);color:#fff;font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer}
@media (max-width:640px){.shm-grid{grid-template-columns:1fr}.shm-month{max-width:100%;flex:1}.shm-d em{font-size:6px}}
`;
function ensureMapCss(){ if(document.getElementById('shmCss')) return; const s = document.createElement('style'); s.id = 'shmCss'; s.textContent = MAP_CSS; document.head.appendChild(s); }

/* ---- safe local fallbacks (an older domain build can never empty the dashboard) ---- */
const myGroups = sid => {
  try { const g = groupsOfStudent(sid); if(Array.isArray(g) && g.length) return g; } catch {}
  return repo.list('groups').filter(g => Array.isArray(g.studentIds) && g.studentIds.map(String).includes(String(sid)));
};
const teamOf = g => { const t = repo.get('users', g?.teacherId); return t?.name ? 'تيم ' + t.name : 'تيم الأستاذ'; };
const safe = (fn, d) => { try { const v = fn(); return v === undefined || v === null ? d : v; } catch { return d; } };
function lastAttendance(gid, sid){
  const rows = repo.query('attendance', a => a.groupId === gid && a.status === 'approved' && (a.records || []).some(r => r.studentId === sid))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const a = rows[0];
  return a ? { date: a.date, rec: (a.records || []).find(r => r.studentId === sid) } : null;
}
function localMap(g, sid, ym){
  const [y, m] = ym.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const first = (new Date(y, m - 1, 1).getDay() + 1) % 7;
  const slots = schedulesOf(g);
  const today = iso(new Date());
  const atts = new Map(repo.query('attendance', a => a.groupId === g.id && String(a.date || '').startsWith(ym)).map(a => [a.date, a]));
  const ins = new Set(repo.query('checkIns', c => c.studentId === sid && c.groupId === g.id && String(c.date || '').startsWith(ym)).map(c => c.date));
  const cells = [];
  for(let i = 0; i < first; i++) cells.push('<div class="shm-d blank"></div>');
  for(let d = 1; d <= days; d++){
    const ds = ym + '-' + pad(d);
    const cancelled = (repo.get('cancelledSessions', 'cs_' + ds)?.groups || []).includes(g.id);
    const extra = (repo.get('dayOverrides', ds)?.extra || []).some(e => e.gid === g.id);
    const has = slots.some(s => s.day === JS_DAYS[new Date(y, m - 1, d).getDay()]) || extra;
    if(!has){ cells.push(`<div class="shm-d"><i>${d}</i></div>`); continue; }
    if(cancelled){ cells.push(`<div class="shm-d c" title="${ds} · ملغية"><i>${d}</i><em>ملغية</em></div>`); continue; }
    const a = atts.get(ds);
    const rec = (a?.records || []).find(r => r.studentId === sid);
    let cls = 'has', lbl = 'جاية';
    if(a?.status === 'approved' && rec){ cls = rec.status === 'absent' ? 'a' : 'p'; lbl = rec.status === 'absent' ? 'غايب' : 'حاضر'; }
    else if(ins.has(ds)){ cls = 'w'; lbl = 'مستني'; }
    else if(ds < today){ cls = 'w'; lbl = '—'; }
    cells.push(`<div class="shm-d ${cls} ${ds === today ? 'today' : ''}" title="${ds} · ${lbl}"><i>${d}</i><em>${lbl}</em></div>`);
  }
  return `<div class="shm-head">${['سبت','حد','اثنين','ثلاثاء','أربعاء','خميس','جمعة'].map(x => `<span>${x}</span>`).join('')}</div>
    <div class="shm-map">${cells.join('')}</div>
    <div class="shm-legend">
      <span><i style="background:#22c55e"></i>حاضر</span><span><i style="background:#ef4444"></i>غايب</span>
      <span><i style="background:rgba(245,158,11,.55)"></i>مستني</span>
      <span><i style="background:repeating-linear-gradient(45deg,#94a3b8,#94a3b8 2px,transparent 2px,transparent 4px)"></i>ملغية</span>
    </div>`;
}
const mapOf = (g, sid, ym) => { try { return monthMapHTML(g, sid, ym); } catch { return localMap(g, sid, ym); } };
const warnOf = g => safe(() => warnInfo(g), (() => {
  const key = cycles.openRangeOf(g).key;
  const v = cycles.groupSessions(g.id, key);
  const required = num(v.required, num(g.sessionsPerMonth, 8));
  const warnSession = Math.max(1, required - num(g.warnAt, 4) + 1);
  return { key, required, warnSession, held: num(v.done), date: null, reached: num(v.done) >= warnSession, remaining: Math.max(0, warnSession - num(v.done)) };
})());
/** disputes written directly — works with any domain build */
function fileDispute(p){
  const s = repo.get('users', p.studentId), g = repo.get('groups', p.groupId);
  const id = 'dp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  repo.set('disputes', id, { id, studentId: p.studentId, studentName: s?.name || '', groupId: p.groupId, groupName: g?.name || '',
    type: p.type, typeLabel: p.type === 'attendance' ? '📸 حضور' : p.type === 'payment' ? '💵 دفعة' : '⚠️ عطل في المجموعة',
    date: p.date || iso(new Date()), reason: p.reason, status: 'pending', by: p.studentId, byStudent: true, reply: '', at: Date.now(), ...(p.extra || {}) });
  const staff = new Set();
  if(g?.teacherId) staff.add(g.teacherId);
  repo.query('users', u => u.role === 'assistant' && u.active !== false && u.teacherId === g?.teacherId).forEach(u => staff.add(u.id));
  for(const uid of staff){
    const nid = 'nt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    repo.set('notifications', nid, { id: nid, targetUserId: uid,
      title: p.type === 'attendance' ? '📸 اعتراض حضور جديد' : p.type === 'payment' ? '💵 بلاغ دفعة جديد' : '⚠️ بلاغ عطل في مجموعة',
      message: (s?.name || '') + ' — ' + (g?.name || '') + ' · ' + String(p.reason).slice(0, 90),
      type: 'warning', priority: 'high', meta: { event: 'dispute:new', refId: id, groupId: g?.id, section: 'objections', url: 'pages/assistant.html#objections' },
      read: false, reads: {}, at: Date.now() });
  }
}
function faultModal(gid, sid, done){
  const g = repo.get('groups', gid);
  if(!g){ toast.error('المجموعة مش موجودة'); return; }
  openModal({ title: '⚠️ إبلاغ عن عطل — ' + g.name, wide: true, submitLabel: '📨 ابعت البلاغ',
    bodyHtml: modalNote('في حاجة غلط في بيانات المجموعة؟ بلّغ <b>' + esc(teamOf(g)) + '</b> وهيصلحها.') +
      selectField('نوع الغلطة', 'kind', [{ value: 'schedule', label: '🗓️ المواعيد غلط' }, { value: 'fee', label: '💵 الشهرية غلط' }, { value: 'grade', label: '🎓 الصف غلط' }, { value: 'center', label: '🏢 السنتر غلط' }, { value: 'squares', label: '🟩 عدد الحصص غلط' }, { value: 'other', label: '❓ حاجة تانية' }], 'schedule') +
      textareaField('اكتب الغلطة بالظبط', 'reason', 'مثال: ميعاد الحصة السبت 4 مش 5…', 3, true),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      fileDispute({ studentId: sid, groupId: gid, type: 'group', reason: '[' + d.kind + '] ' + d.reason, extra: { kind: d.kind } });
      close(true); toast.success('وصل البلاغ لـ' + teamOf(g) + ' ✅'); done?.();
    } });
}
function objModal(gid, sid, date, done){
  const g = repo.get('groups', gid);
  openModal({ title: '📸 حضرت فعلياً — ' + date, wide: true, submitLabel: '📨 ابعت الاعتراض',
    bodyHtml: modalNote('اتسجّلت <b>غايب</b> في <b>' + esc(g.name) + '</b> يوم <b class="num">' + esc(date) + '</b>.<br>لو حضرت فعلاً ابعت اعتراض و<b>' + esc(teamOf(g)) + '</b> هيراجع ويعدّل. الاعتراض على <b>آخر حصة بس</b>.') +
      textField('إثبات / ملاحظة (كنت فين، مين شافك)', 'reason', 'text', '', true) +
      textField('وقت وصولك التقريبي', 'time', 'time', ''),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      fileDispute({ studentId: sid, groupId: gid, type: 'attendance', date, reason: d.reason + (d.time ? ' — وصلت حوالي ' + d.time : '') });
      close(true); confetti(70); toast.success('وصل اعتراضك ✅'); done?.();
    } });
}

export async function mountStudentHome(el, opts = {}){
  ensureMapCss();
  fx.dispose(); fx = bag(); unregister(JOB); if(stopSelf){ stopSelf(); stopSelf = null; }
  const user = opts.user || auth.getCurrentUser();
  if(!user){ el.innerHTML = '<div class="card empty">سجّل دخول الأول</div>'; return; }
  const sid = opts.studentId || opts.sid || user.id;
  if(!state.ym) state.ym = iso(new Date()).slice(0, 7);
  const groups = myGroups(sid); const gids = groups.map(g => g.id);
  const stats = attendance.studentMonthStats(sid);
  const balance = points.pointsBalance(sid);
  const streak = attendance.studentStreak(sid);
  const alerts = groups.map(g => {
    const open = cycles.openRangeOf(g); const v = cycles.squaresView(g.id, open.key);
    const rows = payments.dueMonths(sid, g); const cur = rows.find(r => r.month === open.key) || { rem: 0, overdue: false };
    const arrears = rows.filter(r => r.overdue).reduce((s, r) => s + num(r.rem), 0);
    const w = warnOf(g);
    const warn = !v.complete && v.remaining <= v.warnAt;
    return { g, rem: num(cur.rem), arrears, warn, w, alert: (num(cur.rem) > 0 && (cur.overdue || warn)) || arrears > 0 };
  }).filter(a => a.alert);
  const due = groups.reduce((s, g) => s + payments.dueMonths(sid, g).reduce((x, r) => x + num(r.rem), 0), 0);
  const next = safe(() => ops.nextSession(user), null);
  const lead = safe(() => leaderGroups(sid), []);
  const pendingExam = safe(() => examEngine.listForStudent(sid).find(x => x.canStart), null);
  const posts = safe(() => listPosts().filter(p => gids.includes(p.groupId)).slice(0, 3), []);
  const news = safe(() => notify.listFor(user).filter(n => !n.read).slice(0, 3), []);
  const absentLast = groups.map(g => ({ g, last: lastAttendance(g.id, sid) })).filter(x => x.last?.rec?.status === 'absent');
  const openDp = repo.query('disputes', d => d.studentId === sid && d.status === 'pending');
  const [emoji, hello] = greet();
  const brand = window.EduFlow?.brand || { name: 'EduFlow', company: 'Habbash Group' };
  const weekAgo = Date.now() - 7 * 86400000;
  const weekPoints = repo.query('manualPoints', p => p.studentId === sid && p.points > 0 && p.at >= weekAgo).reduce((s, p) => s + num(p.points), 0);
  const goalPct = Math.min(100, Math.round(weekPoints * 100 / 50));
  const attempts = repo.query('examAttempts', a => a.studentId === sid);
  const avgPct = attempts.length ? Math.round(attempts.reduce((s, a) => s + num(a.pct), 0) / attempts.length) : 0;
  const perfect = repo.query('challengeAttempts', a => a.studentId === sid && a.total > 0 && a.correct === a.total).length > 0;
  const ach = [['📸', 'أول حضور', streak >= 1 || stats.present > 0, 'احضر أول حصة'], ['🔥', 'سلسلة 5', streak >= 5, '5 حصص ورا بعض'], ['💯', '100 نقطة', balance >= 100, 'اجمع 100 نقطة'], ['🎯', 'بروفايل كامل', profile.completion(user) === 100, 'كمّل بياناتك'], ['🏅', 'امتحان ناجح', attempts.some(a => a.pct >= 75), 'نجّح امتحان'], ['🌟', 'علامة كاملة', perfect, 'تحدي من غير غلطة']];
  const unlocked = ach.filter(a => a[2]).length;
  const shortcuts = [['myschedule', '🗓️', 'جدولي'], ['grades', '📊', 'درجاتي'], ['exams', '📝', 'امتحاناتي'], ['challenges', '🎮', 'تحديات'], ['store', '🎁', 'متجر'], ['posts', '📋', 'سبورات'], ['teachers', '🧑‍🏫', 'أساتذتي'], ['settings', '⚙️', 'إعدادات']];
  const weeklySessions = groups.reduce((s, g) => s + (g.schedules || []).length, 0);

  el.innerHTML = `
    <div id="sdSelf"></div>
    ${alerts.length ? `<div class="sd-alertstrip" data-reveal><span class="ico">⚠️</span>
      <div style="flex:1;min-width:180px"><b>عندك ${alerts.length} مجموعة محتاجة سداد</b><div class="sd-muted">${alerts.map(a => esc(a.g.name) + ' · ' + (a.arrears || a.rem) + ' ج' + (a.warn ? ' (إنذار' + (a.w?.date ? ' ' + a.w.date : '') + ')' : '')).join(' · ')}</div></div>
      <button class="btn btn-danger btn-sm" data-scroll-groups>شوف التفاصيل ↓</button></div>` : ''}
    ${absentLast.length ? `<div class="shm-alert" data-reveal><span class="ai">📸</span>
      <div class="at"><b>اتسجّلت غايب في ${absentLast.length} حصة</b> — ${absentLast.map(x => esc(x.g.name) + ' (' + esc(x.last.date) + ')').join(' · ')}. لو حضرت فعلاً ابعت اعتراض.</div>
      <button data-obj-first="${esc(absentLast[0].g.id)}" data-obj-date="${esc(absentLast[0].last.date)}">📸 حضرت فعلياً</button></div>` : ''}
    ${openDp.length ? `<div class="shm-alert" data-reveal style="background:rgba(245,158,11,.1);border-color:rgba(245,158,11,.4)"><span class="ai">⏳</span>
      <div class="at">عندك <b>${openDp.length}</b> اعتراض مستني مراجعة تيم الأستاذ.</div></div>` : ''}
    ${lead.length ? `<button class="sd-leadbanner" data-go="leader" data-reveal><span class="lb-crown">👑</span><span style="flex:1;text-align:start">أنت ليدر ${lead.length > 1 ? lead.length + ' مجموعات' : esc(lead[0].name)}<small>ارصد الحضور · بلّغ دفعة · انشر السبورة</small></span><span class="lb-go">↗</span></button>` : ''}

    <section class="sd-hero" id="sdHero">
      <div class="sd-hero-aurora" aria-hidden="true"></div><div class="sd-hero-grid" aria-hidden="true"></div>
      <span class="sd-orb o1" data-depth="26" aria-hidden="true"></span><span class="sd-orb o2" data-depth="-18" aria-hidden="true"></span><span class="sd-orb o3" data-depth="14" aria-hidden="true"></span>
      <div class="sd-hero-row">
        <div class="sd-hero-main">
          <div class="sd-hello"><span class="sd-hello-emoji">${emoji}</span><span>${hello} يا</span></div>
          <h2 class="sd-name">${esc(user.name.split(' ')[0])}<span class="sd-wave">👋</span></h2>
          <div class="sd-brandline">${esc(brand.name)} · ${esc(brand.company)}</div>
          <div class="sd-tip"><span>💡</span><p>${TIPS[new Date().getDay()]}</p></div>
          <div class="sd-badges">
            <span class="sd-badge" style="--i:0">🗂️ <b class="num" data-count="${groups.length}">0</b> مجموعة</span>
            <span class="sd-badge" style="--i:1">✨ <b class="num" data-count="${balance}">0</b> نقطة</span>
            <span class="sd-badge" style="--i:2">🔥 سلسلة <b class="num" data-count="${streak}">0</b></span>
            <span class="sd-badge ${due ? 'is-due' : 'is-clear'}" style="--i:3">${due ? '💰 متبقي <b class="num" data-count="' + due + '">0</b> ج' : '✅ السداد كامل'}</span>
          </div>
        </div>
        <div class="sd-ringwrap" data-depth="-10">
          <svg class="sd-ring" viewBox="0 0 120 120" role="img" aria-label="نسبة الحضور ${stats.pct}%">
            <defs><linearGradient id="sdRingGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#dcd6ff"/><stop offset="1" stop-color="#a5f3fc"/></linearGradient></defs>
            <circle cx="60" cy="60" r="52" class="sd-ring-bg"/><circle cx="60" cy="60" r="52" class="sd-ring-arc" data-ring-arc stroke="url(#sdRingGrad)"/>
          </svg>
          <div class="sd-ring-txt"><b class="num" data-count="${stats.pct}" data-suffix="%">0%</b><small>نسبة حضوري</small></div>
        </div>
      </div>
    </section>

    <div class="card sd-cta" data-reveal><span class="sd-cta-ico">👨‍👩‍👦</span>
      <div class="sd-cta-txt"><b>متابعة ولي الأمر</b><div class="sd-muted">افتح لوحة ولي أمرك عشان يشوف حضورك ودرجاتك ومدفوعاتك.</div></div>
      <button class="btn btn-primary" data-parent>افتح اللوحة ↗</button></div>

    <div class="card sd-next ${next ? '' : 'is-empty'}" data-reveal id="sdNext">
      ${next ? `<div class="sd-next-info"><div class="sd-next-l">⏭️ أقرب حصة</div><b>${esc(next.group.name)}</b>
        <div class="sd-chips"><span class="chip">🏢 ${esc(next.group.center || '')}</span><span class="chip info num">${next.time}</span><span class="chip">${new Date(next.date + 'T00:00:00').toLocaleDateString('ar-EG', { weekday: 'long' })}</span><button class="btn btn-ghost btn-sm" data-go="myschedule">🗓️ جدولي</button></div></div>
        <div class="sd-clock" id="sdClock">
          <div class="sd-clock-ringwrap"><svg viewBox="0 0 100 100" class="sd-clock-ring"><circle cx="50" cy="50" r="44" class="bg"/><circle cx="50" cy="50" r="44" class="arc" id="sdClockArc"/></svg>
            <div class="sd-clock-in"><span class="sd-count num" id="sdCountdown">--:--:--</span><small id="sdClockLabel">فاضل على الحصة</small></div></div>
          <div class="sd-clock-flat"><div class="sd-flat-row"><span class="sd-count num" id="sdCountdownFlat">--:--:--</span><small id="sdClockLabelFlat">فاضل على الحصة</small></div><div class="sd-clock-bar"><i id="sdClockBar"></i></div></div>
        </div>` : '<div class="empty" style="padding:14px"><span class="ico">📅</span>مفيش حصص جاية في جدولك</div>'}
    </div>

    ${pendingExam ? `<div class="card sd-examcard" data-reveal><span class="sd-exam-ico">📝</span>
      <div style="flex:1;min-width:180px"><b>امتحان مستنيك: ${esc(pendingExam.exam.title)}</b><div class="sd-muted">${esc(repo.get('groups', pendingExam.exam.groupId)?.name || '')} · <span class="num">${pendingExam.exam.duration}</span> دقيقة</div></div>
      <button class="btn btn-primary sd-pulse" data-exam="${esc(pendingExam.exam.id)}">ابدأ دلوقتي ←</button></div>` : ''}

    <div class="sd-sec" data-reveal><span>🗂️</span> مجموعاتي <em class="num">${groups.length}</em>
      <button class="btn btn-ghost btn-sm" data-group-objection>⚠️ غلطة في مجموعاتي؟ بلّغ</button></div>
    ${groups.length ? `<div class="sd-grid" id="sdGroups">${groups.map(g => groupCardHTML(g, sid, { mode: 'student', ym: state.ym })).join('')}</div>` : `<div class="card empty" data-reveal><span class="ico">🗂️</span>لسه مش متسجّل في مجموعة — ابعت كودك <b class="num">${esc(user.code || '')}</b> لتيم الأستاذ يضمّك.</div>`}

    ${groups.length ? `<div class="shm-wrap" data-reveal>
      <div class="shm-bar"><div class="shm-t"><span>🗓️</span> خريطة حضوري الشهرية</div>
        <input type="month" class="shm-month" id="shmYm" value="${state.ym}"></div>
      <div class="shm-grid">${groups.map(g => {
        const a = safe(() => attendance.studentMonthStats(sid), { pct: 0 });
        const last = lastAttendance(g.id, sid);
        const w = warnOf(g);
        return `<div class="shm-card">
          <div class="shm-ch"><b>${esc(g.name)}</b><span class="shm-pill">${esc(g.grade || '')}</span>
            ${last ? `<span class="shm-pill ${last.rec?.status === 'absent' ? 'bad' : 'ok'}">${last.rec?.status === 'absent' ? 'آخر حصة: غايب' : 'آخر حصة: حاضر'}</span>` : ''}</div>
          ${mapOf(g, sid, state.ym)}
          <div class="shm-note">${w.reached ? `🔔 <b>المطالبة بدأت</b> — الحصة ${w.warnSession} من ${w.required}${w.date ? ' بتاريخ <b>' + esc(w.date) + '</b>' : ''}` : `⏳ المطالبة عند <b>الحصة ${w.warnSession}</b> من ${w.required}${w.date ? ' — المتوقّع <b>' + esc(w.date) + '</b>' : ''} · فاضل <b>${w.remaining}</b> حصة`}</div>
          <div class="shm-foot">
            ${last?.rec?.status === 'absent' ? `<button class="info" data-obj="${esc(g.id)}" data-date="${esc(last.date)}">📸 حضرت فعلياً</button>` : ''}
            <button data-fault="${esc(g.id)}">⚠️ بلّغ عن عطل</button>
          </div>
        </div>`;
      }).join('')}</div>
    </div>` : ''}

    <div class="sd-two">
      <div class="card sd-goal" data-reveal>
        <div class="card-title">🎯 هدف الأسبوع <span class="chip ${goalPct >= 100 ? 'ok' : 'info'} num">${goalPct}%</span></div>
        <div class="sd-goal-num"><b class="num" data-count="${weekPoints}">0</b><span>/ 50 نقطة</span></div>
        <div class="sd-goalbar"><i id="sdGoalBar" style="width:0%"></i><span class="sd-goal-flag" style="inset-inline-start:${Math.min(98, goalPct)}%">${goalPct >= 100 ? '🏆' : '🚩'}</span></div>
        <div class="sd-muted">${goalPct >= 100 ? '🎉 وصلت للهدف! كمّل عشان تفضل في القمة' : 'فاضل ' + (50 - weekPoints) + ' نقطة — الحضور والتحديات أسرع طريق'}</div>
      </div>
      <div class="card" data-reveal>
        <div class="card-title">🎖️ إنجازاتي <span class="chip ok num">${unlocked}/6</span></div>
        <div class="sd-ach">${ach.map(([ico, label, on, hint], i) => `<div class="${on ? 'on' : 'off'}" style="--i:${i}" title="${esc(hint)}"><span>${on ? ico : '🔒'}</span>${label}</div>`).join('')}</div>
      </div>
    </div>

    <div class="sd-shortcuts">${shortcuts.map(([id, ico, label], i) => `<button class="sd-sc" data-go="${id}" style="--i:${i}" data-reveal><span>${ico}</span>${label}</button>`).join('')}</div>

    <div class="sd-sec" data-reveal><span>🔔</span> ما الجديد</div>
    <div class="card sd-news" data-reveal>
      ${news.map(n => `<div class="sd-newsrow"><span class="sd-news-ico">🔔</span><div style="flex:1;min-width:0"><b>${esc(n.title)}</b><p>${esc(n.message)}</p></div><span class="chip warn">جديد</span></div>`).join('')}
      ${posts.map(p => `<div class="sd-newsrow"><span class="sd-news-ico">📋</span><div style="flex:1;min-width:0"><b>${esc(p.title)}</b><p>${esc(p.summary || p.groupName || '')}</p></div><button class="btn btn-ghost btn-sm" data-go="posts">افتح</button></div>`).join('')}
      ${!news.length && !posts.length ? '<div class="empty" style="padding:16px"><span class="ico">🌙</span>مفيش جديد دلوقتي</div>' : ''}
    </div>

    <div class="sd-sec" data-reveal><span>📈</span> إحصائياتي السريعة</div>
    <div class="sd-stats">
      <div class="sd-stat" data-reveal><b class="num" data-count="${weeklySessions}">0</b><span>حصة أسبوعياً</span></div>
      <div class="sd-stat" data-reveal><b class="num" data-count="${groups.length}">0</b><span>مجموعة</span></div>
      <div class="sd-stat" data-reveal><b class="num" data-count="${balance}">0</b><span>نقاطي</span></div>
      <div class="sd-stat" data-reveal><b class="num" data-count="${stats.pct}" data-suffix="%">0</b><span>نسبة حضوري</span></div>
      <div class="sd-stat" data-reveal><b class="num" data-count="${avgPct}" data-suffix="%">0</b><span>متوسط درجاتي</span></div>
      <div class="sd-stat" data-reveal><b class="num" data-count="${streak}">0</b><span>سلسلتي</span></div>
    </div>`;

  const rerender = () => mountStudentHome(el, opts);
  stopSelf = safe(() => mountSelfAttendance(el.querySelector('#sdSelf'), { sid, onDone: rerender }), null);
  /* FIXED: bind the already-rendered cards (correct signature) instead of re-mounting with an object */
  try { bindGroupCards(el, sid, { onChanged: rerender, ym: state.ym }); } catch(e){ console.info('[bindGroupCards]', e?.message); }
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { location.hash = '#' + b.dataset.go; });
  /* FIXED: fault report needs a group id — pick one when the student has several */
  el.querySelector('[data-group-objection]')?.addEventListener('click', () => {
    if(!groups.length){ toast.info('لسه مش متسجّل في مجموعة'); return; }
    if(groups.length === 1){ faultModal(groups[0].id, sid, rerender); return; }
    openModal({ title: '⚠️ بلّغ عن عطل', submitLabel: 'كمّل ←',
      bodyHtml: modalNote('اختار المجموعة اللي فيها الغلطة.') + selectField('المجموعة', 'gid', groups.map(g => ({ value: g.id, label: g.name + ' · ' + (g.center || '') })), groups[0].id),
      onSubmit: (d, close) => { close(true); faultModal(d.gid, sid, rerender); } });
  });
  el.querySelectorAll('[data-fault]').forEach(b => b.onclick = () => faultModal(b.dataset.fault, sid, rerender));
  el.querySelectorAll('[data-obj]').forEach(b => b.onclick = () => objModal(b.dataset.obj, sid, b.dataset.date, rerender));
  el.querySelector('[data-obj-first]')?.addEventListener('click', e => objModal(e.currentTarget.dataset.objFirst, sid, e.currentTarget.dataset.objDate, rerender));
  el.querySelector('#shmYm')?.addEventListener('change', e => { state.ym = e.target.value; rerender(); });
  el.querySelector('[data-scroll-groups]')?.addEventListener('click', () => el.querySelector('#sdGroups')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  el.querySelector('[data-parent]').onclick = () => { safe(() => sound.play('open')); window.open(pageUrl('parent.html') + '?child=' + encodeURIComponent(sid), '_blank', 'noopener'); };
  el.querySelector('[data-exam]')?.addEventListener('click', e => { safe(() => sound.play('open')); location.href = pageUrl('exam-taker.html') + '?exam=' + encodeURIComponent(e.currentTarget.dataset.exam); });

  stagger(el, '.sd-grid > .card', 70); stagger(el, '.sd-squares i, .gc-sq i', 26);
  fx.add(reveal(el)); fx.add(countAll(el)); fx.add(tiltAll(el, '.sd-grid > .card'));
  fx.add(spotlight(el.querySelector('#sdHero'))); fx.add(parallax(el.querySelector('#sdHero')));
  fx.add(ring(el.querySelector('.sd-ringwrap'), stats.pct));
  const bar = el.querySelector('#sdGoalBar'); if(bar) setTimeout(() => { bar.style.width = goalPct + '%'; }, 260);
  if(goalPct >= 100 && !celebrated){ celebrated = true; setTimeout(() => { confetti(150); safe(() => sound.play('reward')); toast.success('🏆 وصلت لهدف الأسبوع!'); }, 900); }
  if(next){
    const target = new Date(next.date + 'T' + next.time + ':00').getTime();
    const arc = el.querySelector('#sdClockArc'); const C = 2 * Math.PI * 44;
    if(arc) arc.style.strokeDasharray = C.toFixed(1);
    const win = 6 * 3600 * 1000; let warned = false;
    const tick = () => {
      const a = document.getElementById('sdCountdown'), b = document.getElementById('sdCountdownFlat');
      if(!a && !b) return unregister(JOB);
      const ms = Math.max(0, target - Date.now()); const s = Math.floor(ms / 1000);
      const txt = pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
      if(a) a.textContent = txt; if(b) b.textContent = txt;
      const p = Math.min(1, ms / win);
      if(arc) arc.style.strokeDashoffset = (C * (1 - p)).toFixed(1);
      const linear = document.getElementById('sdClockBar'); if(linear) linear.style.width = (p * 100).toFixed(1) + '%';
      const soon = ms <= 15 * 60000;
      const label = soon ? 'الحصة قربت — يلا!' : 'فاضل على الحصة';
      ['sdClockLabel', 'sdClockLabelFlat'].forEach(id => { const n = document.getElementById(id); if(n) n.textContent = label; });
      document.getElementById('sdNext')?.classList.toggle('is-soon', soon);
      if(soon && !warned){ warned = true; safe(() => sound.play('warn')); }
    };
    tick(); register(JOB, tick, 1000);
  }
  document.addEventListener('ef:section-change', () => { fx.dispose(); unregister(JOB); if(stopSelf) stopSelf(); }, { once: true });
}