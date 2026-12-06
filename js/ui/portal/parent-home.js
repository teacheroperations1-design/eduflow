// Parent home — zero UI-module dependencies. Own month map, own styles, own numbers.
// Every line names the child. Works for a real parent and for a student previewing his own view.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { pageUrl } from '../../core/paths.js';
import { esc } from '../components/modal.js';
import { childrenOf } from '../../domain/assignments.js';
import * as attendance from '../../domain/attendance.js';
import * as payments from '../../domain/payments.js';
import * as cycles from '../../domain/cycles.js';
import * as points from '../../domain/points.js';
import { schedulesOf, durationOf, fmt12, toMin } from '../../domain/schedule.js';

const st = { child: '', ym: '' };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const JS_DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const first = s => String(s?.name || 'ابنك').trim().split(/\s+/)[0];
const teamOf = g => { const t = repo.get('users', g?.teacherId); return t?.name ? 'تيم ' + t.name : 'تيم الأستاذ'; };
const groupsOf = sid => repo.list('groups').filter(g => Array.isArray(g.studentIds) && g.studentIds.map(String).includes(String(sid)));

const CSS = `
.ph{--a:#7b7bf3;--b:#a5a5ff;--ok:#22c55e;--wn:#f59e0b;--bd:#ef4444;--nf:#3b82f6;
  display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif)}
.ph *{box-sizing:border-box}
.ph ::-webkit-scrollbar{width:9px;height:9px}
.ph ::-webkit-scrollbar-track{background:rgba(123,123,243,.08);border-radius:99px}
.ph ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--a),var(--b));border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.ph ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--b),#22d3ee);background-clip:padding-box}
@keyframes phIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes phPulse{0%,100%{box-shadow:0 0 0 0 rgba(34,197,94,.5)}70%{box-shadow:0 0 0 9px rgba(34,197,94,0)}}
.ph-a{animation:phIn .42s cubic-bezier(.2,.8,.3,1) both}
.ph-hero{position:relative;overflow:hidden;border-radius:20px;padding:22px;color:#fff;
  background:linear-gradient(135deg,#6d6df2 0%,#8f8ff5 50%,#a5a5ff 100%);box-shadow:0 20px 48px rgba(109,109,242,.3)}
.ph-hero::after{content:"";position:absolute;width:300px;height:300px;top:-170px;inset-inline-end:-90px;border-radius:50%;
  background:radial-gradient(circle,rgba(255,255,255,.32),transparent 66%);filter:blur(28px);pointer-events:none}
.ph-hr{position:relative;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.ph-av{width:64px;height:64px;border-radius:50%;background:rgba(255,255,255,.24);border:2px solid rgba(255,255,255,.4);
  display:grid;place-items:center;font-size:24px;font-weight:900;flex:none;overflow:hidden}
.ph-av img{width:100%;height:100%;object-fit:cover}
.ph-hm{flex:1;min-width:190px}
.ph-eye{font-size:11.5px;font-weight:800;opacity:.92}
.ph-hm h2{font-size:clamp(20px,4vw,27px);font-weight:900;margin:4px 0 5px;line-height:1.25}
.ph-hsub{font-size:12.5px;opacity:.95;display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.ph-hsub b{font-family:var(--font-en,'Poppins',monospace);background:rgba(255,255,255,.22);padding:2px 9px;border-radius:99px}
.ph-sel{padding:10px 13px;border-radius:11px;border:1px solid rgba(255,255,255,.36);background:rgba(255,255,255,.2);
  color:#fff;font-family:inherit;font-size:13px;font-weight:800;max-width:200px}
.ph-sel option{color:#111}
.ph-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:10px}
.ph-k{position:relative;overflow:hidden;background:var(--surface,rgba(30,41,59,.55));border:1px solid var(--border,rgba(148,163,184,.18));
  border-radius:15px;padding:15px 12px;text-align:center;transition:transform .2s}
.ph-k:hover{transform:translateY(-3px)}
.ph-k::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--a),var(--b))}
.ph-k.ok::before{background:linear-gradient(180deg,#22c55e,#10b981)}
.ph-k.wn::before{background:linear-gradient(180deg,#f59e0b,#ef4444)}
.ph-k i{font-style:normal;font-size:19px;display:block}
.ph-k b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:25px;font-weight:800;color:var(--a);line-height:1.15;margin-top:2px}
.ph-k.ok b{color:var(--ok)}.ph-k.wn b{color:var(--wn)}
.ph-k span{display:block;font-size:10.5px;color:var(--muted,#94a3b8);font-weight:700;margin-top:3px;line-height:1.4}
.ph-sec{display:flex;align-items:center;gap:9px;flex-wrap:wrap;font-size:16px;font-weight:900}
.ph-sec .sp{flex:1}
.ph-pill{font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;font-weight:800;padding:3px 11px;border-radius:99px;
  background:rgba(123,123,243,.16);color:var(--b);white-space:nowrap}
.ph-pill.ok{background:rgba(34,197,94,.16);color:var(--ok)}
.ph-pill.wn{background:rgba(245,158,11,.16);color:var(--wn)}
.ph-pill.bd{background:rgba(239,68,68,.16);color:var(--bd)}
.ph-pill.live{animation:phPulse 1.9s infinite}
.ph-in{padding:9px 13px;border-radius:11px;border:1px solid var(--border,rgba(148,163,184,.2));
  background:var(--input-bg,rgba(15,23,42,.6));color:var(--text,#f1f5f9);font-family:var(--font-en,'Poppins',monospace);font-size:13px;font-weight:700;max-width:170px}
.ph-c{background:var(--surface,rgba(30,41,59,.55));border:1px solid var(--border,rgba(148,163,184,.18));border-radius:17px;
  padding:17px;display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden}
.ph-c::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:4px;background:linear-gradient(180deg,var(--a),var(--b))}
.ph-c.ok::before{background:linear-gradient(180deg,#22c55e,#10b981)}
.ph-c.wn::before{background:linear-gradient(180deg,#f59e0b,#d97706)}
.ph-c.bd::before{background:linear-gradient(180deg,#ef4444,#dc2626)}
.ph-ch{display:flex;align-items:flex-start;gap:9px;flex-wrap:wrap}
.ph-ch b{flex:1;min-width:126px;font-size:15px;font-weight:900;line-height:1.4}
.ph-sub{font-size:10.5px;color:var(--muted,#94a3b8);line-height:1.65}
.ph-sub b{color:var(--b)}
.ph-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,344px),1fr));gap:14px;align-items:start}
.ph-mini{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}
.ph-mini>div{background:var(--surface-solid,#0f172a);border:1px solid var(--border,rgba(148,163,184,.16));border-radius:11px;padding:9px 5px;text-align:center}
.ph-mini span{display:block;font-size:9px;color:var(--muted,#94a3b8);font-weight:700}
.ph-mini b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:17px;font-weight:800;margin-top:2px}
.ph-mini .ok b{color:var(--ok)}.ph-mini .wn b{color:var(--wn)}
.ph-money{display:flex;align-items:baseline;justify-content:space-between;gap:11px;flex-wrap:wrap;
  background:var(--surface-solid,#0f172a);border:1px solid var(--border,rgba(148,163,184,.18));border-radius:13px;padding:13px 15px}
.ph-money .l{font-size:11.5px;color:var(--muted,#94a3b8);font-weight:700;line-height:1.6}
.ph-money .v{font-family:var(--font-en,'Poppins',monospace);font-size:23px;font-weight:800}
.ph-c.ok .v{color:var(--ok)}.ph-c.wn .v{color:var(--wn)}.ph-c.bd .v{color:var(--bd)}
.ph-note{border-radius:12px;padding:10px 13px;font-size:11.5px;line-height:1.8;
  background:rgba(59,130,246,.09);border:1px solid rgba(59,130,246,.3);color:var(--text-2,#cbd5e1)}
.ph-note.wn{background:rgba(245,158,11,.1);border-color:rgba(245,158,11,.35)}
.ph-note b{color:var(--wn)}
.ph-note .dt{font-family:var(--font-en,'Poppins',monospace);background:rgba(245,158,11,.18);color:var(--wn);padding:1px 8px;border-radius:99px;font-weight:800}
.ph-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;
  border-bottom:1px dashed var(--border,rgba(148,163,184,.18));font-size:12px;flex-wrap:wrap}
.ph-line:last-child{border:none}
.ph-line span{color:var(--muted,#94a3b8);font-weight:700}
.ph-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.ph-line b.due{color:var(--bd)}.ph-line b.clr{color:var(--ok)}
.ph-mh{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:4px}
.ph-mh span{font-size:8.5px;text-align:center;color:var(--muted,#94a3b8);font-weight:800}
.ph-map{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}
.ph-d{aspect-ratio:1;border-radius:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;
  border:1px solid var(--border,rgba(148,163,184,.16));background:var(--surface-solid,#0f172a);
  font-size:9.5px;font-weight:800;color:var(--muted,#94a3b8);min-width:0;transition:transform .15s}
.ph-d:hover{transform:scale(1.09)}
.ph-d.bl{border:none;background:transparent}
.ph-d.hs{border-color:rgba(148,163,184,.42);color:var(--text-2,#cbd5e1)}
.ph-d.p{background:linear-gradient(135deg,#22c55e,#16a34a);border-color:transparent;color:#fff}
.ph-d.a{background:linear-gradient(135deg,#ef4444,#dc2626);border-color:transparent;color:#fff}
.ph-d.w{background:rgba(245,158,11,.2);border-color:rgba(245,158,11,.45);color:var(--wn)}
.ph-d.c{background:repeating-linear-gradient(45deg,rgba(148,163,184,.16),rgba(148,163,184,.16) 3px,transparent 3px,transparent 6px);opacity:.72}
.ph-d.td{box-shadow:0 0 0 2px var(--b)}
.ph-d i{font-style:normal;font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;line-height:1}
.ph-d em{font-style:normal;font-size:6.5px;line-height:1;opacity:.94}
.ph-lg{display:flex;gap:9px;flex-wrap:wrap;margin-top:8px;font-size:9px;color:var(--muted,#94a3b8);font-weight:700}
.ph-lg span{display:inline-flex;align-items:center;gap:4px}
.ph-lg i{width:9px;height:9px;border-radius:3px;flex:none}
.ph-acts{display:flex;gap:8px;flex-wrap:wrap}
.ph-btn{flex:1 1 160px;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:12px 16px;border-radius:12px;
  border:none;background:linear-gradient(135deg,var(--a),#6d6df2);color:#fff;font-family:inherit;font-size:12.5px;font-weight:800;
  cursor:pointer;transition:transform .18s,box-shadow .18s;text-decoration:none!important}
.ph-btn:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(123,123,243,.32)}
.ph-btn.gh{background:var(--surface-solid,#0f172a);border:1px solid var(--border,rgba(148,163,184,.24));color:var(--text-2,#cbd5e1)}
.ph-btn.gh:hover{border-color:var(--b);color:var(--b)}
.ph-empty{text-align:center;padding:28px 18px;color:var(--muted,#94a3b8);font-size:13px}
.ph-empty i{font-style:normal;font-size:36px;display:block;margin-bottom:8px}
@media (max-width:640px){
  .ph-hero{padding:17px}.ph-hr{gap:12px}.ph-av{width:52px;height:52px;font-size:20px}
  .ph-kpis{grid-template-columns:repeat(2,1fr)}.ph-k b{font-size:21px}
  .ph-grid{grid-template-columns:1fr}.ph-sel,.ph-in{max-width:100%;flex:1}
  .ph-btn{flex:1 1 100%}.ph-d em{font-size:6px}
}
`;
function css(){ if(document.getElementById('phCss')) return; const s = document.createElement('style'); s.id = 'phCss'; s.textContent = CSS; document.head.appendChild(s); }

function monthMap(g, sid, ym){
  const [y, m] = String(ym).split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const firstDow = (new Date(y, m - 1, 1).getDay() + 1) % 7;
  const slots = schedulesOf(g);
  const today = iso(new Date());
  const atts = new Map(repo.query('attendance', a => a.groupId === g.id && String(a.date || '').startsWith(ym)).map(a => [a.date, a]));
  const ins = new Set(repo.query('checkIns', c => c.studentId === sid && c.groupId === g.id && String(c.date || '').startsWith(ym)).map(c => c.date));
  const cells = [];
  for(let i = 0; i < firstDow; i++) cells.push('<div class="ph-d bl"></div>');
  for(let d = 1; d <= days; d++){
    const ds = ym + '-' + pad(d);
    const cancelled = (repo.get('cancelledSessions', 'cs_' + ds)?.groups || []).includes(g.id);
    const extra = (repo.get('dayOverrides', ds)?.extra || []).some(e => e.gid === g.id);
    const has = slots.some(s => s.day === JS_DAYS[new Date(y, m - 1, d).getDay()]) || extra;
    if(!has){ cells.push(`<div class="ph-d"><i>${d}</i></div>`); continue; }
    if(cancelled){ cells.push(`<div class="ph-d c" title="${ds} · ملغية"><i>${d}</i><em>ملغية</em></div>`); continue; }
    const a = atts.get(ds);
    const rec = (a?.records || []).find(r => r.studentId === sid);
    let cls = 'hs', lbl = 'جاية';
    if(a?.status === 'approved' && rec){ cls = rec.status === 'absent' ? 'a' : 'p'; lbl = rec.status === 'absent' ? 'غاب' : 'حضر'; }
    else if(ins.has(ds)){ cls = 'w'; lbl = 'مستني'; }
    else if(ds < today){ cls = 'w'; lbl = '—'; }
    cells.push(`<div class="ph-d ${cls} ${ds === today ? 'td' : ''}" title="${ds} · ${lbl}"><i>${d}</i><em>${lbl}</em></div>`);
  }
  return `<div class="ph-mh">${['سبت','حد','اثنين','ثلاثاء','أربعاء','خميس','جمعة'].map(x => `<span>${x}</span>`).join('')}</div>
    <div class="ph-map">${cells.join('')}</div>
    <div class="ph-lg"><span><i style="background:#22c55e"></i>حضر</span><span><i style="background:#ef4444"></i>غاب</span>
      <span><i style="background:rgba(245,158,11,.55)"></i>مستني</span>
      <span><i style="background:repeating-linear-gradient(45deg,#94a3b8,#94a3b8 2px,transparent 2px,transparent 4px)"></i>ملغية</span></div>`;
}
function warnOf(g){
  const key = cycles.openRangeOf(g).key;
  const v = cycles.groupSessions(g.id, key);
  const req = num(v.required, num(g.sessionsPerMonth, 8));
  const ws = Math.max(1, req - num(g.warnAt, 4) + 1);
  const held = num(v.done);
  const doc = repo.get('cycles', g.id);
  const ev = [...((doc?.months?.[key]?.events) || [])].filter(e => e.d && e.t !== 'cancelled' && e.t !== 'postponed').sort((a, b) => String(a.d).localeCompare(String(b.d)));
  let date = ev[ws - 1]?.d || null;
  if(!date){
    const slots = schedulesOf(g);
    if(slots.length){
      const start = ev.length ? new Date(ev[ev.length - 1].d + 'T12:00:00') : new Date();
      let c = held, guard = 0;
      for(let d = new Date(start); guard < 220; d.setDate(d.getDate() + 1), guard++){
        const ds = iso(d);
        if(ev.some(e => e.d === ds)) continue;
        if((repo.get('cancelledSessions', 'cs_' + ds)?.groups || []).includes(g.id)) continue;
        if(!slots.some(s => s.day === JS_DAYS[d.getDay()])) continue;
        if(++c >= ws){ date = ds; break; }
      }
    }
  }
  return { key, required: req, warnSession: ws, held, date, reached: held >= ws, remaining: Math.max(0, ws - held) };
}
function attOf(g, sid){
  const rows = repo.query('attendance', a => a.groupId === g.id && a.status === 'approved');
  let p = 0, a = 0, last = null, rec = null;
  for(const r of rows){
    const x = (r.records || []).find(y => y.studentId === sid);
    if(!x) continue;
    if(x.status === 'absent') a++; else p++;
    if(!last || String(r.date) > String(last.date)){ last = r; rec = x; }
  }
  const t = p + a;
  return { p, a, pct: t ? Math.round(p * 100 / t) : 0, lastDate: last?.date || null, rec };
}
export async function mountParentHome(el, opts = {}){
  css();
  const user = opts.user || auth.getCurrentUser();
  let kids = opts.kids || window.__efParentKids || (user?.role === 'parent' ? childrenOf(user) : []);
  if(!kids.length && user?.role === 'student') kids = [user];
  if(!kids.length){
    el.innerHTML = '<div class="ph"><div class="ph-c ph-empty"><i>👨‍👩‍👦</i>مفيش أبناء مربوطين برقمك — كلّم تيم الأستاذ يربط رقمك في ملف الطالب.</div></div>';
    return;
  }
  if(!st.child || !kids.some(k => k.id === st.child)) st.child = kids[0].id;
  if(!st.ym) st.ym = iso(new Date()).slice(0, 7);
  const kid = repo.get('users', st.child) || kids[0];
  const N = first(kid);
  const gs = groupsOf(st.child);
  const all = attendance.studentAllStats(st.child), mo = attendance.studentMonthStats(st.child);
  const per = gs.map(g => {
    const key = cycles.openRangeOf(g).key;
    const rows = payments.dueMonths(st.child, g);
    const cur = rows.find(r => r.month === key) || { fee: payments.effFee(kid, g), paid: 0, rem: payments.effFee(kid, g) };
    const old = rows.filter(r => r.month !== key && num(r.rem) > 0);
    return { g, key, cur, w: warnOf(g), att: attOf(g, st.child), v: cycles.groupSessions(g.id, key), arr: old.reduce((s, r) => s + num(r.rem), 0) };
  });
  const tRem = per.reduce((s, x) => s + num(x.cur.rem), 0);
  const tArr = per.reduce((s, x) => s + x.arr, 0);
  const tPaid = per.reduce((s, x) => s + num(x.cur.paid), 0);
  const at = repo.query('examAttempts', a => a.studentId === st.child && a.status === 'released' && a.refType !== 'practice');
  const avg = at.length ? Math.round(at.reduce((s, a) => s + num(a.pct), 0) / at.length) : 0;
  const d = iso(new Date()), wd = JS_DAYS[new Date().getDay()];
  const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const cs = repo.get('cancelledSessions', 'cs_' + d), ovd = repo.get('dayOverrides', d);
  const roster = gs.map(g => {
    const cancelled = (cs?.groups || []).includes(g.id);
    const ex = (ovd?.extra || []).filter(e => e.gid === g.id);
    const t = ex.length ? ex[ex.length - 1].time : (ovd?.times?.[g.id] || schedulesOf(g).find(s => s.day === wd)?.time);
    if(!t && !cancelled) return null;
    const start = toMin(t || '00:00'), end = start + durationOf(g);
    const meta = (cs?.details || {})[g.id];
    const checked = repo.query('checkIns', c => c.studentId === st.child && c.groupId === g.id && c.date === d).length > 0;
    const a = attendance.attendanceFor(g.id, d);
    const rec = (a?.records || []).find(r => r.studentId === st.child);
    return { g, time: t, cancelled, postponed: cancelled && meta?.kind === 'postponed', toDate: meta?.toDate,
      live: !cancelled && nowMin >= start && nowMin <= end, done: !cancelled && nowMin > end, checked, rec, approved: a?.status === 'approved' };
  }).filter(Boolean).sort((a, b) => String(a.time).localeCompare(String(b.time)));
  const posts = repo.query('classPosts', p => gs.some(g => g.id === p.groupId)).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 4);
  const initials = String(kid.name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('');

  el.innerHTML = `<div class="ph">
    <section class="ph-hero ph-a">
      <div class="ph-hr">
        <span class="ph-av">${kid.photoUrl ? `<img src="${esc(kid.photoUrl)}" alt="">` : esc(initials)}</span>
        <div class="ph-hm">
          <div class="ph-eye">👨‍👩‍👦 متابعة ولي الأمر</div>
          <h2>متابعة ابنك ${esc(N)}</h2>
          <div class="ph-hsub"><span>${esc(kid.grade || '—')}</span><b>${esc(kid.code || '—')}</b></div>
        </div>
        ${kids.length > 1 ? `<select class="ph-sel" data-kid>${kids.map(k => `<option value="${esc(k.id)}" ${k.id === st.child ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select>` : ''}
      </div>
    </section>

    <div class="ph-kpis">
      ${[['📸', num(all.pct) + '%', 'حضور ' + N + ' الكلي', num(all.pct) >= 80 ? 'ok' : 'wn'],
         ['🗓️', num(mo.pct) + '%', 'حضور الشهر', ''],
         ['✨', fmt(points.pointsBalance(st.child)), 'نقاط ' + N, ''],
         ['📊', avg + '%', 'درجات ' + N, ''],
         ['💰', fmt(tRem + tArr), 'متبقي على ' + N, tRem + tArr ? 'wn' : 'ok'],
         ['🗂️', gs.length, 'مجموعات ' + N, '']]
        .map(([i, v, l, c], n) => `<div class="ph-k ${c} ph-a" style="animation-delay:${n * 50}ms"><i>${i}</i><b>${v}</b><span>${esc(l)}</span></div>`).join('')}
    </div>

    <div class="ph-sec"><span>📅</span> حصص ابنك ${esc(N)} النهاردة <span class="ph-pill">${roster.length}</span></div>
    ${roster.length ? `<div class="ph-c">${roster.map(r => {
      const cls = r.postponed ? 'wn' : r.cancelled ? 'bd' : r.rec && r.approved ? (r.rec.status === 'absent' ? 'bd' : 'ok') : r.checked ? 'wn' : r.live ? 'ok live' : '';
      const lbl = r.postponed ? '📅 اتأجلت' : r.cancelled ? '🚫 ملغية' : r.rec && r.approved ? (r.rec.status === 'absent' ? '❌ غاب' : '✅ حضر') : r.checked ? '⏳ مستني' : r.live ? '🟢 شغالة' : r.done ? '✔ انتهت' : '⏳ جاية';
      return `<div class="ph-line"><span class="ph-pill ${cls}">${lbl}</span>
        <div style="flex:1;min-width:120px"><b style="font-size:13px;color:var(--text,#f1f5f9)">${esc(r.g.name)}</b>
          <div class="ph-sub">${esc(r.g.center || '')} · ${esc(teamOf(r.g))}${r.postponed && r.toDate ? ' · لـ ' + esc(r.toDate) : ''}</div></div>
        <b>${r.time ? fmt12(r.time) : '—'}</b></div>`;
    }).join('')}</div>` : `<div class="ph-c ph-empty"><i>🌙</i>مفيش حصص لابنك ${esc(N)} النهاردة</div>`}

    <div class="ph-sec"><span>🗂️</span> مجموعات ابنك ${esc(N)} <span class="sp"></span>
      <input type="month" class="ph-in" data-ym value="${st.ym}"></div>
    ${per.length ? `<div class="ph-grid">${per.map((x, i) => {
      const total = num(x.cur.rem) + x.arr;
      const cls = total <= 0 ? 'ok' : x.w.reached ? 'bd' : 'wn';
      return `<article class="ph-c ${cls} ph-a" style="animation-delay:${i * 60}ms">
        <div class="ph-ch"><b>${esc(x.g.name)}</b><span class="ph-pill">${esc(x.g.grade || '')}</span></div>
        <div class="ph-sub">🧑‍🏫 <b>${esc(teamOf(x.g))}</b>${x.g.center ? ' · 🏢 ' + esc(x.g.center) : ''}</div>
        <div class="ph-mini">
          <div class="${x.att.pct >= 80 ? 'ok' : 'wn'}"><span>حضور</span><b>${x.att.pct}%</b></div>
          <div class="ok"><span>حضر</span><b>${x.att.p}</b></div>
          <div class="${x.att.a ? 'wn' : ''}"><span>غاب</span><b>${x.att.a}</b></div>
        </div>
        ${monthMap(x.g, st.child, st.ym)}
        <div class="ph-money"><span class="l">${total <= 0 ? 'الحالة' : 'المتبقي على ' + esc(N)}${x.arr ? '<br>منه ' + fmt(x.arr) + ' متأخرات' : ''}</span>
          <span class="v">${total <= 0 ? 'خالص ✅' : fmt(total) + ' ج'}</span></div>
        <div class="ph-note ${x.w.reached ? 'wn' : ''}">${x.w.reached
          ? `🔔 <b>المطالبة بدأت</b> — الحصة ${x.w.warnSession} من ${x.w.required}${x.w.date ? ' بتاريخ <span class="dt">' + esc(x.w.date) + '</span>' : ''}`
          : `⏳ المطالبة عند <b>الحصة ${x.w.warnSession}</b>${x.w.date ? ' — <span class="dt">' + esc(x.w.date) + '</span>' : ''} · فاضل <b>${x.w.remaining}</b> حصة`}</div>
        <div class="ph-line"><span>حصص الدورة</span><b>${num(x.v.done)}/${num(x.v.required, 8)}</b></div>
        ${x.att.lastDate ? `<div class="ph-line"><span>آخر حصة <b>${esc(x.att.lastDate)}</b></span><span class="ph-pill ${x.att.rec?.status === 'absent' ? 'bd' : 'ok'}">${x.att.rec?.status === 'absent' ? '❌ غاب' : '✅ حضر'}</span></div>` : ''}
        <div class="ph-sub">للمتابعة فقط — الاعتراض من حساب ابنك ${esc(N)} أو بالتواصل مع ${esc(teamOf(x.g))}.</div>
      </article>`;
    }).join('')}</div>` : `<div class="ph-c ph-empty"><i>🗂️</i>ابنك ${esc(N)} مش متسجّل في مجموعات</div>`}

    <div class="ph-grid">
      <div class="ph-c ph-a"><div class="ph-ch"><b>💰 مدفوعات ابنك ${esc(N)}</b></div>
        <div class="ph-line"><span>مسدد الدورة</span><b class="clr">${fmt(tPaid)} ج</b></div>
        <div class="ph-line"><span>متبقي الدورة</span><b class="${tRem ? 'due' : 'clr'}">${fmt(tRem)} ج</b></div>
        <div class="ph-line"><span>متأخرات سابقة</span><b class="${tArr ? 'due' : 'clr'}">${fmt(tArr)} ج</b></div>
        <div class="ph-note">الدفع مع تيم الأستاذ أو السنتر. ابنك ${esc(N)} يقدر يبعت «أنا دفعت» من حسابه لو دفع ولسه متسجّلتش.</div>
        <div class="ph-acts"><button class="ph-btn gh" data-go="payments">💰 تفاصيل المدفوعات</button></div></div>
      <div class="ph-c ph-a"><div class="ph-ch"><b>📋 سبورات ${esc(N)}</b><span class="ph-pill">${posts.length}</span></div>
        ${posts.length ? posts.map(p => `<div class="ph-line"><div style="flex:1;min-width:110px"><b style="font-size:12.5px;color:var(--text,#f1f5f9)">${esc(p.title || 'سبورة')}</b><div class="ph-sub">${esc(p.groupName || '')}</div></div><span class="ph-pill">${esc(p.date || '')}</span></div>`).join('') : '<div class="ph-empty">مفيش سبورات لسه</div>'}
        <div class="ph-acts"><button class="ph-btn gh" data-go="posts">📋 كل السبورات</button></div></div>
    </div>

    <div class="ph-acts">
      <a class="ph-btn" href="${pageUrl('report.html')}?student=${encodeURIComponent(st.child)}" target="_blank" rel="noopener">📄 تقرير ${esc(N)} المطبوع</a>
      <a class="ph-btn gh" href="${pageUrl('student-profile.html')}?id=${encodeURIComponent(st.child)}" target="_blank" rel="noopener">📂 ملف ${esc(N)} الكامل</a>
    </div>
  </div>`;
  const re = () => mountParentHome(el, opts);
  el.querySelector('[data-kid]')?.addEventListener('change', e => { st.child = e.target.value; re(); });
  el.querySelector('[data-ym]')?.addEventListener('change', e => { st.ym = e.target.value; re(); });
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { location.hash = '#' + b.dataset.go; });
}
export default mountParentHome;