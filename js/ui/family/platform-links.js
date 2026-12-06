// Platform links — one reusable card that opens sibling platforms with a one-time SSO handoff.
// Self-styled, works on the student hub page, the student profile, and any staff surface.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import * as sso from '../../core/sso.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { esc } from '../components/modal.js';

const CSS = `
.pl-wrap{margin-bottom:14px}
.pl-head{display:flex;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap}
.pl-head b{font-size:15px;font-weight:900}
.pl-head small{font-size:11px;color:var(--muted)}
.pl-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:10px}
.pl-card{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;padding:16px 12px;border-radius:var(--radius);border:1px solid var(--border);background:var(--surface);color:var(--text);font-family:inherit;cursor:pointer;transition:transform .2s,box-shadow .2s,border-color .2s}
.pl-card:hover{transform:translateY(-3px);border-color:var(--accent);box-shadow:0 12px 28px var(--primary-glow)}
.pl-card.off{opacity:.5;cursor:not-allowed}
.pl-card .ico{font-size:30px}
.pl-card b{font-size:14px;font-weight:900}
.pl-card small{font-size:10.5px;color:var(--muted);line-height:1.55}
.pl-card em{font-style:normal;font-size:11px;font-weight:800;color:var(--accent);margin-top:3px}
.pl-card.off em{color:var(--muted)}
.pl-note{background:rgba(59,130,246,.1);border:1px solid rgba(59,130,246,.3);color:var(--text-2);border-radius:var(--radius-sm);padding:9px 13px;font-size:11.5px;line-height:1.75;margin-top:9px}
.pl-row{display:flex;gap:8px;flex-wrap:wrap}
.pl-row .btn{flex:1;min-width:130px}
@media (max-width:640px){.pl-grid{grid-template-columns:1fr 1fr}}
`;
function ensureCss(){ if(document.getElementById('plCss')) return; const s = document.createElement('style'); s.id = 'plCss'; s.textContent = CSS; document.head.appendChild(s); }
const META = {
  learn: { icon: '🎓', desc: 'كورساتك ودروسك الأونلاين' },
  ketabi: { icon: '📚', desc: 'اطلب كتبك ومذكراتك' }
};
export function platformsReady(){
  const st = sso.status();
  return st.enabled ? st.platforms.filter(p => p.ready) : [];
}
/** Renders nothing when the ecosystem is off — keeps student screens clean. */
export function mountPlatformLinks(el, { student = null, title = '🛰️ منصاتك', note = true } = {}){
  if(!el) return () => {};
  ensureCss();
  const ready = platformsReady();
  if(!ready.length){ el.innerHTML = ''; return () => {}; }
  const s = student || auth.getCurrentUser();
  const isStudent = s?.role === 'student';
  el.innerHTML = `<div class="pl-wrap">
    <div class="pl-head"><b>${esc(title)}</b><small>بحسابك وبياناتك — من غير تسجيل تاني</small></div>
    <div class="pl-grid">${ready.map(p => `<button type="button" class="pl-card" data-pl="${p.key}">
      <span class="ico">${META[p.key]?.icon || '🔗'}</span>
      <b>${esc(p.name)}</b>
      <small>${esc(META[p.key]?.desc || '')}</small>
      <em>افتح بحسابي ↗</em></button>`).join('')}</div>
    ${note ? '<div class="pl-note">🔐 الرابط بيشتغل مرة واحدة وبينتهي في ثواني — بياناتك بتتنقل بأمان من غير ما تكتبها تاني.</div>' : ''}
  </div>`;
  el.querySelectorAll('[data-pl]').forEach(b => b.onclick = () => {
    if(!isStudent){ toast.info('اختار طالب الأول'); return; }
    try { const h = sso.openHandoff(s, b.dataset.pl); confetti(50); toast.success('بنفتح ' + h.name + ' بحسابك ✅'); }
    catch(e){ toast.error(e.message); }
  });
  return () => { el.innerHTML = ''; };
}
/** Compact action row for staff modals. */
export function platformActionsHTML(student){
  const ready = platformsReady();
  if(!ready.length || !student) return '';
  return `<div class="pl-row" style="margin-top:8px">${ready.map(p => `<button class="btn btn-ghost btn-sm" data-pl-open="${p.key}" data-pl-sid="${esc(student.id)}">${META[p.key]?.icon || '🔗'} افتح ${esc(p.name)} بحسابه</button>`).join('')}</div>`;
}
export function bindPlatformActions(root, onDone){
  root.querySelectorAll('[data-pl-open]').forEach(b => b.onclick = () => {
    const s = repo.get('users', b.dataset.plSid);
    try { const h = sso.openHandoff(s, b.dataset.plOpen); toast.success('اتفتح ' + h.name + ' لـ ' + (s?.name || '') + ' ✅'); onDone?.(); }
    catch(e){ toast.error(e.message); }
  });
}