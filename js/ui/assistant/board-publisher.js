// Board publisher — images, homework, portal publish + ONE-TAP WhatsApp group send
// (message copied, images downloaded for instant attach), re-send any past board.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { groupsInScope } from '../../domain/assignments.js';
import * as content from '../../domain/content.js';
import { publishBoard } from '../../domain/leaders.js';
import { driveDirect } from '../../core/init.js';
import * as wa from '../../domain/whatsapp.js';

const state = { gid: '' };
const MAX_IMG = 6, MAX_BYTES = 700 * 1024;

export async function mountBoardPublisher(el, opts = {}){
  const groups = groupsInScope(auth.getCurrentUser());
  if(!state.gid && groups.length) state.gid = groups[0].id;
  const posts = content.listPosts({ groupId: state.gid || undefined });
  el.innerHTML = `<div class="pg-head"><div><h2>📋 بوستات وسبورات الحصة</h2><p class="pg-sub">انشر للمنصة، ובضغطة واحدة افتح جروب الواتساب بالرسالة جاهزة</p></div>
      <button class="btn btn-primary btn-sm" data-new-post>📋 انشر سبورة</button></div>
    <div class="bd-bar"><select class="input hub-f" id="bpG"><option value="">كل المجموعات</option>${groups.map(g => `<option value="${esc(g.id)}" ${g.id === state.gid ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>
    ${posts.length ? `<div class="md-grid">${posts.map(p => { const g = repo.get('groups', p.groupId);
      return `<div class="card md-post">
        <div class="hub-ghead"><b>${esc(p.title)}</b>${p.byLeader ? '<span class="chip warn">👑 ليدر</span>' : '<span class="chip info">الإدارة</span>'}</div>
        <div class="hub-muted">${esc(p.groupName)} · <span class="num">${esc(p.date)}</span></div>
        ${p.summary ? `<p class="md-summary">${esc(p.summary)}</p>` : ''}
        ${p.homeworkText ? `<div class="md-hw"><b>📚 الواجب:</b> ${esc(p.homeworkText)}</div>` : ''}
        ${(p.boardImages || []).length ? `<div class="md-imgs">${p.boardImages.map((src, i) => `<img src="${esc(driveDirect(src))}" alt="سبورة ${i + 1}" data-img="${esc(p.id)}" data-i="${i}" loading="lazy">`).join('')}</div>` : ''}
        <div class="hub-row-actions">
          ${g?.whatsappLink ? `<button class="btn btn-success btn-sm" data-resend="${esc(p.id)}">💬 ابعت للجروب</button>` : '<span class="chip warn">مفيش رابط جروب</span>'}
          <button class="btn btn-danger btn-sm" data-del-post="${esc(p.id)}">🗑️ حذف</button>
        </div></div>`; }).join('')}</div>` : '<div class="card empty"><span class="ico">📋</span>مفيش سبورات منشورة.</div>'}`;
  const rerender = () => mountBoardPublisher(el, opts);
  el.querySelector('#bpG').onchange = e => { state.gid = e.target.value; rerender(); };
  el.querySelector('[data-new-post]').onclick = () => openBoardPublisher({ groupId: state.gid || groups[0]?.id, onDone: rerender });
  el.querySelectorAll('[data-del-post]').forEach(b => b.onclick = () => openModal({ title: 'حذف السبورة', bodyHtml: modalNote('هتتشال من عند الطلاب كمان.'), submitLabel: 'حذف', onSubmit: (d, close) => { content.removePost(b.dataset.delPost); close(true); toast.info('اتمسحت'); rerender(); } }));
  el.querySelectorAll('[data-img]').forEach(img => img.onclick = () => lightbox(repo.get('classPosts', img.dataset.img).boardImages, Number(img.dataset.i)));
  el.querySelectorAll('[data-resend]').forEach(b => b.onclick = () => { const p = repo.get('classPosts', b.dataset.resend); sendToGroup(repo.get('groups', p.groupId), { title: p.title, summary: p.summary, homeworkText: p.homeworkText, sessionDate: p.date }, p.boardImages || []); });
}
function boardMessage(g, d, images){
  return `📋 سبورة ${g?.name || ''}\n📅 ${d.sessionDate || new Date().toISOString().slice(0, 10)}\n\n${d.title}${d.summary ? '\n\n' + d.summary : ''}${d.homeworkText ? '\n\n📚 الواجب:\n' + d.homeworkText : ''}${images?.length ? '\n\n🖼️ صور السبورة مرفقة 👇' : ''}`;
}
async function sendToGroup(g, d, images){
  if(!g?.whatsappLink){ toast.warning('مفيش رابط جروب واتساب للمجموعة — ضيفه من إدارة المجموعات'); return; }
  const msg = boardMessage(g, d, images);
  try { await navigator.clipboard.writeText(msg); } catch {}
  (images || []).forEach((src, i) => { const a = document.createElement('a'); a.href = src; a.download = 'board-' + (d.sessionDate || 'x') + '-' + (i + 1) + (String(src).startsWith('data:') ? '.png' : ''); if(!String(src).startsWith('data:')) a.target = '_blank'; a.rel = 'noopener'; a.click(); });
  window.open(g.whatsappLink, '_blank', 'noopener');
  wa.logComposer({ to: g.whatsappLink, role: 'student', text: msg, channel: 'group', groupId: g.id });
  toast.success('الرسالة اتنسخت 📋 والصور اتنزّلت — الصق في الجروب وابعت الصور');
}
export function openBoardPublisher({ groupId, onDone } = {}){
  const groups = groupsInScope(auth.getCurrentUser());
  if(!groups.length){ toast.warning('اعمل مجموعة الأول'); return; }
  let images = [];
  openModal({
    title: '📋 نشر سبورة الحصة', wide: true, submitLabel: '🚀 نشر للطلاب',
    bodyHtml: selectField('المجموعة', 'groupId', groups.map(g => ({ value: g.id, label: g.name + (g.whatsappLink ? ' · 💬' : '') })), groupId || groups[0].id) +
      textField('عنوان السبورة', 'title', 'text', '', true) +
      textareaField('ملخص الحصة', 'summary', 'اتشرح إيه النهاردة…', 3) +
      textareaField('الواجب', 'homeworkText', 'الواجب للحصة الجاية…', 2) +
      textField('تاريخ الحصة', 'sessionDate', 'date', new Date().toISOString().slice(0, 10)) +
      `<div class="efx-field"><label>صور السبورة (لحد ${MAX_IMG})</label><input type="file" id="bpFiles" accept="image/*" multiple capture="environment" class="input"><div class="md-imgs" id="bpPreview"></div>
        <div class="hub-muted">أو روابط صور مباشرة:</div><input class="input" id="bpUrl" placeholder="https://… أو رابط Drive"><button class="btn btn-ghost btn-sm" type="button" data-add-url style="margin-top:6px">➕ ضيف الرابط</button></div>
      <div class="bp-sendrow"><button class="btn btn-success" type="button" data-publish-wa>💬 انشر + افتح جروب الواتساب</button></div>
      <div class="hub-muted">زر الواتساب بينشر للطلاب، بينسخ الرسالة، بينزّل الصور على جهازك، وبيفتح الجروب فوراً.</div>`,
    onOpen: R => {
      const prev = R.querySelector('#bpPreview');
      const paint = () => prev.innerHTML = images.map((s, i) => `<span class="md-thumb"><img src="${esc(driveDirect(s))}" alt=""><button type="button" data-rm-img="${i}">✕</button></span>`).join('');
      R.querySelector('#bpFiles').onchange = async e => {
        for(const f of [...e.target.files].slice(0, MAX_IMG - images.length)){
          if(f.size > MAX_BYTES){ toast.warning(f.name + ' أكبر من 700KB'); continue; }
          images.push(await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(f); }));
        }
        e.target.value = ''; paint();
      };
      R.querySelector('[data-add-url]').onclick = () => { const v = R.querySelector('#bpUrl').value.trim(); if(!v) return; if(images.length >= MAX_IMG) return toast.warning('وصلت للحد'); images.push(v); R.querySelector('#bpUrl').value = ''; paint(); };
      prev.onclick = e => { const b = e.target.closest('[data-rm-img]'); if(b){ images.splice(Number(b.dataset.rmImg), 1); paint(); } };
      R.querySelector('[data-publish-wa]').onclick = () => {
        const d = read(R);
        if(!d.title) return toast.warning('اكتب عنوان السبورة');
        const imgs = [...images];
        try { publishBoard({ ...d, boardImages: imgs, channel: 'portal' }); } catch(e){ return toast.error(e.message); }
        confetti(80);
        sendToGroup(repo.get('groups', d.groupId), d, imgs);
        R.closest('.efx-backdrop').querySelector('.efx-x').click();
        toast.success('اتنشرت للطلاب ✅'); onDone?.();
      };
    },
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      publishBoard({ ...read(R), boardImages: images, channel: 'portal' });
      close(true); toast.success('اتنشرت السبورة 📋'); confetti(80); onDone?.();
    }
  });
  const read = R => ({ groupId: R.querySelector('#f_groupId').value, title: R.querySelector('#f_title').value.trim(), summary: R.querySelector('#f_summary').value.trim(), homeworkText: R.querySelector('#f_homeworkText').value.trim(), sessionDate: R.querySelector('#f_sessionDate').value });
}
function lightbox(images, index){
  if(!images?.length) return;
  let i = index;
  const el = document.createElement('div'); el.className = 'md-lightbox';
  const paint = () => el.innerHTML = `<button class="md-lb-x">✕</button>${images.length > 1 ? '<button class="md-lb-nav md-prev">›</button><button class="md-lb-nav md-next">‹</button>' : ''}<img src="${esc(driveDirect(images[i]))}" alt="سبورة"><span class="md-lb-count num">${i + 1} / ${images.length}</span>`;
  paint(); document.body.appendChild(el);
  const close = () => { document.removeEventListener('keydown', onKey); el.remove(); };
  const onKey = e => { if(e.key === 'Escape') close(); if(e.key === 'ArrowRight'){ i = (i + 1) % images.length; paint(); } if(e.key === 'ArrowLeft'){ i = (i - 1 + images.length) % images.length; paint(); } };
  document.addEventListener('keydown', onKey);
  el.onclick = e => { if(e.target === el || e.target.closest('.md-lb-x')) return close(); if(e.target.closest('.md-next')){ i = (i + 1) % images.length; paint(); } if(e.target.closest('.md-prev')){ i = (i - 1 + images.length) % images.length; paint(); } };
}