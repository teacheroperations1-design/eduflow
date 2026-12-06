// Global tooltip — renders in <body> with fixed positioning, so it can never be clipped by
// a card's overflow:hidden. Works with mouse hover and touch tap. Any [data-tip] is picked up.
let el = null, current = null, hideTimer = 0;

function ensure(){
  if(el && document.body.contains(el)) return el;
  el = document.createElement('div');
  el.className = 'ef-tip';
  el.setAttribute('role', 'tooltip');
  el.style.cssText = 'position:fixed;z-index:10800;max-width:min(300px,86vw);padding:9px 12px;border-radius:11px;background:#0b1024;color:#e8edf7;border:1px solid rgba(99,102,241,.55);box-shadow:0 16px 40px rgba(2,6,23,.6);font-family:Cairo,Tahoma,sans-serif;font-size:12px;font-weight:600;line-height:1.75;pointer-events:none;opacity:0;transform:translateY(4px);transition:opacity .14s,transform .14s;white-space:normal;text-align:start';
  document.body.appendChild(el);
  return el;
}
function place(target){
  const t = ensure();
  const r = target.getBoundingClientRect();
  t.style.opacity = '0';
  t.style.left = '0px'; t.style.top = '0px';
  const tw = t.offsetWidth, th = t.offsetHeight;
  let left = r.left + r.width / 2 - tw / 2;
  left = Math.max(8, Math.min(left, innerWidth - tw - 8));
  let top = r.top - th - 9;
  if(top < 8) top = Math.min(r.bottom + 9, innerHeight - th - 8);
  t.style.left = Math.round(left) + 'px';
  t.style.top = Math.round(Math.max(8, top)) + 'px';
  t.style.opacity = '1';
  t.style.transform = 'translateY(0)';
}
function show(target){
  const text = target.getAttribute('data-tip');
  if(!text) return;
  clearTimeout(hideTimer);
  current = target;
  const t = ensure();
  t.textContent = text;
  requestAnimationFrame(() => place(target));
}
function hide(){
  current = null;
  if(el){ el.style.opacity = '0'; el.style.transform = 'translateY(4px)'; }
}
export function initTooltips(){
  if(document.body.dataset.efTips) return;
  document.body.dataset.efTips = '1';
  document.addEventListener('pointerover', e => {
    const t = e.target.closest?.('[data-tip]');
    if(t && t !== current) show(t);
  });
  document.addEventListener('pointerout', e => {
    const t = e.target.closest?.('[data-tip]');
    if(t && t === current){ hideTimer = setTimeout(hide, 60); }
  });
  // touch: tap toggles
  document.addEventListener('click', e => {
    const t = e.target.closest?.('[data-tip]');
    if(t){ if(current === t) hide(); else show(t); return; }
    if(current) hide();
  }, true);
  addEventListener('scroll', () => { if(current) hide(); }, true);
  addEventListener('resize', () => { if(current) hide(); });
  document.addEventListener('ef:section-change', hide);
}
export function hideTip(){ hide(); }