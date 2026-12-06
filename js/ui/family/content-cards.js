// Shared content cards for student/parent portals — posts (with lightbox), videos, materials.
import { repo } from '../../core/repo.js';
import { driveDirect } from '../../core/init.js';
import { esc } from '../components/modal.js';

const PLATFORM = { youtube: ['▶️', 'يوتيوب'], facebook: ['📘', 'فيسبوك'], tiktok: ['🎵', 'تيك توك'], drive: ['📁', 'درايف'], link: ['🔗', 'رابط'] };
const MAT = { pdf: ['📕', 'PDF'], sheet: ['📗', 'شيت'], link: ['🔗', 'رابط'], quiz: ['🧩', 'كويز'] };

export function openLightbox(images, index = 0){
  if(!images?.length) return;
  let i = index;
  const el = document.createElement('div');
  el.className = 'sd-lb';
  const paint = () => el.innerHTML = `<button class="x" aria-label="إغلاق">✕</button>
    ${images.length > 1 ? '<button class="prev" aria-label="السابق">›</button><button class="next" aria-label="التالي">‹</button>' : ''}
    <img src="${esc(driveDirect(images[i]))}" alt="سبورة">`;
  paint();
  document.body.appendChild(el);
  const close = () => { document.removeEventListener('keydown', onKey); el.remove(); };
  const onKey = e => {
    if(e.key === 'Escape') close();
    if(e.key === 'ArrowRight'){ i = (i + 1) % images.length; paint(); }
    if(e.key === 'ArrowLeft'){ i = (i - 1 + images.length) % images.length; paint(); }
  };
  document.addEventListener('keydown', onKey);
  el.onclick = e => {
    if(e.target === el || e.target.closest('.x')) return close();
    if(e.target.closest('.next')){ i = (i + 1) % images.length; paint(); }
    if(e.target.closest('.prev')){ i = (i - 1 + images.length) % images.length; paint(); }
  };
}

export function postsHTML(posts){
  if(!posts.length) return '<div class="card empty"><span class="ico">📋</span>مفيش سبورات لسه — أول ما الأستاذ ينشر هتلاقيها هنا.</div>';
  return `<div class="sd-grid">${posts.map(p => `<div class="card sd-post">
    <div class="sd-line"><b>${esc(p.title)}</b>${p.byLeader ? '<span class="chip warn">👑 الليدر</span>' : '<span class="chip info">الأستاذ</span>'}</div>
    <div class="sd-muted">${esc(p.groupName || '')} · <span class="num">${esc(p.date || '')}</span></div>
    ${p.summary ? `<p style="font-size:13px;line-height:1.9;color:var(--text-2)">${esc(p.summary)}</p>` : ''}
    ${p.homeworkText ? `<div class="sd-hw"><b>📚 الواجب:</b> ${esc(p.homeworkText)}</div>` : ''}
    ${(p.boardImages || []).length ? `<div class="sd-imgs">${p.boardImages.map((s, i) => `<img src="${esc(driveDirect(s))}" data-lb="${esc(p.id)}" data-i="${i}" loading="lazy" alt="سبورة">`).join('')}</div>` : ''}
  </div>`).join('')}</div>`;
}
export function bindPosts(el, posts){
  el.querySelectorAll('[data-lb]').forEach(img => img.onclick = () => {
    const p = posts.find(x => x.id === img.dataset.lb);
    if(p) openLightbox(p.boardImages, Number(img.dataset.i));
  });
}

export function videosHTML(videos){
  if(!videos.length) return '<div class="card empty"><span class="ico">🎬</span>مفيش فيديوهات لسه.</div>';
  return `<div class="sd-grid">${videos.map(v => {
    const p = PLATFORM[v.platform] || PLATFORM.link;
    return `<div class="card sd-post"><div class="sd-line"><b>${p[0]} ${esc(v.title)}</b><span class="chip">${p[1]}</span></div>
      <div class="sd-muted">${esc(repo.get('groups', v.groupId)?.name || '')}</div>
      ${v.desc ? `<p style="font-size:12.5px;color:var(--text-2);line-height:1.8">${esc(v.desc)}</p>` : ''}
      <a class="btn btn-primary btn-sm" href="${esc(v.platform === 'drive' ? driveDirect(v.url) : v.url)}" target="_blank" rel="noopener">اتفرج ↗</a></div>`;
  }).join('')}</div>`;
}

export function materialsHTML(materials){
  if(!materials.length) return '<div class="card empty"><span class="ico">📚</span>مفيش مواد لسه.</div>';
  return `<div class="sd-grid">${materials.map(m => {
    const t = MAT[m.type] || MAT.link;
    return `<div class="card sd-post"><div class="sd-line"><b>${t[0]} ${esc(m.title)}</b><span class="chip">${t[1]}</span></div>
      <div class="sd-muted">${esc(repo.get('groups', m.groupId)?.name || '')}</div>
      ${m.desc ? `<p style="font-size:12.5px;color:var(--text-2);line-height:1.8">${esc(m.desc)}</p>` : ''}
      <a class="btn btn-primary btn-sm" href="${esc(['pdf', 'sheet'].includes(m.type) ? driveDirect(m.url) : m.url)}" target="_blank" rel="noopener">افتح ↗</a></div>`;
  }).join('')}</div>`;
}