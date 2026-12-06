// Barcode scanner — camera-first quick shortcut (used from home dashboards) + full scanner surface.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { register, unregister } from '../../core/scheduler.js';
import { qrDataURI } from '../../core/qr.js';
import { openModal, textField, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML } from '../components/people.js';
import { studentsInScope, groupsOfStudent } from '../../domain/assignments.js';
import * as attendance from '../../domain/attendance.js';
import * as points from '../../domain/points.js';
import * as payments from '../../domain/payments.js';
import * as notify from '../../domain/notify.js';
import * as printing from '../../domain/printing.js';
import * as wa from '../../domain/whatsapp.js';
import { openStudentDetail } from '../users/student-detail.js';
import { openPayModal } from '../ledger/ledger-modals.js';

const JOB = 'scanner-detect';
let stream = null, video = null, busy = false, bound = false, recent = [];
const supported = () => 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;
function stop(){ unregister(JOB); busy = false; if(stream){ stream.getTracks().forEach(t => { try { t.stop(); } catch {} }); stream = null; } if(video){ try { video.srcObject = null; } catch {} video = null; } }
function bindLifecycle(){ if(bound) return; bound = true; document.addEventListener('ef:section-change', stop); addEventListener('pagehide', stop); addEventListener('hashchange', stop); }
const codeFrom = t => { const s = String(t || '').trim(); const m = s.match(/[?&]code=([^&]+)/i); return decodeURIComponent(m ? m[1] : s).toUpperCase(); };
const findStudent = code => { const k = codeFrom(code); return studentsInScope(auth.getCurrentUser()).find(s => String(s.code || '').toUpperCase() === k) || null; };
function beep(){ if(notify.getSettings(auth.getCurrentUser()?.id).sound === false) return; try { const C = window.AudioContext || window.webkitAudioContext; beep.ctx = beep.ctx || new C(); const c = beep.ctx; if(c.state === 'suspended') c.resume().catch(() => {}); const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(1320, c.currentTime); g.gain.setValueAtTime(.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(.06, c.currentTime + .01); g.gain.exponentialRampToValueAtTime(.0001, c.currentTime + .18); o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + .2); } catch {} }
async function startCam(stage, onCode){
  stop();
  if(!supported()){ stage.innerHTML = '<div class="sc-idle"><span>⌨️</span><p>المتصفح مش بيدعم الكاميرا — اكتب الكود</p></div>'; return false; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
    stage.innerHTML = '<video playsinline muted></video><div class="sc-frame"></div><div class="sc-line"></div>';
    video = stage.querySelector('video'); video.srcObject = stream; await video.play();
    const det = new window.BarcodeDetector({ formats: ['qr_code', 'code_128', 'ean_13', 'code_39'] });
    register(JOB, async () => {
      if(busy || !video || video.readyState < 2) return;
      busy = true;
      try { const c = await det.detect(video); if(c.length){ stop(); onCode(c[0].rawValue); } } catch {} finally { busy = false; }
    }, 300);
    return true;
  } catch(e){ stop(); stage.innerHTML = '<div class="sc-idle"><span>🚫</span><p>الكاميرا مرفوضة — اكتب الكود تحت</p></div>'; toast.error('مش قادر يفتح الكاميرا'); return false; }
}
export async function mountScanner(el, opts = {}){
  bindLifecycle(); stop();
  el.innerHTML = `<div class="sc-wrap"><div class="card sc-cam"><div class="card-title">📸 سكان الكارنيه</div>
    <div class="sc-stage" id="scStage"><div class="sc-idle"><span>🎥</span><p>دوس تشغيل الكاميرا ووجّه الكارنيه</p></div></div>
    <div class="hub-row-actions" style="margin-top:12px"><button class="btn btn-primary" data-cam>🎥 تشغيل</button><button class="btn btn-ghost" data-cam-stop>⏹</button></div>
    <div class="sc-manual"><input class="input num" id="scCode" placeholder="EDU-0001"><button class="btn btn-primary" data-go>فتح ←</button></div></div>
    <div class="card sc-side"><div class="card-title">🕘 آخر المسح</div><div id="scRecent">${recentHTML()}</div></div></div>`;
  const rerender = () => mountScanner(el, opts);
  const stage = el.querySelector('#scStage');
  const open = code => { const s = findStudent(code); if(!s){ toast.error('مفيش طالب بالكود ده في نطاقك'); return; } beep(); recent = [{ id: s.id, name: s.name, code: s.code }, ...recent.filter(r => r.id !== s.id)].slice(0, 8); el.querySelector('#scRecent').innerHTML = recentHTML(); bindRecent(el, rerender); studentPanel(s, rerender); };
  el.querySelector('[data-go]').onclick = () => { const v = el.querySelector('#scCode').value.trim(); if(v) open(v); };
  el.querySelector('#scCode').onkeydown = e => { if(e.key === 'Enter') el.querySelector('[data-go]').click(); };
  el.querySelector('[data-cam]').onclick = () => startCam(stage, open);
  el.querySelector('[data-cam-stop]').onclick = () => { stop(); stage.innerHTML = '<div class="sc-idle"><span>⏹</span><p>اتوقفت</p></div>'; };
  bindRecent(el, rerender);
}
const recentHTML = () => recent.length ? recent.map(r => `<div class="hub-line"><span>${esc(r.name)}<div class="hub-muted num">${esc(r.code)}</div></span><button class="btn btn-ghost btn-sm" data-recent="${esc(r.id)}">فتح</button></div>`).join('') : '<div class="hub-muted">مفيش مسح لسه</div>';
function bindRecent(el, rerender){ el.querySelectorAll('[data-recent]').forEach(b => b.onclick = () => { const s = repo.get('users', b.dataset.recent); if(s) studentPanel(s, rerender); }); }

/** Home shortcut: opens camera immediately, falls back to typing. */
export function openScanShortcut({ camera = true } = {}){
  bindLifecycle();
  openModal({ title: '📸 مسح باركود طالب', wide: true, submitLabel: false,
    bodyHtml: `<div class="sc-stage sc-stage-sm" id="qsStage"><div class="sc-idle"><span>🎥</span><p>بنفتح الكاميرا…</p></div></div>
      <div class="sc-manual"><input class="input num" id="qsCode" placeholder="أو اكتب الكود EDU-0001"><button class="btn btn-primary" data-qs-go>فتح ←</button></div>
      <div class="hub-row-actions" style="margin-top:8px"><button class="btn btn-ghost btn-sm" data-qs-cam>🎥 إعادة تشغيل الكاميرا</button><button class="btn btn-ghost btn-sm" data-qs-stop>⏹ إيقاف</button></div>
      <div id="qsResult"></div>`,
    onOpen: R => {
      const stage = R.querySelector('#qsStage');
      const show = s => { stop(); stage.innerHTML = '<div class="sc-idle"><span>✅</span><p>اتقرأ الكارنيه</p></div>'; beep(); R.querySelector('#qsResult').innerHTML = panelHTML(s); bindPanel(R, s, () => { R.querySelector('#qsResult').innerHTML = panelHTML(repo.get('users', s.id)); bindPanel(R, repo.get('users', s.id), () => {}); }); };
      const go = () => { const s = findStudent(R.querySelector('#qsCode').value.trim()); if(!s){ toast.error('مفيش طالب بالكود ده في نطاقك'); return; } show(s); };
      R.querySelector('[data-qs-go]').onclick = go;
      R.querySelector('#qsCode').onkeydown = e => { if(e.key === 'Enter') go(); };
      R.querySelector('[data-qs-cam]').onclick = () => startCam(stage, code => { const s = findStudent(code); if(!s){ toast.error('الكود مش في نطاقك'); startCam(stage, arguments.callee); return; } show(s); });
      R.querySelector('[data-qs-stop]').onclick = () => { stop(); stage.innerHTML = '<div class="sc-idle"><span>⏹</span><p>الكاميرا اتوقفت</p></div>'; };
      const back = R.closest('.efx-backdrop');
      const obs = new MutationObserver(() => { if(!document.body.contains(back)){ stop(); obs.disconnect(); } });
      obs.observe(document.body, { childList: true });
      if(camera) startCam(stage, code => { const s = findStudent(code); if(!s){ toast.error('الكود مش في نطاقك'); return; } show(s); });
      else setTimeout(() => R.querySelector('#qsCode').focus(), 80);
    } });
}
function panelHTML(s){
  const gs = groupsOfStudent(s.id);
  const stats = attendance.studentMonthStats(s.id);
  const bal = points.pointsBalance(s.id);
  const due = gs.reduce((x, g) => x + payments.dueMonths(s.id, g).reduce((y, r) => y + r.rem, 0), 0);
  const todaySess = gs.map(g => ({ g, w: attendance.sessionWindow(g.id, attendance.today()) })).filter(x => x.w);
  return `<div class="sc-panel" style="margin-top:14px"><img class="sc-qr" src="${qrDataURI(printing.cardFor(s).qrUrl)}" alt="">
    <div style="flex:1;min-width:200px"><div class="ld-person">${avatarHTML(s, { size: 40 })}<div><b style="font-size:16px">${esc(s.name)}</b><div class="hub-muted">${esc(s.grade || '')} · <span class="num">${esc(s.code)}</span></div></div></div>
    <div class="kpi-grid" style="margin:10px 0"><div class="kpi"><div class="v num">${bal}</div><div class="l">✨ نقاط</div></div><div class="kpi"><div class="v num">${stats.pct}%</div><div class="l">📸 حضور</div></div><div class="kpi"><div class="v num">${due}</div><div class="l">💰 متبقي</div></div><div class="kpi"><div class="v num">${attendance.studentStreak(s.id)}</div><div class="l">🔥 سلسلة</div></div></div>
    <div class="hub-sub">⚡ أكشن سريع</div><div class="sc-actions">
      <button class="btn btn-primary btn-sm" data-qs-points>✨ منح نقاط</button>
      ${gs.length ? '<button class="btn btn-success btn-sm" data-qs-pay>💵 تحصيل</button>' : ''}
      ${todaySess.length ? '<button class="btn btn-info btn-sm" data-qs-present>✅ حاضر النهاردة</button>' : ''}
      <button class="btn btn-ghost btn-sm" data-qs-detail>👤 الملف</button>
      ${s.phone ? '<button class="btn btn-ghost btn-sm" data-qs-wa>💬</button>' : ''}
    </div></div></div>`;
}
function bindPanel(R, s, refresh){
  R.querySelector('[data-qs-points]')?.addEventListener('click', () => openModal({ title: '✨ منح نقاط — ' + s.name, bodyHtml: textField('النقاط', 'pts', 'number', '5', true) + textField('السبب', 'reason', 'text', 'مشاركة مميزة', true), submitLabel: 'منح', onSubmit: (d, close) => { const r = points.addManualPoints(s.id, Number(d.pts), d.reason, auth.getCurrentUser()?.id); close(true); toast.success(r.granted ? '+' + r.granted + ' ✨' : 'اتخطّى (الحد اليومي)'); confetti(60); refresh(); } }));
  R.querySelector('[data-qs-pay]')?.addEventListener('click', () => openPayModal({ studentId: s.id, groupId: groupsOfStudent(s.id)[0].id, onDone: refresh }));
  R.querySelector('[data-qs-present]')?.addEventListener('click', () => { const g = groupsOfStudent(s.id).find(x => attendance.sessionWindow(x.id, attendance.today())) || groupsOfStudent(s.id)[0]; const d = attendance.today(); try { const prev = attendance.attendanceFor(g.id, d); const map = new Map((prev?.records || []).map(r => [r.studentId, r.status])); map.set(s.id, 'present'); attendance.saveManualAttendance({ groupId: g.id, date: d, records: [...map].map(([studentId, status]) => ({ studentId, status })), source: 'settle' }); toast.success('اتسجّل حاضر ✅'); confetti(70); refresh(); } catch(e){ toast.error(e.message); } });
  R.querySelector('[data-qs-detail]')?.addEventListener('click', () => openStudentDetail(s.id, { onChanged: refresh }));
  R.querySelector('[data-qs-wa]')?.addEventListener('click', () => window.open(wa.waMe(s.phone, 'أهلاً ' + s.name), '_blank', 'noopener'));
}
function studentPanel(s, onChanged){ openModal({ title: '🎓 ' + s.name, wide: true, submitLabel: false, bodyHtml: panelHTML(s), onOpen: R => bindPanel(R, s, onChanged) }); }