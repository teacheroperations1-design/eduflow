// Learning pages — my exams + monthly practice (full / errors-only), solved review,
// my weekly schedule, class boards (with the group WhatsApp link), teachers with photos.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, selectField, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, assistantContactFor } from '../components/people.js';
import { groupsOfStudent } from '../../domain/assignments.js';
import * as engine from '../../domain/exam-engine.js';
import { listPosts, listVideos, listMaterials } from '../../domain/content.js';
import { postsHTML, bindPosts, videosHTML, materialsHTML } from '../family/content-cards.js';
import { DAYS, dayAr, fmt12, schedulesOf, durationOf, toMin, hm, groupColor, todayEn } from '../../domain/schedule.js';
import { timeFor, isCancelled } from '../../domain/schedule-overrides.js';
import * as wa from '../../domain/whatsapp.js';
import { reveal, stagger, bag } from '../components/motion.js';

const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
let fx = bag();

export async function mountExamsPage(el, opts = {}){
  fx.dispose(); fx = bag();
  const user = auth.getCurrentUser();
  const list = engine.listForStudent(user.id);
  const stats = engine.statsFor(user.id);
  const practice = engine.practiceHistory(user.id).slice(0, 6);
  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi" data-reveal><span class="ico">📝</span><div class="v num">${stats.attempts}</div><div class="l">امتحان متصحح</div></div>
      <div class="kpi" data-reveal><span class="ico">📊</span><div class="v num">${stats.avgPct}%</div><div class="l">متوسطي</div></div>
      <div class="kpi" data-reveal><span class="ico">🏅</span><div class="v num">${stats.best}%</div><div class="l">أفضل نتيجة</div></div>
      <div class="kpi ${stats.pending ? 'is-warn' : ''}" data-reveal><span class="ico">⏳</span><div class="v num">${stats.pending}</div><div class="l">مستني نتيجة</div></div>
    </div>
    <div class="card ex-practice" data-reveal>
      <span class="ico">🎯</span>
      <div style="flex:1;min-width:200px"><b>امتحان شامل على الشهر</b><div class="sd-muted">اجمع كل أسئلة امتحانات الشهر في امتحان واحد، أو درّب على اللي غلطت فيه بس. <b>بدون نقاط</b> — للتحسين فقط.</div></div>
      <button class="btn btn-primary" data-practice>ابدأ تدريب 🎯</button>
    </div>
    <div class="sd-sec" data-reveal><span>📝</span> امتحاناتي</div>
    ${list.length ? `<div class="sd-grid">${list.map(({ exam, attempts, bestPct, passed, canStart }) => {
      const resumed = engine.loadSession(exam.id, user.id);
      const t = engine.timingOf(exam);
      const mine = repo.query('examAttempts', a => a.studentId === user.id && a.refId === exam.id).sort((a, b) => b.at - a.at)[0];
      const essays = (exam.questions || []).filter(q => q.type === 'essay').length;
      return `<div class="card sd-post" data-reveal>
        <div class="sd-line"><b>${esc(exam.title)}</b><span class="chip ${passed ? 'ok' : attempts ? 'warn' : 'info'}">${passed ? 'ناجح ✅' : mine?.status === 'grading' ? 'مقالي قيد التصحيح' : mine && mine.status !== 'released' ? 'مستني الاعتماد' : attempts ? 'متحل' : 'جديد'}</span></div>
        <div class="sd-muted">${esc(repo.get('groups', exam.groupId)?.name || '')}</div>
        <div class="sd-chips"><span class="chip num">${t.mode === 'total' ? '⏱️ ' + t.totalMin + ' د' : '⏲️ لكل سؤال وقت'}</span><span class="chip num">${(exam.questions || []).length} سؤال</span>${essays ? `<span class="chip warn num">🖊️ ${essays}</span>` : ''}<span class="chip num">نجاح ${exam.passPct}%</span>${bestPct !== null ? `<span class="chip ok num">أفضل ${bestPct}%</span>` : ''}</div>
        ${resumed ? '<div class="sd-hw">⏸️ عندك جلسة محفوظة — هتكمّل من حيث وقفت.</div>' : ''}
        <div class="hub-row-actions">
          <button class="btn ${canStart ? 'btn-primary' : 'btn-ghost'}" data-start="${esc(exam.id)}" ${canStart ? '' : 'disabled'}>${resumed ? 'كمّل ←' : attempts ? 'إعادة المحاولة' : 'ابدأ ←'}</button>
          ${mine?.status === 'released' ? `<button class="btn btn-ghost btn-sm" data-review="${esc(mine.id)}">📋 شوفه محلول</button>` : ''}
        </div></div>`;
    }).join('')}</div>` : '<div class="card empty" data-reveal><span class="ico">📝</span>مفيش امتحانات منشورة لمجموعاتك دلوقتي.</div>'}
    ${practice.length ? `<div class="sd-sec" data-reveal><span>🎯</span> تدريباتي</div><div class="sd-list">${practice.map(a => `<div class="sd-row" data-reveal><span style="font-size:20px">${a.practiceMode === 'errors' ? '❌' : '📚'}</span><div class="sd-grow"><b>${esc(a.examTitle)}</b><div class="sd-muted num">${new Date(a.at).toLocaleDateString('ar-EG')}</div></div><span class="chip ${a.pct >= 75 ? 'ok' : 'warn'} num">${a.pct}%</span><button class="btn btn-ghost btn-sm" data-review="${esc(a.id)}">مراجعة</button></div>`).join('')}</div>` : ''}`;
  el.querySelectorAll('[data-start]').forEach(b => b.onclick = () => { location.href = pageUrl('exam-taker.html') + '?exam=' + encodeURIComponent(b.dataset.start); });
  el.querySelectorAll('[data-review]').forEach(b => b.onclick = () => reviewModal(b.dataset.review));
  el.querySelector('[data-practice]').onclick = () => practiceModal(user.id);
  fx.add(reveal(el));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
function practiceModal(sid){
  const months = [...new Set(repo.query('examAttempts', a => a.studentId === sid && a.status === 'released' && a.refType !== 'practice').map(a => new Date(a.at).toISOString().slice(0, 7)))].sort().reverse();
  const thisMonth = new Date().toISOString().slice(0, 7);
  const opts = months.length ? months : [thisMonth];
  openModal({ title: '🎯 امتحان شامل / تدريب على الأخطاء', wide: true, submitLabel: 'ابدأ التدريب ←',
    bodyHtml: modalNote('اختار الشهر ونوع التدريب. <b>شامل</b> = كل أسئلة امتحانات الشهر بالترتيب. <b>على الأخطاء</b> = الأسئلة اللي غلطت فيها بس. التدريب <b>بدون نقاط</b> ومش بيدخل في الترتيب.') +
      selectField('الشهر', 'month', opts.map(m => ({ value: m, label: m })), opts[0]) +
      `<div class="ex-modes"><button type="button" class="ex-mode on" data-mode="full"><span>📚</span><b>شامل كامل</b><small>كل أسئلة الشهر بالترتيب</small></button>
        <button type="button" class="ex-mode" data-mode="errors"><span>❌</span><b>على الأخطاء</b><small>اللي غلطت فيه بس</small></button></div>`,
    onOpen: R => { let mode = 'full'; R.dataset.mode = mode; R.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { mode = b.dataset.mode; R.dataset.mode = mode; R.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b)); }); },
    onSubmit: (d, close, R) => {
      try { const exam = engine.buildPractice(sid, { mode: R.dataset.mode || 'full', month: d.month }); close(true); toast.success('اتجهّز التدريب 🎯'); location.href = pageUrl('exam-taker.html') + '?exam=' + encodeURIComponent(exam.id); }
      catch(e){ toast.warning(e.message); }
    } });
}
function reviewModal(attemptId){
  const rv = engine.reviewOf(attemptId);
  if(!rv){ toast.warning('المراجعة متاحة بعد ما الدرجة تظهر'); return; }
  const { attempt, items } = rv;
  const maxT = Math.max(1, ...items.map(x => x.timeSec || 0));
  openModal({ title: '📋 ' + attempt.examTitle + ' — محلول', wide: true, submitLabel: false,
    bodyHtml: `<div class="ex-ring" style="--p:${attempt.pct};--c:${attempt.pct >= 75 ? '#22c55e' : attempt.pct >= 50 ? '#f59e0b' : '#ef4444'}"><div><b class="num">${attempt.pct}%</b><small>${attempt.score} من ${attempt.max}</small></div></div>
      ${items.map((pq, i) => { const q = pq.question;
        const correct = q ? (q.type === 'essay' ? (q.modelAnswer || '—') : q.type === 'tf' ? (q.answer ? 'صح' : 'غلط') : q.type === 'short' ? (q.answers || []).join(' / ') : q.type === 'multi' ? (q.answers || []).map(k => q.options?.[k]).join(' + ') : q.options?.[q.answer]) : '—';
        const given = pq.type === 'essay' ? String(pq.given || '—') : pq.type === 'tf' ? (String(pq.given) === 'true' ? 'صح' : String(pq.given) === 'false' ? 'غلط' : '—') : (pq.type === 'mcq' || pq.type === 'multi') ? (Array.isArray(pq.given) ? pq.given.map(k => q?.options?.[k]).join(' + ') : q?.options?.[pq.given] ?? '—') : String(pq.given ?? '—');
        return `<div class="ex-rev ${pq.type === 'essay' ? 'essay' : pq.correct ? 'ok' : 'bad'}">
          <b>${i + 1}. ${esc(pq.text)}</b>
          <div class="ex-revrow"><span>إجابتك: ${esc(given)}</span><span>الصح: ${esc(correct)}</span></div>
          <div class="ex-qbarrow"><span>الوقت</span><div class="progress"><i style="width:${(pq.timeSec || 0) * 100 / maxT}%"></i></div><b class="num">${pq.timeSec || 0}ث</b></div>
          <div class="sd-chips"><span class="chip num">${pq.points}/${pq.max}</span><span class="chip">${engine.QTYPES[pq.type] || pq.type}</span></div>
          ${pq.feedback ? `<div class="ct-fb">💬 ${esc(pq.feedback)}</div>` : ''}</div>`; }).join('')}` });
}
export async function mountMySchedule(el, opts = {}){
  fx.dispose(); fx = bag();
  const user = auth.getCurrentUser();
  const groups = groupsOfStudent(user.id);
  const td = todayEn(); const now = new Date();
  const week = []; for(let i = 0; i < 7; i++){ const d = new Date(now); d.setDate(d.getDate() - ((d.getDay() + 1) % 7) + i); week.push(iso(d)); }
  const rows = DAYS.map((d, di) => { const date = week[di];
    const items = groups.map(g => { const cancelled = isCancelled(date, g.id); const t = timeFor(g, date); if(!t && !cancelled) return null; return { g, time: t, cancelled, date }; }).filter(Boolean).sort((a, b) => toMin(a.time || '99:99') - toMin(b.time || '99:99'));
    return { day: d, date, items }; });
  const total = rows.reduce((s, r) => s + r.items.filter(i => !i.cancelled).length, 0);
  el.innerHTML = `<div class="pg-head"><div><h2>🗓️ جدولي الأسبوعي</h2><p class="pg-sub">كل مواعيد مجموعاتك خلال الأسبوع</p></div><span class="chip info num">${total} حصة</span></div>
    ${groups.length ? `<div class="ms-week">${rows.map((r, i) => `<div class="ms-day ${r.day.en === td ? 'is-today' : ''}" data-reveal style="--i:${i}">
      <div class="ms-dhead"><b>${r.day.ar}</b><span class="num">${r.date.slice(8)}/${r.date.slice(5, 7)}</span>${r.day.en === td ? '<em>النهاردة</em>' : ''}</div>
      ${r.items.length ? r.items.map(it => `<div class="ms-slot ${it.cancelled ? 'is-cancelled' : ''}" style="--gc:${groupColor(it.g.id)}">
        <div class="ms-time num">${it.time ? fmt12(it.time) : '—'}</div>
        <div class="ms-body"><b>${esc(it.g.name)}</b><div class="sd-muted">${esc(it.g.center || '')} · ${esc(repo.get('users', it.g.teacherId)?.name || '')}</div>
        <div class="ms-meta">${it.cancelled ? '<span class="chip bad">🚫 ملغية</span>' : `<span class="chip ok num">${fmt12(it.time)} – ${fmt12(hm(toMin(it.time) + durationOf(it.g)))}</span>`}${it.g.whatsappLink ? `<button class="btn btn-ghost btn-sm" data-wa="${esc(it.g.id)}">💬</button>` : ''}</div></div></div>`).join('') : '<div class="ms-free">🌙 مفيش حصص</div>'}
    </div>`).join('')}</div>` : '<div class="card empty">لسه مش متسجّل في مجموعات.</div>'}`;
  el.querySelectorAll('[data-wa]').forEach(b => b.onclick = () => wa.share(repo.get('groups', b.dataset.wa), ''));
  stagger(el, '.ms-day', 60); fx.add(reveal(el));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
export async function mountPostsPage(el, opts = {}){
  const user = auth.getCurrentUser();
  const groups = groupsOfStudent(user.id);
  const gids = new Set(groups.map(g => g.id));
  const tab = opts.tab || 'posts';
  const posts = listPosts().filter(p => gids.has(p.groupId));
  const videos = listVideos().filter(v => gids.has(v.groupId));
  const materials = listMaterials().filter(m => gids.has(m.groupId));
  el.innerHTML = `<div class="tabs" style="margin-bottom:14px">
      <button class="tab ${tab === 'posts' ? 'active' : ''}" data-t="posts">📋 سبورات (${posts.length})</button>
      <button class="tab ${tab === 'videos' ? 'active' : ''}" data-t="videos">🎬 فيديوهات (${videos.length})</button>
      <button class="tab ${tab === 'materials' ? 'active' : ''}" data-t="materials">📚 مواد (${materials.length})</button></div>
    <div id="lpBody">${tab === 'posts' ? postsHTML(posts) : tab === 'videos' ? videosHTML(videos) : materialsHTML(materials)}</div>`;
  el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => mountPostsPage(el, { ...opts, tab: b.dataset.t }));
  if(tab === 'posts'){
    bindPosts(el, posts);
    // embed the group's WhatsApp link on every board card
    el.querySelectorAll('.sd-post').forEach((card, i) => {
      const p = posts[i]; const g = p ? repo.get('groups', p.groupId) : null;
      if(!g?.whatsappLink) return;
      const row = document.createElement('div');
      row.className = 'hub-row-actions';
      row.innerHTML = `<button class="btn btn-success btn-sm" data-wa-post="${esc(g.id)}" data-pid="${esc(p.id)}">💬 افتح جروب المجموعة</button>`;
      card.appendChild(row);
    });
    el.querySelectorAll('[data-wa-post]').forEach(b => b.onclick = () => {
      const g = repo.get('groups', b.dataset.waPost); const p = repo.get('classPosts', b.dataset.pid);
      const msg = `📋 ${p.title}\n${p.summary || ''}${p.homeworkText ? '\n📚 الواجب: ' + p.homeworkText : ''}`;
      try { navigator.clipboard?.writeText(msg); } catch {}
      window.open(g.whatsappLink, '_blank', 'noopener');
      toast.success('الرسالة اتنسخت والجروب اتفتح 💬');
    });
  }
}
export async function mountTeachersPage(el, opts = {}){
  fx.dispose(); fx = bag();
  const user = auth.getCurrentUser();
  const groups = groupsOfStudent(user.id);
  const teachers = [...new Set(groups.map(g => g.teacherId))].map(id => repo.get('users', id)).filter(Boolean);
  el.innerHTML = teachers.length ? `<div class="sd-grid tp-grid">${teachers.map((t, i) => {
    const gs = groups.filter(g => g.teacherId === t.id);
    const assist = assistantContactFor(gs[0]?.id);
    return `<div class="card tp-card" data-reveal style="--i:${i}">
      <div class="tp-head">${avatarHTML(t, { size: 64 })}<div style="flex:1;min-width:0"><b>${esc(t.name)}</b><div class="sd-muted">${esc(t.subject || '—')}${t.stage ? ' · ' + esc(t.stage) : ''}</div></div></div>
      ${t.bio ? `<p class="tp-bio">${esc(t.bio)}</p>` : ''}
      <div class="sd-chips"><span class="chip info num">${gs.length} مجموعة معاك</span>${gs.map(g => `<span class="chip">🏢 ${esc(g.center || '')}</span>`).join('')}</div>
      ${gs.map(g => `<div class="sd-line"><span>${esc(g.name)}</span><span class="sd-muted num">${(g.schedules || []).length} موعد/أسبوع</span></div>`).join('')}
      <div class="tp-acts">${assist ? `<button class="btn btn-primary btn-sm" data-wa-a="${esc(assist.id)}">💬 تواصل مع الأسست</button>` : ''}${gs.find(g => g.whatsappLink) ? `<button class="btn btn-ghost btn-sm" data-group="${esc(gs.find(g => g.whatsappLink).id)}">👥 جروب المجموعة</button>` : ''}</div></div>`;
  }).join('')}</div>` : '<div class="card empty">لسه مش متسجّل في مجموعات.</div>';
  stagger(el, '.tp-card', 70); fx.add(reveal(el));
  el.querySelectorAll('[data-wa-a]').forEach(b => b.onclick = () => { const a = repo.get('users', b.dataset.waA); window.open(wa.waMe(a.phone, 'أهلاً ' + (a.name || '') + ' 👋 — أنا ' + user.name + ' (' + (user.code || '') + ')'), '_blank', 'noopener'); });
  el.querySelectorAll('[data-group]').forEach(b => b.onclick = () => wa.share(repo.get('groups', b.dataset.group), ''));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}