// Printable parent report. Assets come from core/assets — no relative icon strings anywhere.
import { initCore, initDatabase, applyBranding } from '../core/init.js';
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { pageUrl, indexUrl } from '../core/paths.js';
import { qrDataURI } from '../core/qr.js';
import { logoUrl } from '../core/assets.js';
import * as attendance from '../domain/attendance.js';
import * as payments from '../domain/payments.js';
import * as cycles from '../domain/cycles.js';
import * as points from '../domain/points.js';
import * as profile from '../domain/profile.js';
import { schedulesOf, fmt12, dayAr } from '../domain/schedule.js';
import { esc } from '../ui/components/modal.js';

const fmt = n => Number(n || 0).toLocaleString('en-US');
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const root = () => document.getElementById('rpRoot');
window._pageReady = true;

main().catch(e => {
  root().innerHTML = `<div class="rp-card"><h1>⚠️ مشكلة</h1><p>${esc(e?.message || e)}</p><a class="rp-btn" href="${indexUrl()}">الرئيسية</a></div>`;
});
async function main(){
  initCore(); await initDatabase(); try { await applyBranding(); } catch {}
  const q = new URLSearchParams(location.search);
  const sid = q.get('student') || q.get('id');
  const me = auth.getCurrentUser();
  const s = sid ? repo.get('users', sid) : (me?.role === 'student' ? me : null);
  if(!s){
    root().innerHTML = `<div class="rp-card"><h1>🔎 اختار طالب</h1><p>افتح التقرير من ملف الطالب أو لوحة ولي الأمر.</p><a class="rp-btn" href="${indexUrl()}">الرئيسية</a></div>`;
    return;
  }
  const brand = window.EduFlow?.brand || {};
  const gs = repo.list('groups').filter(g => Array.isArray(g.studentIds) && g.studentIds.map(String).includes(String(s.id)));
  const all = attendance.studentAllStats(s.id);
  const month = attendance.studentMonthStats(s.id);
  const attempts = repo.query('examAttempts', a => a.studentId === s.id && a.status === 'released' && a.refType !== 'practice');
  const avg = attempts.length ? Math.round(attempts.reduce((x, a) => x + num(a.pct), 0) / attempts.length) : 0;
  const pays = repo.query('payments', p => p.studentId === s.id && !p.unregistered).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  let cur = 0, arrears = 0;
  const rows = gs.map(g => {
    const key = cycles.openRangeOf(g).key;
    const ms = payments.dueMonths(s.id, g);
    const c = ms.find(r => r.month === key) || { fee: payments.effFee(s, g), paid: 0, rem: payments.effFee(s, g) };
    const old = ms.filter(r => r.month !== key && num(r.rem) > 0);
    cur += num(c.rem); arrears += old.reduce((x, r) => x + num(r.rem), 0);
    return { g, c, old };
  });
  const log = attendance.studentLog(s.id, 24).filter(r => gs.some(g => g.id === r.groupId));

  root().innerHTML = `
    <div class="rp-sheet">
      <header class="rp-head">
        <img src="${esc(logoUrl(brand))}" alt="" data-brand-logo>
        <div><h1>${esc(brand.name || 'EduFlow')}</h1><small>${esc(brand.company || '')}</small></div>
        <img class="rp-qr" src="${qrDataURI(pageUrl('student-qr.html') + '?code=' + encodeURIComponent(s.code || ''))}" alt="QR">
      </header>
      <div class="rp-title">📄 تقرير متابعة الطالب</div>
      <div class="rp-id">
        <div><span>الاسم</span><b>${esc(s.name)}</b></div>
        <div><span>الكود</span><b class="num">${esc(s.code || '—')}</b></div>
        <div><span>الصف</span><b>${esc(s.grade || '—')}</b></div>
        <div><span>ولي الأمر</span><b>${esc(s.parentName || '—')}</b></div>
        <div><span>موبايل ولي الأمر</span><b class="num">${esc(s.parentPhone || '—')}</b></div>
        <div><span>تاريخ التقرير</span><b class="num">${new Date().toLocaleDateString('ar-EG')}</b></div>
      </div>
      <div class="rp-kpis">
        <div><b>${num(all.pct)}%</b><span>الحضور الكلي</span></div>
        <div><b>${num(month.pct)}%</b><span>حضور الشهر</span></div>
        <div><b>${avg}%</b><span>متوسط الدرجات</span></div>
        <div><b>${fmt(points.pointsBalance(s.id))}</b><span>النقاط</span></div>
        <div><b>${fmt(cur + arrears)}</b><span>المتبقي (ج)</span></div>
        <div><b>${gs.length}</b><span>مجموعة</span></div>
      </div>
      <h2>🗂️ المجموعات والمستحقات</h2>
      <table><thead><tr><th>المجموعة</th><th>السنتر</th><th>المواعيد</th><th>الشهرية</th><th>مسدد</th><th>متبقي</th><th>متأخرات</th></tr></thead>
        <tbody>${rows.map(r => `<tr><td>${esc(r.g.name)}</td><td>${esc(r.g.center || '')}</td>
          <td>${schedulesOf(r.g).map(x => dayAr(x.day) + ' ' + fmt12(x.time)).join(' · ')}</td>
          <td class="num">${fmt(r.c.fee)}</td><td class="num">${fmt(r.c.paid)}</td>
          <td class="num">${fmt(r.c.rem)}</td><td class="num">${fmt(r.old.reduce((x, o) => x + num(o.rem), 0))}</td></tr>`).join('')
          || '<tr><td colspan="7">مفيش مجموعات</td></tr>'}</tbody></table>
      <h2>📝 الدرجات</h2>
      <table><thead><tr><th>الامتحان</th><th>المجموعة</th><th>الدرجة</th><th>النسبة</th><th>التاريخ</th></tr></thead>
        <tbody>${attempts.slice(0, 14).map(a => `<tr><td>${esc(a.examTitle)}</td><td>${esc(repo.get('groups', a.groupId)?.name || '')}</td>
          <td class="num">${a.score}/${a.max}</td><td class="num">${num(a.pct)}%</td>
          <td class="num">${new Date(a.at).toLocaleDateString('ar-EG')}</td></tr>`).join('')
          || '<tr><td colspan="5">مفيش نتائج</td></tr>'}</tbody></table>
      <h2>📸 آخر الحصص</h2>
      <table><thead><tr><th>التاريخ</th><th>المجموعة</th><th>الحالة</th></tr></thead>
        <tbody>${log.map(r => `<tr><td class="num">${esc(r.date)}</td><td>${esc(r.group)}</td>
          <td>${!r.approved ? '⏳ مستني' : r.recorded ? (r.status === 'present' ? '✅ حاضر' : '❌ غايب') : '—'}</td></tr>`).join('')
          || '<tr><td colspan="3">مفيش سجل</td></tr>'}</tbody></table>
      <h2>💵 آخر الدفعات</h2>
      <table><thead><tr><th>التاريخ</th><th>المجموعة</th><th>الدورة</th><th>المبلغ</th></tr></thead>
        <tbody>${pays.slice(0, 12).map(p => `<tr><td class="num">${esc(p.date)}</td><td>${esc(repo.get('groups', p.groupId)?.name || '')}</td>
          <td class="num">${esc(String(p.cycle || '').replace('cycle-', 'دورة '))}</td><td class="num">${fmt(p.amount)} ج</td></tr>`).join('')
          || '<tr><td colspan="4">مفيش دفعات</td></tr>'}</tbody></table>
      <footer class="rp-foot">
        <div>اكتمال البروفايل <b class="num">${profile.completion(s)}%</b></div>
        <div>الدعم <b class="num">${esc(brand.supportPhone || '01505497845')}</b></div>
        <div class="rp-sign">توقيع ولي الأمر ____________ · توقيع الإدارة ____________</div>
      </footer>
    </div>
    <div class="rp-acts no-print">
      <button class="rp-btn" onclick="window.print()">🖨️ طباعة</button>
      <a class="rp-btn ghost" href="${pageUrl('student-profile.html')}?id=${encodeURIComponent(s.id)}">📂 الملف الكامل</a>
    </div>`;
}