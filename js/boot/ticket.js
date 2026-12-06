// Printable payment receipt. Assets come from core/assets.
import { initCore, initDatabase, applyBranding } from '../core/init.js';
import { repo } from '../core/repo.js';
import { auth } from '../core/auth.js';
import { indexUrl, pageUrl } from '../core/paths.js';
import { qrDataURI } from '../core/qr.js';
import { logoUrl } from '../core/assets.js';
import * as payments from '../domain/payments.js';
import { esc } from '../ui/components/modal.js';

const fmt = n => Number(n || 0).toLocaleString('en-US');
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const root = () => document.getElementById('tkRoot');
window._pageReady = true;

main().catch(e => {
  root().innerHTML = `<div class="tk-card"><h1>⚠️ مشكلة</h1><p>${esc(e?.message || e)}</p><a class="tk-btn" href="${indexUrl()}">الرئيسية</a></div>`;
});
async function main(){
  initCore(); await initDatabase(); try { await applyBranding(); } catch {}
  const q = new URLSearchParams(location.search);
  const pid = q.get('payment') || q.get('id');
  const p = pid ? repo.get('payments', pid) : null;
  if(!p){
    const me = auth.getCurrentUser();
    const mine = me?.role === 'student'
      ? repo.query('payments', x => x.studentId === me.id && !x.unregistered).sort((a, b) => (b.at || 0) - (a.at || 0))
      : [];
    root().innerHTML = `<div class="tk-card"><h1>🧾 اختار إيصال</h1>
      ${mine.length ? mine.slice(0, 20).map(x => `<a class="tk-row" href="${pageUrl('ticket.html')}?payment=${encodeURIComponent(x.id)}"><b>${fmt(x.amount)} ج</b><span>${esc(x.date)} · ${esc(repo.get('groups', x.groupId)?.name || '')}</span></a>`).join('')
        : '<p>افتح الإيصال من سجل الدفعات في دفتر التحصيل أو ملف الطالب.</p>'}
      <a class="tk-btn ghost" href="${indexUrl()}">الرئيسية</a></div>`;
    return;
  }
  const s = repo.get('users', p.studentId), g = repo.get('groups', p.groupId);
  const brand = window.EduFlow?.brand || {};
  const ms = g ? payments.dueMonths(p.studentId, g) : [];
  const row = ms.find(r => r.month === p.cycle) || { fee: 0, paid: 0, rem: 0 };
  const arrears = ms.filter(r => r.month !== p.cycle && num(r.rem) > 0).reduce((x, r) => x + num(r.rem), 0);

  root().innerHTML = `
    <div class="tk-sheet">
      <header class="tk-head">
        <img src="${esc(logoUrl(brand))}" alt="" data-brand-logo>
        <div><h1>${esc(brand.name || 'EduFlow')}</h1><small>${esc(brand.company || '')}</small></div>
        <div class="tk-no">إيصال رقم<br><b class="num">${esc(String(p.id).slice(-8).toUpperCase())}</b></div>
      </header>
      <div class="tk-title">🧾 إيصال استلام شهرية</div>
      <div class="tk-amount"><span>المبلغ المستلم</span><b class="num">${fmt(p.amount)} ج</b></div>
      <div class="tk-grid">
        <div><span>الطالب</span><b>${esc(s?.name || '—')}</b></div>
        <div><span>الكود</span><b class="num">${esc(s?.code || '—')}</b></div>
        <div><span>الصف</span><b>${esc(s?.grade || '—')}</b></div>
        <div><span>المجموعة</span><b>${esc(g?.name || '—')}</b></div>
        <div><span>السنتر</span><b>${esc(g?.center || '—')}</b></div>
        <div><span>الدورة</span><b class="num">${esc(String(p.cycle || '').replace('cycle-', 'دورة '))}</b></div>
        <div><span>تاريخ الدفع</span><b class="num">${esc(p.date)}</b></div>
        <div><span>استلم</span><b>${esc(p.byName || repo.get('users', p.by)?.name || 'الإدارة')}</b></div>
      </div>
      <div class="tk-bal">
        <div><span>الشهرية</span><b class="num">${fmt(row.fee)} ج</b></div>
        <div><span>مسدد الدورة</span><b class="num">${fmt(row.paid)} ج</b></div>
        <div class="${num(row.rem) ? 'due' : 'ok'}"><span>متبقي الدورة</span><b class="num">${fmt(row.rem)} ج</b></div>
        ${arrears ? `<div class="due"><span>متأخرات سابقة</span><b class="num">${fmt(arrears)} ج</b></div>` : ''}
      </div>
      ${p.note ? `<div class="tk-note">📝 ${esc(p.note)}</div>` : ''}
      <div class="tk-qr"><img src="${qrDataURI(pageUrl('ticket.html') + '?payment=' + encodeURIComponent(p.id))}" alt="QR"><small>امسح للتحقق من الإيصال</small></div>
      <footer class="tk-foot">
        <div>الدعم <b class="num">${esc(brand.supportPhone || '01505497845')}</b></div>
        <div class="tk-sign">توقيع المستلم ____________</div>
        <small>طُبع ${new Date().toLocaleString('ar-EG')}</small>
      </footer>
    </div>
    <div class="tk-acts no-print">
      <button class="tk-btn" onclick="window.print()">🖨️ طباعة</button>
      ${s ? `<a class="tk-btn ghost" href="${pageUrl('student-profile.html')}?id=${encodeURIComponent(s.id)}">📂 ملف الطالب</a>` : ''}
    </div>`;
}