// Self check-in card — appears on the student's home when a session window is open.
// Geo-gated when the admin enabled it (pure browser geolocation, no maps API).
import { repo } from '../../core/repo.js';
import { register, unregister } from '../../core/scheduler.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { esc } from '../components/modal.js';
import { groupsOfStudent } from '../../domain/assignments.js';
import * as attendance from '../../domain/attendance.js';
import { centerGeo, getCenterByName } from '../../domain/centers.js';
import { fmt12 } from '../../domain/schedule.js';
import { sound } from '../components/motion.js';

const JOB = 'sd-selfatt';
const pad = n => String(n).padStart(2, '0');

export function mountSelfAttendance(el, { sid, onDone } = {}){
  if(!el) return () => {};
  const d = attendance.today();
  const cfg = attendance.geoSettings();
  const rows = groupsOfStudent(sid).map(g => ({ g, st: attendance.windowState(g.id, d) })).filter(x => x.st.state !== 'none');
  const open = rows.filter(x => x.st.state === 'open');
  const checked = new Set(attendance.listCheckIns({ date: d }).filter(c => c.studentId === sid).map(c => c.groupId));

  if(!rows.length){
    el.innerHTML = `<div class="sa-card is-idle"><span class="sa-ico">🌙</span><div><b>معليكش مجموعات دلوقتي</b><div class="sa-sub">الحضور بيفتح قبل الحصة بـ15 دقيقة وبيقفل بعدها بـ15 دقيقة.</div></div></div>`;
    return () => {};
  }
  el.innerHTML = `<div class="sa-wrap">${rows.map(({ g, st }) => {
    const geo = centerGeo(getCenterByName(g.center));
    const done = checked.has(g.id);
    const isOpen = st.state === 'open';
    const needGeo = cfg.enabled && !!geo;
    return `<div class="sa-card ${isOpen && !done ? 'is-open' : ''} ${done ? 'is-done' : ''}" data-sa="${esc(g.id)}">
      <span class="sa-ico">${done ? '✅' : isOpen ? '🟢' : st.state === 'before' ? '⏳' : '🔒'}</span>
      <div class="sa-main">
        <b>${esc(g.name)}</b>
        <div class="sa-sub">${esc(g.center || '')} · الحصة <span class="num">${fmt12(st.win.time)}</span>${needGeo ? ' · 📍 مطلوب تكون في السنتر' : ''}</div>
        <div class="sa-state">${done ? 'اتسجّلت حاضر — مستني اعتماد الإدارة ✅' : isOpen ? 'النافذة مفتوحة دلوقتي' : st.state === 'before' ? 'بتفتح بعد <b class="num">' + st.st.minsTo + '</b> دقيقة' : 'النافذة قفلت — كلّم الإدارة لو في غلط'}</div>
        ${cfg.enabled && !geo ? '<div class="sa-warn">السنتر مش محدد الموقع — الحضور من باركود الباب أو الإدارة.</div>' : ''}
        <div class="sa-err" data-err></div>
      </div>
      <div class="sa-side">
        ${isOpen && !done ? `<span class="sa-timer num" data-timer="${st.win.end}">--:--</span><button class="btn btn-primary sa-btn" data-self="${esc(g.id)}" ${cfg.enabled && !geo ? 'disabled' : ''}>📱 حضّر نفسي</button>` : done ? '<span class="chip ok">تم</span>' : `<span class="sa-timer num" data-timer="${st.st.start}">--:--</span>`}
      </div></div>`;
  }).join('')}</div>`;

  const tick = () => {
    let alive = false;
    el.querySelectorAll('[data-timer]').forEach(t => {
      alive = true;
      const endMin = Number(t.dataset.timer);
      const now = new Date();
      const left = Math.max(0, endMin * 60 - (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()));
      t.textContent = pad(Math.floor(left / 60)) + ':' + pad(left % 60);
    });
    if(!alive) unregister(JOB);
  };
  tick(); register(JOB, tick, 1000);

  el.querySelectorAll('[data-self]').forEach(b => b.onclick = async () => {
    const gid = b.dataset.self;
    const card = b.closest('.sa-card');
    const err = card.querySelector('[data-err]');
    err.textContent = '';
    b.disabled = true; const label = b.textContent; b.textContent = 'بنحدد موقعك…';
    try {
      await attendance.selfCheckIn({ studentId: sid, groupId: gid });
      confetti(130); sound.play('success');
      toast.success('اتسجّلت حاضر ✅ مستني اعتماد الإدارة');
      onDone?.();
    } catch(e){
      err.textContent = e.message;
      sound.play('warn');
      toast.error(e.message);
      b.disabled = false; b.textContent = label;
    }
  });
  return () => unregister(JOB);
}