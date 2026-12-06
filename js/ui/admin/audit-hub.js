// Security desk — audit trail ONLY. Device-local by default; pushed to the server on request.
// Files moved to تنظيف الملفات. Backups / storage / purge moved to إعدادات المنصة.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import * as sys from '../../domain/system-health.js';
import { countAll, reveal, bag } from '../components/motion.js';

const CSS = `
.au{--a:#8b8bf7;--b:#a5a5ff;--ok:#34d17f;--wn:#fbbf24;--bd:#f87171;display:flex;flex-direction:column;gap:14px;font-family:var(--font-ar,'Cairo',sans-serif)}
.au *{box-sizing:border-box}
.au-hero{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:16px 18px;border-radius:17px;
  background:linear-gradient(135deg,rgba(123,123,243,.18),rgba(34,211,238,.07));border:1px solid rgba(123,123,243,.32)}
.au-hero .ic{font-size:30px;flex:none}
.au-hero .tx{flex:1;min-width:180px}
.au-hero b{display:block;font-size:16px;font-weight:900}
.au-hero small{display:block;font-size:11.5px;color:#c3cddf;margin-top:3px;line-height:1.7}
.au-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}
.au-k{background:rgba(10,15,32,.55);border:1px solid rgba(148,163,184,.14);border-radius:14px;padding:14px 11px;text-align:center}
.au-k i{font-style:normal;font-size:19px;display:block}
.au-k b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:23px;font-weight:800;color:var(--b);margin-top:3px}
.au-k.ok b{color:var(--ok)}.au-k.wn b{color:var(--wn)}.au-k.bd b{color:var(--bd)}
.au-k span{display:block;font-size:10px;color:#8f9cb8;font-weight:700;margin-top:3px;line-height:1.4}
.au-bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:rgba(10,15,32,.5);border:1px solid rgba(123,123,243,.16);border-radius:14px;padding:12px 14px}
.au-bar input,.au-bar select{padding:9px 12px;border-radius:11px;border:1px solid rgba(148,163,184,.2);background:rgba(10,15,32,.6);color:#f1f5f9;font-family:inherit;font-size:12.5px;font-weight:700}
.au-bar input{flex:2;min-width:170px}
.au-bar input:focus,.au-bar select:focus{outline:none;border-color:var(--a);box-shadow:0 0 0 3px rgba(123,123,243,.15)}
.au-feed{display:flex;flex-direction:column;gap:7px;max-height:62vh;overflow-y:auto;padding-inline-end:4px;scrollbar-width:thin;scrollbar-color:#7b7bf3 rgba(123,123,243,.08)}
.au-feed::-webkit-scrollbar{width:9px}
.au-feed::-webkit-scrollbar-track{background:rgba(123,123,243,.07);border-radius:99px}
.au-feed::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#7b7bf3,#a5a5ff);border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.au-row{display:flex;align-items:flex-start;gap:11px;padding:11px 13px;border:1px solid rgba(148,163,184,.14);border-radius:12px;background:rgba(10,15,32,.5);border-inline-start:3px solid var(--a);transition:background .15s}
.au-row:hover{background:rgba(123,123,243,.06)}
.au-row.money{border-inline-start-color:var(--ok)}
.au-row.danger{border-inline-start-color:var(--bd)}
.au-row.warn{border-inline-start-color:var(--wn)}
.au-ico{font-size:17px;flex:none;line-height:1.3}
.au-main{flex:1;min-width:0}
.au-main b{font-size:12.5px;display:block;line-height:1.55;font-weight:800}
.au-main small{display:block;font-size:10.5px;color:#8f9cb8;line-height:1.65;margin-top:3px}
.au-main code{font-family:var(--font-en,'Poppins',monospace);font-size:9.5px;background:rgba(148,163,184,.12);padding:1px 6px;border-radius:5px;word-break:break-all}
.au-t{font-family:var(--font-en,'Poppins',monospace);font-size:10px;color:#8f9cb8;flex:none;white-space:nowrap}
.au-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.85;background:rgba(59,130,246,.09);border:1px solid rgba(59,130,246,.28);color:#c3cddf}
.au-note.ok{background:rgba(52,209,127,.09);border-color:rgba(52,209,127,.3)}
.au-note.wn{background:rgba(251,191,36,.1);border-color:rgba(251,191,36,.32)}
.au-empty{text-align:center;padding:36px;color:#8f9cb8;font-size:13px}
.au-empty i{font-style:normal;font-size:36px;display:block;margin-bottom:9px}
@media (max-width:640px){.au-bar input,.au-bar select{flex:1 1 100%}.au-feed{max-height:none}.au-kpis{grid-template-columns:repeat(2,1fr)}}
`;
function css(){ if(document.getElementById('auCss')) return; const s=document.createElement('style'); s.id='auCss'; s.textContent=CSS; document.head.appendChild(s); }
const state = { q:'', kind:'', who:'', days:7 };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const dt = t => new Date(t || 0).toLocaleString('ar-EG',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const ICON = { payment:'💵','payment-unreg':'👥',settlement:'🤝','settlement-pre':'🕰️',expense:'🧾',enroll:'➕',unenroll:'➖',
 'student-create':'🧑‍🎓','student-delete':'🗑️','account-delete':'🗑️','student-transfer':'🔀','group-create':'🗂️','group-update':'✏️',
 'group-delete':'🗑️',backup:'💾',restore:'♻️','sessions-cancel':'🚫','extra-session':'🚨','fee-demand':'💰','settlement-close':'✅',
 'square-stamp':'🟥','square-unstamp':'⬜','center-geo':'📍','geo-config':'📍','rewards-update':'🎁','freeze-on':'🧊','freeze-off':'☀️',
 'freeze-release':'▶️','fresh-start':'🧹','purge-selected':'🧽','audit-push':'☁️','account-create':'➕','center-create':'🏢','center-update':'🏢' };
let fx = bag();

export async function mountAuditHub(el, opts = {}){
  css(); fx.dispose(); fx = bag();
  const size = sys.auditSize();
  const { rows, total, kindOf } = sys.auditRows(state);
  const users = repo.list('users').filter(u => ['admin','assistant','teacher'].includes(u.role));
  const remote = repo.mode !== 'ls' && repo.mode !== 'local';
  const danger = rows.filter(r => kindOf(r.action) === 'danger').length;
  const money = rows.filter(r => kindOf(r.action) === 'money').length;

  el.innerHTML = `<div class="au">
    <div class="pg-head"><div><h2>🛡️ الأمان وسجل التدقيق</h2><p class="pg-sub">كل عملية حصلت في المنصة — مين عملها وإمتى وعلى إيه</p></div>
      <div class="hub-row-actions">
        <button class="btn btn-ghost btn-sm" data-csv>⬇️ CSV</button>
        ${remote ? '<button class="btn btn-primary btn-sm" data-push>☁️ ارفع السجل للسيرفر</button>' : ''}
      </div></div>

    <div class="au-hero">
      <span class="ic">💾</span>
      <div class="tx"><b>السجل محلي على الجهاز</b>
        <small>مش بيتزامن تلقائياً عشان ما يستهلكش Firestore. ${remote ? 'لو محتاج نسخة على السيرفر دوس «ارفع السجل» — بيرفع مرة واحدة بس.' : 'الوضع الحالي محلي فمفيش سيرفر أصلاً.'} التنظيف الانتقائي في <b>إعدادات المنصة → منطقة الخطر</b>.</small></div>
    </div>

    <div class="au-kpis">
      <div class="au-k"><i>🧾</i><b>${fmt(size.count)}</b><span>عملية مسجّلة</span></div>
      <div class="au-k"><i>📦</i><b>${fmt(size.kb)}</b><span>KB على الجهاز</span></div>
      <div class="au-k"><i>🔎</i><b>${fmt(rows.length)}</b><span>بالفلاتر الحالية</span></div>
      <div class="au-k ${danger?'bd':'ok'}"><i>⛔</i><b>${fmt(danger)}</b><span>عمليات حساسة</span></div>
      <div class="au-k ok"><i>💵</i><b>${fmt(money)}</b><span>عمليات مالية</span></div>
      <div class="au-k"><i>📅</i><b>${state.days}</b><span>يوم</span></div>
    </div>

    <div class="au-bar">
      <input id="auQ" placeholder="🔎 عملية / هدف / تفاصيل…" value="${esc(state.q)}">
      <select id="auKind"><option value="">كل الأنواع</option>
        <option value="money" ${state.kind==='money'?'selected':''}>💵 مالي</option>
        <option value="danger" ${state.kind==='danger'?'selected':''}>⛔ حساس</option>
        <option value="warn" ${state.kind==='warn'?'selected':''}>⚠️ إعدادات</option></select>
      <select id="auWho"><option value="">كل المستخدمين</option>${users.map(u=>`<option value="${esc(u.id)}" ${state.who===u.id?'selected':''}>${esc(u.name)}</option>`).join('')}</select>
      <select id="auDays">${[1,7,30,90,365].map(d=>`<option value="${d}" ${state.days===d?'selected':''}>آخر ${d} يوم</option>`).join('')}</select>
      <span class="au-note" style="padding:6px 12px;margin:0">${fmt(total)} إجمالي الفترة</span>
    </div>

    ${rows.length ? `<div class="au-feed">${rows.map(r => {
      const u = r.by ? repo.get('users', r.by) : null;
      const k = kindOf(r.action);
      const details = r.details && Object.keys(r.details).length ? JSON.stringify(r.details) : '';
      return `<div class="au-row ${k}">
        <span class="au-ico">${ICON[r.action] || (k==='money'?'💵':k==='danger'?'⛔':k==='warn'?'⚠️':'📝')}</span>
        <div class="au-main"><b>${esc(r.action)}</b>
          <small>${r.target ? 'الهدف: <code>'+esc(String(r.target))+'</code> · ' : ''}بواسطة ${esc(u?.name || r.by || 'النظام')}</small>
          ${details ? `<small><code>${esc(details.slice(0,220))}</code></small>` : ''}</div>
        <span class="au-t">${dt(r.at)}</span></div>`;
    }).join('')}</div>` : `<div class="au-feed"><div class="au-empty"><i>🧾</i>مفيش عمليات بالفلاتر دي</div></div>`}

    <div class="au-note">🔗 صفحة <b>تنظيف الملفات</b> فيها فحص الملفات الميتة · <b>إعدادات المنصة</b> فيها النسخ الاحتياطي والتخزين والتنظيف الانتقائي.</div>
  </div>`;

  const re = () => mountAuditHub(el, opts);
  let t = 0;
  el.querySelector('#auQ').oninput = e => { clearTimeout(t); const v=e.target.value,cp=e.target.selectionStart; t=setTimeout(()=>{ state.q=v; re(); const n=el.querySelector('#auQ'); if(n){n.focus();try{n.setSelectionRange(cp,cp);}catch{}} },240); };
  el.querySelector('#auKind').onchange = e => { state.kind=e.target.value; re(); };
  el.querySelector('#auWho').onchange = e => { state.who=e.target.value; re(); };
  el.querySelector('#auDays').onchange = e => { state.days=Number(e.target.value); re(); };
  el.querySelector('[data-csv]').onclick = () => {
    const out = [['التاريخ','العملية','الهدف','بواسطة','التفاصيل']];
    for(const r of rows) out.push([new Date(r.at).toLocaleString('ar-EG'), r.action, r.target||'', repo.get('users',r.by)?.name || r.by || 'النظام', JSON.stringify(r.details||{})]);
    const csv = '\uFEFF' + out.map(x=>x.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n');
    const u = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href=u; a.download='eduflow-audit.csv'; a.click();
    setTimeout(()=>URL.revokeObjectURL(u),1200); toast.success('اتنزّل ⬇️');
  };
  el.querySelector('[data-push]')?.addEventListener('click', () => openModal({
    title:'☁️ رفع السجل للسيرفر', wide:true, submitLabel:'☁️ ارفع',
    bodyHtml: modalNote('هيترفع <b class="num">'+fmt(size.count)+'</b> عملية على Firestore <b>مرة واحدة</b>. ده بيستهلك كتابة لكل عملية — استخدمه لما تحتاج نسخة على السيرفر بس.') +
      `<div class="au-note wn">💡平时的 الاستخدام مش محتاج رفع — السجل شغال محلي وبيتصدّر CSV في أي وقت.</div>`,
    onSubmit: async (d, close) => {
      close(true);
      toast.info('بيرفع…');
      try { const r = await sys.pushAuditNow({ days: 365 }); toast.success('اترفع '+r.ok+' عملية ✅'+(r.bad?' · فشل '+r.bad:'')); }
      catch(e){ toast.error(e.message); }
      re();
    } }));
  fx.add(countAll(el)); fx.add(reveal(el));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
export default mountAuditHub;