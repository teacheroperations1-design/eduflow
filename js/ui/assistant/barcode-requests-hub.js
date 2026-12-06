// Barcode reprint requests — approve/reject + print the student card straight from the request.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { qrDataURI } from '../../core/qr.js';
import { openModal, textField, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import * as barcode from '../../domain/barcode-requests.js';
import * as printing from '../../domain/printing.js';
import { openStudentDetail } from '../users/student-detail.js';

const state = { status: 'pending' };
const S = { pending: ['warn', 'مستني'], approved: ['ok', 'مقبول'], rejected: ['bad', 'مرفوض'] };

export async function mountBarcodeRequestsHub(el, opts = {}){
  const all = barcode.listBarcodeRequests(undefined, auth.getCurrentUser());
  const list = state.status ? all.filter(r => r.status === state.status) : all;
  const stats = printing.printStats(auth.getCurrentUser());
  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><span class="ico">🏷️</span><div class="v num">${all.filter(r => r.status === 'pending').length}</div><div class="l">طلب مستني</div></div>
      <div class="kpi"><span class="ico">🖨️</span><div class="v num">${stats.printed}</div><div class="l">كارنيه اتطبع</div></div>
      <div class="kpi"><span class="ico">⏳</span><div class="v num">${stats.remaining}</div><div class="l">لسه متطبعش</div></div>
    </div>
    <div class="bd-bar" style="margin-top:14px">
      <select class="input hub-f" id="bqStatus"><option value="">كل الحالات</option>${Object.entries(S).map(([k, v]) => `<option value="${k}" ${state.status === k ? 'selected' : ''}>${v[1]}</option>`).join('')}</select>
      <div class="hub-meta" style="flex:1"><span class="chip num">${list.length}</span> طلب</div>
    </div>
    ${list.length ? `<div class="card as-inbox">${list.map(r => {
      const [cls, label] = S[r.status] || ['info', r.status];
      const printed = printing.lastPrint(r.studentId);
      return `<div class="as-irow"><div><b>${esc(r.studentName)}</b> <span class="chip ${cls}">${label}</span>
        <div class="hub-muted">${esc(r.reason || 'طلب كارنيه جديد')} · <span class="num">${new Date(r.at).toLocaleString('ar-EG')}</span>${printed ? ' · آخر طباعة <span class="num">' + new Date(printed.at).toLocaleDateString('ar-EG') + '</span>' : ' · متطبعش قبل كده'}</div></div>
        <div class="hub-row-actions">
          <button class="btn btn-ghost btn-sm" data-card="${esc(r.studentId)}">🏷️ الكارنيه</button>
          <button class="btn btn-ghost btn-sm" data-detail="${esc(r.studentId)}">👤</button>
          ${r.status === 'pending' ? `<button class="btn btn-success btn-sm" data-ok="${esc(r.id)}">قبول</button><button class="btn btn-danger btn-sm" data-no="${esc(r.id)}">رفض</button>` : ''}
        </div></div>`;
    }).join('')}</div>` : '<div class="card empty"><span class="ico">🏷️</span>مفيش طلبات باركود</div>'}`;

  const rerender = () => mountBarcodeRequestsHub(el, opts);
  el.querySelector('#bqStatus').onchange = e => { state.status = e.target.value; rerender(); };
  el.querySelectorAll('[data-ok]').forEach(b => b.onclick = () => { try { barcode.approveBarcodeRequest(b.dataset.ok); toast.success('اتقبل الطلب 🏷️'); rerender(); } catch(e){ toast.error(e.message); } });
  el.querySelectorAll('[data-no]').forEach(b => b.onclick = () => openModal({
    title: 'رفض طلب الباركود', bodyHtml: textField('سبب الرفض', 'reason', 'text', '', true), submitLabel: 'رفض',
    onSubmit: (d, close) => { if(!d.reason) throw new Error('اكتب السبب'); barcode.rejectBarcodeRequest(b.dataset.no, d.reason); close(true); toast.info('اترفض'); rerender(); }
  }));
  el.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => openStudentDetail(b.dataset.detail, { onChanged: rerender }));
  el.querySelectorAll('[data-card]').forEach(b => b.onclick = () => {
    const s = repo.get('users', b.dataset.card);
    if(!s) return toast.error('الطالب مش موجود');
    const card = printing.cardFor(s);
    const uri = qrDataURI(card.qrUrl);
    openModal({
      title: '🏷️ كارنيه ' + s.name,
      bodyHtml: `<div class="hub-qr"><img src="${uri}" alt="QR"><div><b>${esc(card.name)}</b><div class="num hub-code">${esc(card.code)}</div>
        <div class="hub-muted">${esc(card.grade)}</div><div class="hub-muted num">${esc(card.parentPhone)}</div>
        <div class="hub-muted">${esc(card.brandName)} · ${esc(card.company)}</div></div></div>`,
      submitLabel: 'تنزيل + تعليم اتطبع 🖨️',
      onSubmit: (d, close) => {
        const svg = decodeURIComponent(uri.split(',')[1]);
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
        const a = document.createElement('a'); a.href = url; a.download = (card.code || s.id) + '.svg'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1200);
        printing.markPrinted(s.id);
        close(true); toast.success('اتنزّل واتعلّم اتطبع ✅'); rerender();
      }
    });
  });
}