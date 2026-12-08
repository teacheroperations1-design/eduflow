// Photographed handwritten answers — capture from camera/gallery, compress on device,
// store under the attempt so staff can grade the actual paper. Up to 3 pages per question.
import { compressImage, putDataUrl, loadImage, removeImage } from '../../core/images.js';
import { toast } from '../components/toast.js';
import { esc } from '../components/modal.js';

export const MAX_PAGES = 3;
export const photoKey = (attemptId, qid, page = 1) => `ans_${attemptId}_${qid}_p${page}`;
export const photoId = (attemptId, qid, page = 1) => `${attemptId}_${qid}_p${page}`;

const CSS = `
.pa{--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);--txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 display:flex;flex-direction:column;gap:10px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.pa *{box-sizing:border-box}
.pa-note{display:flex;align-items:flex-start;gap:9px;padding:10px 13px;border-radius:12px;font-size:11px;line-height:1.75;
 background:rgba(245,158,11,.1);border:1px solid rgba(251,191,36,.32);color:var(--amber2)}
.pa-note i{font-style:normal;font-size:15px;flex:none;line-height:1.3}
.pa-grid{display:flex;gap:9px;flex-wrap:wrap}
.pa-shot{position:relative;width:104px;height:104px;border-radius:13px;overflow:hidden;border:1px solid var(--line);background:rgba(4,6,26,.6);flex:none}
.pa-shot img{width:100%;height:100%;object-fit:cover;display:block;cursor:zoom-in}
.pa-shot .rm{position:absolute;top:4px;inset-inline-end:4px;width:24px;height:24px;border-radius:8px;border:none;
 background:rgba(239,68,68,.9);color:#fff;cursor:pointer;font-size:11px;display:grid;place-items:center;transition:.16s}
.pa-shot .rm:hover{background:#dc2626;transform:scale(1.08)}
.pa-shot .pn{position:absolute;bottom:4px;inset-inline-start:4px;font-family:'Poppins',monospace;font-size:9px;font-weight:800;
 padding:2px 7px;border-radius:99px;background:rgba(4,6,26,.8);color:var(--txt2)}
.pa-add{width:104px;height:104px;border-radius:13px;border:1px dashed rgba(167,139,250,.45);background:rgba(124,109,242,.08);
 color:var(--iris2);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;
 font-family:inherit;font-size:10.5px;font-weight:800;transition:.18s;flex:none}
.pa-add:hover{background:rgba(124,109,242,.16);border-color:rgba(167,139,250,.7);transform:translateY(-2px)}
.pa-add i{font-style:normal;font-size:22px}
.pa-add:disabled{opacity:.4;pointer-events:none}
.pa-acts{display:flex;gap:8px;flex-wrap:wrap}
.pa-b{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:10px 14px;border-radius:11px;border:none;
 background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;font-family:inherit;font-size:11.5px;font-weight:800;cursor:pointer;
 transition:transform .18s,box-shadow .18s;box-shadow:0 6px 16px rgba(92,79,214,.3)}
.pa-b:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(92,79,214,.44)}
.pa-b.gh{background:rgba(4,6,26,.6);border:1px solid var(--line2);color:var(--txt2);box-shadow:none}
.pa-b.gh:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
.pa-b:disabled{opacity:.45;pointer-events:none}
.pa-empty{padding:14px;border-radius:12px;background:rgba(4,6,26,.5);border:1px dashed var(--line2);font-size:11.5px;color:var(--mute);text-align:center}
.pa-spin{width:15px;height:15px;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;border-radius:50%;animation:paSpin .7s linear infinite}
@keyframes paSpin{to{transform:rotate(360deg)}}
/* viewer */
.pv{position:fixed;inset:0;z-index:10300;background:rgba(3,5,18,.94);backdrop-filter:blur(10px);display:flex;flex-direction:column;
 font-family:var(--font-ar,'Cairo',sans-serif);animation:paIn .22s}
@keyframes paIn{from{opacity:0}to{opacity:1}}
.pv-top{display:flex;align-items:center;gap:11px;padding:13px 16px;border-bottom:1px solid rgba(146,152,255,.18);flex-wrap:wrap}
.pv-top b{flex:1;min-width:120px;font-size:14px;font-weight:900;color:#f0f3ff}
.pv-top .pg{font-family:'Poppins',monospace;font-size:11.5px;font-weight:800;color:#a78bfa}
.pv-x{width:34px;height:34px;border-radius:11px;border:1px solid rgba(150,164,190,.2);background:rgba(150,164,190,.1);color:#c6cfe8;cursor:pointer;font-size:14px;transition:.16s}
.pv-x:hover{background:rgba(239,68,68,.2);border-color:rgba(248,113,113,.45);color:#fca5a5;transform:rotate(90deg)}
.pv-body{flex:1;min-height:0;display:grid;place-items:center;padding:14px;overflow:auto}
.pv-body img{max-width:100%;max-height:100%;object-fit:contain;border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.6);cursor:zoom-in;transition:transform .2s}
.pv-body img.zoom{transform:scale(1.8);cursor:zoom-out}
.pv-nav{display:flex;gap:9px;justify-content:center;padding:12px 16px;border-top:1px solid rgba(146,152,255,.18)}
.pv-n{padding:10px 18px;border-radius:11px;border:1px solid rgba(150,164,190,.2);background:rgba(4,6,26,.6);color:#c6cfe8;font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;transition:.16s}
.pv-n:hover{border-color:rgba(167,139,250,.5);color:#a78bfa}
.pv-n:disabled{opacity:.35;pointer-events:none}
`;
function css(){ if(document.getElementById('paCss')) return; const s=document.createElement('style'); s.id='paCss'; s.textContent=CSS; document.head.appendChild(s); }

export async function loadAnswerPhotos(attemptId, qid){
  const out = [];
  for(let p = 1; p <= MAX_PAGES; p++){
    const d = await loadImage('answer', photoId(attemptId, qid, p)).catch(() => null);
    if(d) out.push({ page:p, dataUrl:d });
  }
  return out;
}
export async function clearAnswerPhotos(attemptId, qid){
  for(let p = 1; p <= MAX_PAGES; p++) await removeImage('answer', photoId(attemptId, qid, p)).catch(() => {});
}
/** Compress + store one page. Returns {page,dataUrl,bytes}. */
export async function saveAnswerPhoto(attemptId, qid, file, page){
  const { dataUrl, bytes } = await compressImage(file, { max:1280, quality:0.72 });
  if(bytes > 900000) throw new Error('الصورة كبيرة — صوّر بإضاءة أفضل أو قرّب الورقة');
  await putDataUrl('answer', photoId(attemptId, qid, page), dataUrl);
  return { page, dataUrl, bytes };
}
/** Fullscreen viewer with page navigation + zoom. */
export async function openAnswerViewer(attemptId, qid, { title = 'إجابة الطالب', start = 1 } = {}){
  css();
  const shots = await loadAnswerPhotos(attemptId, qid);
  if(!shots.length){ toast.info('مفيش صورة مرفوعة للسؤال ده'); return; }
  let i = Math.max(0, Math.min(shots.length - 1, start - 1));
  const wrap = document.createElement('div');
  wrap.className = 'pv';
  const paint = () => {
    wrap.innerHTML = `<div class="pv-top"><b>🖼️ ${esc(title)}</b><span class="pg">صفحة ${shots[i].page} / ${shots.length}</span>
        <button class="pv-x" data-x>✕</button></div>
      <div class="pv-body"><img src="${shots[i].dataUrl}" alt="" data-zoom></div>
      <div class="pv-nav"><button class="pv-n" data-prev ${i===0?'disabled':''}>→ السابقة</button>
        <button class="pv-n" data-next ${i>=shots.length-1?'disabled':''}>التالية ←</button></div>`;
    wrap.querySelector('[data-x]').onclick = () => wrap.remove();
    wrap.querySelector('[data-prev]').onclick = () => { if(i>0){ i--; paint(); } };
    wrap.querySelector('[data-next]').onclick = () => { if(i<shots.length-1){ i++; paint(); } };
    const im = wrap.querySelector('[data-zoom]');
    im.onclick = () => im.classList.toggle('zoom');
  };
  paint();
  wrap.onclick = e => { if(e.target === wrap) wrap.remove(); };
  document.body.appendChild(wrap);
}
/** Inline capture widget used inside the exam taker. */
export async function mountPhotoAnswer(el, { attemptId, qid, onChange, label = 'صوّر حلّك المكتوب' } = {}){
  css();
  let shots = await loadAnswerPhotos(attemptId, qid);
  const paint = () => {
    el.innerHTML = `<div class="pa">
      <div class="pa-note"><i>📸</i><span>السؤال ده بيتصحّح يدوي من صورة حلّك. درجته هتظهر بعد ما تيم الأستاذ يصحّحها.</span></div>
      ${shots.length ? `<div class="pa-grid">${shots.map(s => `<div class="pa-shot">
        <img src="${s.dataUrl}" alt="صفحة ${s.page}" data-view="${s.page}">
        <button class="rm" data-rm="${s.page}" title="شيل">✕</button><span class="pn">${s.page}</span></div>`).join('')}
        ${shots.length < MAX_PAGES ? `<button class="pa-add" data-add><i>➕</i>صفحة كمان</button>` : ''}</div>`
        : `<div class="pa-empty">لسه مفيش صورة — صوّر الورقة واضحة والإضاءة كويسة</div>`}
      <div class="pa-acts">
        <input type="file" accept="image/*" capture="environment" hidden data-cam>
        <input type="file" accept="image/*" hidden data-file>
        <button class="pa-b" data-cam-btn ${shots.length>=MAX_PAGES?'disabled':''}>📷 صوّر بالكاميرا</button>
        <button class="pa-b gh" data-file-btn ${shots.length>=MAX_PAGES?'disabled':''}>🖼️ من الجهاز</button>
      </div>
    </div>`;
    const cam = el.querySelector('[data-cam]'), fil = el.querySelector('[data-file]');
    el.querySelector('[data-cam-btn]').onclick = () => cam.click();
    el.querySelector('[data-file-btn]').onclick = () => fil.click();
    const handle = async f => {
      if(!f) return;
      const btns = el.querySelectorAll('.pa-b'); btns.forEach(b => b.disabled = true);
      const old = el.querySelector('[data-cam-btn]').innerHTML;
      el.querySelector('[data-cam-btn]').innerHTML = '<span class="pa-spin"></span> بيرفع…';
      try {
        const page = (shots.at(-1)?.page || 0) + 1;
        await saveAnswerPhoto(attemptId, qid, f, page);
        shots = await loadAnswerPhotos(attemptId, qid);
        onChange?.(shots.map(s => s.page));
        paint();
      } catch(e){
        toast.error(e.message);
        el.querySelector('[data-cam-btn]').innerHTML = old;
        btns.forEach(b => b.disabled = false);
      }
    };
    cam.onchange = () => { const f = cam.files?.[0]; cam.value=''; handle(f); };
    fil.onchange = () => { const f = fil.files?.[0]; fil.value=''; handle(f); };
    el.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => {
      await removeImage('answer', photoId(attemptId, qid, +b.dataset.rm)).catch(() => {});
      shots = await loadAnswerPhotos(attemptId, qid);
      onChange?.(shots.map(s => s.page));
      paint();
    });
    el.querySelectorAll('[data-view]').forEach(im => im.onclick = () => openAnswerViewer(attemptId, qid, { title:label, start:+im.dataset.view }));
  };
  paint();
  return () => shots.map(s => s.page);
}
export default mountPhotoAnswer;