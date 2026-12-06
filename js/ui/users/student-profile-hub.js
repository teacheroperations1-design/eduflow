// Full student profile — everything about the student, with inline editing.
// Exports BOTH mountStudentProfileHub and mountStudentProfile so any boot file works.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, paintAvatars, openPhotoManager, openMessageChooser, parentUserOf, siblingsOf } from '../components/people.js';
import { personImage, initialAvatar } from '../../core/images.js';
import { STAGES, gradesOf } from '../components/filters.js';
import * as attendance from '../../domain/attendance.js';
import * as payments from '../../domain/payments.js';
import * as cycles from '../../domain/cycles.js';
import * as points from '../../domain/points.js';
import * as profile from '../../domain/profile.js';
import { schedulesOf, fmt12, dayAr } from '../../domain/schedule.js';

const CSS = `
.sp{--a:#7b7bf3;--b:#a5a5ff;--ok:#22c55e;--wn:#f59e0b;--bd:#ef4444;display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif)}
.sp *{box-sizing:border-box}
.sp-hero{position:relative;overflow:hidden;border-radius:20px;padding:22px;color:#fff;
  background:linear-gradient(135deg,#6d6df2 0%,#8f8ff5 50%,#a5a5ff 100%);box-shadow:0 20px 48px rgba(109,109,242,.3)}
.sp-hero::after{content:"";position:absolute;width:300px;height:300px;top:-170px;inset-inline-end:-90px;border-radius:50%;
  background:radial-gradient(circle,rgba(255,255,255,.3),transparent 66%);filter:blur(28px);pointer-events:none}
.sp-hr{position:relative;display:flex;align-items:center;gap:17px;flex-wrap:wrap}
.sp-av{width:88px;height:88px;border-radius:50%;object-fit:cover;flex:none;border:3px solid rgba(255,255,255,.4);cursor:pointer;transition:transform .18s;background:rgba(255,255,255,.2)}
.sp-av:hover{transform:scale(1.05)}
.sp-hm{flex:1;min-width:190px}
.sp-hm h2{font-size:clamp(20px,4vw,28px);font-weight:900;margin:3px 0 5px;line-height:1.25}
.sp-eye{font-size:11.5px;font-weight:800;opacity:.92}
.sp-sub{font-size:12.5px;opacity:.95;display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.sp-sub b{font-family:var(--font-en,'Poppins',monospace);background:rgba(255,255,255,.22);padding:2px 10px;border-radius:99px}
.sp-hs{display:flex;gap:9px;flex-wrap:wrap}
.sp-hst{background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.3);border-radius:13px;padding:11px 15px;text-align:center;min-width:84px}
.sp-hst b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:23px;font-weight:800;line-height:1.1}
.sp-hst span{font-size:10px;font-weight:700;opacity:.92}
.sp-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.sp-tabs::-webkit-scrollbar{display:none}
.sp-tab{flex:none;padding:10px 16px;border-radius:99px;border:1px solid var(--border,rgba(148,163,184,.2));background:var(--surface-solid,#0f172a);color:var(--text-2,#cbd5e1);font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.15s}
.sp-tab.on{background:linear-gradient(135deg,var(--a),#6d6df2);color:#fff;border-color:transparent}
.sp-card{background:var(--surface,rgba(30,41,59,.55));border:1px solid var(--border,rgba(148,163,184,.18));border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:11px}
.sp-ch{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.sp-ch b{flex:1;min-width:130px;font-size:14.5px;font-weight:900}
.sp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:13px;align-items:start}
.sp-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px dashed var(--border,rgba(148,163,184,.18));font-size:12px;flex-wrap:wrap}
.sp-line:last-child{border:none}
.sp-line span{color:var(--muted,#94a3b8);font-weight:700}
.sp-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.sp-line b.due{color:var(--bd)}.sp-line b.clr{color:var(--ok)}
.sp-pill{font-size:9.5px;font-weight:800;padding:3px 10px;border-radius:99px;background:rgba(123,123,243,.16);color:var(--b);white-space:nowrap}
.sp-pill.ok{background:rgba(34,197,94,.16);color:var(--ok)}
.sp-pill.wn{background:rgba(245,158,11,.16);color:var(--wn)}
.sp-pill.bd{background:rgba(239,68,68,.16);color:var(--bd)}
.sp-b{display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:9px 14px;border-radius:10px;border:none;background:linear-gradient(135deg,var(--a),#6d6df2);color:#fff;font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;transition:.15s;text-decoration:none!important}
.sp-b:hover{transform:translateY(-2px);box-shadow:0 8px 20px rgba(123,123,243,.3)}
.sp-b.gh{background:var(--surface-solid,#0f172a);border:1px solid var(--border,rgba(148,163,184,.24));color:var(--text-2,#cbd5e1)}
.sp-b.gh:hover{border-color:var(--b);color:var(--b)}
.sp-b.ok{background:linear-gradient(135deg,#22c55e,#16a34a)}
.sp-b.wn{background:linear-gradient(135deg,#f59e0b,#d97706)}
.sp-b.bd{background:linear-gradient(135deg,#ef4444,#dc2626)}
.sp-acts{display:flex;gap:7px;flex-wrap:wrap}
.sp-acts .sp-b{flex:1 1 auto;min-width:110px}
.sp-tbl{border:1px solid var(--border,rgba(148,163,184,.16));border-radius:12px;overflow:auto;max-height:340px;background:var(--surface-solid,#0f172a);scrollbar-width:thin;scrollbar-color:#7b7bf3 rgba(123,123,243,.08)}
.sp-tbl::-webkit-scrollbar{width:8px;height:8px}
.sp-tbl::-webkit-scrollbar-track{background:rgba(123,123,243,.08);border-radius:99px}
.sp-tbl::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#7b7bf3,#a5a5ff);border-radius:99px}
.sp-tbl table{width:100%;border-collapse:collapse;font-size:12px}
.sp-tbl th{background:rgba(123,123,243,.14);padding:9px;text-align:start;font-size:10px;font-weight:800;position:sticky;top:0;z-index:1;white-space:nowrap}
.sp-tbl td{padding:9px;border-top:1px solid var(--border,rgba(148,163,184,.12))}
.sp-prog{height:9px;border-radius:99px;background:rgba(148,163,184,.18);overflow:hidden}
.sp-prog i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#22c55e,#16a34a);transition:width .7s}
.sp-note{border-radius:11px;padding:10px 13px;font-size:11.5px;line-height:1.8;background:rgba(59,130,246,.09);border:1px solid rgba(59,130,246,.3);color:var(--text-2,#cbd5e1)}
.sp-note.wn{background:rgba(245,158,11,.1);border-color:rgba(245,158,11,.35)}
.sp-empty{text-align:center;padding:28px;color:var(--muted,#94a3b8);font-size:13px}
.sp-map{display:grid;grid-template-columns:repeat(auto-fill,minmax(30px,1fr));gap:4px}
.sp-sq{aspect-ratio:1;border-radius:7px;display:grid;place-items:center;font-family:var(--font-en);font-size:9.5px;font-weight:800;border:1px solid var(--border);background:var(--surface-solid,#0f172a);color:var(--muted)}
.sp-sq.p{background:linear-gradient(135deg,#22c55e,#16a34a);border-color:transparent;color:#fff}
.sp-sq.a{background:linear-gradient(135deg,#ef4444,#dc2626);border-color:transparent;color:#fff}
.sp-sq.c{background:repeating-linear-gradient(45deg,rgba(239,68,68,.2),rgba(239,68,68,.2) 3px,transparent 3px,transparent 6px);border-color:rgba(239,68,68,.4)}
.sp-sq.e{opacity:.4}
@media (max-width:640px){.sp-hero{padding:17px}.sp-av{width:66px;height:66px}.sp-hs{width:100%}.sp-hst{flex:1;min-width:0;padding:9px 7px}.sp-hst b{font-size:19px}.sp-grid{grid-template-columns:1fr}.sp-acts .sp-b{flex:1 1 calc(50% - 4px);min-width:0}}
`;
function css(){ if(document.getElementById('spCss')) return; const s = document.createElement('style'); s.id = 'spCss'; s.textContent = CSS; document.head.appendChild(s); }
const st = { tab: 'overview' };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const groupsOf = sid => repo.list('groups').filter(g => (g.studentIds || []).map(String).includes(String(sid)));
const teamOf = g => { const t = repo.get('users', g?.teacherId); return t?.name ? 'تيم ' + t.name : 'تيم الأستاذ'; };

export async function mountStudentProfileHub(el, opts = {}){
  css();
  const q = new URLSearchParams(location.search);
  const sid = opts.studentId || opts.sid || q.get('id') || q.get('student');
  const s = repo.get('users', sid);
  if(!s){ el.innerHTML = '<div class="sp"><div class="sp-card sp-empty">🔎 الطالب مش موجود — افتح الملف من سجل الطلاب.</div></div>'; return; }
  const gs = groupsOf(sid);
  const all = attendance.studentAllStats(sid), mo = attendance.studentMonthStats(sid);
  const per = gs.map(g => {
    const key = cycles.openRangeOf(g).key;
    const rows = payments.dueMonths(sid, g);
    const cur = rows.find(r => r.month === key) || { fee: payments.effFee(s, g), paid: 0, rem: payments.effFee(s, g) };
    const old = rows.filter(r => r.month !== key && num(r.rem) > 0);
    return { g, key, cur, old, v: cycles.groupSessions(g.id, key), arr: old.reduce((x, r) => x + num(r.rem), 0) };
  });
  const due = per.reduce((x, p) => x + num(p.cur.rem) + p.arr, 0);
  const bal = points.pointsBalance(sid);
  const comp = profile.completion(s);
  const attempts = repo.query('examAttempts', a => a.studentId === sid && a.refType !== 'practice');
  const rel = attempts.filter(a => a.status === 'released');
  const avg = rel.length ? Math.round(rel.reduce((x, a) => x + num(a.pct), 0) / rel.length) : 0;
  const tabs = [['overview','👤 نظرة عامة'],['attendance','📸 الحضور'],['money','💰 المدفوعات'],['grades','📊 الدرجات'],['points','✨ النقاط'],['groups','🗂️ المجموعات'],['family','👨‍👩‍👦 ولي الأمر'],['edit','✏️ تعديل']];

  el.innerHTML = `<div class="sp">
    <section class="sp-hero">
      <div class="sp-hr">
        <img class="sp-av" id="spAv" src="${initialAvatar(s.name, 88)}" alt="" data-photo>
        <div class="sp-hm">
          <div class="sp-eye">📂 ملف الطالب</div>
          <h2>${esc(s.name)}</h2>
          <div class="sp-sub"><span>${esc(s.grade || '—')}</span><b>${esc(s.code || '—')}</b>${s.active === false ? '<span class="sp-pill bd">موقوف</span>' : ''}</div>
        </div>
        <div class="sp-hs">
          <div class="sp-hst"><b>${num(all.pct)}%</b><span>الحضور</span></div>
          <div class="sp-hst"><b>${fmt(bal)}</b><span>نقطة</span></div>
          <div class="sp-hst"><b>${avg}%</b><span>الدرجات</span></div>
          <div class="sp-hst"><b>${fmt(due)}</b><span>متبقي</span></div>
        </div>
      </div>
    </section>
    <div class="sp-tabs">${tabs.map(([k, l]) => `<button class="sp-tab ${st.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="spBody"></div>
    <div class="sp-acts">
      <a class="sp-b gh" href="${pageUrl('report.html')}?student=${encodeURIComponent(sid)}" target="_blank" rel="noopener">📄 تقرير مطبوع</a>
      <button class="sp-b gh" data-msg>💬 رسالة</button>
      <button class="sp-b wn" data-praise>🌟 ثناء</button>
      <button class="sp-b" data-photo2>🖼️ صورة الطالب</button>
    </div>
  </div>`;
  personImage(s).then(src => { const im = el.querySelector('#spAv'); if(im) im.src = src; }).catch(() => {});
  const re = () => mountStudentProfileHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; re(); });
  const photo = () => openPhotoManager(s, { onDone: re, rewardKey: 'photoUpload' });
  el.querySelector('[data-photo]').onclick = photo;
  el.querySelector('[data-photo2]').onclick = photo;
  el.querySelector('[data-msg]').onclick = () => openMessageChooser(s, { groupId: gs[0]?.id || null });
  el.querySelector('[data-praise]').onclick = () => praiseModal(sid, re);
  const body = el.querySelector('#spBody');
  if(st.tab === 'overview') overview(body, s, { gs, all, mo, due, bal, comp, avg, attempts: attempts.length });
  else if(st.tab === 'attendance') attendanceTab(body, s, gs);
  else if(st.tab === 'money') moneyTab(body, s, per);
  else if(st.tab === 'grades') gradesTab(body, attempts);
  else if(st.tab === 'points') pointsTab(body, sid);
  else if(st.tab === 'groups') groupsTab(body, sid, per, re);
  else if(st.tab === 'family') familyTab(body, s, re);
  else editTab(body, s, re);
  paintAvatars(body).catch(() => {});
}
/** Alias — boot/student-profile.js imports this name. */
export const mountStudentProfile = mountStudentProfileHub;
export const mountStudentProfilePage = mountStudentProfileHub;

function overview(body, s, D){
  const tips = [];
  if(!s.phone) tips.push('موبايل الطالب ناقص');
  if(!s.parentPhone) tips.push('موبايل ولي الأمر ناقص');
  if(!s.school) tips.push('المدرسة ناقصة');
  if(!s.address) tips.push('العنوان ناقص');
  if(!s.photoUrl && !s.photoLocal) tips.push('مفيش صورة شخصية');
  body.innerHTML = `<div class="sp-grid">
    <div class="sp-card"><div class="sp-ch"><b>👤 البيانات</b><span class="sp-pill ${D.comp >= 100 ? 'ok' : 'wn'}">${D.comp}% مكتمل</span></div>
      <div class="sp-prog"><i style="width:${D.comp}%"></i></div>
      <div class="sp-line"><span>الاسم</span><b>${esc(s.name)}</b></div>
      <div class="sp-line"><span>الكود</span><b>${esc(s.code || '—')}</b></div>
      ${s.legacyCode ? `<div class="sp-line"><span>كود قديم</span><b>${esc(s.legacyCode)}</b></div>` : ''}
      <div class="sp-line"><span>الصف</span><b>${esc(s.grade || '—')}</b></div>
      <div class="sp-line"><span>الموبايل</span><b>${esc(s.phone || '—')}</b></div>
      <div class="sp-line"><span>المدرسة</span><b>${esc(s.school || '—')}</b></div>
      <div class="sp-line"><span>ولي الأمر</span><b>${esc(s.parentName || '—')}</b></div>
      <div class="sp-line"><span>موبايل ولي الأمر</span><b>${esc(s.parentPhone || '—')}</b></div>
      ${tips.length ? `<div class="sp-note wn">⚠️ ${tips.join(' · ')}</div>` : '<div class="sp-note">🎉 البروفايل كامل</div>'}</div>
    <div class="sp-card"><div class="sp-ch"><b>📊 الملخص</b></div>
      <div class="sp-line"><span>مجموعات</span><b>${D.gs.length}</b></div>
      <div class="sp-line"><span>حصص مرصودة</span><b>${num(D.all.sessions)}</b></div>
      <div class="sp-line"><span>حضور الشهر</span><b>${num(D.mo.pct)}%</b></div>
      <div class="sp-line"><span>سلسلة الحضور</span><b>${attendance.studentStreak(s.id)}</b></div>
      <div class="sp-line"><span>امتحانات</span><b>${D.attempts}</b></div>
      <div class="sp-line"><span>متوسط الدرجات</span><b>${D.avg}%</b></div>
      <div class="sp-line"><span>رصيد النقاط</span><b>${fmt(D.bal)}</b></div>
      <div class="sp-line"><span>المتبقي</span><b class="${D.due ? 'due' : 'clr'}">${fmt(D.due)} ج</b></div></div>
  </div>`;
}
function attendanceTab(body, s, gs){
  const log = attendance.studentLog(s.id, 60).filter(r => gs.some(g => g.id === r.groupId));
  body.innerHTML = `<div class="sp">${gs.map(g => {
    const key = cycles.openRangeOf(g).key;
    const v = cycles.squaresView(g.id, key);
    const atts = new Map(repo.query('attendance', a => a.groupId === g.id && a.status === 'approved').map(a => [a.date, a]));
    return `<div class="sp-card"><div class="sp-ch"><b>${esc(g.name)}</b><span class="sp-pill">${esc(key.replace('cycle-','دورة '))}</span><span class="sp-pill">${v.done}/${v.required}</span></div>
      <div class="sp-map">${v.cells.map(c => {
        const rec = (atts.get(c.date)?.records || []).find(r => r.studentId === s.id);
        const cls = c.state === 'cancelled' ? 'c' : c.state === 'empty' ? 'e' : rec ? (rec.status === 'absent' ? 'a' : 'p') : '';
        return `<div class="sp-sq ${cls}" title="${esc(c.date || 'جاية')}">${c.date ? c.date.slice(8) : c.i + 1}</div>`;
      }).join('')}</div></div>`;
  }).join('') || '<div class="sp-card sp-empty">مفيش مجموعات</div>'}
  <div class="sp-card"><div class="sp-ch"><b>🧾 سجل الحصص</b><span class="sp-pill">${log.length}</span></div>
    ${log.length ? `<div class="sp-tbl"><table><thead><tr><th>التاريخ</th><th>المجموعة</th><th>الحالة</th></tr></thead><tbody>${log.map(r => `<tr><td>${esc(r.date)}</td><td>${esc(r.group)}</td><td>${!r.approved ? '⏳ مستني' : r.recorded ? (r.status === 'present' ? '✅ حاضر' : '❌ غايب') : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="sp-empty">مفيش سجل</div>'}</div></div>`;
}
function moneyTab(body, s, per){
  const pays = repo.query('payments', p => p.studentId === s.id && !p.unregistered).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  body.innerHTML = `<div class="sp">${per.map(p => `<div class="sp-card"><div class="sp-ch"><b>${esc(p.g.name)}</b><span class="sp-pill">${esc(p.key.replace('cycle-','دورة '))}</span></div>
    <div class="sp-line"><span>الشهرية</span><b>${fmt(p.cur.fee)} ج</b></div>
    <div class="sp-line"><span>مسدد</span><b class="clr">${fmt(p.cur.paid)} ج</b></div>
    <div class="sp-line"><span>متبقي</span><b class="${num(p.cur.rem) ? 'due' : 'clr'}">${fmt(p.cur.rem)} ج</b></div>
    ${p.old.map(o => `<div class="sp-line"><span>متأخر ${esc(o.month.replace('cycle-','دورة '))}</span><b class="due">${fmt(o.rem)} ج</b></div>`).join('')}</div>`).join('') || '<div class="sp-card sp-empty">مفيش مجموعات</div>'}
  <div class="sp-card"><div class="sp-ch"><b>🧾 الدفعات</b><span class="sp-pill">${pays.length}</span></div>
    ${pays.length ? `<div class="sp-tbl"><table><thead><tr><th>التاريخ</th><th>المجموعة</th><th>الدورة</th><th>المبلغ</th><th></th></tr></thead><tbody>${pays.map(p => `<tr><td>${esc(p.date)}</td><td>${esc(repo.get('groups', p.groupId)?.name || '')}</td><td>${esc(String(p.cycle||'').replace('cycle-','د'))}</td><td><b>${fmt(p.amount)} ج</b></td><td><a class="sp-b gh" style="padding:5px 9px" href="${pageUrl('ticket.html')}?payment=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">🧾</a></td></tr>`).join('')}</tbody></table></div>` : '<div class="sp-empty">مفيش دفعات</div>'}</div></div>`;
}
function gradesTab(body, attempts){
  body.innerHTML = `<div class="sp-card"><div class="sp-ch"><b>📊 كل الامتحانات</b><span class="sp-pill">${attempts.length}</span></div>
    ${attempts.length ? `<div class="sp-tbl"><table><thead><tr><th>الامتحان</th><th>المجموعة</th><th>الدرجة</th><th>النسبة</th><th>الحالة</th></tr></thead><tbody>${attempts.slice().sort((a,b)=>(b.at||0)-(a.at||0)).map(a => `<tr><td><b>${esc(a.examTitle)}</b></td><td>${esc(repo.get('groups', a.groupId)?.name || '')}</td><td>${a.status === 'released' ? a.score + '/' + a.max : '—'}</td><td>${a.status === 'released' ? num(a.pct) + '%' : '—'}</td><td><span class="sp-pill ${a.status === 'released' ? (num(a.pct) >= 50 ? 'ok' : 'bd') : 'wn'}">${a.status === 'released' ? (num(a.pct) >= 50 ? 'ناجح' : 'راسب') : 'مستني'}</span></td></tr>`).join('')}</tbody></table></div>` : '<div class="sp-empty">مفيش امتحانات</div>'}</div>`;
}
function pointsTab(body, sid){
  const log = repo.query('manualPoints', p => p.studentId === sid).sort((a, b) => (b.at || 0) - (a.at || 0));
  const orders = repo.query('storeOrders', o => o.studentId === sid);
  body.innerHTML = `<div class="sp-grid">
    <div class="sp-card"><div class="sp-ch"><b>✨ سجل النقاط</b><span class="sp-pill">${log.length}</span></div>
      ${log.length ? `<div class="sp-tbl"><table><thead><tr><th>السبب</th><th>النقاط</th><th>التاريخ</th></tr></thead><tbody>${log.map(p => `<tr><td>${esc(p.reason)}</td><td><b style="color:${p.points > 0 ? '#22c55e' : '#ef4444'}">${p.points > 0 ? '+' : ''}${p.points}</b></td><td>${new Date(p.at).toLocaleDateString('ar-EG')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="sp-empty">مفيش حركات</div>'}</div>
    <div class="sp-card"><div class="sp-ch"><b>🎁 طلبات المتجر</b><span class="sp-pill">${orders.length}</span></div>
      ${orders.length ? orders.map(o => `<div class="sp-line"><span>${esc(o.title)}</span><span class="sp-pill ${o.status === 'delivered' ? 'ok' : o.status === 'rejected' ? 'bd' : 'wn'}">${o.status === 'delivered' ? 'اتسلّم' : o.status === 'approved' ? 'اتقبل' : o.status === 'rejected' ? 'اترفض' : 'مستني'}</span></div>`).join('') : '<div class="sp-empty">مفيش طلبات</div>'}</div>
  </div>`;
}
function groupsTab(body, sid, per, re){
  const myGroups = repo.list('groups');
  const out = myGroups.filter(g => !(g.studentIds || []).map(String).includes(String(sid)));
  body.innerHTML = `<div class="sp-grid">${per.map(p => `<div class="sp-card"><div class="sp-ch"><b>${esc(p.g.name)}</b><span class="sp-pill">${esc(p.g.grade || '')}</span></div>
    <div class="sp-line"><span>الأستاذ</span><b>${esc(teamOf(p.g))}</b></div>
    <div class="sp-line"><span>السنتر</span><b>${esc(p.g.center || '—')}</b></div>
    <div class="sp-line"><span>المواعيد</span><b style="font-family:inherit;font-size:11px">${schedulesOf(p.g).map(x => dayAr(x.day) + ' ' + fmt12(x.time)).join(' · ') || '—'}</b></div>
    <div class="sp-line"><span>حصص الدورة</span><b>${num(p.v.done)}/${num(p.v.required, 8)}</b></div>
    <div class="sp-prog"><i style="width:${num(p.v.required) ? Math.min(100, Math.round(num(p.v.done) * 100 / num(p.v.required))) : 0}%"></i></div>
    <div class="sp-acts"><button class="sp-b bd" data-rm-group="${esc(p.g.id)}">➖ شيل من المجموعة</button></div></div>`).join('') || '<div class="sp-card sp-empty">مفيش مجموعات</div>'}</div>
  ${out.length ? `<div class="sp-card" style="margin-top:13px"><div class="sp-ch"><b>➕ ضمّ لمجموعة</b></div>
    <select class="input" id="spAddG">${out.map(g => `<option value="${esc(g.id)}">${esc(g.name)} · ${esc(g.center || '')} · ${esc(g.grade || '')}</option>`).join('')}</select>
    <div class="sp-acts"><button class="sp-b ok" data-add-group>➕ ضمّ</button></div></div>` : ''}`;
  body.querySelectorAll('[data-rm-group]').forEach(b => b.onclick = () => {
    const g = repo.get('groups', b.dataset.rmGroup);
    openModal({ title: '➖ إزالة من ' + g.name, bodyHtml: modalNote('الطالب هيتشال من المجموعة. الدفعات والحضور بيفضلوا في السجل.'), submitLabel: 'شيل',
      onSubmit: (d, close) => {
        repo.set('groups', g.id, { ...g, studentIds: (g.studentIds || []).filter(x => String(x) !== String(sid)), leaderId: g.leaderId === sid ? null : g.leaderId, updatedAt: Date.now() });
        repo.remove('enrollments', 'en_' + sid + '_' + g.id);
        EventBus.publish('assignment:changed', { studentId: sid, groupId: g.id });
        EventBus.publish('groups:changed', { groupId: g.id });
        close(true); toast.info('اتشال من المجموعة'); re();
      } });
  });
  body.querySelector('[data-add-group]')?.addEventListener('click', () => {
    const gid = body.querySelector('#spAddG').value;
    const g = repo.get('groups', gid);
    if(!g) return;
    const ids = [...new Set([...(g.studentIds || []), sid])];
    repo.set('groups', gid, { ...g, studentIds: ids, expectedStudents: Math.max(Number(g.expectedStudents) || 0, ids.length), updatedAt: Date.now() });
    const enId = 'en_' + sid + '_' + gid;
    repo.set('enrollments', enId, { id: enId, studentId: sid, groupId: gid, teacherId: g.teacherId, status: 'active', enrolledAt: Date.now(), source: 'profile' });
    EventBus.publish('assignment:changed', { studentId: sid, groupId: gid });
    EventBus.publish('groups:changed', { groupId: gid });
    confetti(70); toast.success('اتضمّ للمجموعة ✅'); re();
  });
}
function familyTab(body, s, re){
  const p = parentUserOf(s);
  const sib = siblingsOf(s);
  body.innerHTML = `<div class="sp-grid">
    <div class="sp-card"><div class="sp-ch"><b>👨‍👩‍👦 ولي الأمر</b></div>
      <div class="sp-line"><span>الاسم</span><b>${esc(s.parentName || '—')}</b></div>
      <div class="sp-line"><span>الموبايل</span><b>${esc(s.parentPhone || '—')}</b></div>
      <div class="sp-line"><span>كود المتابعة</span><b>${esc(s.parentAccess || 'مفيش')}</b></div>
      ${p ? `<div class="sp-line"><span>حساب مربوط</span><span class="sp-pill ok">${esc(p.name)}</span></div>` : '<div class="sp-note wn">مفيش حساب ولي أمر — اعمل حساب دور «ولي أمر» بنفس الرقم من حسابات المنصة.</div>'}
      <div class="sp-acts"><button class="sp-b" data-gen-access>🔑 ولّد كود متابعة</button></div></div>
    <div class="sp-card"><div class="sp-ch"><b>👨‍👩‍👧 الإخوة</b><span class="sp-pill">${sib.length}</span></div>
      ${sib.length ? sib.map(x => `<div class="sp-line"><span>${esc(x.name)}</span><b>${esc(x.code || '')}</b></div>`).join('') : '<div class="sp-empty">مفيش إخوة مسجلين</div>'}</div>
  </div>`;
  body.querySelector('[data-gen-access]').onclick = () => {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    repo.set('users', s.id, { ...repo.get('users', s.id), parentAccess: code, updatedAt: Date.now() });
    EventBus.publish('users:changed', { id: s.id });
    confetti(60); toast.success('كود المتابعة: ' + code); re();
  };
}
function editTab(body, s, re){
  body.innerHTML = `<div class="sp-card"><div class="sp-ch"><b>✏️ تعديل بيانات الطالب</b></div>
    <div class="rg-two">${textField('الاسم الكامل', 'name', 'text', s.name || '', true)}${textField('الكود', 'code', 'text', s.code || '')}</div>
    <div class="rg-two">${textField('الموبايل', 'phone', 'tel', s.phone || '')}${textField('الإيميل', 'email', 'email', s.email || '')}</div>
    <div class="rg-two">${selectField('المرحلة', 'stage', STAGES, s.stage || 'ثانوي')}${selectField('الصف', 'grade', gradesOf(s.stage || 'ثانوي'), s.grade || '')}</div>
    <div class="rg-two">${textField('المدرسة', 'school', 'text', s.school || '')}${textField('شهرية خاصة (اختياري)', 'customFee', 'number', s.customFee || '')}</div>
    <div class="rg-two">${textField('ولي الأمر', 'parentName', 'text', s.parentName || '')}${textField('موبايل ولي الأمر', 'parentPhone', 'tel', s.parentPhone || '')}</div>
    <div class="efx-field"><label>العنوان</label><textarea class="input" id="f_address" rows="2">${esc(s.address || '')}</textarea></div>
    <div class="rg-two">${textField('باسورد جديد (اختياري)', 'pw', 'text', '')}${textField('تأكيد', 'pw2', 'text', '')}</div>
    <div class="sp-acts"><button class="sp-b ok" data-save>💾 حفظ كل التعديلات</button></div>
    <div class="sp-note">الباسورد بيتغيّر بس لو كتبت جديد. البيانات التانية بتتحدث فوراً.</div></div>`;
  const stageSel = body.querySelector('#f_stage');
  stageSel.onchange = () => { body.querySelector('#f_grade').innerHTML = gradesOf(stageSel.value).map(g => `<option>${esc(g)}</option>`).join(''); };
  body.querySelector('[data-save]').onclick = () => {
    const g = k => body.querySelector('#f_' + k)?.value;
    const name = (g('name') || '').trim();
    if(name.length < 3){ toast.error('اكتب الاسم كامل'); return; }
    const patch = { name, code: (g('code')||'').trim(), phone: (g('phone')||'').trim(), email: (g('email')||'').trim(),
      stage: g('stage'), grade: g('grade'), school: (g('school')||'').trim(), address: (g('address')||'').trim(),
      parentName: (g('parentName')||'').trim(), parentPhone: (g('parentPhone')||'').trim(),
      customFee: Number(g('customFee')) || null, updatedAt: Date.now() };
    const pw = (g('pw') || '').trim();
    if(pw){
      if(pw.length < 4){ toast.error('الباسورد 4 أحرف على الأقل'); return; }
      if(pw !== (g('pw2')||'').trim()){ toast.error('التأكيد مش مطابق'); return; }
      patch.password = pw;
    }
    repo.set('users', s.id, { ...repo.get('users', s.id), ...patch });
    EventBus.publish('users:changed', { id: s.id });
    confetti(90); toast.success('اتحفظت كل التعديلات ✅'); re();
  };
}
function praiseModal(sid, done){
  const s = repo.get('users', sid);
  const me = auth.getCurrentUser();
  const REASONS = [['🌟','مشاركة ممتازة',5],['🧠','إجابة صح',3],['📝','واجب كامل',4],['🤝','ساعد زمايله',4],['🎯','تركيز والتزام',3],['🏆','الأول على المجموعة',8]];
  let picked = null;
  openModal({ title: '🌟 ثناء — ' + s.name, wide: true, submitLabel: '🌟 ابعت',
    bodyHtml: `<div class="sp-grid">${REASONS.map(([i, l, p], k) => `<button type="button" class="sp-card" data-r="${k}" style="cursor:pointer;text-align:center"><div style="font-size:26px">${i}</div><b>${l}</b><span class="sp-pill ok">+${p}</span></button>`).join('')}</div>`,
    onOpen: R => R.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { picked = +b.dataset.r; R.querySelectorAll('[data-r]').forEach(x => x.style.borderColor = x === b ? '#f59e0b' : ''); }),
    onSubmit: (d, close) => {
      if(picked === null) throw new Error('اختار سبب');
      const [i, l, p] = REASONS[picked];
      const id = 'mp_' + Date.now().toString(36);
      repo.set('manualPoints', id, { id, studentId: sid, points: p, reason: i + ' ' + l, by: me.id, teacherId: s.teacherId || null, ref: 'praise_' + id, at: Date.now() });
      EventBus.publish('points:added', { studentId: sid, points: p });
      close(true); confetti(110); toast.success('اتبعت الثناء +' + p + ' ✅'); done?.();
    } });
}
export default mountStudentProfileHub;