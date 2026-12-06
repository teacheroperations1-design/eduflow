// Teacher home — live session with INSTANT PRAISE + barcode scan → admin actions within teacher scope.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { EventBus } from '../../core/bus.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML } from '../components/people.js';
import { groupsInScope, studentsOfGroup, enrollStudent, unenrollStudent } from '../../domain/assignments.js';
import * as attendance from '../../domain/attendance.js';
import * as cycles from '../../domain/cycles.js';
import * as points from '../../domain/points.js';
import { schedulesOf, durationOf, fmt12, dayAr, toMin } from '../../domain/schedule.js';

const CSS = `
.th{--a:#7b7bf3;--b:#a5a5ff;--ok:#22c55e;--wn:#f59e0b;--bd:#ef4444;--nf:#3b82f6;
  display:flex;flex-direction:column;gap:15px;font-family:var(--font-ar,'Cairo',sans-serif)}
.th *{box-sizing:border-box}
.th ::-webkit-scrollbar{width:9px;height:9px}
.th ::-webkit-scrollbar-track{background:rgba(123,123,243,.08);border-radius:99px}
.th ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--a),var(--b));border-radius:99px}
@keyframes thIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes thPulse{0%,100%{box-shadow:0 0 0 0 rgba(34,197,94,.55)}70%{box-shadow:0 0 0 10px rgba(34,197,94,0)}}
.th-a{animation:thIn .42s cubic-bezier(.2,.8,.3,1) both}
.th-hero{position:relative;overflow:hidden;border-radius:20px;padding:22px;color:#fff;
  background:linear-gradient(135deg,#6d6df2,#8f8ff5 52%,#a5a5ff);box-shadow:0 20px 48px rgba(109,109,242,.3)}
.th-hero::after{content:"";position:absolute;width:300px;height:300px;top:-170px;inset-inline-end:-90px;border-radius:50%;
  background:radial-gradient(circle,rgba(255,255,255,.32),transparent 66%);filter:blur(28px);pointer-events:none}
.th-hr{position:relative;display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.th-hm{flex:1;min-width:200px}
.th-eyebrow{font-size:11.5px;font-weight:800;opacity:.92}
.th-hm h2{font-size:clamp(20px,4vw,28px);font-weight:900;margin:4px 0 5px}
.th-hsub{font-size:12.5px;opacity:.95}
.th-hs{display:flex;gap:9px;flex-wrap:wrap}
.th-hst{background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.3);border-radius:13px;padding:11px 15px;text-align:center;min-width:84px}
.th-hst b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:23px;font-weight:800;line-height:1.1}
.th-hst span{font-size:10px;font-weight:700;opacity:.92}
.th-quick{display:flex;gap:9px;flex-wrap:wrap}
.th-q{flex:1 1 160px;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:14px 16px;border-radius:14px;
  border:none;font-family:inherit;font-size:13px;font-weight:800;cursor:pointer;color:#fff;transition:transform .18s,box-shadow .18s}
.th-q:hover{transform:translateY(-3px);box-shadow:0 14px 30px rgba(2,6,23,.3)}
.th-q.praise{background:linear-gradient(135deg,#f59e0b,#d97706)}
.th-q.scan{background:linear-gradient(135deg,#3b82f6,#2563eb)}
.th-q.board{background:linear-gradient(135deg,#7b7bf3,#6d6df2)}
.th-q i{font-style:normal;font-size:19px}
.th-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.th-k{position:relative;overflow:hidden;background:var(--surface,rgba(30,41,59,.55));border:1px solid var(--border,rgba(148,163,184,.18));
  border-radius:15px;padding:15px 12px;text-align:center;transition:transform .2s}
.th-k:hover{transform:translateY(-3px)}
.th-k::before{content:"";position:absolute;inset-inline-start:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--a),var(--b))}
.th-k.ok::before{background:linear-gradient(180deg,#22c55e,#10b981)}
.th-k.wn::before{background:linear-gradient(180deg,#f59e0b,#ef4444)}
.th-k i{font-style:normal;font-size:19px;display:block}
.th-k b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:25px;font-weight:800;color:var(--a);line-height:1.15;margin-top:2px}
.th-k.ok b{color:var(--ok)}.th-k.wn b{color:var(--wn)}
.th-k span{display:block;font-size:10.5px;color:var(--muted,#94a3b8);font-weight:700;margin-top:3px}
.th-sec{display:flex;align-items:center;gap:9px;flex-wrap:wrap;font-size:16px;font-weight:900}
.th-sec .sp{flex:1}
.th-pill{font-family:var(--font-en,'Poppins',monospace);font-size:10.5px;font-weight:800;padding:3px 11px;border-radius:99px;background:rgba(123,123,243,.16);color:var(--b);white-space:nowrap}
.th-pill.ok{background:rgba(34,197,94,.16);color:var(--ok)}
.th-pill.wn{background:rgba(245,158,11,.16);color:var(--wn)}
.th-pill.bd{background:rgba(239,68,68,.16);color:var(--bd)}
.th-pill.live{animation:thPulse 1.9s infinite}
.th-c{background:var(--surface,rgba(30,41,59,.55));border:1px solid var(--border,rgba(148,163,184,.18));border-radius:17px;padding:17px;
  display:flex;flex-direction:column;gap:12px;position:relative;overflow:hidden}
.th-c.live{border-color:rgba(34,197,94,.5);background:linear-gradient(135deg,rgba(34,197,94,.09),var(--surface,rgba(30,41,59,.55)))}
.th-ch{display:flex;align-items:flex-start;gap:9px;flex-wrap:wrap}
.th-ch b{flex:1;min-width:130px;font-size:15.5px;font-weight:900;line-height:1.4}
.th-sub{font-size:10.5px;color:var(--muted,#94a3b8);line-height:1.65}
.th-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:13px;align-items:start}
.th-acts{display:flex;gap:7px;flex-wrap:wrap}
.th-btn{flex:1 1 auto;min-width:100px;display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:10px 14px;border-radius:11px;
  border:none;background:linear-gradient(135deg,var(--a),#6d6df2);color:#fff;font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;
  transition:transform .18s,box-shadow .18s;text-decoration:none!important}
.th-btn:hover{transform:translateY(-2px);box-shadow:0 10px 24px rgba(123,123,243,.3)}
.th-btn.ok{background:linear-gradient(135deg,#22c55e,#16a34a)}
.th-btn.wn{background:linear-gradient(135deg,#f59e0b,#d97706)}
.th-btn.nf{background:linear-gradient(135deg,#3b82f6,#2563eb)}
.th-btn.gh{background:var(--surface-solid,#0f172a);border:1px solid var(--border,rgba(148,163,184,.24));color:var(--text-2,#cbd5e1)}
.th-btn.gh:hover{border-color:var(--b);color:var(--b)}
.th-prog{height:9px;border-radius:99px;background:rgba(148,163,184,.18);overflow:hidden}
.th-prog i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#22c55e,#16a34a);transition:width .7s}
.th-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px dashed var(--border,rgba(148,163,184,.18));font-size:12px;flex-wrap:wrap}
.th-line:last-child{border:none}
.th-line span{color:var(--muted,#94a3b8);font-weight:700}
.th-line b{font-family:var(--font-en,'Poppins',monospace);font-weight:800}
.th-empty{text-align:center;padding:26px 18px;color:var(--muted,#94a3b8);font-size:13px}
.th-empty i{font-style:normal;font-size:34px;display:block;margin-bottom:8px}
.th-pick{display:flex;flex-direction:column;gap:7px;max-height:52vh;overflow-y:auto;padding-inline-end:4px}
.th-prow{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--border,rgba(148,163,184,.18));
  border-radius:12px;background:var(--surface-solid,#0f172a);flex-wrap:wrap;transition:.16s}
.th-prow:hover{border-color:var(--a)}
.th-prow .nm{flex:1;min-width:120px}
.th-prow .nm b{display:block;font-size:13px}
.th-prow .nm small{display:block;font-size:10px;color:var(--muted,#94a3b8);font-family:var(--font-en,'Poppins',monospace)}
.th-reasons{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:7px}
.th-reason{padding:11px 9px;border-radius:12px;border:1px solid var(--border,rgba(148,163,184,.2));background:var(--surface-solid,#0f172a);
  color:var(--text-2,#cbd5e1);font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;text-align:center;transition:.16s}
.th-reason:hover{border-color:var(--wn);color:var(--wn)}
.th-reason.on{background:linear-gradient(135deg,#f59e0b,#d97706);color:#fff;border-color:transparent}
.th-reason i{font-style:normal;display:block;font-size:19px;margin-bottom:3px}
.th-in{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--border,rgba(148,163,184,.2));
  background:var(--input-bg,rgba(15,23,42,.6));color:var(--text,#f1f5f9);font-family:var(--font-en,'Poppins',monospace);
  font-size:16px;font-weight:800;text-transform:uppercase;text-align:center}
.th-err{color:var(--bd);font-size:12px;font-weight:700;min-height:17px;margin-top:6px}
@media (max-width:640px){.th-hero{padding:17px}.th-hs{width:100%}.th-hst{flex:1;min-width:0;padding:9px 7px}.th-hst b{font-size:20px}
  .th-kpis{grid-template-columns:repeat(2,1fr)}.th-k b{font-size:21px}.th-grid{grid-template-columns:1fr}
  .th-btn{flex:1 1 calc(50% - 4px);min-width:0}.th-q{flex:1 1 100%}.th-reasons{grid-template-columns:repeat(2,1fr)}}
`;
function css(){ if(document.getElementById('thCss')) return; const s = document.createElement('style'); s.id = 'thCss'; s.textContent = CSS; document.head.appendChild(s); }
const fmt = n => Number(n || 0).toLocaleString('en-US');
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const JS_DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const REASONS = [
  ['🌟', 'مشاركة ممتازة', 5], ['🧠', 'إجابة صح', 3], ['📝', 'واجب كامل', 4],
  ['🤝', 'ساعد زمايله', 4], ['🎯', 'تركيز والتزام', 3], ['🏆', 'الأول على المجموعة', 8],
  ['💪', 'تحسّن ملحوظ', 5], ['📸', 'حضور مبكر', 2]
];
function liveSessions(gs){
  const d = iso(new Date()), wd = JS_DAYS[new Date().getDay()];
  const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const cs = repo.get('cancelledSessions', 'cs_' + d), ov = repo.get('dayOverrides', d);
  return gs.map(g => {
    const cancelled = (cs?.groups || []).includes(g.id);
    const ex = (ov?.extra || []).filter(e => e.gid === g.id);
    const t = ex.length ? ex[ex.length - 1].time : (ov?.times?.[g.id] || schedulesOf(g).find(s => s.day === wd)?.time);
    if(!t) return null;
    const start = toMin(t), end = start + durationOf(g);
    const meta = (cs?.details || {})[g.id];
    return { g, date: d, time: t, start, end, cancelled, postponed: cancelled && meta?.kind === 'postponed', toDate: meta?.toDate,
      live: !cancelled && nowMin >= start - 15 && nowMin <= end, soon: !cancelled && nowMin < start - 15, done: !cancelled && nowMin > end,
      extra: ex.length > 0 };
  }).filter(Boolean).sort((a, b) => a.start - b.start);
}
/* ---------- INSTANT PRAISE ---------- */
export function openPraiseModal(sid, onDone){
  const s = repo.get('users', sid);
  if(!s){ toast.error('الطالب مش موجود'); return; }
  const me = auth.getCurrentUser();
  let picked = null;
  openModal({
    title: '🌟 ثناء فوري — ' + s.name, wide: true, submitLabel: '🌟 ابعت الثناء',
    bodyHtml: modalNote('اختار سبب الثناء — النقاط هتتضاف فوراً الطالب هيوصله إشعار.') +
      `<div class="th"><div class="th-reasons" id="thR">${REASONS.map(([i, l, p], k) => `<button type="button" class="th-reason" data-r="${k}"><i>${i}</i>${l}<br><b>+${p}</b></button>`).join('')}</div>
      <div class="th-line"><span>الرصيد الحالي</span><b>${points.pointsBalance(sid)}</b></div></div>`,
    onOpen: R => {
      R.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
        picked = Number(b.dataset.r);
        R.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', x === b));
      });
    },
    onSubmit: (d, close) => {
      if(picked === null) throw new Error('اختار سبب الثناء');
      const [icon, label, pts] = REASONS[picked];
      const id = 'mp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      repo.set('manualPoints', id, { id, studentId: sid, points: pts, reason: icon + ' ' + label, by: me.id, teacherId: me.id, ref: 'praise-' + sid + '-' + Date.now(), at: Date.now() });
      const nid = 'nt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      repo.set('notifications', nid, { id: nid, targetUserId: sid, title: '🌟 ثناء من ' + me.name, message: icon + ' ' + label + ' — +' + pts + ' نقطة!', type: 'success', priority: 'high', meta: { event: 'points:added', refId: id, section: 'points' }, read: false, reads: {}, at: Date.now() });
      EventBus.publish('points:added', { studentId: sid, points: pts });
      EventBus.publish('notify:new', repo.get('notifications', nid));
      close(true); confetti(110); toast.success(icon + ' اتبعت الثناء لـ' + s.name.split(' ')[0] + ' (+' + pts + ')');
      onDone?.();
    }
  });
}
function praiseGroupModal(gid, onDone){
  const g = repo.get('groups', gid);
  const students = studentsOfGroup(gid);
  if(!students.length){ toast.warning('المجموعة فاضية'); return; }
  openModal({
    title: '🌟 ثناء فوري — ' + g.name, wide: true, submitLabel: false,
    bodyHtml: modalNote('اختار الطالب اللي عاوز تثني عليه — الثناء بيتسجّل فوراً.'),
    onOpen: R => {
      const box = R.querySelector('.efx-body') || R;
      box.innerHTML = modalNote('اختار الطالب — الثناء بيتسجّل فوراً والطالب يوصله إشعار.') +
        `<div class="th"><input class="th-in" id="thPQ" placeholder="🔎 اسم أو كود…" style="text-transform:none;font-family:inherit">
        <div class="th-pick" id="thList">${students.map(s => `<div class="th-prow" data-row="${esc(s.id)}">
          ${avatarHTML(s, { size: 36 })}<div class="nm"><b>${esc(s.name)}</b><small>${esc(s.code || '')} · ${points.pointsBalance(s.id)} نقطة</small></div>
          <button class="th-btn wn" data-p="${esc(s.id)}" style="flex:0 0 auto">🌟 ثناء</button></div>`).join('')}</div></div>`;
      box.querySelector('#thPQ').addEventListener('input', e => {
        const k = e.target.value.toLowerCase();
        box.querySelectorAll('[data-row]').forEach(r => { r.style.display = r.textContent.toLowerCase().includes(k) ? '' : 'none'; });
      });
      box.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
        box.closest('.efx-backdrop')?.querySelector('.efx-x')?.click();
        openPraiseModal(b.dataset.p, onDone);
      });
    }
  });
}
/* ---------- BARCODE → ADMIN ACTIONS ---------- */
function studentActionsModal(sid, onDone){
  const me = auth.getCurrentUser();
  const s = repo.get('users', sid);
  if(!s){ toast.error('الطالب مش موجود'); return; }
  const myGroups = groupsInScope(me);
  const inGroups = myGroups.filter(g => (g.studentIds || []).includes(sid));
  const outGroups = myGroups.filter(g => !(g.studentIds || []).includes(sid));
  const live = liveSessions(inGroups).find(x => x.live) || liveSessions(myGroups).find(x => x.live) || null;
  const d = iso(new Date());
  const render = R => {
    const box = R.querySelector('.efx-body') || R;
    const cur = repo.get('users', sid);
    const att = live ? attendance.attendanceFor(live.g.id, d) : null;
    const rec = att ? (att.records || []).find(r => r.studentId === sid) : null;
    box.innerHTML = `<div class="th">
      <div class="th-c"><div class="th-ch">${avatarHTML(cur, { size: 48 })}
        <div style="flex:1;min-width:140px"><b style="font-size:16px">${esc(cur.name)}</b>
          <div class="th-sub">${esc(cur.grade || '—')} · <b class="num">${esc(cur.code || '')}</b> · ✨ ${points.pointsBalance(sid)} نقطة</div></div></div>
        ${inGroups.length ? `<div class="th-sub">مجموعاتك: ${inGroups.map(g => esc(g.name)).join(' · ')}</div>` : '<div class="th-sub">مش في مجموعاتك</div>'}
        ${live ? `<div class="th-line"><span>الحصة الجارية</span><b>${esc(live.g.name)} · ${fmt12(live.time)}</b></div>
          <div class="th-line"><span>حالة الحضور</span><b>${rec ? (rec.status === 'absent' ? '❌ غايب' : '✅ حاضر') : 'لسه متسجّلش'}</b></div>` : ''}
      </div>
      <div class="th-c"><div class="th-ch"><b>⚡ أكشنز سريعة</b></div>
        <div class="th-acts">
          <button class="th-btn wn" data-a="praise">🌟 ثناء فوري</button>
          ${live ? `<button class="th-btn ok" data-a="present">✅ علّمه حاضر</button>
            <button class="th-btn gh" data-a="absent">❌ علّمه غايب</button>` : ''}
          <button class="th-btn nf" data-a="note">📝 ملاحظة متابعة</button>
          <button class="th-btn gh" data-a="profile">📂 الملف الكامل</button>
          <button class="th-btn gh" data-a="msg">💬 رسالة</button>
          ${outGroups.length && inGroups.length ? `<button class="th-btn gh" data-a="move">🔀 نقل لمجموعة</button>` : ''}
          ${outGroups.length ? `<button class="th-btn gh" data-a="add">➕ ضمّ لمجموعة</button>` : ''}
        </div>
        <div class="th-sub">الأكشنز دي في تخصصك كأستاذ — المالية والتسويات من الأسست.</div>
      </div>
    </div>`;
    const close = () => box.closest('.efx-backdrop')?.querySelector('.efx-x')?.click();
    box.querySelector('[data-a="praise"]').onclick = () => { close(); openPraiseModal(sid, onDone); };
    box.querySelector('[data-a="present"]')?.addEventListener('click', () => { markAtt(live.g.id, sid, 'present', d); render(R); onDone?.(); });
    box.querySelector('[data-a="absent"]')?.addEventListener('click', () => { markAtt(live.g.id, sid, 'absent', d); render(R); onDone?.(); });
    box.querySelector('[data-a="profile"]').onclick = () => { close(); window.open(pageUrl('student-profile.html') + '?id=' + encodeURIComponent(sid), '_blank', 'noopener'); };
    box.querySelector('[data-a="msg"]').onclick = async () => {
      close();
      try { const m = await import('../components/people.js'); m.openMessageChooser(cur, { groupId: inGroups[0]?.id || null }); }
      catch { const ph = String(cur.phone || cur.parentPhone || '').replace(/\D/g, ''); if(ph) window.open('https://wa.me/' + (ph.startsWith('0') ? '2' + ph : ph), '_blank', 'noopener'); }
    };
    box.querySelector('[data-a="note"]').onclick = () => openModal({
      title: '📝 ملاحظة متابعة — ' + cur.name, bodyHtml: textField('الملاحظة', 'note', 'text', '', true) + textField('تاريخ المتابعة (اختياري)', 'due', 'date', ''), submitLabel: 'حفظ',
      onSubmit: (dd, close2, R2) => {
        if(!validateRequired(R2)) return;
        const id = 'fu_' + Date.now().toString(36);
        repo.set('followUps', id, { id, studentId: sid, groupId: inGroups[0]?.id || null, note: dd.note, dueAt: dd.due || null, status: 'open', by: me.id, at: Date.now() });
        EventBus.publish('users:changed', { id: sid });
        close2(true); toast.success('اتحفظت الملاحظة ✅'); onDone?.();
      } });
    box.querySelector('[data-a="move"]')?.addEventListener('click', () => openModal({
      title: '🔀 نقل — ' + cur.name, bodyHtml: selectField('من', 'from', inGroups.map(g => ({ value: g.id, label: g.name })), inGroups[0].id) +
        selectField('إلى', 'to', outGroups.map(g => ({ value: g.id, label: g.name })), outGroups[0].id), submitLabel: 'انقل',
      onSubmit: (dd, close2) => {
        if(dd.from === dd.to) throw new Error('اختار مجموعتين مختلفتين');
        unenrollStudent(sid, dd.from); enrollStudent(sid, dd.to, { source: 'teacher-move' });
        close2(true); confetti(70); toast.success('اتنقل ✅'); render(R); onDone?.();
      } }));
    box.querySelector('[data-a="add"]')?.addEventListener('click', () => openModal({
      title: '➕ ضمّ لمجموعة', bodyHtml: selectField('المجموعة', 'gid', outGroups.map(g => ({ value: g.id, label: g.name + ' · ' + (g.grade || '') })), outGroups[0].id), submitLabel: 'ضمّ',
      onSubmit: (dd, close2) => { enrollStudent(sid, dd.gid, { source: 'teacher-add' }); close2(true); confetti(70); toast.success('اتضمّ ✅'); render(R); onDone?.(); } }));
  };
  openModal({ title: '🎓 أكشنز الطالب', wide: true, submitLabel: false, bodyHtml: '<div></div>', onOpen: render });
}
function markAtt(gid, sid, status, date){
  const me = auth.getCurrentUser();
  const att = attendance.attendanceFor(gid, date);
  const records = att?.records?.length
    ? att.records.map(r => r.studentId === sid ? { ...r, status, via: 'teacher', by: me.id, at: Date.now() } : r)
    : [{ studentId: sid, status, via: 'teacher', by: me.id, at: Date.now() }];
  try {
    const doc = attendance.saveManualAttendance({ groupId: gid, date, records, by: me.id, source: 'teacher', status: 'pending', via: 'teacher' });
    EventBus.publish('attendance:pending', { groupId: gid });
    toast.success(status === 'present' ? 'اتعلّم حاضر ✅ (مستني اعتماد الأسست)' : 'اتعلّم غايب ❌');
    return doc;
  } catch(e){ toast.error(e.message); }
}
function scanModal(onDone){
  const me = auth.getCurrentUser();
  const gs = groupsInScope(me);
  const ids = new Set(); gs.forEach(g => (g.studentIds || []).forEach(id => ids.add(id)));
  const up = v => String(v ?? '').trim().toUpperCase().replace(/[\s\-_.]/g, '');
  const find = code => {
    const k = up(code);
    const all = repo.query('users', u => u.role === 'student');
    return all.find(u => ids.has(u.id) && (up(u.code) === k || up(u.legacyCode) === k || up(u.studentId) === k || (u.legacyCodes || []).some(c => up(c) === k)))
      || all.find(u => up(u.code) === k || up(u.legacyCode) === k);
  };
  openModal({
    title: '📸 مسح باركود الطالب', wide: true, submitLabel: false,
    bodyHtml: modalNote('امسح الكارنيه بالكاميرا أو اكتب الكود — هتفتحلك أكشنز الطالب فوراً.'),
    onOpen: R => {
      const box = R.querySelector('.efx-body') || R;
      box.innerHTML = modalNote('امسح الكارنيه أو اكتب الكود — هتفتحلك أكشنز الطالب فوراً.') +
        `<div class="th">
          <div class="th-acts"><button class="th-btn nf" data-cam>📷 افتح الكاميرا</button></div>
          <input class="th-in" id="thCode" placeholder="EDU-8532" autocomplete="off">
          <div class="th-err" id="thErr"></div>
          <div class="th-acts"><button class="th-btn" data-go>🎓 افتح أكشنز الطالب</button></div>
          <div class="th-sub">طلابك: ${ids.size} — لو الكود مش من طلابك هتفتح الملف للقراءة بس.</div>
        </div>`;
      const close = () => box.closest('.efx-backdrop')?.querySelector('.efx-x')?.click();
      const go = () => {
        const v = box.querySelector('#thCode').value.trim();
        const err = box.querySelector('#thErr'); err.textContent = '';
        if(!v){ err.textContent = 'اكتب الكود'; return; }
        const s = find(v);
        if(!s){ err.textContent = 'الكود مش موجود'; return; }
        close(); studentActionsModal(s.id, onDone);
      };
      box.querySelector('[data-go]').onclick = go;
      box.querySelector('#thCode').onkeydown = e => { if(e.key === 'Enter') go(); };
      box.querySelector('[data-cam]').onclick = async () => {
        close();
        try {
          const m = await import('../assistant/scanner.js');
          m.openScanShortcut({ camera: true, onPick: sid => studentActionsModal(sid, onDone) });
        } catch { toast.info('الكاميرا مش متاحة — اكتب الكود'); }
      };
      setTimeout(() => box.querySelector('#thCode')?.focus(), 90);
    }
  });
}
/* ---------- HOME ---------- */
export async function mountTeacherHome(el, opts = {}){
  css();
  const me = opts.user || auth.getCurrentUser();
  const gs = groupsInScope(me);
  const sessions = liveSessions(gs);
  const live = sessions.filter(s => s.live);
  const soon = sessions.filter(s => s.soon);
  const done = sessions.filter(s => s.done);
  const off = sessions.filter(s => s.cancelled);
  const ids = new Set(); gs.forEach(g => (g.studentIds || []).forEach(id => ids.add(id)));
  const pendingAtt = repo.query('attendance', a => a.status === 'pending' && gs.some(g => g.id === a.groupId)).length;
  const pendingDisp = repo.query('disputes', d => d.status === 'pending' && gs.some(g => g.id === d.groupId)).length;
  const grading = repo.query('examAttempts', a => a.status !== 'released' && gs.some(g => g.id === a.groupId)).length;
  const weekAgo = Date.now() - 7 * 86400000;
  const myPraise = repo.query('manualPoints', p => p.by === me.id && p.at >= weekAgo);
  const praisePts = myPraise.reduce((s, p) => s + num(p.points), 0);
  const next = soon[0] || null;
  const settle = gs.reduce((s, g) => { try { return s + cycles.pendingSessionDates(g).length; } catch { return s; } }, 0);

  el.innerHTML = `<div class="th">
    <section class="th-hero th-a">
      <div class="th-hr">
        <div class="th-hm">
          <div class="th-eyebrow">🧑‍🏫 لوحة الأستاذ</div>
          <h2>أهلاً ${esc(String(me.name || '').split(' ').slice(0, 2).join(' '))}</h2>
          <div class="th-hsub">${new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        </div>
        <div class="th-hs">
          <div class="th-hst"><b>${gs.length}</b><span>مجموعة</span></div>
          <div class="th-hst"><b>${ids.size}</b><span>طالب</span></div>
          <div class="th-hst"><b>${live.length}</b><span>شغالة الآن</span></div>
        </div>
      </div>
    </section>

    <div class="th-quick">
      <button class="th-q praise" data-q-praise><i>🌟</i> ثناء فوري</button>
      <button class="th-q scan" data-q-scan><i>📸</i> مسح باركود طالب</button>
      <button class="th-q board" data-q-board><i>🗓️</i> الجدول الأسبوعي</button>
    </div>

    <div class="th-kpis">
      ${[['⏳', pendingAtt, 'رصد مستني اعتماد', pendingAtt ? 'wn' : 'ok'],
         ['⚖️', pendingDisp, 'اعتراض مستني', pendingDisp ? 'wn' : 'ok'],
         ['📝', grading, 'امتحان للتصحيح', grading ? 'wn' : 'ok'],
         ['🌟', praisePts, 'نقاط ثناء الأسبوع', 'ok'],
         ['🌙', settle, 'حصة محتاجة تسوية', settle ? 'wn' : 'ok']]
        .map(([i, v, l, c], k) => `<div class="th-k ${c} th-a" style="animation-delay:${k * 55}ms"><i>${i}</i><b>${v}</b><span>${l}</span></div>`).join('')}
    </div>

    <div class="th-sec"><span>🟢</span> الحصص الجارية دلوقتي <span class="th-pill ${live.length ? 'ok live' : ''}">${live.length}</span></div>
    ${live.length ? `<div class="th-grid">${live.map((x, i) => {
      const students = studentsOfGroup(x.g.id);
      const ins = repo.query('checkIns', c => c.groupId === x.g.id && c.date === x.date);
      const att = attendance.attendanceFor(x.g.id, x.date);
      const pct = students.length ? Math.round(ins.length * 100 / students.length) : 0;
      const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
      const prog = Math.max(0, Math.min(100, Math.round((nowMin - x.start) * 100 / (x.end - x.start))));
      return `<article class="th-c live th-a" style="animation-delay:${i * 70}ms">
        <div class="th-ch"><b>${esc(x.g.name)}</b><span class="th-pill ok live">🟢 شغالة</span>${x.extra ? '<span class="th-pill wn">إضافية</span>' : ''}</div>
        <div class="th-sub">🏢 ${esc(x.g.center || '')} · ${esc(x.g.grade || '')} · <b class="num">${fmt12(x.time)}</b> → <b class="num">${fmt12(pad(Math.floor(x.end / 60)) + ':' + pad(x.end % 60))}</b></div>
        <div class="th-prog"><i style="width:${prog}%"></i></div>
        <div class="th-line"><span>حضّروا بالباركود</span><b>${ins.length}/${students.length} · ${pct}%</b></div>
        <div class="th-line"><span>الرصد</span><b>${att ? (att.status === 'approved' ? 'معتمد ✅' : 'مستني ⏳') : 'لسه'}</b></div>
        <div class="th-acts">
          <button class="th-btn wn" data-praise-g="${esc(x.g.id)}">🌟 ثناء فوري</button>
          <button class="th-btn ok" data-att="${esc(x.g.id)}">📸 الحضور</button>
          <button class="th-btn gh" data-roster="${esc(x.g.id)}">👥 الطلاب</button>
        </div>
      </article>`;
    }).join('')}</div>` : `<div class="th-c th-empty"><i>🌙</i>مفيش حصة شغالة دلوقتي${next ? ' — الجاية ' + esc(next.g.name) + ' الساعة ' + fmt12(next.time) : ''}</div>`}

    <div class="th-sec"><span>📅</span> جدول النهاردة <span class="th-pill">${sessions.length}</span>
      ${soon.length ? `<span class="th-pill wn">⏳ ${soon.length} جاية</span>` : ''}
      ${done.length ? `<span class="th-pill">✔ ${done.length} خلصت</span>` : ''}
      ${off.length ? `<span class="th-pill bd">🚫 ${off.length} ملغية</span>` : ''}</div>
    ${sessions.length ? `<div class="th-c">${sessions.map(x => {
      const cls = x.postponed ? 'wn' : x.cancelled ? 'bd' : x.live ? 'ok live' : x.soon ? 'wn' : '';
      const lbl = x.postponed ? '📅 اتأجلت' : x.cancelled ? '🚫 ملغية' : x.live ? '🟢 الآن' : x.soon ? '⏳ جاية' : '✔ انتهت';
      return `<div class="th-line"><span class="th-pill ${cls}">${lbl}</span>
        <div style="flex:1;min-width:120px"><b style="font-size:13px">${esc(x.g.name)}</b>
          <div class="th-sub">${esc(x.g.center || '')}${x.postponed && x.toDate ? ' · لـ ' + esc(x.toDate) : ''}${x.extra ? ' · حصة إضافية' : ''}</div></div>
        <b class="num">${fmt12(x.time)}</b>
        ${!x.cancelled ? `<button class="th-btn wn" data-praise-g="${esc(x.g.id)}" style="flex:0 0 auto;min-width:0;padding:7px 11px">🌟</button>` : ''}</div>`;
    }).join('')}</div>` : '<div class="th-c th-empty"><i>📅</i>مفيش حصص النهاردة</div>'}

    <div class="th-sec"><span>🗂️</span> مجموعاتي <span class="th-pill">${gs.length}</span></div>
    ${gs.length ? `<div class="th-grid">${gs.map((g, i) => {
      const st = studentsOfGroup(g.id).length;
      const key = cycles.openRangeOf(g).key;
      const v = cycles.groupSessions(g.id, key);
      return `<article class="th-c th-a" style="animation-delay:${i * 55}ms">
        <div class="th-ch"><b>${esc(g.name)}</b><span class="th-pill">${esc(g.grade || '')}</span></div>
        <div class="th-sub">🏢 ${esc(g.center || '')} · ${schedulesOf(g).map(s => dayAr(s.day) + ' ' + fmt12(s.time)).join(' · ') || 'مفيش مواعيد'}</div>
        <div class="th-line"><span>طلاب</span><b>${st}${g.expectedStudents ? '/' + g.expectedStudents : ''}</b></div>
        <div class="th-line"><span>حصص الدورة</span><b>${num(v.done)}/${num(v.required, 8)}</b></div>
        <div class="th-prog"><i style="width:${num(v.required) ? Math.min(100, Math.round(num(v.done) * 100 / num(v.required))) : 0}%"></i></div>
        <div class="th-acts">
          <button class="th-btn wn" data-praise-g="${esc(g.id)}">🌟 ثناء</button>
          <button class="th-btn gh" data-roster="${esc(g.id)}">👥 الطلاب</button>
        </div>
      </article>`;
    }).join('')}</div>` : '<div class="th-c th-empty"><i>🗂️</i>مفيش مجموعات مربوطة بيك — كلّم الأدمن</div>'}
  </div>`;

  const re = () => mountTeacherHome(el, opts);
  el.querySelector('[data-q-praise]').onclick = () => {
    const target = live[0]?.g || gs[0];
    if(!target){ toast.info('مفيش مجموعات'); return; }
    if(gs.length === 1 || live.length === 1){ praiseGroupModal(target.id, re); return; }
    openModal({ title: '🌟 ثناء فوري', submitLabel: 'كمّل ←',
      bodyHtml: modalNote('اختار المجموعة.') + selectField('المجموعة', 'gid', (live.length ? live.map(x => x.g) : gs).map(g => ({ value: g.id, label: g.name + ' · ' + (g.grade || '') })), target.id),
      onSubmit: (d, close) => { close(true); praiseGroupModal(d.gid, re); } });
  };
  el.querySelector('[data-q-scan]').onclick = () => scanModal(re);
  el.querySelector('[data-q-board]').onclick = () => { location.hash = '#schedule'; };
  el.querySelectorAll('[data-praise-g]').forEach(b => b.onclick = () => praiseGroupModal(b.dataset.praiseG, re));
  el.querySelectorAll('[data-att]').forEach(b => b.onclick = async () => {
    try { const m = await import('../attendance/attendance-hub.js'); m.gotoAttendanceTab?.('approval'); } catch {}
    location.hash = '#attendance';
  });
  el.querySelectorAll('[data-roster]').forEach(b => b.onclick = () => {
    const g = repo.get('groups', b.dataset.roster);
    const students = studentsOfGroup(g.id);
    openModal({ title: '👥 ' + g.name, wide: true, submitLabel: false, bodyHtml: '<div></div>',
      onOpen: R => {
        const box = R.querySelector('.efx-body') || R;
        box.innerHTML = `<div class="th"><input class="th-in" id="thRQ" placeholder="🔎 اسم أو كود…" style="text-transform:none;font-family:inherit">
          <div class="th-pick">${students.map(s => `<div class="th-prow" data-r="${esc(s.id)}">${avatarHTML(s, { size: 34 })}
            <div class="nm"><b>${esc(s.name)}</b><small>${esc(s.code || '')} · ✨ ${points.pointsBalance(s.id)}</small></div>
            <button class="th-btn wn" data-p="${esc(s.id)}" style="flex:0 0 auto;min-width:0;padding:7px 11px">🌟</button>
            <button class="th-btn gh" data-act="${esc(s.id)}" style="flex:0 0 auto;min-width:0;padding:7px 11px">⚡</button></div>`).join('') || '<div class="th-empty">مفيش طلاب</div>'}</div></div>`;
        box.querySelector('#thRQ').addEventListener('input', e => { const k = e.target.value.toLowerCase(); box.querySelectorAll('[data-r]').forEach(r => r.style.display = r.textContent.toLowerCase().includes(k) ? '' : 'none'); });
        const close = () => box.closest('.efx-backdrop')?.querySelector('.efx-x')?.click();
        box.querySelectorAll('[data-p]').forEach(x => x.onclick = () => { close(); openPraiseModal(x.dataset.p, re); });
        box.querySelectorAll('[data-act]').forEach(x => x.onclick = () => { close(); studentActionsModal(x.dataset.act, re); });
      } });
  });
}
export default mountTeacherHome;