// Media — posts / videos (YouTube·Facebook·TikTok·Drive) / materials (no points) / game factory.
// mountChallengesHub is exported here (blacklist #4: assistant boot imports it from media-hub).
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { groupsInScope } from '../../domain/assignments.js';
import * as content from '../../domain/content.js';
import * as challenges from '../../domain/challenges.js';
import { driveDirect } from '../../core/init.js';
import { mountBoardPublisher } from '../assistant/board-publisher.js';

const state = { tab: 'posts', gid: '' };
const PLATFORMS = [['youtube', 'يوتيوب', '▶️'], ['facebook', 'فيسبوك', '📘'], ['tiktok', 'تيك توك', '🎵'], ['drive', 'جوجل درايف', '📁'], ['link', 'رابط', '🔗']];
const MAT_TYPES = [['pdf', 'PDF', '📕'], ['sheet', 'شيت', '📗'], ['link', 'رابط', '🔗'], ['quiz', 'كويز', '🧩']];

export async function mountMediaHub(el, opts = {}){
  if(opts.tab) state.tab = opts.tab;
  const groups = groupsInScope(auth.getCurrentUser());
  const tabs = [['posts', '📋 بوستات'], ['videos', '🎬 فيديوهات'], ['materials', '📚 مواد'], ['games', '🎮 مصنع الألعاب']];
  el.innerHTML = `<div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('')}</div>
    ${state.tab !== 'posts' ? `<select class="input hub-f" id="mdG"><option value="">كل المجموعات</option>${groups.map(g => `<option value="${esc(g.id)}" ${g.id === state.gid ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>` : ''}
    <div id="mdAction"></div></div><div id="mdBody"></div>`;
  const rerender = () => mountMediaHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  el.querySelector('#mdG')?.addEventListener('change', e => { state.gid = e.target.value; rerender(); });
  const body = el.querySelector('#mdBody'), action = el.querySelector('#mdAction');
  if(state.tab === 'posts') return mountBoardPublisher(body, {});
  if(state.tab === 'videos'){
    action.innerHTML = '<button class="btn btn-primary btn-sm" data-new-video>➕ فيديو</button>';
    action.querySelector('[data-new-video]').onclick = () => videoModal(null, groups, rerender);
    renderVideos(body, groups, rerender);
  } else if(state.tab === 'materials'){
    action.innerHTML = '<button class="btn btn-primary btn-sm" data-new-mat>➕ مادة</button>';
    action.querySelector('[data-new-mat]').onclick = () => materialModal(null, groups, rerender);
    renderMaterials(body, groups, rerender);
  } else {
    action.innerHTML = '<button class="btn btn-primary btn-sm" data-new-game>➕ تحدي</button>';
    action.querySelector('[data-new-game]').onclick = () => challengeModal(null, groups, rerender);
    renderGames(body, groups, rerender);
  }
}

/* ---------- videos ---------- */
function renderVideos(body, groups, rerender){
  const videos = content.listVideos({ groupId: state.gid || undefined });
  body.innerHTML = videos.length ? `<div class="md-grid">${videos.map(v => {
    const p = PLATFORMS.find(x => x[0] === v.platform) || PLATFORMS[4];
    return `<div class="card md-card"><div class="hub-ghead"><span class="md-ico">${p[2]}</span><b>${esc(v.title)}</b></div>
      <div class="hub-chips"><span class="chip">${p[1]}</span><span class="chip info">${esc(repo.get('groups', v.groupId)?.name || '—')}</span></div>
      ${v.desc ? `<p class="md-summary">${esc(v.desc)}</p>` : ''}
      <div class="hub-row-actions"><a class="btn btn-primary btn-sm" href="${esc(v.platform === 'drive' ? driveDirect(v.url) : v.url)}" target="_blank" rel="noopener">افتح ↗</a>
        <button class="btn btn-ghost btn-sm" data-edit-video="${esc(v.id)}">تعديل</button>
        <button class="btn btn-danger btn-sm" data-del-video="${esc(v.id)}">حذف</button></div></div>`;
  }).join('')}</div>` : '<div class="card empty"><span class="ico">🎬</span>مفيش فيديوهات — ضيف شرح يوتيوب أو تيك توك للمجموعة.</div>';
  body.querySelectorAll('[data-edit-video]').forEach(b => b.onclick = () => videoModal(repo.get('videos', b.dataset.editVideo), groups, rerender));
  body.querySelectorAll('[data-del-video]').forEach(b => b.onclick = () => { content.removeVideo(b.dataset.delVideo); toast.info('اتمسح الفيديو'); rerender(); });
}
function videoModal(v, groups, onDone){
  if(!groups.length){ toast.warning('اعمل مجموعة الأول'); return; }
  openModal({
    title: v ? '✏️ تعديل فيديو' : '🎬 فيديو جديد', submitLabel: 'حفظ',
    bodyHtml: textField('العنوان', 'title', 'text', v?.title || '', true) +
      selectField('المنصة', 'platform', PLATFORMS.map(p => ({ value: p[0], label: p[2] + ' ' + p[1] })), v?.platform || 'youtube') +
      textField('الرابط', 'url', 'url', v?.url || '', true) +
      selectField('المجموعة', 'groupId', groups.map(g => ({ value: g.id, label: g.name })), v?.groupId || state.gid || groups[0].id) +
      textareaField('وصف', 'desc', 'الفيديو بيشرح إيه…', 2) +
      modalNote('روابط جوجل درايف بتتحوّل تلقائي لعرض مباشر جوه المنصة.'),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      content.saveVideo({ id: v?.id, title: d.title, platform: d.platform, url: d.url, groupId: d.groupId, desc: d.desc });
      close(true); toast.success('اتحفظ الفيديو 🎬'); onDone?.();
    }
  });
}

/* ---------- materials ---------- */
function renderMaterials(body, groups, rerender){
  const mats = content.listMaterials({ groupId: state.gid || undefined });
  body.innerHTML = mats.length ? `<div class="md-grid">${mats.map(m => {
    const t = MAT_TYPES.find(x => x[0] === m.type) || MAT_TYPES[2];
    return `<div class="card md-card"><div class="hub-ghead"><span class="md-ico">${t[2]}</span><b>${esc(m.title)}</b></div>
      <div class="hub-chips"><span class="chip">${t[1]}</span><span class="chip info">${esc(repo.get('groups', m.groupId)?.name || '—')}</span></div>
      ${m.desc ? `<p class="md-summary">${esc(m.desc)}</p>` : ''}
      <div class="hub-row-actions"><a class="btn btn-primary btn-sm" href="${esc(m.type === 'pdf' || m.type === 'sheet' ? driveDirect(m.url) : m.url)}" target="_blank" rel="noopener">افتح ↗</a>
        <button class="btn btn-ghost btn-sm" data-edit-mat="${esc(m.id)}">تعديل</button>
        <button class="btn btn-danger btn-sm" data-del-mat="${esc(m.id)}">حذف</button></div></div>`;
  }).join('')}</div>` : '<div class="card empty"><span class="ico">📚</span>مفيش مواد — ضيف ملزمة PDF أو شيت مسائل.</div>';
  body.querySelectorAll('[data-edit-mat]').forEach(b => b.onclick = () => materialModal(repo.get('materials', b.dataset.editMat), groups, rerender));
  body.querySelectorAll('[data-del-mat]').forEach(b => b.onclick = () => { content.removeMaterial(b.dataset.delMat); toast.info('اتمسحت المادة'); rerender(); });
}
function materialModal(m, groups, onDone){
  if(!groups.length){ toast.warning('اعمل مجموعة الأول'); return; }
  openModal({
    title: m ? '✏️ تعديل مادة' : '📚 مادة جديدة', submitLabel: 'حفظ',
    bodyHtml: textField('العنوان', 'title', 'text', m?.title || '', true) +
      selectField('النوع', 'type', MAT_TYPES.map(t => ({ value: t[0], label: t[2] + ' ' + t[1] })), m?.type || 'pdf') +
      textField('الرابط', 'url', 'url', m?.url || '', true) +
      selectField('المجموعة', 'groupId', groups.map(g => ({ value: g.id, label: g.name })), m?.groupId || state.gid || groups[0].id) +
      textareaField('وصف', 'desc', 'المادة فيها إيه…', 2) +
      modalNote('المواد التعليمية <b>من غير نقاط</b> — النقاط للحضور والامتحانات والتحديات بس.'),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      content.saveMaterial({ id: m?.id, title: d.title, type: d.type, url: d.url, groupId: d.groupId, desc: d.desc });
      close(true); toast.success('اتحفظت المادة 📚'); onDone?.();
    }
  });
}

/* ---------- game factory (challenges) ---------- */
export async function mountChallengesHub(el, opts = {}){
  const groups = groupsInScope(auth.getCurrentUser());
  const list = challenges.list(groups.map(g => g.id));
  el.innerHTML = `<div class="bd-bar"><div class="hub-meta" style="flex:1"><span class="chip num">${list.length}</span> تحدي · لايفز 3 · مؤقت لكل سؤال · كومبو · نقاط مرة يومياً</div>
      <button class="btn btn-primary btn-sm" data-new-ch>➕ تحدي جديد</button></div>
    ${list.length ? `<div class="md-grid">${list.map(c => {
      const attempts = repo.query('challengeAttempts', a => a.challengeId === c.id);
      const perfect = attempts.filter(a => a.total > 0 && a.correct === a.total).length;
      return `<div class="card md-card"><div class="hub-ghead"><span class="md-ico">${esc(c.emoji || '🎯')}</span><b>${esc(c.title)}</b></div>
        <div class="hub-chips"><span class="chip info">${esc(c.groupId ? repo.get('groups', c.groupId)?.name || '—' : 'كل المجموعات')}</span>
          <span class="chip num">${(c.questions || []).length} سؤال</span><span class="chip num">${c.timePerQ}ث</span><span class="chip num">❤️ ${c.lives}</span><span class="chip ok num">+${c.reward}</span></div>
        <div class="hub-line"><span>مرات اللعب <b class="num">${attempts.length}</b></span><span>علامة كاملة <b class="num">${perfect}</b></span></div>
        <div class="hub-row-actions">
          <button class="btn btn-info btn-sm" data-preview="${esc(c.id)}">🎮 معاينة</button>
          <button class="btn btn-ghost btn-sm" data-board="${esc(c.id)}">🏆 الترتيب</button>
          <button class="btn btn-ghost btn-sm" data-edit-ch="${esc(c.id)}">تعديل</button>
          <button class="btn btn-danger btn-sm" data-del-ch="${esc(c.id)}">حذف</button></div></div>`;
    }).join('')}</div>` : '<div class="card empty"><span class="ico">🎮</span>مفيش تحديات — اصنع أول لعبة أسئلة والطلاب هيلعبوها في بوابتهم.</div>'}`;
  const rerender = () => mountChallengesHub(el, opts);
  el.querySelector('[data-new-ch]').onclick = () => challengeModal(null, groups, rerender);
  el.querySelectorAll('[data-edit-ch]').forEach(b => b.onclick = () => challengeModal(repo.get('challenges', b.dataset.editCh), groups, rerender));
  el.querySelectorAll('[data-del-ch]').forEach(b => b.onclick = () => openModal({
    title: 'حذف تحدي', bodyHtml: modalNote('سجل المحاولات هيفضل موجود بس اللعبة هتتشال من الطلاب.'), submitLabel: 'حذف',
    onSubmit: (d, close) => { challenges.remove(b.dataset.delCh); close(true); toast.info('اتمسح التحدي'); rerender(); }
  }));
  el.querySelectorAll('[data-preview]').forEach(b => b.onclick = () => previewGame(repo.get('challenges', b.dataset.preview)));
  el.querySelectorAll('[data-board]').forEach(b => b.onclick = () => {
    const rows = challenges.leaderboard(b.dataset.board);
    openModal({
      title: '🏆 ترتيب التحدي', submitLabel: false,
      bodyHtml: rows.length ? rows.map((r, i) => `<div class="hub-line"><span>${['🥇', '🥈', '🥉'][i] || (i + 1) + '.'} ${esc(r.student.name)}</span><span class="num">${r.attempt.score} نقطة · ${r.attempt.timeSec}ث</span></div>`).join('') : '<div class="empty"><span class="ico">🏆</span>محدش لعب لسه</div>'
    });
  });
}

function renderGames(body, groups, rerender){ return mountChallengesHub(body, { tab: 'games' }); }

function challengeModal(c, groups, onDone){
  openModal({
    title: c ? '✏️ تعديل تحدي' : '🎮 تحدي جديد', wide: true, submitLabel: 'حفظ',
    bodyHtml: textField('عنوان التحدي', 'title', 'text', c?.title || '', true) +
      textField('الأيقونة', 'emoji', 'text', c?.emoji || '🎯') +
      selectField('المجموعة (اختياري)', 'groupId', [{ value: '', label: '— كل المجموعات —' }, ...groups.map(g => ({ value: g.id, label: g.name }))], c?.groupId || '') +
      `<div class="ct-online">${textField('ثواني لكل سؤال', 'timePerQ', 'number', c?.timePerQ ?? 20)}
        ${textField('عدد اللايفز', 'lives', 'number', c?.lives ?? 3)}
        ${textField('نقاط المكافأة', 'reward', 'number', c?.reward ?? 10)}</div>` +
      modalNote('الطالب بياخد النقاط <b>مرة واحدة يومياً</b> لكل تحدي · العلامة الكاملة <b>+5</b> إضافية · الكومبو بيزوّد السكور.') +
      '<div class="hub-sub">🧩 الأسئلة (4 اختيارات لكل سؤال)</div><div id="chQs"></div><button class="btn btn-ghost btn-sm" type="button" data-add-q>➕ سؤال</button>',
    onOpen: R => {
      const box = R.querySelector('#chQs');
      const add = q => box.insertAdjacentHTML('beforeend', chRow(q || {}, box.children.length));
      (c?.questions?.length ? c.questions : [{}, {}]).forEach(add);
      R.querySelector('[data-add-q]').onclick = () => add(null);
      box.addEventListener('click', e => {
        const rm = e.target.closest('[data-rm-q]');
        if(rm){ rm.closest('.ct-q').remove(); [...box.children].forEach((r, i) => r.querySelector('.ct-qhead b .num').textContent = i + 1); }
      });
    },
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const questions = [...R.querySelectorAll('.ct-q')].map((row, i) => {
        const text = row.querySelector('[data-qtext]').value.trim();
        const options = [...row.querySelectorAll('[data-opt]')].map(x => x.value.trim());
        const corr = row.querySelector('[data-correct]:checked');
        if(!text) throw new Error('سؤال ' + (i + 1) + ': اكتب النص');
        if(options.some(o => !o)) throw new Error('سؤال ' + (i + 1) + ': كمّل الأربع اختيارات');
        if(!corr) throw new Error('سؤال ' + (i + 1) + ': علّم الإجابة الصحيحة');
        return { text, options, answer: Number(corr.value) };
      });
      challenges.save({ id: c?.id, title: d.title, emoji: d.emoji, groupId: d.groupId || null, timePerQ: Number(d.timePerQ) || 20, lives: Number(d.lives) || 3, reward: Number(d.reward) || 10, questions });
      close(true); toast.success('اتحفظ التحدي 🎮'); confetti(70); onDone?.();
    }
  });
}
function chRow(q, i){
  const name = 'ch_' + Math.random().toString(36).slice(2, 7);
  const opts = q.options || ['', '', '', ''];
  return `<div class="ct-q"><div class="ct-qhead"><b>سؤال <span class="num">${i + 1}</span></b><button class="btn btn-danger btn-sm" type="button" data-rm-q>✕</button></div>
    <textarea class="input" data-qtext rows="2" placeholder="نص السؤال…">${esc(q.text || '')}</textarea>
    <div class="ct-opts">${[0, 1, 2, 3].map(k => `<label class="ct-opt"><input type="radio" name="${name}" data-correct value="${k}" ${Number(q.answer) === k ? 'checked' : ''}><input class="input" data-opt="${k}" value="${esc(opts[k] || '')}" placeholder="الاختيار ${k + 1}"></label>`).join('')}</div></div>`;
}

function previewGame(ch){
  if(!ch) return;
  let i = 0, lives = ch.lives, correct = 0, combo = 0, best = 0, left = ch.timePerQ, timer = 0;
  const el = document.createElement('div');
  el.className = 'ch-preview';
  document.body.appendChild(el);
  const stop = () => { clearInterval(timer); document.removeEventListener('keydown', onKey); el.remove(); };
  const onKey = e => { if(e.key === 'Escape') stop(); };
  document.addEventListener('keydown', onKey);
  const finish = win => {
    clearInterval(timer);
    el.innerHTML = `<div class="ch-pv-card"><div class="ch-pv-emoji">${win ? '🏆' : '💥'}</div>
      <h3>${win ? 'خلّصت التحدي!' : 'خلصت اللايفز'}</h3>
      <div class="hub-chips" style="justify-content:center"><span class="chip ok num">${correct}/${ch.questions.length} صح</span><span class="chip num">أفضل كومبو ${best}</span></div>
      <p class="hub-muted">دي معاينة بس — مفيش نقاط اتسجلت. الطالب بياخد نقاطه من بوابته.</p>
      <button class="btn btn-primary" data-close>تمام</button></div>`;
    el.querySelector('[data-close]').onclick = stop;
    if(win) confetti(90);
  };
  const paint = () => {
    const q = ch.questions[i];
    el.innerHTML = `<div class="ch-pv-card">
      <div class="ch-pv-top"><span class="ch-pv-lives">${'❤️'.repeat(Math.max(0, lives))}</span>
        <span class="chip num">${i + 1}/${ch.questions.length}</span><span class="ch-pv-time num">${left}</span></div>
      <div class="progress"><i style="width:${left * 100 / ch.timePerQ}%"></i></div>
      <div class="ch-pv-emoji">${esc(ch.emoji || '🎯')}</div>
      <h3 class="ch-pv-q">${esc(q.text)}</h3>
      <div class="ch-pv-opts">${q.options.map((o, k) => `<button class="ch-pv-opt" data-k="${k}">${esc(o)}</button>`).join('')}</div>
      ${combo > 1 ? `<div class="ch-pv-combo">🔥 كومبو ×${combo}</div>` : ''}
      <button class="btn btn-ghost btn-sm" data-close style="margin-top:12px">إغلاق المعاينة</button></div>`;
    el.querySelector('[data-close]').onclick = stop;
    el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      const ok = Number(b.dataset.k) === Number(q.answer);
      b.classList.add(ok ? 'is-ok' : 'is-bad');
      el.querySelectorAll('[data-k]').forEach(x => x.disabled = true);
      el.querySelector(`[data-k="${q.answer}"]`)?.classList.add('is-ok');
      if(ok){ correct++; combo++; best = Math.max(best, combo); } else { lives--; combo = 0; }
      clearInterval(timer);
      setTimeout(() => {
        if(lives <= 0) return finish(false);
        if(i + 1 >= ch.questions.length) return finish(true);
        i++; left = ch.timePerQ; paint(); startTimer();
      }, 700);
    });
  };
  const startTimer = () => {
    clearInterval(timer);
    timer = setInterval(() => {
      left--;
      const t = el.querySelector('.ch-pv-time'), bar = el.querySelector('.progress i');
      if(t) t.textContent = left;
      if(bar) bar.style.width = (left * 100 / ch.timePerQ) + '%';
      if(left <= 0){
        clearInterval(timer); lives--; combo = 0;
        if(lives <= 0) return finish(false);
        if(i + 1 >= ch.questions.length) return finish(true);
        i++; left = ch.timePerQ; paint(); startTimer();
      }
    }, 1000);
  };
  paint(); startTimer();
}