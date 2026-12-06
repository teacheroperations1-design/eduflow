// Toast — self-styled (#efxToasts), top-center, z10000, 4s, click to dismiss, max 5
const ICONS = { success: '✅', error: '⛔', warning: '⚠️', info: 'ℹ️' };
const COLORS = {
  success: 'var(--success,#10b981)', error: 'var(--danger,#ef4444)',
  warning: 'var(--warning,#f59e0b)', info: 'var(--info,#3b82f6)'
};
const CSS = `
#efxToasts{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:10000;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none;width:max-content;max-width:94vw}
.efx-toast{pointer-events:auto;cursor:pointer;display:flex;align-items:center;gap:10px;background:var(--surface-solid,#1e293b);color:var(--text,#f1f5f9);border:1px solid var(--border,rgba(148,163,184,.18));border-inline-start:4px solid var(--info,#3b82f6);padding:12px 16px;border-radius:12px;box-shadow:0 12px 34px rgba(2,6,23,.45);font-family:var(--font-ar,'Cairo',sans-serif);font-size:14px;font-weight:600;max-width:min(92vw,480px);animation:efxToastIn .32s cubic-bezier(.2,.9,.3,1.2)}
.efx-toast .efx-tico{font-size:17px;flex:none}
.efx-toast-out{animation:efxToastOut .22s forwards}
@keyframes efxToastIn{from{opacity:0;transform:translateY(-16px) scale(.94)}to{opacity:1;transform:none}}
@keyframes efxToastOut{to{opacity:0;transform:translateY(-12px) scale(.96)}}
`;
function esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function ensure(){
  let c = document.getElementById('efxToasts');
  if(c) return c;
  const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  c = document.createElement('div'); c.id = 'efxToasts'; document.body.appendChild(c);
  return c;
}
function show(type, msg){
  const c = ensure();
  const el = document.createElement('div');
  el.className = 'efx-toast';
  el.style.borderInlineStartColor = COLORS[type];
  el.innerHTML = `<span class="efx-tico">${ICONS[type]}</span><span>${esc(msg)}</span>`;
  c.appendChild(el);
  while(c.children.length > 5) c.firstChild.remove();
  const kill = () => { clearTimeout(el._t); el.classList.add('efx-toast-out'); setTimeout(() => el.remove(), 220); };
  el._t = setTimeout(kill, 4000);
  el.onclick = kill;
  return el;
}
export const toast = {
  success: m => show('success', m),
  error: m => show('error', m),
  warning: m => show('warning', m),
  info: m => show('info', m)
};