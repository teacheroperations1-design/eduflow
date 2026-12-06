// Sync badge — shows connection state plus today's Firestore savings.
import * as sync from '../../core/sync.js';
import { openModal, modalNote, esc } from './modal.js';
import { toast } from './toast.js';

const CSS = `
.sb-badge{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:99px;border:1px solid rgba(148,163,184,.24);
  background:rgba(10,15,32,.6);color:#c3cddf;font-family:inherit;font-size:11px;font-weight:800;cursor:pointer;transition:.16s;white-space:nowrap}
.sb-badge:hover{border-color:rgba(165,165,255,.5);color:#c7c7ff}
.sb-badge.ok{border-color:rgba(52,209,127,.4);color:#4ade80}
.sb-badge.warn{border-color:rgba(251,191,36,.4);color:#fbbf24}
.sb-badge.bad{border-color:rgba(248,113,113,.4);color:#fca5a5}
.sb-badge.local{border-color:rgba(148,163,184,.35);color:#94a3b8}
.sb-dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.sb-badge.pulse .sb-dot{animation:sbPulse 1.1s ease}
@keyframes sbPulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.7);opacity:.5}}
.sb-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:9px;margin-bottom:12px}
.sb-k{background:rgba(10,15,32,.55);border:1px solid rgba(148,163,184,.14);border-radius:12px;padding:12px 9px;text-align:center}
.sb-k b{display:block;font-family:var(--font-en,'Poppins',monospace);font-size:21px;font-weight:800;color:#a5a5ff}
.sb-k.ok b{color:#4ade80}.sb-k.wn b{color:#fbbf24}
.sb-k span{display:block;font-size:9.5px;color:#8f9cb8;font-weight:700;margin-top:3px;line-height:1.4}
.sb-save{background:linear-gradient(135deg,rgba(52,209,127,.14),rgba(34,211,238,.06));border:1px solid rgba(52,209,127,.32);border-radius:13px;padding:13px 15px;margin-bottom:12px}
.sb-save b{font-size:15px;font-weight:900;color:#4ade80;display:block;margin-bottom:4px}
.sb-save small{font-size:11px;color:#c3cddf;line-height:1.75;display:block}
.sb-bar{height:9px;border-radius:99px;background:rgba(148,163,184,.18);overflow:hidden;margin:9px 0 5px}
.sb-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#34d17f,#22d3ee);transition:width .7s}
.sb-list{max-height:44vh;overflow-y:auto;display:flex;flex-direction:column;gap:6px;scrollbar-width:thin;scrollbar-color:#7b7bf3 rgba(123,123,243,.08)}
.sb-list::-webkit-scrollbar{width:8px}
.sb-list::-webkit-scrollbar-track{background:rgba(123,123,243,.07);border-radius:99px}
.sb-list::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#7b7bf3,#a5a5ff);border-radius:99px}
.sb-row{display:flex;align-items:center;gap:9px;padding:9px 11px;border:1px solid rgba(148,163,184,.14);border-radius:10px;background:rgba(10,15,32,.5);font-size:11.5px;flex-wrap:wrap}
.sb-row .n{flex:1;min-width:120px}
.sb-row b{display:block;font-size:12px}
.sb-row small{display:block;font-size:9.5px;color:#8f9cb8;font-family:var(--font-en,'Poppins',monospace)}
.sb-pill{font-size:9px;font-weight:800;padding:3px 9px;border-radius:99px;background:rgba(148,163,184,.16);color:#94a3b8;white-space:nowrap}
.sb-pill.ok{background:rgba(52,209,127,.16);color:#4ade80}
.sb-pill.wn{background:rgba(251,191,36,.16);color:#fbbf24}
.sb-pill.bd{background:rgba(248,113,113,.16);color:#fca5a5}
.sb-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:11px}
.sb-chip{font-size:10px;font-weight:800;padding:4px 10px;border-radius:99px;background:rgba(123,123,243,.14);color:#a5a5ff}
.sb-empty{text-align:center;padding:26px;color:#8f9cb8;font-size:12.5px}
`;
function css(){ if(document.getElementById('sbCss')) return; const s = document.createElement('style'); s.id = 'sbCss'; s.textContent = CSS; document.head.appendChild(s); }
const fmt = n => Number(n || 0).toLocaleString('en-US');
const ago = t => { if(!t) return '—'; const s = Math.floor((Date.now() - t) / 1000); if(s < 60) return 'الآن'; if(s < 3600) return 'من ' + Math.floor(s/60) + ' د'; return new Date(t).toLocaleTimeString('ar-EG', { hour:'2-digit', minute:'2-digit' }); };

export function mountSyncBadge(host){
  css();
  if(!host || host.querySelector('[data-sync-badge]')) return;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'sb-badge'; btn.setAttribute('data-sync-badge', '');
  host.prepend(btn);
  const paint = s => {
    const cls = !s.online ? 'warn' : s.pending ? 'warn' : s.remote ? 'ok' : 'local';
    const icon = !s.online ? '📴' : s.flushing ? '🔄' : s.remote ? '🟢' : '💾';
    const txt = !s.online ? 'أوفلاين' + (s.pending ? ' · ' + s.pending : '') : s.pending ? s.pending + ' مستنية' : s.remote ? 'متزامن' : 'محلي';
    btn.className = 'sb-badge ' + cls;
    btn.innerHTML = `<span class="sb-dot"></span>${icon} ${txt}`;
    btn.title = 'المزامنة · توفير ' + fmt(s.savedToday + s.localOnly) + ' كتابة النهاردة';
    btn.classList.add('pulse');
    setTimeout(() => btn.classList.remove('pulse'), 1100);
  };
  paint(sync.status());
  sync.onChange(paint);
  btn.onclick = () => openPanel();
  return btn;
}
async function openPanel(){
  css();
  const s = sync.status();
  const sv = sync.savings();
  const c = await sync.counts();
  const rows = await sync.listOutbox(50);
  openModal({
    title: '🔄 المزامنة والتوفير', wide: true, submitLabel: false,
    bodyHtml: `<div>
      <div class="sb-save">
        <b>وفّرت ${fmt(sv.saved)} كتابة على Firestore النهاردة (${sv.pct}%)</b>
        <small>من ${fmt(sv.wouldWrite)} عملية حفظ: <b>${fmt(sv.actualWrites)}</b> بس هتتزامن · <b>${fmt(sv.coalesced)}</b> اتدمجت (نفس المستند اتكتب أكتر من مرة) · <b>${fmt(sv.localOnly)}</b> محلية أصلاً ومش بتتزامن.</small>
        <div class="sb-bar"><i style="width:${sv.pct}%"></i></div>
      </div>
      <div class="sb-grid">
        <div class="sb-k ${s.online ? 'ok' : 'wn'}"><b>${s.online ? '🟢' : '📴'}</b><span>${s.online ? 'متصل' : 'أوفلاين'}</span></div>
        <div class="sb-k"><b>${fmt(s.pending)}</b><span>مستنية</span></div>
        <div class="sb-k ok"><b>${fmt(s.writesToday)}</b><span>كتابات النهاردة</span></div>
        <div class="sb-k ok"><b>${fmt(sv.saved)}</b><span>موفّرة</span></div>
        <div class="sb-k"><b>${ago(s.lastSync)}</b><span>آخر مزامنة</span></div>
        <div class="sb-k"><b>${esc(String(s.mode || '—'))}</b><span>وضع التخزين</span></div>
      </div>
      <div class="sb-chips">${sync.localOnlyList().map(x => `<span class="sb-chip">💾 ${esc(x)}</span>`).join('')}</div>
      <div style="font-size:11px;color:#8f9cb8;line-height:1.8;margin-bottom:12px">
        الكولكشنز دي <b>محلية دايماً</b> — بتتخزن على الجهاز بس ومش بتستهلك Firestore خالص. سجل الأمان والإشعارات المكررة وإيصالات القراءة والطباعة كلها منها.
      </div>
      <div class="hub-row-actions" style="margin-bottom:12px">
        <button class="btn btn-primary btn-sm" data-flush>🔄 زامن دلوقتي</button>
        <button class="btn btn-ghost btn-sm" data-retry>♻️ إعادة الفاشل</button>
        <button class="btn btn-ghost btn-sm" data-export>⬇️ تصدير</button>
        <button class="btn btn-ghost btn-sm" data-clear>🧹 مسح المتزامن</button>
      </div>
      ${Object.keys(c.by || {}).length ? `<div class="sb-chips">${Object.entries(c.by).map(([k, v]) => `<span class="sb-chip">${esc(k)} · ${v}</span>`).join('')}</div>` : ''}
      ${rows.length ? `<div class="sb-list">${rows.map(r => `<div class="sb-row">
        <div class="n"><b>${esc(r.label || r.id)}</b><small>${esc(r.col)} · ${esc(r.kind === 'del' ? 'حذف' : 'حفظ')}${r.coalesced ? ' · مدموجة' : ''}</small></div>
        <span class="sb-pill ${r.state === 'synced' || r.state === 'local' ? 'ok' : r.state === 'error' ? 'bd' : 'wn'}">${r.state === 'synced' ? 'اتزامنت' : r.state === 'local' ? 'محلية' : r.state === 'error' ? 'فشل' : 'مستنية'}</span>
        <small style="color:#8f9cb8">${ago(r.at)}</small></div>`).join('')}</div>`
        : '<div class="sb-empty">🎉 مفيش عمليات مستنية — كله متزامن</div>'}
    </div>`,
    onOpen: R => {
      R.querySelector('[data-flush]').onclick = async () => { const r = await sync.flush({ force: true }); toast.success('اتزامن ' + r.ok + (r.bad ? ' · فشل ' + r.bad : '') + ' ✅'); R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click(); setTimeout(openPanel, 250); };
      R.querySelector('[data-retry]').onclick = async () => { await sync.retryAll(); toast.info('اتعادلت المحاولة'); R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click(); setTimeout(openPanel, 250); };
      R.querySelector('[data-export]').onclick = async () => { const n = await sync.exportOutbox(); toast.success('اتنزّل ' + n + ' عملية ⬇️'); };
      R.querySelector('[data-clear]').onclick = async () => { const n = await sync.clearResolved(); toast.info('اتمسح ' + n); R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click(); setTimeout(openPanel, 250); };
    } });
}
export default mountSyncBadge;