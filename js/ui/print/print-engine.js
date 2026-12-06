// Print engine — student QR cards (checkin?code=), filters, single/bulk print, printLog tracking.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { qrDataURI } from '../../core/qr.js';
import { toast } from '../components/toast.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import * as printing from '../../domain/printing.js';

const state = { gid: '', printed: '', q: '' };
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function mountPrintEngine(el, opts = {}){
  const user = auth.getCurrentUser();
  const groups = printing.printableGroups(user);
  const stats = printing.printStats(user);
  const cards = printing.listCards({
    groupId: state.gid || undefined,
    printed: state.printed === '' ? undefined : state.printed === '1',
    q: state.q || undefined
  }, user);

  el.innerHTML = `
    <div class="kpi-grid" style="margin-bottom:14px">
      <div class="kpi"><span class="ico">🧑‍🎓</span><div class="v num">${stats.total}</div><div class="l">طالب في نطاقك</div></div>
      <div class="kpi"><span class="ico">🖨️</span><div class="v num">${stats.printed}</div><div class="l">كارنيه اتطبع</div></div>
      <div class="kpi"><span class="ico">⏳</span><div class="v num">${stats.remaining}</div><div class="l">لسه متطبعش</div></div>
    </div>
    <div class="bd-bar">
      <input class="input hub-search" id="prQ" placeholder="🔎 اسم / كود / موبايل…" value="${esc(state.q)}">
      <select class="input hub-f" id="prG"><option value="">كل المجموعات</option>${groups.map(g => `<option value="${esc(g.id)}" ${state.gid === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>
      <select class="input hub-f" id="prP"><option value="">الكل</option><option value="1" ${state.printed === '1' ? 'selected' : ''}>اتطبع</option><option value="0" ${state.printed === '0' ? 'selected' : ''}>متطبعش</option></select>
      <button class="btn btn-primary btn-sm" data-print-all ${cards.length ? '' : 'disabled'}>🖨️ طباعة الكل (${cards.length})</button>
    </div>
    ${cards.length ? `<div class="pr-grid">${cards.map(({ student, card, printed }) => `
      <div class="pr-card ${printed ? 'is-printed' : ''}">
        <div class="pr-head"><img src="${esc(card.logoUrl || '')}" onerror="this.style.display='none'" alt=""><div><b>${esc(card.brandName)}</b><small>${esc(card.company)}</small></div></div>
        <img class="pr-qr" src="${qrDataURI(card.qrUrl)}" alt="QR">
        <b class="pr-name">${esc(card.name)}</b>
        <div class="pr-code num">${esc(card.code)}</div>
        <div class="pr-meta">${esc(card.grade || '—')}</div>
        <div class="pr-meta num">ولي الأمر: ${esc(card.parentPhone || '—')}</div>
        <div class="pr-status">${printed ? '<span class="chip ok">اتطبع ✅</span>' : '<span class="chip warn">متطبعش</span>'}</div>
        <div class="pr-acts">
          <button class="btn btn-ghost btn-sm" data-print-one="${esc(student.id)}">🖨️ طباعة</button>
          <button class="btn btn-ghost btn-sm" data-mark="${esc(student.id)}">${printed ? '↩️ إلغاء التعليم' : '✓ اتطبع'}</button>
        </div>
      </div>`).join('')}</div>` : '<div class="card empty"><span class="ico">🏷️</span>مفيش كارنيهات بالفلاتر دي.</div>'}`;

  const rerender = () => mountPrintEngine(el, opts);
  let t = 0;
  el.querySelector('#prQ').oninput = e => { clearTimeout(t); const v = e.target.value; t = setTimeout(() => { state.q = v; rerender(); }, 240); };
  el.querySelector('#prG').onchange = e => { state.gid = e.target.value; rerender(); };
  el.querySelector('#prP').onchange = e => { state.printed = e.target.value; rerender(); };
  el.querySelector('[data-print-all]').onclick = () => printCards(cards.map(c => c.card), true);
  el.querySelectorAll('[data-print-one]').forEach(b => b.onclick = () => {
    const s = repo.get('users', b.dataset.printOne);
    printCards([printing.cardFor(s)], false);
  });
  el.querySelectorAll('[data-mark]').forEach(b => b.onclick = () => {
    const s = repo.get('users', b.dataset.mark);
    const last = printing.lastPrint(s.id);
    if(last){ repo.remove('printLog', last.id); toast.info('اتشال تعليم الطباعة'); }
    else { printing.markPrinted(s.id); toast.success('اتعلّم اتطبع ✅'); }
    rerender();
  });
}

function cardHTML(card){
  return `<div class="pc">
    <div class="pc-head"><b>${escHtml(card.brandName)}</b><small>${escHtml(card.company)}</small></div>
    <img class="pc-qr" src="${qrDataURI(card.qrUrl)}" alt="">
    <div class="pc-name">${escHtml(card.name)}</div>
    <div class="pc-code">${escHtml(card.code)}</div>
    <div class="pc-meta">${escHtml(card.grade || '')}</div>
    <div class="pc-meta">ولي الأمر: ${escHtml(card.parentPhone || '—')}</div>
    <div class="pc-cut"></div>
  </div>`;
}
function printCards(cards, bulk){
  if(!cards.length) return;
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كارنيهات EduFlow</title><style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Cairo',Tahoma,sans-serif;background:#fff;color:#0f172a;padding:14px}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
    .pc{border:1.5px dashed #94a3b8;border-radius:14px;padding:14px;text-align:center;break-inside:avoid;position:relative}
    .pc-head b{display:block;font-size:15px;font-weight:900;color:#4f46e5}
    .pc-head small{font-size:10px;color:#64748b}
    .pc-qr{width:130px;height:130px;margin:10px auto 8px;display:block}
    .pc-name{font-size:15px;font-weight:800}
    .pc-code{font-family:'Poppins',monospace;font-size:13px;font-weight:700;color:#4f46e5;margin:2px 0}
    .pc-meta{font-size:11px;color:#475569;margin-top:2px}
    .pc-cut{position:absolute;top:-7px;inset-inline-end:-7px;width:14px;height:14px;border-radius:50%;background:#fff;border:1.5px dashed #94a3b8}
    @media print{body{padding:0}.grid{gap:8px}.pc{border-color:#64748b}}
    @page{margin:10mm}
  </style></head><body><div class="grid">${cards.map(cardHTML).join('')}</div>
  <script>window.onload=()=>{setTimeout(()=>window.print(),300)}<\/script></body></html>`;
  const w = window.open('', '_blank', 'width=900,height=700');
  if(!w){ toast.error('المتصفح منع نافذة الطباعة — اسمح بالنوافذ المنبثقة'); return; }
  w.document.write(html);
  w.document.close();
  if(bulk){ printing.markManyPrinted(cards.map(c => c.id)); toast.success('اتعلّم ' + cards.length + ' كارنيه اتطبع 🖨️'); }
  else { printing.markPrinted(cards[0].id); toast.success('اتطبع الكارنيه ✅'); }
}