// Modal — self-styled (efx-*), z9000, fields f_<name>, ESC/backdrop/✕ close, autosave drafts.
// openModal → Promise: resolves close(result); close(non-null) clears the autosave draft.
import { toast } from './toast.js';

let openCount = 0;
const CSS = `
.efx-backdrop{position:fixed;inset:0;z-index:9000;background:rgba(5,8,22,.62);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:18px;animation:efxFade .2s}
.efx-backdrop.efx-out{animation:efxFadeOut .18s forwards}
.efx-modal{width:min(560px,100%);max-height:min(86vh,900px);display:flex;flex-direction:column;background:var(--surface-solid,#1e293b);border:1px solid var(--border,rgba(148,163,184,.18));border-radius:20px;box-shadow:0 30px 80px rgba(2,6,23,.55),0 0 60px rgba(99,102,241,.16);animation:efxPop .28s cubic-bezier(.2,.9,.3,1.15);color:var(--text,#f1f5f9);font-family:var(--font-ar,'Cairo',sans-serif)}
.efx-modal.efx-wide{width:min(860px,100%)}
.efx-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 22px;border-bottom:1px solid var(--border,rgba(148,163,184,.15))}
.efx-head h3{font-size:17px;font-weight:800}
.efx-x{width:32px;height:32px;border-radius:9px;border:1px solid var(--border,rgba(148,163,184,.2));background:transparent;color:var(--muted,#94a3b8);cursor:pointer;font-size:14px;transition:.2s}
.efx-x:hover{color:#fff;background:var(--danger,#ef4444);border-color:transparent}
.efx-body{padding:18px 22px;overflow-y:auto;flex:1}
.efx-body::-webkit-scrollbar{width:8px}
.efx-body::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--color-primary,#6366f1),var(--accent,#a78bfa));border-radius:8px}
.efx-foot{display:flex;justify-content:flex-end;gap:10px;padding:14px 22px;border-top:1px solid var(--border,rgba(148,163,184,.15))}
.efx-btn{padding:10px 20px;border-radius:10px;font-weight:700;font-size:14px;cursor:pointer;font-family:inherit;transition:.2s;border:1px solid var(--border,rgba(148,163,184,.2))}
.efx-btn:disabled{opacity:.6;cursor:wait}
.efx-primary{background:linear-gradient(135deg,var(--color-primary,#6366f1),var(--primary-dark,#4f46e5));color:#fff;border-color:transparent;box-shadow:0 6px 18px var(--primary-glow,rgba(99,102,241,.35))}
.efx-primary:hover{filter:brightness(1.08)}
.efx-ghost{background:transparent;color:var(--text-2,#cbd5e1)}
.efx-ghost:hover{background:rgba(148,163,184,.1)}
.efx-field{margin-bottom:14px}
.efx-field>label{display:block;font-size:13px;font-weight:700;color:var(--text-2,#cbd5e1);margin-bottom:6px}
.efx-req{color:var(--danger,#ef4444)}
.efx-field input,.efx-field select,.efx-field textarea{width:100%;padding:10px 14px;border-radius:10px;border:1px solid var(--border,rgba(148,163,184,.2));background:var(--input-bg,#0f1430);color:var(--text,#f1f5f9);font-family:inherit;font-size:14px;transition:.2s}
.efx-field input:focus,.efx-field select:focus,.efx-field textarea:focus{outline:none;border-color:var(--color-primary,#6366f1);box-shadow:0 0 0 3px var(--primary-glow,rgba(99,102,241,.35))}
.efx-field textarea{resize:vertical;min-height:80px}
.efx-check{display:flex;align-items:center;gap:10px}
.efx-check label{margin:0!important;order:2}
.efx-check input{width:18px!important;height:18px;order:1;accent-color:var(--color-primary,#6366f1)}
.efx-invalid{border-color:var(--danger,#ef4444)!important;box-shadow:0 0 0 3px rgba(239,68,68,.2)!important}
.efx-note{background:rgba(59,130,246,.12);border:1px solid rgba(59,130,246,.32);color:var(--text-2,#cbd5e1);padding:10px 14px;border-radius:10px;font-size:13px;line-height:1.8;margin-bottom:14px}
.efx-draft{display:flex;align-items:center;justify-content:space-between;gap:10px;background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.35);color:var(--text-2,#cbd5e1);padding:8px 14px;border-radius:10px;font-size:12.5px;margin-bottom:14px}
.efx-draft button{background:transparent;border:none;color:var(--warning,#f59e0b);font-weight:800;cursor:pointer;font-family:inherit;font-size:12.5px}
@keyframes efxFade{from{opacity:0}}
@keyframes efxFadeOut{to{opacity:0}}
@keyframes efxPop{from{opacity:0;transform:translateY(18px) scale(.96)}to{opacity:1;transform:none}}
`;
function ensureCss(){
  if(document.getElementById('efxModalCss')) return;
  const s = document.createElement('style'); s.id = 'efxModalCss'; s.textContent = CSS;
  document.head.appendChild(s);
}
export function esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

export function textField(label, name, type = 'text', val = '', required = false){
  const check = type === 'checkbox';
  return `<div class="efx-field${check ? ' efx-check' : ''}"><label for="f_${name}">${esc(label)}${required ? ' <b class="efx-req">*</b>' : ''}</label><input id="f_${name}" type="${type}" ${check ? (val ? 'checked' : '') : `value="${esc(val)}"`} ${required ? 'required' : ''} autocomplete="off"></div>`;
}
export function selectField(label, name, options, val = ''){
  const opts = (options || []).map(o => typeof o === 'object' && o !== null ? o : { value: o, label: o })
    .map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(val) ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  return `<div class="efx-field"><label for="f_${name}">${esc(label)}</label><select id="f_${name}">${opts}</select></div>`;
}
export function textareaField(label, name, ph = '', rows = 3, required = false){
  return `<div class="efx-field"><label for="f_${name}">${esc(label)}${required ? ' <b class="efx-req">*</b>' : ''}</label><textarea id="f_${name}" rows="${rows}" placeholder="${esc(ph)}" ${required ? 'required' : ''}></textarea></div>`;
}
export function modalNote(html){ return `<div class="efx-note">${html}</div>`; }

export function gather(R){
  const data = {};
  R.querySelectorAll('[id^="f_"]').forEach(el => {
    const n = el.id.slice(2);
    data[n] = el.type === 'checkbox' ? el.checked : (typeof el.value === 'string' ? el.value.trim() : el.value);
  });
  return data;
}
export function validateRequired(R){
  let ok = true, first = null;
  R.querySelectorAll('[required]').forEach(el => {
    const v = el.type === 'checkbox' ? el.checked : String(el.value).trim();
    el.classList.toggle('efx-invalid', !v);
    if(!v){ ok = false; first = first || el; }
  });
  if(!ok){ toast.warning('كمّل الحقول المطلوبة الأول ✍️'); first?.focus(); }
  return ok;
}
export function enableAutosave(R, key){
  if(!key || R.dataset.autosave) return;
  R.dataset.autosave = '1';
  let t = 0;
  R.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      try { localStorage.setItem('efx_draft_' + key, JSON.stringify(gather(R))); } catch {}
    }, 400);
  });
}

export function openModal({ title = '', bodyHtml = '', wide = false, submitLabel = 'حفظ', onOpen, onSubmit, autosaveKey } = {}){
  ensureCss();
  openCount++;
  document.body.style.overflow = 'hidden';
  return new Promise(resolve => {
    const back = document.createElement('div');
    back.className = 'efx-backdrop';
    back.innerHTML = `
      <div class="efx-modal${wide ? ' efx-wide' : ''}" role="dialog" aria-modal="true">
        <div class="efx-head"><h3>${esc(title)}</h3><button class="efx-x" type="button" aria-label="إغلاق">✕</button></div>
        <div class="efx-body">${bodyHtml}</div>
        <div class="efx-foot">
          <button class="efx-btn efx-ghost" type="button" data-x>${submitLabel === false ? 'إغلاق' : 'إلغاء'}</button>
          ${submitLabel === false ? '' : `<button class="efx-btn efx-primary" type="button" data-save>${esc(submitLabel || 'حفظ')}</button>`}
        </div>
      </div>`;
    document.body.appendChild(back);
    const R = back.querySelector('.efx-modal');
    const body = R.querySelector('.efx-body');
    let done = false;

    const close = (result = null) => {
      if(done) return;
      done = true;
      if(result !== null && autosaveKey){ try { localStorage.removeItem('efx_draft_' + autosaveKey); } catch {} }
      document.removeEventListener('keydown', onKey);
      back.classList.add('efx-out');
      setTimeout(() => {
        back.remove();
        openCount = Math.max(0, openCount - 1);
        if(!openCount) document.body.style.overflow = '';
        resolve(result);
      }, 180);
    };
    const onKey = e => {
      if(e.key === 'Escape'){
        const all = document.querySelectorAll('.efx-backdrop');
        if(all[all.length - 1] === back) close(null);
      }
    };
    document.addEventListener('keydown', onKey);
    back.addEventListener('mousedown', e => { if(e.target === back) close(null); });
    R.querySelector('.efx-x').onclick = () => close(null);
    R.querySelector('[data-x]').onclick = () => close(null);

    const saveBtn = R.querySelector('[data-save]');
    if(saveBtn) saveBtn.onclick = async () => {
      const data = gather(R);
      if(onSubmit){
        saveBtn.disabled = true; saveBtn.textContent = 'لحظة…';
        try { await onSubmit(data, close, R); }
        catch(err){ console.error(err); toast.error(err?.message || 'حصل خطأ أثناء الحفظ'); }
        finally { if(!done){ saveBtn.disabled = false; saveBtn.textContent = submitLabel || 'حفظ'; } }
      } else close(data);
    };

    if(autosaveKey){
      try {
        const d = JSON.parse(localStorage.getItem('efx_draft_' + autosaveKey) || 'null');
        if(d && Object.keys(d).length){
          for(const k in d){
            const el = R.querySelector(`[id="f_${k}"]`);
            if(!el) continue;
            if(el.type === 'checkbox') el.checked = !!d[k]; else el.value = d[k];
          }
          const note = document.createElement('div');
          note.className = 'efx-draft';
          note.innerHTML = '<span>📝 في مسودة محفوظة — كمّل من حيث وقفت</span><button type="button">مسح</button>';
          note.querySelector('button').onclick = () => {
            try { localStorage.removeItem('efx_draft_' + autosaveKey); } catch {}
            note.remove();
          };
          body.prepend(note);
        }
      } catch {}
      enableAutosave(R, autosaveKey);
    }
    if(onOpen){ try { Promise.resolve(onOpen(R)).catch(e => console.error('[modal onOpen]', e)); } catch(e){ console.error(e); } }
    setTimeout(() => R.querySelector('input,select,textarea')?.focus(), 60);
  });
}