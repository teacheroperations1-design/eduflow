// Unified hub (/pages/go.html) — SELF-SUFFICIENT.
// Resolves codes, device binding and hub links locally, so it works with ANY version of users.js.
import { initCore, initDatabase, applyBranding } from '../core/init.js';
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { pageUrl, indexUrl, rootPath } from '../core/paths.js';
import { qrDataURI } from '../core/qr.js';
import { groupsOfStudent } from '../domain/assignments.js';
import * as attendance from '../domain/attendance.js';
import * as points from '../domain/points.js';
import * as payments from '../domain/payments.js';
import * as sso from '../core/sso.js';
import { mountPlatformLinks } from '../ui/family/platform-links.js';
import { openModal, textField, validateRequired, esc } from '../ui/components/modal.js';
import { toast } from '../ui/components/toast.js';
import { confetti } from '../ui/components/confetti.js';

let student = null, via = 'code', viewer = null;
const pad = n => String(n).padStart(2, '0');
const fmt = n => Number(n || 0).toLocaleString('en-US');
const root = () => document.getElementById('hubRoot');
const up = s => String(s ?? '').trim().toUpperCase().replace(/[\s\-_.]/g, '');
const DEVICE_KEY = 'eduflow_device';
window._pageReady = true;

/* ---------- local helpers (no users.js dependency) ---------- */
function hubLink(code){
  const u = new URL(rootPath() + 'student-qr.html', location.href);
  if(code) u.searchParams.set('code', code);
  return u.href;
}
function resolveAnyCode(code){
  const k = up(code);
  if(!k) return null;
  const list = repo.query('users', u => u.role === 'student');
  const now = list.find(u => up(u.code) === k);
  if(now) return { student: now, via: 'code', expired: false };
  const old = list.find(u => up(u.legacyCode) === k || up(u.studentId) === k || (Array.isArray(u.legacyCodes) && u.legacyCodes.some(c => up(c) === k)));
  if(old) return { student: old, via: 'legacy', expired: false };
  return null;
}
function readDevice(){ try { return JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null'); } catch { return null; } }
function resolveDevice(){
  const d = readDevice();
  if(!d?.studentId) return null;
  const s = repo.get('users', d.studentId);
  if(!s || s.active === false) return null;
  if(d.token && Array.isArray(s.devices) && s.devices.length && !s.devices.some(x => x.token === d.token)) return null;
  return s;
}
async function bindDevice(sid){
  try { const m = await import('../domain/users.js'); if(typeof m.bindDevice === 'function'){ m.bindDevice(sid); return; } } catch {}
  const s = repo.get('users', sid); if(!s) return;
  const token = 'dv_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  const devices = [...(s.devices || []), { token, at: Date.now(), ua: navigator.userAgent.slice(0, 80) }].slice(-5);
  repo.set('users', sid, { ...s, devices });
  try { localStorage.setItem(DEVICE_KEY, JSON.stringify({ token, studentId: sid, at: Date.now() })); } catch {}
}

main().catch(err => {
  root().innerHTML = `<div class="hub-card hub-center"><span class="hub-big">⚠️</span><h1>مشكلة في التحميل</h1><p>${esc(err?.message || err)}</p><a class="hub-btn" href="${indexUrl()}">الرئيسية</a></div>`;
});
async function main(){
  initCore(); await initDatabase(); await applyBranding();
  viewer = auth.getCurrentUser();
  const params = new URLSearchParams(location.search);

  const handoff = params.get('h');
  if(handoff){
    try {
      const { payload, student: local } = sso.acceptIncoming();
      if(local){ student = local; via = 'sso'; await bindDevice(local.id); await tryAttendance(); renderStudent(); toast.success('أهلاً ' + local.name + ' — دخلت من المنصة التانية ✅'); return; }
      root().innerHTML = `<div class="hub-card hub-center"><span class="hub-big">🔎</span><h1>الحساب مش موجود هنا</h1>
        <p>وصلتنا بيانات <b>${esc(payload?.name || '')}</b> بس مفيش حساب مطابق في EduFlow.</p>
        <div class="hub-centeracts"><button class="hub-btn" id="hubByIdent">🔑 عندي كود</button></div></div>`;
      document.getElementById('hubByIdent').onclick = () => renderIdentify();
      return;
    } catch(e){
      root().innerHTML = `<div class="hub-card hub-center"><span class="hub-big">⛔</span><h1>رابط الدخول مش صالح</h1><p>${esc(e.message)}</p>
        <div class="hub-centeracts"><a class="hub-btn" href="${pageUrl('go.html')}">🔄 حاول تاني</a><a class="hub-btn ghost" href="${indexUrl()}">🔑 دخول عادي</a></div></div>`;
      return;
    }
  }
  if(viewer && ['admin', 'assistant', 'teacher'].includes(viewer.role)){ renderStaff(params.get('code')); return; }

  const code = params.get('code');
  if(code){
    const hit = resolveAnyCode(code);
    if(hit){
      student = hit.student; via = hit.via;
      await bindDevice(student.id);
      try { auth.quickLogin(student.id); } catch {}
      await tryAttendance();
      renderStudent();
      return;
    }
    renderUnknown(code); return;
  }
  const dev = resolveDevice();
  if(dev){ student = dev; via = 'device'; await tryAttendance(); renderStudent(); return; }
  if(viewer?.role === 'student'){ student = repo.get('users', viewer.id); via = 'session'; renderStudent(); return; }
  renderIdentify();
}
async function tryAttendance(){
  if(!student) return;
  const d = attendance.today();
  const open = groupsOfStudent(student.id).map(g => ({ g, w: attendance.sessionWindow(g.id, d) })).filter(x => x.w && attendance.doorOpen(x.g.id, d));
  student._att = { tried: false, ok: false, msg: '' };
  if(!open.length){ student._att.msg = 'مفيش حصة شغالة دلوقتي'; return; }
  try {
    attendance.markCheckIn({ studentId: student.id, groupId: open[0].g.id, date: d, method: 'self' });
    student._att = { tried: true, ok: true, msg: 'اتسجّلت حاضر في ' + open[0].g.name };
    confetti(130);
  } catch(e){ student._att = { tried: true, ok: false, msg: e.message }; }
}
function renderStudent(){
  const s = student;
  const gs = groupsOfStudent(s.id);
  const st = attendance.studentMonthStats(s.id);
  const due = gs.reduce((x, g) => x + payments.dueMonths(s.id, g).reduce((y, r) => y + r.rem, 0), 0);
  const brand = window.EduFlow?.brand || {};
  root().innerHTML = `
    <div class="hub-hero">
      <img class="hub-qr" src="${qrDataURI(hubLink(s.code))}" alt="QR">
      <div class="hub-hmain">
        <div class="hub-eyebrow">${esc(brand.name || 'EduFlow')}${via === 'sso' ? ' · دخول موحّد 🛰️' : ''}</div>
        <h1>أهلاً ${esc(String(s.name || '').split(' ')[0])} 👋</h1>
        <div class="hub-sub">${esc(s.grade || '—')} · <span class="num">${esc(s.code || '')}</span>${via === 'legacy' ? ' · <span class="hub-old">باركود قديم ✅</span>' : ''}</div>
        <div class="hub-chips">
          <span class="hub-chip">📸 <b class="num">${st.pct}%</b> حضور</span>
          <span class="hub-chip">✨ <b class="num">${points.pointsBalance(s.id)}</b> نقطة</span>
          <span class="hub-chip ${due ? 'warn' : 'ok'}">💰 <b class="num">${fmt(due)}</b> ج متبقي</span>
          <span class="hub-chip">🗂️ <b class="num">${gs.length}</b> مجموعة</span>
        </div>
      </div>
    </div>
    ${s._att?.tried ? `<div class="hub-att ${s._att.ok ? 'ok' : 'warn'}"><span>${s._att.ok ? '✅' : '⚠️'}</span><div><b>${esc(s._att.msg)}</b><small>${s._att.ok ? 'الإدارة هتعتمد الحضور ونقاطك تتضاف ✨' : 'الحضور بيفتح قبل الحصة بـ15 دقيقة وبيقفل بعدها بـ15 دقيقة'}</small></div></div>`
      : '<div class="hub-att idle"><span>🌙</span><div><b>مفيش حصة شغالة دلوقتي</b><small>امسح الباركود وقت الحصة عشان تسجّل حضورك</small></div></div>'}
    <div id="hubPlatforms"></div>
    <div class="hub-sec">🎓 متابعتي</div>
    <div class="hub-apps">
      <a class="hub-app primary" href="${pageUrl('student.html')}"><span class="hub-aico">📊</span><b>داشبوردي</b><small>حضور · درجات · نقاط · جدول · سبورات</small><em>افتح ↗</em></a>
      <a class="hub-app" href="${pageUrl('parent.html')}?child=${encodeURIComponent(s.id)}"><span class="hub-aico">👨‍👩‍👦</span><b>ولي الأمر</b><small>متابعة الحضور والدرجات والمدفوعات</small><em>افتح ↗</em></a>
    </div>
    <div class="hub-sec">📅 حصصك النهاردة</div>
    <div class="hub-card">${(() => {
      const d = attendance.today();
      const rows = gs.map(g => ({ g, w: attendance.sessionWindow(g.id, d) })).filter(x => x.w);
      if(!rows.length) return '<div class="hub-empty">🌙 مفيش حصص ليك النهاردة</div>';
      return rows.map(({ g, w }) => {
        const state = attendance.windowState(g.id, d);
        const done = attendance.listCheckIns({ groupId: g.id, date: d }).some(c => c.studentId === s.id);
        return `<div class="hub-srow"><div><b>${esc(g.name)}</b><div class="hub-muted">${esc(g.center || '')} · <span class="num">${w.time}</span></div></div>
          <span class="hub-badge ${done ? 'ok' : state.state === 'open' ? 'live' : state.state === 'before' ? 'soon' : 'closed'}">${done ? 'حضرت ✅' : state.state === 'open' ? 'شغالة 🟢' : state.state === 'before' ? 'لسه ⏳' : 'قفلت 🔒'}</span></div>`;
      }).join('');
    })()}</div>
    <div class="hub-foot"><button class="hub-btn ghost" id="hubOther">🔄 طالب تاني</button><a class="hub-btn ghost" data-brand-wa href="https://wa.me/201505497845" target="_blank" rel="noopener">💬 الدعم</a></div>`;
  mountPlatformLinks(root().querySelector('#hubPlatforms'), { student: s });
  document.getElementById('hubOther')?.addEventListener('click', () => {
    openModal({ title: '🔄 طالب تاني', bodyHtml: '<div class="hub-muted" style="margin-bottom:10px">هنفك ربط الجهاز ده والطالب التاني يكتب كوده.</div>' + textField('كود الطالب', 'code', 'text', '', true), submitLabel: 'دخول ←',
      onSubmit: (d, close, R) => {
        if(!validateRequired(R)) return;
        const hit = resolveAnyCode(d.code);
        if(!hit) throw new Error('الكود مش موجود');
        try { localStorage.removeItem(DEVICE_KEY); } catch {}
        close(true); location.href = hubLink(hit.student.code);
      } });
  });
}
function renderUnknown(code){
  root().innerHTML = `<div class="hub-card hub-center"><span class="hub-big">🤔</span><h1>الكود مش مسجّل</h1>
    <p>الكود <b class="num">${esc(code)}</b> مش موجود عندنا.</p>
    <div class="hub-centeracts"><a class="hub-btn" href="${pageUrl('about.html')}">ℹ️ من نحن</a><a class="hub-btn ghost" href="${pageUrl('register.html')}">📝 سجّل طلب</a><button class="hub-btn ghost" id="hubRetry">🔑 كود تاني</button></div></div>`;
  document.getElementById('hubRetry').onclick = () => renderIdentify();
}
function renderIdentify(){
  root().innerHTML = `<div class="hub-card hub-center"><span class="hub-big">🎓</span><h1>بوابة الطالب</h1>
    <p>اكتب كودك مرة واحدة — هنربط الجهاز ده بيك، وبعدها أي مسح للباركود يفتحلك كل حاجة على طول.</p>
    <div class="hub-manual"><input class="hub-input num" id="hubCode" placeholder="EDU-0001" autocomplete="off"><button class="hub-btn" id="hubGo">دخول ←</button></div>
    <div class="hub-err" id="hubErr"></div>
    <div class="hub-centeracts"><a class="hub-btn ghost" href="${pageUrl('about.html')}">ℹ️ من نحن</a><a class="hub-btn ghost" href="${indexUrl()}">🔑 دخول عادي</a></div></div>`;
  const go = () => {
    const v = document.getElementById('hubCode').value.trim();
    const err = document.getElementById('hubErr'); err.textContent = '';
    if(!v){ err.textContent = 'اكتب الكود'; return; }
    const hit = resolveAnyCode(v);
    if(!hit){ err.textContent = 'الكود مش موجود — تأكد منه أو كلّم الإدارة'; return; }
    location.href = hubLink(hit.student.code);
  };
  document.getElementById('hubGo').onclick = go;
  document.getElementById('hubCode').onkeydown = e => { if(e.key === 'Enter') go(); };
  setTimeout(() => document.getElementById('hubCode')?.focus(), 100);
}
function renderStaff(code){
  const st = sso.status();
  const hit = code ? resolveAnyCode(code) : null;
  root().innerHTML = `<div class="hub-card">
    <div class="hub-staffhead"><div><h1>🛰️ البوابة</h1><p class="hub-muted">إنت داخل كموظف</p></div>
      <a class="hub-btn" href="${pageUrl('admin.html')}#ecosystem">⚙️ إعداد الربط</a></div>
    <div class="hub-grid">
      <div class="hub-stat ${st.enabled ? 'ok' : 'warn'}"><b>${st.enabled ? '✅' : '⏸️'}</b><span>الدخول الموحّد</span></div>
      <div class="hub-stat"><b class="num">${st.platforms.filter(p => p.ready).length}</b><span>منصة جاهزة</span></div>
      <div class="hub-stat"><b class="num">${st.pending}</b><span>تسليم ساري</span></div>
      <div class="hub-stat"><b class="num">${repo.query('users', u => u.role === 'student' && u.legacyCode).length}</b><span>بكود قديم</span></div>
    </div>
    <div class="hub-sec">🔎 تجربة كود</div>
    <div class="hub-manual"><input class="hub-input num" id="hubTest" placeholder="EDU-8532" value="${esc(code || '')}"><button class="hub-btn" id="hubTestGo">افحص</button></div>
    <div id="hubTestOut">${hit ? testHTML(hit) : ''}</div>
    <div class="hub-foot"><a class="hub-btn ghost" href="${pageUrl(viewer.role === 'admin' ? 'admin.html' : 'assistant.html')}">↩ لوحتك</a><a class="hub-btn ghost" href="${pageUrl('print-qr.html')}">🏷️ كارنيهات</a></div>
  </div>`;
  document.getElementById('hubTestGo').onclick = () => {
    const h = resolveAnyCode(document.getElementById('hubTest').value.trim());
    document.getElementById('hubTestOut').innerHTML = h ? testHTML(h) : '<div class="hub-err">الكود مش موجود</div>';
  };
}
function testHTML(h){
  const s = h.student;
  return `<div class="hub-test ok"><b>${esc(s.name)}</b>
    <div class="hub-muted">جديد: <span class="num">${esc(s.code)}</span>${s.legacyCode ? ' · قديم: <span class="num">' + esc(s.legacyCode) + '</span>' : ''}</div>
    <div class="hub-chips"><span class="hub-chip">${h.via === 'legacy' ? '🕰️ بالكود القديم' : '✅ كود جديد'}</span><span class="hub-chip ok">شغال</span><span class="hub-chip">${esc(s.grade || '—')}</span></div></div>`;
}