// Admin command center — keeps EVERY legacy tool (room, View As, staff, reports, motivation,
// policy, settings, scan, LIVE now, top 3, month summary) and adds decision queue, pulse,
// collection chart, system health and the audit feed.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { toast } from '../components/toast.js';
import { pageUrl } from '../../core/paths.js';
import { avatarHTML } from '../components/people.js';
import { groupsInScope, studentsInScope, studentsOfGroup } from '../../domain/assignments.js';
import * as st from '../../domain/settlements.js';
import * as health from '../../domain/student-health.js';
import * as sys from '../../domain/system-health.js';
import * as money from '../../domain/money.js';
import * as payments from '../../domain/payments.js';
import * as attendance from '../../domain/attendance.js';
import { dayAr, fmt12, toMin, durationOf, schedulesOf } from '../../domain/schedule.js';
import { countAll, reveal, bag } from '../components/motion.js';

const CSS = `
.ah-hero{position:relative;overflow:hidden;border-radius:var(--radius-xl);padding:22px 24px;margin-bottom:14px;background:linear-gradient(135deg,rgba(99,102,241,.24),rgba(167,139,250,.13) 55%,rgba(34,211,238,.08));border:1px solid rgba(99,102,241,.36)}
.ah-hero::after{content:"";position:absolute;width:320px;height:320px;top:-170px;inset-inline-end:-100px;border-radius:50%;background:radial-gradient(circle,rgba(167,139,250,.42),transparent 66%);filter:blur(36px);pointer-events:none}
.ah-hrow{position:relative;display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.ah-hmain{flex:1;min-width:220px}
.ah-eyebrow{font-size:11.5px;font-weight:800;color:var(--accent);letter-spacing:.4px}
.ah-hmain h2{font-size:clamp(20px,3.2vw,28px);font-weight:900;margin:3px 0 5px;line-height:1.3}
.ah-hmain p{color:var(--text-2);font-size:12.5px;line-height:1.75}
.ah-pulse{display:flex;gap:9px;flex-wrap:wrap}
.ah-pb{background:var(--surface-solid);border:1px solid var(--border);border-radius:var(--radius-sm);padding:11px 15px;text-align:center;min-width:98px}
.ah-pb b{display:block;font-family:var(--font-en);font-size:24px;font-weight:800;color:var(--accent);line-height:1.15}
.ah-pb span{font-size:10px;color:var(--muted);font-weight:700}
.ah-pb.ok b{color:var(--success)}.ah-pb.warn b{color:var(--warning)}.ah-pb.bad b{color:var(--danger)}
.ah-room{display:flex;align-items:center;gap:14px;padding:15px 18px;border-radius:var(--radius-lg);background:linear-gradient(120deg,rgba(99,102,241,.2),rgba(34,211,238,.09));border:1px solid rgba(99,102,241,.4);margin-bottom:12px;flex-wrap:wrap;text-decoration:none!important;color:var(--text);transition:var(--trans)}
.ah-room:hover{transform:translateY(-2px);box-shadow:0 14px 34px var(--primary-glow)}
.ah-room .ico{font-size:30px;flex:none}
.ah-room .tx{flex:1;min-width:180px}
.ah-room b{display:block;font-size:15.5px;font-weight:900}
.ah-room small{display:block;font-size:11.5px;color:var(--muted);margin-top:2px}
.ah-tools{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:14px}
.ah-quick{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:9px;margin-bottom:14px}
.ah-q{display:flex;flex-direction:column;align-items:center;gap:5px;padding:13px 7px;border-radius:var(--radius);border:1px solid var(--border);background:var(--surface);color:var(--text);font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;text-align:center;transition:transform .2s,box-shadow .2s,border-color .2s}
.ah-q span{font-size:21px;transition:transform .2s}
.ah-q:hover{transform:translateY(-3px);border-color:var(--accent);box-shadow:0 12px 26px var(--primary-glow)}
.ah-q:hover span{transform:scale(1.15)}
.ah-two{display:grid;grid-template-columns:1.1fr .9fr;gap:14px;align-items:start}
.ah-three{display:grid;grid-template-columns:1.2fr .8fr;gap:14px;align-items:start;margin-top:14px}
.ah-list{display:flex;flex-direction:column;gap:7px;max-height:360px;overflow-y:auto;padding-inline-end:4px}
.ah-item{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-solid);flex-wrap:wrap}
.ah-item.bad{border-inline-start:3px solid var(--danger)}
.ah-item.warn{border-inline-start:3px solid var(--warning)}
.ah-item.ok{border-inline-start:3px solid var(--success)}
.ah-item .n{flex:1;min-width:130px}
.ah-item b{font-size:12.5px;display:block;line-height:1.5}
.ah-item small{display:block;font-size:10.5px;color:var(--muted);line-height:1.6;margin-top:1px}
.ah-item .v{font-family:var(--font-en);font-size:15px;font-weight:800;color:var(--accent);flex:none}
.ah-live{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:10px}
.ah-lb{background:var(--surface-solid);border:1px solid var(--border);border-radius:var(--radius-sm);padding:11px 8px;text-align:center}
.ah-lb b{display:block;font-family:var(--font-en);font-size:21px;font-weight:800}
.ah-lb span{font-size:10px;color:var(--muted);font-weight:700}
.ah-lb.live{border-color:rgba(34,197,94,.45)}.ah-lb.live b{color:var(--success)}
.ah-lb.soon{border-color:rgba(59,130,246,.4)}.ah-lb.soon b{color:var(--info)}
.ah-lb.done b{color:var(--muted)}
.ah-lb.off{border-color:rgba(239,68,68,.4)}.ah-lb.off b{color:var(--danger)}
.ah-lrow{display:flex;align-items:center;gap:9px;padding:8px 11px;border-radius:9px;background:var(--surface-solid);border:1px solid var(--border);font-size:12px;flex-wrap:wrap;margin-bottom:6px}
.ah-lrow b{flex:1;min-width:110px;font-size:12.5px}
.ah-lrow .tm{font-family:var(--font-en);font-weight:800;color:var(--accent);flex:none}
.ah-lrow.is-off{opacity:.72;background:rgba(239,68,68,.06)}
.ah-lrow.is-off b{text-decoration:line-through}
.ah-top{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}
.ah-tc{border:1px solid var(--border);border-radius:var(--radius);padding:13px 9px;text-align:center;background:var(--surface-solid);position:relative}
.ah-tc.g1{border-color:rgba(245,158,11,.6);box-shadow:0 0 22px rgba(245,158,11,.16)}
.ah-tc.g2{border-color:rgba(148,163,184,.5)}
.ah-tc.g3{border-color:rgba(217,119,6,.45)}
.ah-medal{font-size:20px;display:block;margin-bottom:5px}
.ah-tc b{display:block;font-size:12px;line-height:1.4;margin-top:6px}
.ah-tc small{display:block;font-size:10px;color:var(--muted);margin-top:2px}
.ah-tc .pts{font-family:var(--font-en);font-size:18px;font-weight:800;color:var(--accent);display:block;margin-top:5px}
.ah-sum{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ah-sb{background:var(--surface-solid);border:1px solid var(--border);border-radius:var(--radius-sm);padding:11px;text-align:center}
.ah-sb span{display:block;font-size:10px;color:var(--muted);font-weight:700}
.ah-sb b{display:block;font-family:var(--font-en);font-size:19px;font-weight:800;margin-top:2px}
.ah-feed{display:flex;flex-direction:column;gap:6px;max-height:300px;overflow-y:auto}
.ah-fr{display:flex;align-items:flex-start;gap:9px;padding:8px 11px;border-radius:9px;background:var(--surface-solid);border:1px solid var(--border);font-size:11.5px}
.ah-fr .t{font-family:var(--font-en);font-size:9.5px;color:var(--muted);flex:none;white-space:nowrap}
.ah-fr .m{flex:1;min-width:0;line-height:1.6}
.ah-bars{display:flex;align-items:flex-end;gap:6px;height:120px;padding-top:8px}
.ah-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:4px;min-width:0}
.ah-bar i{display:block;width:100%;max-width:30px;border-radius:6px 6px 3px 3px;background:linear-gradient(180deg,var(--color-primary),var(--accent));transition:height .7s}
.ah-bar b{font-family:var(--font-en);font-size:10px;font-weight:800}
.ah-bar span{font-size:9px;color:var(--muted);white-space:nowrap}
.ah-sys{display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:9px}
.ah-sysbox{background:var(--surface-solid);border:1px solid var(--border);border-radius:var(--radius-sm);padding:11px;text-align:center}
.ah-sysbox b{display:block;font-family:var(--font-en);font-size:18px;font-weight:800;color:var(--accent)}
.ah-sysbox span{font-size:10px;color:var(--muted);font-weight:700}
.ah-sysbox.ok{border-color:rgba(34,197,94,.4)}.ah-sysbox.ok b{color:var(--success)}
.ah-sysbox.warn{border-color:rgba(245,158,11,.45)}.ah-sysbox.warn b{color:var(--warning)}
@media (max-width:1000px){.ah-two,.ah-three{grid-template-columns:1fr}}
@media (max-width:640px){.ah-hero{padding:16px}.ah-quick{grid-template-columns:repeat(3,1fr)}.ah-pulse{width:100%}.ah-pb{flex:1;min-width:0}.ah-live{grid-template-columns:repeat(2,1fr)}.ah-top{grid-template-columns:1fr}}
`;
function ensureCss(){ if(document.getElementById('ahCss')) return; const s = document.createElement('style'); s.id = 'ahCss'; s.textContent = CSS; document.head.appendChild(s); }

const fmt = n => Number(n || 0).toLocaleString('en-US');
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const pad = n => String(n).padStart(2, '0');
const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const todayISO = () => isoOf(new Date());
const JS_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekdayOf = ds => JS_DAYS[new Date(ds + 'T00:00:00').getDay()];
const dt = t => new Date(t || 0).toLocaleString('ar-EG', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let fx = bag();

/* live roster including cancelled */
function liveRoster(groups, date){
  const cs = repo.get('cancelledSessions', 'cs_' + date);
  const off = cs?.groups || [];
  const ov = repo.get('dayOverrides', date);
  const wd = weekdayOf(date);
  const now = new Date(); const nowMin = now.getHours() * 60 + now.getMinutes();
  return groups.map(g => {
    const ex = (ov?.extra || []).filter(e => e.gid === g.id);
    const t = ex.length ? ex[ex.length - 1].time : (ov?.times?.[g.id] || schedulesOf(g).find(s => s.day === wd)?.time);
    if(!t) return null;
    const start = toMin(t), end = start + durationOf(g);
    const cancelled = off.includes(g.id);
    const detail = (cs?.details || {})[g.id];
    const postponed = cancelled && detail?.kind === 'postponed';
    return { g, time: t, cancelled, postponed, toDate: detail?.toDate, live: !cancelled && nowMin >= start && nowMin <= end, soon: !cancelled && nowMin < start, done: !cancelled && nowMin > end };
  }).filter(Boolean).sort((a, b) => String(a.time).localeCompare(String(b.time)));
}
function pointsBalance(sid){
  const gained = repo.query('manualPoints', p => p.studentId === sid).reduce((s, p) => s + Number(p.points || 0), 0);
  const spent = repo.query('storeOrders', o => o.studentId === sid && ['approved', 'delivered'].includes(o.status)).reduce((s, o) => s + Number(o.points || 0), 0);
  return gained - spent;
}
export async function mountAdminHome(el, opts = {}){
  ensureCss(); fx.dispose(); fx = bag();
  const user = auth.getCurrentUser();
  const groups = groupsInScope(user);
  const students = studentsInScope(user);
  const teachers = repo.query('users', u => u.role === 'teacher');
  const assistants = repo.query('users', u => u.role === 'assistant');
  const centers = repo.list('centers');
  const d = todayISO(), ym = d.slice(0, 7);
  const audit = health.audit(students);
  const enrolled = new Set(); groups.forEach(g => (g.studentIds || []).forEach(id => enrolled.add(id)));
  const noGroup = students.filter(s => !enrolled.has(s.id));
  const gapGroups = groups.filter(g => health.groupGaps(g).length);
  const noTeacher = assistants.filter(u => !u.teacherId || !teachers.some(t => t.id === u.teacherId));
  const zeroShare = centers.filter(c => !(Number(c.shareDefault) > 0) && !Object.values(c.shareByStage || {}).some(v => Number(v) > 0));
  let board = []; try { board = st.dueBoard(user); } catch {}
  const soon = board.filter(b => b.soon);
  const debt = board.reduce((s, b) => s + b.debt, 0);
  const openSettle = st.list({ status: 'open', user });
  let ov = { collected: 0, expected: 0, arrears: 0, share: 0, net: 0 };
  try { ov = money.overview(groups, ym); } catch {}
  let series = []; try { series = money.monthlySeries(groups, 6); } catch {}
  const maxS = Math.max(1, ...series.map(s => s.total));
  const roster = liveRoster(groups, d);
  const liveN = roster.filter(r => r.live).length, soonN = roster.filter(r => r.soon).length, doneN = roster.filter(r => r.done).length, offN = roster.filter(r => r.cancelled).length;
  const next = roster.find(r => r.soon) || null;
  const activeToday = new Set();
  for(const c of repo.list('checkIns')) if(c.date === d) activeToday.add(c.studentId);
  for(const a of repo.list('examAttempts')) if(isoOf(new Date(a.at || 0)) === d) activeToday.add(a.studentId);
  for(const p of repo.list('manualPoints')) if(p.points > 0 && isoOf(new Date(p.at || 0)) === d) activeToday.add(p.studentId);
  const scans = repo.list('checkIns').filter(c => c.date === d).length;
  const monthAtt = repo.list('attendance').filter(a => a.status === 'approved' && String(a.date || '').startsWith(ym));
  let present = 0, totalRec = 0;
  for(const a of monthAtt) for(const r of (a.records || [])){ totalRec++; if(r.status !== 'absent') present++; }
  const attPct = totalRec ? Math.round(present * 100 / totalRec) : 0;
  const monthExams = repo.list('examAttempts').filter(a => isoOf(new Date(a.at || 0)).startsWith(ym));
  const monthOrders = repo.list('storeOrders').filter(o => isoOf(new Date(o.at || 0)).startsWith(ym));
  const pendingAtt = repo.list('attendance').filter(a => a.status === 'pending').length;
  const pendingReq = repo.list('requests').filter(r => r.status === 'pending').length;
  const pendingDisp = repo.list('disputes').filter(x => x.status === 'pending').length;
  const pendingStore = repo.list('storeOrders').filter(o => o.status === 'pending').length;
  const pendingTotal = pendingAtt + pendingReq + pendingDisp + pendingStore;
  const top = students.map(s => ({ s, pts: pointsBalance(s.id) })).sort((a, b) => b.pts - a.pts).slice(0, 3);
  const q = await sys.quota();
  const hrs = sys.hoursSinceBackup();
  const feed = repo.list('ledgerLog').sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 12);
  const blockers = audit.counts.critical + noTeacher.length + zeroShare.length;
  const quick = [['إحصائيات الطلاب', '📊', 'analytics'], ['التقويم', '📆', 'calendar'], ['التسوية', '🤝', 'settlement'], ['حساب السناتر', '🏦', 'accounting'], ['المالي', '💰', 'finance'], ['ربط الطلاب', '🔗', 'enroll'], ['الموظفين', '👤', 'employees'], ['السناتر', '🏢', 'centers'], ['التقارير', '📈', 'reports'], ['الأمان', '🛡️', 'audit']];
  const legacyTools = [['View As', '👁', 'viewas'], ['الموظفين', '👤', 'employees'], ['التقارير', '📊', 'reports'], ['التحفيز', '🎁', 'motivation'], ['السياسة', '🔔', 'policy'], ['الإعدادات', '⚙️', 'settings']];

  el.innerHTML = `
    <div class="pg-head"><div><h2>🛡️ لوحة المنصة</h2><p class="pg-sub">نظرة عامة على كل حاجة — كل رقم قابل للفتح</p></div>
      <div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-scan>📸 مسح باركود طالب</button></div></div>

    <a class="ah-room" href="${pageUrl('door-poster.html')}" target="_blank" rel="noopener" data-reveal>
      <span class="ico">🖥️</span>
      <div class="tx"><b>فتح غرفة المتابعة المركزية</b><small>شاشة لايف للحضور والتحصيل والنشاط — تنفع لشاشة الحيط في السنتر</small></div>
      <span>↗</span></a>

    <div class="ah-tools">${legacyTools.map(([l, i, g]) => `<button class="btn btn-ghost btn-sm" data-go="${g}">${i} ${l}</button>`).join('')}</div>

    <section class="ah-hero" data-reveal>
      <div class="ah-hrow">
        <div class="ah-hmain">
          <div class="ah-eyebrow">🛡️ مركز قيادة المنصة</div>
          <h2>${blockers ? 'فيه ' + blockers + ' حاجة محتاجة قرارك' : 'المنصة سليمة وشغالة ✅'}</h2>
          <p>${esc(user.name)} · ${new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <div class="hub-chips" style="margin-top:9px">
            <span class="chip info num">${teachers.length} أستاذ</span><span class="chip num">${groups.length} مجموعة</span>
            <span class="chip num">${centers.length} سنتر</span><span class="chip ok num">${monthAtt.length} حصة الشهر</span>
          </div>
        </div>
        <div class="ah-pulse">
          <div class="ah-pb ok"><b class="num" data-count="${activeToday.size}">0</b><span>طالب نشط النهاردة</span></div>
          <div class="ah-pb"><b class="num" data-count="${scans}">0</b><span>باركود اتسكان</span></div>
          <div class="ah-pb ${pendingTotal ? 'warn' : 'ok'}"><b class="num" data-count="${pendingTotal}">0</b><span>مستني قرار</span></div>
          <div class="ah-pb ${debt ? 'bad' : 'ok'}"><b class="num" data-count="${debt}">0</b><span>ديون سناتر (ج)</span></div>
        </div>
      </div>
    </section>

    <div class="ah-quick">${quick.map(([l, i, g]) => `<button class="ah-q" data-go="${g}"><span>${i}</span><b>${l}</b></button>`).join('')}</div>

    <div class="kpi-grid">
      <div class="kpi" data-reveal><span class="ico">🧑‍🎓</span><div class="v num" data-count="${students.length}">0</div><div class="l">طالب</div></div>
      <div class="kpi" data-reveal><span class="ico">🧑‍🏫</span><div class="v num" data-count="${teachers.length}">0</div><div class="l">أستاذ</div></div>
      <div class="kpi" data-reveal><span class="ico">🗂️</span><div class="v num" data-count="${groups.length}">0</div><div class="l">مجموعة</div></div>
      <div class="kpi" data-reveal><span class="ico">🏢</span><div class="v num" data-count="${centers.length}">0</div><div class="l">سنتر</div></div>
      <div class="kpi" data-reveal><span class="ico">💰</span><div class="v num" data-count="${ov.collected}">0</div><div class="l">محصّل الشهر</div></div>
      <div class="kpi ${ov.arrears ? 'is-warn' : 'is-ok'}" data-reveal><span class="ico">⚠️</span><div class="v num" data-count="${ov.arrears}">0</div><div class="l">متأخرات</div></div>
      <div class="kpi" data-reveal><span class="ico">🏦</span><div class="v num" data-count="${ov.share}">0</div><div class="l">حق السناتر</div></div>
      <div class="kpi" data-reveal><span class="ico">🧑‍🏫</span><div class="v num" data-count="${ov.net}">0</div><div class="l">صافي الأساتذة</div></div>
      <div class="kpi ${attPct >= 80 ? 'is-ok' : 'is-warn'}" data-reveal><span class="ico">📸</span><div class="v num">${attPct}%</div><div class="l">حضور الشهر</div></div>
      <div class="kpi ${pendingTotal ? 'is-warn' : 'is-ok'}" data-reveal><span class="ico">⏳</span><div class="v num" data-count="${pendingTotal}">0</div><div class="l">معلقة</div></div>
    </div>

    <div class="ah-three">
      <div class="card" data-reveal>
        <div class="card-title">🟢 اللايف دلوقتي <span class="chip num">${new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</span></div>
        <div class="ah-live">
          <div class="ah-lb live"><b class="num">${liveN}</b><span>🟢 شغالة</span></div>
          <div class="ah-lb soon"><b class="num">${soonN}</b><span>⏳ جاية</span></div>
          <div class="ah-lb done"><b class="num">${doneN}</b><span>✔ خلصت</span></div>
          <div class="ah-lb off"><b class="num">${offN}</b><span>🚫 ملغية</span></div>
        </div>
        ${roster.length ? roster.slice(0, 8).map(r => `<div class="ah-lrow ${r.cancelled ? 'is-off' : ''}">
          <span class="chip ${r.postponed ? 'warn' : r.cancelled ? 'bad' : r.live ? 'ok' : r.soon ? 'info' : ''}">${r.postponed ? '📅' : r.cancelled ? '🚫' : r.live ? '🟢' : r.soon ? '⏳' : '✔'}</span>
          <b>${esc(r.g.name)}</b><span class="tm">${fmt12(r.time)}</span>
          <span class="hub-muted">${esc(r.g.center || '')}</span>
          ${r.postponed && r.toDate ? `<span class="hub-muted">لـ ${esc(r.toDate)}</span>` : ''}
        </div>`).join('') : '<div class="empty" style="padding:16px">🌙 مفيش حصص النهاردة</div>'}
        ${next ? `<div class="hub-line" style="margin-top:8px"><span>⏭️ الجاية</span><b>${esc(next.g.name)} · <span class="num">${fmt12(next.time)}</span></b></div>` : ''}
        <div class="hub-row-actions" style="margin-top:10px"><button class="btn btn-ghost btn-sm" data-go="schedule">🗓️ الجدول</button><button class="btn btn-ghost btn-sm" data-go="collection">📈 التحصيل</button></div>
      </div>

      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="card" data-reveal>
          <div class="card-title">🏆 توب 3 <button class="btn btn-ghost btn-sm" data-go="analytics" style="margin-inline-start:auto">كل الترتيب ↗</button></div>
          <div class="ah-top">${top.length ? top.map((t, i) => `<div class="ah-tc g${i + 1}">
            <span class="ah-medal">${['🥇', '🥈', '🥉'][i]}</span>
            ${avatarHTML(t.s, { size: 42 })}
            <b>${esc(t.s.name)}</b><small>${esc(t.s.grade || '—')}</small>
            <span class="pts">${fmt(t.pts)}</span>
            <button class="btn btn-ghost btn-sm" data-profile="${esc(t.s.id)}" style="margin-top:7px">تفاصيل</button></div>`).join('')
            : '<div class="empty">مفيش طلاب</div>'}</div></div>
        <div class="card" data-reveal>
          <div class="card-title">📊 ملخص الشهر <span class="chip num">${ym}</span></div>
          <div class="ah-sum">
            <div class="ah-sb"><span>محصّل</span><b class="num">${fmt(ov.collected)} ج</b></div>
            <div class="ah-sb"><span>حصص</span><b class="num">${monthAtt.length}</b></div>
            <div class="ah-sb"><span>امتحانات</span><b class="num">${monthExams.length}</b></div>
            <div class="ah-sb"><span>استبدال</span><b class="num">${monthOrders.length}</b></div>
          </div>
          <div class="hub-line" style="margin-top:10px"><span>متأخرات</span><b class="num ld-rem">${fmt(ov.arrears)} ج</b></div>
          <div class="hub-line"><span>حق السناتر</span><b class="num">${fmt(ov.share)} ج</b></div>
          <div class="hub-line"><span>صافي</span><b class="num ah-net">${fmt(ov.net)} ج</b></div>
        </div>
      </div>
    </div>

    <div class="ah-two" style="margin-top:14px">
      <div class="card" data-reveal>
        <div class="card-title">⚡ محتاجة قرار دلوقتي <span class="chip ${blockers ? 'bad' : 'ok'} num">${blockers + soon.length + openSettle.length + pendingTotal}</span></div>
        <div class="ah-list">
          ${soon.map(b => `<div class="ah-item ${b.days <= 0 ? 'bad' : 'warn'}"><div class="n"><b>📆 تسوية ${esc(b.center)}</b><small>${b.days < 0 ? 'فاتت بـ' + Math.abs(b.days) + ' يوم' : b.days === 0 ? 'النهاردة' : 'بعد ' + b.days + ' يوم'} · ${esc(b.next)}${b.debt ? ' · دين ' + fmt(b.debt) + ' ج' : ''}</small></div><button class="btn btn-primary btn-sm" data-go="calendar">افتح</button></div>`).join('')}
          ${openSettle.map(s => `<div class="ah-item warn"><div class="n"><b>🤝 تسوية مفتوحة — ${esc(s.center)}</b><small>${esc(s.from)} → ${esc(s.to)} · مطلوب ${fmt(s.totalDue)} ج</small></div><button class="btn btn-success btn-sm" data-go="settlement">اقفلها</button></div>`).join('')}
          ${audit.counts.critical ? `<div class="ah-item bad"><div class="n"><b>⛔ ${audit.counts.critical} طالب فيه مشكلة حرجة</b><small>كود ناقص/مكرر · مفيش مجموعة · مفيش صف · مفيش باسورد</small></div><button class="btn btn-primary btn-sm" data-go="analytics">حل</button></div>` : ''}
          ${noGroup.length ? `<div class="ah-item warn"><div class="n"><b>🔗 ${noGroup.length} طالب من غير مجموعة</b><small>الأداة بتقول السبب وبتضمّه بضغطة</small></div><button class="btn btn-ghost btn-sm" data-go="enroll">ربط</button></div>` : ''}
          ${noTeacher.length ? `<div class="ah-item bad"><div class="n"><b>👤 ${noTeacher.length} أسست من غير أستاذ</b><small>مش هيشوف بيانات لحد ما تربطه</small></div><button class="btn btn-primary btn-sm" data-go="employees">اربط</button></div>` : ''}
          ${zeroShare.length ? `<div class="ah-item bad"><div class="n"><b>🏢 ${zeroShare.length} سنتر بحق = 0</b><small>الحسابات هتطلع غلط</small></div><button class="btn btn-primary btn-sm" data-go="centers">ظبّط</button></div>` : ''}
          ${gapGroups.length ? `<div class="ah-item warn"><div class="n"><b>🗂️ ${gapGroups.length} مجموعة بياناتها ناقصة</b><small>مواعيد · شهرية · عدد متوقع</small></div><button class="btn btn-ghost btn-sm" data-go="reports">شوف</button></div>` : ''}
          ${pendingAtt ? `<div class="ah-item warn"><div class="n"><b>📸 ${pendingAtt} رصد حضور مستني</b><small>من الأستاذ أو الليدر</small></div><span class="v">${pendingAtt}</span></div>` : ''}
          ${pendingReq ? `<div class="ah-item warn"><div class="n"><b>📝 ${pendingReq} طلب تسجيل</b><small>من رابط التسجيل</small></div><span class="v">${pendingReq}</span></div>` : ''}
          ${pendingDisp ? `<div class="ah-item warn"><div class="n"><b>⚖️ ${pendingDisp} اعتراض مستني</b><small>حضور · دفعة · درجة</small></div><span class="v">${pendingDisp}</span></div>` : ''}
          ${pendingStore ? `<div class="ah-item warn"><div class="n"><b>🎁 ${pendingStore} استبدال نقاط</b><small>محتاج اعتماد</small></div><span class="v">${pendingStore}</span></div>` : ''}
          ${!blockers && !soon.length && !openSettle.length && !pendingTotal && !noGroup.length && !gapGroups.length ? '<div class="empty" style="padding:20px"><span class="ico">🎉</span>كل حاجة متحسمة</div>' : ''}
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="card" data-reveal>
          <div class="card-title">📈 التحصيل — 6 شهور</div>
          <div class="ah-bars">${series.map(s => `<div class="ah-bar" data-tip="${esc(s.ym)}: ${fmt(s.total)} ج"><i style="height:${Math.max(4, s.total * 100 / maxS)}%"></i><b class="num">${s.total >= 1000 ? (s.total / 1000).toFixed(1) + 'k' : s.total}</b><span>${esc(s.label)}</span></div>`).join('') || '<div class="empty">مفيش بيانات</div>'}</div>
          <div class="hub-line" style="margin-top:10px"><span>مستهدف الشهر</span><b class="num">${fmt(ov.expected)} ج</b></div>
        </div>
        <div class="card" data-reveal>
          <div class="card-title">🩺 صحة النظام <button class="btn btn-ghost btn-sm" data-go="audit" style="margin-inline-start:auto">↗</button></div>
          <div class="ah-sys">
            <div class="ah-sysbox ${q.warn ? 'warn' : 'ok'}"><b>${q.pct}%</b><span>مساحة المتصفح</span></div>
            <div class="ah-sysbox"><b>${q.stats.mb}</b><span>MB بيانات</span></div>
            <div class="ah-sysbox ${hrs === null || hrs > 48 ? 'warn' : 'ok'}"><b>${hrs === null ? '—' : hrs}</b><span>ساعة من نسخة</span></div>
            <div class="ah-sysbox"><b>${fmt(q.stats.total)}</b><span>مستند</span></div>
          </div>
          <div class="hub-row-actions" style="margin-top:11px"><button class="btn btn-primary btn-sm" data-backup>💾 نسخة الآن</button><button class="btn btn-ghost btn-sm" data-dl>⬇️ تنزيل</button></div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:14px" data-reveal>
      <div class="card-title">🧾 آخر الحركات <button class="btn btn-ghost btn-sm" data-go="audit" style="margin-inline-start:auto">سجل التدقيق ↗</button></div>
      <div class="ah-feed">${feed.length ? feed.map(l => `<div class="ah-fr"><span class="t">${dt(l.at)}</span><span class="m"><b>${esc(l.text || l.action)}</b>${l.amount ? ' · <span class="num">' + fmt(l.amount) + '</span> ج' : ''}${l.groupName ? ' · ' + esc(l.groupName) : ''} <span class="hub-muted">— ${esc(l.byName || 'النظام')}</span></span></div>`).join('') : '<div class="empty">مفيش حركات</div>'}</div>
    </div>`;

  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { location.hash = '#' + b.dataset.go; });
  el.querySelector('[data-scan]')?.addEventListener('click', async () => {
    try { const m = await import('../assistant/scanner.js'); m.openScanShortcut({ camera: true }); }
    catch(e){ toast.error('السكان مش متاح: ' + e.message); }
  });
  el.querySelectorAll('[data-profile]').forEach(b => b.onclick = async () => {
    try { const m = await import('../users/student-detail.js'); m.openStudentProfilePage(b.dataset.profile); } catch { toast.error('مش متاح'); }
  });
  el.querySelector('[data-backup]')?.addEventListener('click', () => { try { const b = sys.makeBackup('manual'); toast.success('اتعملت نسخة (' + b.kb + ' KB) 💾'); mountAdminHome(el, opts); } catch(e){ toast.error(e.message); } });
  el.querySelector('[data-dl]')?.addEventListener('click', () => { sys.downloadBackup(); toast.success('اتنزّلت ⬇️'); });
  fx.add(countAll(el)); fx.add(reveal(el));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}