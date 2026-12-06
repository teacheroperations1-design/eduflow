// Exam taker — fullscreen, per-question OR total timer, all five question types (incl. essay),
// auto-advance on per-question timeout, violations, resume, and honest result states.
import { auth } from '../../core/auth.js';
import { pageUrl } from '../../core/paths.js';
import { register, unregister } from '../../core/scheduler.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import * as engine from '../../domain/exam-engine.js';

const JOB = 'ex-clock';
let S = null, exam = null, cleanup = null, lastViol = 0, fx = [];
const pad = n => String(n).padStart(2, '0');
const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); };

function setHeader(){
  const v = document.getElementById('exViol'), c = document.getElementById('exClock');
  if(v){ v.textContent = '⚠️ ' + (S?.violations || 0) + '/' + engine.MAX_VIOLATIONS; v.classList.toggle('hot', (S?.violations || 0) >= 2); }
  if(c && S){
    if(S.timingMode === 'total'){ const left = S.deadline - Date.now(); c.textContent = '⏱️ ' + mmss(left); c.classList.toggle('low', left < 60000); }
    else { const qid = S.order[S.current]; const q = (exam.questions || []).find(x => x.id === qid); const limit = engine.questionSec(exam, q); const left = limit - (S.times[qid] || 0); c.textContent = '⏲️ ' + mmss(left * 1000); c.classList.toggle('low', left <= 10); }
  }
}
function warn(t){ const el = document.createElement('div'); el.className = 'ex-warn'; el.textContent = t; document.body.appendChild(el); setTimeout(() => el.remove(), 2600); }
function release(){ unregister(JOB); fx.forEach(f => { try { f(); } catch {} }); fx = []; if(cleanup){ cleanup(); cleanup = null; } if(document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
function lockGuards(){
  const block = e => e.preventDefault();
  const keys = e => { const k = String(e.key).toLowerCase(); if((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'p', 's', 'u', 'a'].includes(k)) e.preventDefault(); if(['f12', 'f5'].includes(k) || (e.ctrlKey && e.shiftKey && ['i', 'j', 'c'].includes(k))) e.preventDefault(); };
  const vis = () => { if(document.hidden) hit('خرجت من تبويب الامتحان'); };
  const blur = () => hit('سيبت نافذة الامتحان');
  const fs = () => { if(!document.fullscreenElement && S && !S.submitted) hit('خرجت من ملء الشاشة'); };
  document.addEventListener('copy', block); document.addEventListener('paste', block); document.addEventListener('cut', block);
  document.addEventListener('contextmenu', block); document.addEventListener('keydown', keys);
  document.addEventListener('visibilitychange', vis); window.addEventListener('blur', blur); document.addEventListener('fullscreenchange', fs);
  cleanup = () => { document.removeEventListener('copy', block); document.removeEventListener('paste', block); document.removeEventListener('cut', block); document.removeEventListener('contextmenu', block); document.removeEventListener('keydown', keys); document.removeEventListener('visibilitychange', vis); window.removeEventListener('blur', blur); document.removeEventListener('fullscreenchange', fs); };
}
function hit(reason){
  if(!S || S.submitted || exam?.kind === 'practice') return;
  const now = Date.now(); if(now - lastViol < 900) return; lastViol = now;
  const res = engine.violation(S, reason);
  setHeader();
  if(res.autoSubmitted){ warn('🚨 وصلت لحد المخالفات — اتسلّم تلقائي'); finish(res.attempt); }
  else warn('⚠️ مخالفة ' + res.count + '/' + engine.MAX_VIOLATIONS + ' — ' + reason);
}
export async function mountExamTaker(el, { examId, user } = {}){
  release(); S = null; exam = engine.getExam(examId);
  const back = pageUrl('student.html') + '#exams';
  if(!exam){ el.innerHTML = `<div class="ex-shell"><div class="card empty"><span class="ico">🔍</span>الامتحان مش موجود.<br><a class="btn btn-primary" href="${back}" style="margin-top:12px">رجوع</a></div></div>`; return; }
  const title = document.getElementById('exTitle'); if(title) title.textContent = '🎓 ' + exam.title;
  setHeader();
  const prev = engine.loadSession(exam.id, user.id);
  const info = engine.listForStudent(user.id).find(x => x.exam.id === exam.id);
  if(info && !info.canStart && !prev && exam.kind !== 'practice'){
    el.innerHTML = `<div class="ex-shell"><div class="card"><div class="card-title">✅ سلّمت الامتحان ده قبل كده</div>${modalNote('الامتحان مرة واحدة بس. نتيجتك في «درجاتي».') }<a class="btn btn-primary" href="${back}">رجوع للبوابة</a></div></div>`;
    return;
  }
  const t = engine.timingOf(exam);
  const essays = (exam.questions || []).filter(q => q.type === 'essay').length;
  el.innerHTML = `<div class="ex-shell"><div class="ex-card">
    <div class="card-title">🎓 ${esc(exam.title)} ${exam.kind === 'practice' ? '<span class="chip info">🎯 تدريب — بدون نقاط</span>' : ''}</div>
    <div class="ex-meta"><span class="chip num">${t.mode === 'total' ? '⏱️ ' + t.totalMin + ' دقيقة للامتحان' : '⏲️ وقت لكل سؤال'}</span><span class="chip num">${(exam.questions || []).length} سؤال</span><span class="chip num">${exam.points} درجة</span>${essays ? `<span class="chip warn num">🖊️ ${essays} مقالي</span>` : ''}<span class="chip ${engine.releaseOf(exam) === 'instant' ? 'ok' : 'info'}">${engine.releaseOf(exam) === 'instant' ? 'الدرجة فورية' : 'الدرجة بعد الاعتماد'}</span></div>
    <div class="ex-rules">
      <div class="ex-rule"><span>🖥️</span><div>الامتحان في <b>ملء الشاشة</b> ولازم تفضل فيه لحد ما تسلّم.</div></div>
      ${exam.kind === 'practice' ? '<div class="ex-rule"><span>🎯</span><div>ده تدريب: مفيش مخالفات ومفيش نقاط — الهدف تراجع وتتحسّن.</div></div>' : `<div class="ex-rule"><span>⚠️</span><div>الخروج من الشاشة/التبويب = <b>مخالفة</b>. عند <b>${engine.MAX_VIOLATIONS}</b> بيتسلّم تلقائي والإدارة تتبلّغ.</div></div>`}
      <div class="ex-rule"><span>${t.mode === 'total' ? '⏱️' : '⏲️'}</span><div>${t.mode === 'total' ? 'مؤقت واحد للامتحان كله — تنقّل بين الأسئلة بحرية، ولما الوقت يخلص بيتسلّم لوحده.' : 'كل سؤال له وقت — لو خلص بيتقفل وينتقل للي بعده تلقائي. متقدرش ترجع لسؤال وقته خلص.'}</div></div>
      ${essays ? '<div class="ex-rule"><span>🖊️</span><div>الأسئلة المقالية بتتصحح من الأستاذ/الإدارة، وهتوصلك درجتها وملاحظتها بإشعار.</div></div>' : ''}
      <div class="ex-rule"><span>💾</span><div>لو الصفحة قفلت بالغلط، إجاباتك محفوظة وتكمّل من نفس المكان.</div></div>
    </div>
    ${prev ? '<div class="ex-note">⏸️ عندك جلسة محفوظة — هتكمّل من حيث وقفت.</div>' : ''}
    <button class="btn btn-primary" id="exStart" style="width:100%;padding:14px">${prev ? 'كمّل الامتحان ←' : 'ابدأ دلوقتي ←'}</button>
    <a class="btn btn-ghost" href="${back}" style="width:100%;margin-top:10px">رجوع</a>
  </div></div>`;
  el.querySelector('#exStart').onclick = async () => {
    try { const r = engine.startSession(exam, user.id); S = r.session; if(r.resumed) toast.info('كمّلنا من حيث وقفت 💾'); }
    catch(e){ toast.error(e.message); return; }
    try { await document.documentElement.requestFullscreen(); } catch { warn('المتصفح مش بيدعم ملء الشاشة — كمّل بحذر'); }
    if(exam.kind !== 'practice') lockGuards();
    lastViol = Date.now();
    renderQuestion(el, user);
    unregister(JOB);
    register(JOB, () => {
      if(!S || S.submitted) return unregister(JOB);
      const qid = S.order[S.current];
      const res = engine.tickQ(S, qid, 1);
      setHeader();
      const t2 = el.querySelector('#exQTime'); if(t2) t2.textContent = (S.times[qid] || 0) + 'ث';
      const bar = el.querySelector('#exQBar');
      if(bar && S.timingMode === 'perQuestion'){ const q = (exam.questions || []).find(x => x.id === qid); const lim = engine.questionSec(exam, q); bar.style.width = Math.max(0, 100 - (S.times[qid] || 0) * 100 / lim) + '%'; }
      if(res.autoSubmitted){ warn('⏱️ الوقت خلص — اتسلّم تلقائي'); finish(res.attempt); }
      else if(res.autoAdvance){ warn('⏲️ وقت السؤال خلص — انتقلنا للي بعده'); renderQuestion(el, user); }
    }, 1000);
  };
  addEventListener('pagehide', release, { once: true });
}
function renderQuestion(el, user){
  const qid = S.order[S.current];
  const q = (exam.questions || []).find(x => x.id === qid);
  if(!q) return;
  const order = S.optionOrder[qid] || (q.options || []).map((_, i) => i);
  const given = S.answers[qid];
  const locked = !!S.locked?.[qid];
  const per = S.timingMode === 'perQuestion';
  const limit = engine.questionSec(exam, q);
  let body;
  if(q.type === 'essay') body = `<textarea class="input ex-essay" id="exEssay" rows="7" placeholder="اكتب إجابتك المقالية بالتفصيل…" ${locked ? 'disabled' : ''}>${esc(given || '')}</textarea><div class="hub-muted">🖊️ مقالي — بيتصحح يدوي، خد وقتك في التنظيم.</div>`;
  else if(q.type === 'short') body = `<input class="input" id="exShort" value="${esc(given || '')}" placeholder="اكتب إجابتك…" autocomplete="off" ${locked ? 'disabled' : ''}>`;
  else if(q.type === 'tf') body = `<div class="ex-opts">${[['true', 'صح ✅'], ['false', 'غلط ❌']].map(([v, l]) => `<button class="ex-opt ${String(given) === v ? 'sel' : ''}" data-v="${v}" ${locked ? 'disabled' : ''}><i>${v === 'true' ? '✓' : '✕'}</i>${l}</button>`).join('')}</div>`;
  else body = `<div class="ex-opts">${order.map((oi, pos) => `<button class="ex-opt ${(q.type === 'multi' ? (Array.isArray(given) && given.map(Number).includes(oi)) : Number(given) === oi) ? 'sel' : ''}" data-v="${oi}" ${locked ? 'disabled' : ''}><i>${String.fromCharCode(65 + pos)}</i>${esc(q.options[oi])}</button>`).join('')}</div>${q.type === 'multi' ? '<div class="hub-muted">اختار كل الإجابات الصحيحة</div>' : ''}`;
  el.innerHTML = `<div class="ex-shell"><div class="ex-card">
    <div class="ex-dots">${S.order.map((id, i) => `<button class="ex-dot ${i === S.current ? 'cur' : S.answers[id] !== undefined && S.answers[id] !== '' ? 'done' : ''} ${S.flags[id] ? 'flag' : ''} ${S.locked?.[id] ? 'locked' : ''}" data-i="${i}" ${per && S.locked?.[id] && i !== S.current ? 'disabled' : ''}>${i + 1}</button>`).join('')}</div>
    ${per ? `<div class="ex-qtime"><div class="ex-qbar"><i id="exQBar" style="width:${Math.max(0, 100 - (S.times[qid] || 0) * 100 / limit)}%"></i></div><span class="num" id="exQTime">${S.times[qid] || 0}ث</span><span class="hub-muted">من ${limit}ث</span></div>` : ''}
    <div class="ex-meta"><span class="chip">سؤال <b class="num">${S.current + 1}</b> من <b class="num">${S.order.length}</b></span><span class="chip info">${engine.QTYPES[q.type]}</span><span class="chip num">${q.points || 1} درجة</span>${locked ? '<span class="chip bad">🔒 الوقت خلص</span>' : ''}</div>
    <div class="ex-qtext">${esc(q.text)}</div>
    ${body}
    <div class="ex-nav">
      <button class="btn btn-ghost" data-prev ${S.current === 0 || per ? 'disabled' : ''}>→ السابق</button>
      <button class="btn btn-ghost" data-flag>${S.flags[qid] ? '🚩 شيل العلامة' : '🏳️ علّم للمراجعة'}</button>
      ${S.current === S.order.length - 1 ? '<button class="btn btn-success" data-submit>✅ تسليم الامتحان</button>' : '<button class="btn btn-primary" data-next>التالي ←</button>'}
    </div>
  </div></div>`;
  const save = v => { engine.answer(S, qid, v); };
  el.querySelectorAll('.ex-opt').forEach(b => b.onclick = () => {
    const v = b.dataset.v;
    if(q.type === 'multi'){ const arr = Array.isArray(given) ? [...given.map(Number)] : []; const n = Number(v); const i = arr.indexOf(n); i >= 0 ? arr.splice(i, 1) : arr.push(n); save(arr); }
    else save(q.type === 'tf' ? v === 'true' : Number(v));
    renderQuestion(el, user);
  });
  el.querySelector('#exShort')?.addEventListener('input', e => save(e.target.value));
  el.querySelector('#exEssay')?.addEventListener('input', e => save(e.target.value));
  el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { engine.goto(S, Number(b.dataset.i)); renderQuestion(el, user); });
  el.querySelector('[data-prev]').onclick = () => { engine.goto(S, S.current - 1); renderQuestion(el, user); };
  el.querySelector('[data-next]')?.addEventListener('click', () => { engine.goto(S, S.current + 1); renderQuestion(el, user); });
  el.querySelector('[data-flag]').onclick = () => { engine.flag(S, qid); renderQuestion(el, user); };
  el.querySelector('[data-submit]')?.addEventListener('click', () => {
    const un = S.order.filter(id => S.answers[id] === undefined || S.answers[id] === '' || (Array.isArray(S.answers[id]) && !S.answers[id].length)).length;
    openModal({ title: '✅ تسليم الامتحان', bodyHtml: modalNote(un ? 'لسه <b class="num">' + un + '</b> سؤال من غير إجابة. متأكد؟' : 'كل الأسئلة متجابة 👌 تسلّم دلوقتي؟'), submitLabel: 'سلّم ✅', onSubmit: (d, close) => { close(true); finish(engine.submit(S, exam, {})); } });
  });
  setHeader();
}
function finish(attempt){
  release();
  const el = document.getElementById('examRoot');
  const passPct = exam.passPct ?? 75;
  const practice = attempt.refType === 'practice';
  const released = attempt.status === 'released';
  const grading = attempt.status === 'grading';
  const pass = (attempt.pct || 0) >= passPct;
  if(released && pass) confetti(practice ? 90 : 170);
  const maxT = Math.max(1, ...(attempt.perQuestion || []).map(q => q.timeSec || 0));
  const head = practice ? (pass ? '🎯 تدريب ممتاز!' : '🎯 خلصت التدريب') : released ? (pass ? '🎉 مبروك، نجحت!' : '📊 نتيجتك جاهزة') : grading ? '📥 اتسلّم — المقالي قيد التصحيح' : '📥 اتسلّم بنجاح';
  const note = practice ? 'تدريب بدون نقاط — الهدف تراجع أخطاءك.' : released ? '' : grading ? 'درجتك في الأسئلة الموضوعية ظاهرة تحت. المقالي هتوصلك بإشعار أول ما تتصحح، والدرجة النهائية هتتجمع لوحدها.' : 'الدرجة هتظهر لك بعد ما الإدارة تعتمد النتيجة. هيوصلك إشعار.';
  el.innerHTML = `<div class="ex-shell"><div class="ex-card">
    <div class="card-title">${head}</div>
    <div class="ex-ring" style="--p:${attempt.pct};--c:${pass ? '#22c55e' : attempt.pct >= 50 ? '#f59e0b' : '#ef4444'}"><div><b class="num">${attempt.pct}%</b><small>${attempt.score} من ${attempt.max}${grading ? ' (موضوعي)' : ''}</small></div></div>
    <div class="ex-meta" style="justify-content:center">
      <span class="chip ${pass ? 'ok' : 'bad'}">${pass ? 'ناجح ✅' : 'مجتازتش'}</span>
      <span class="chip num">⏱️ ${mmss((attempt.timeSpentSec || 0) * 1000)}</span>
      ${attempt.violations ? `<span class="chip bad num">⚠️ ${attempt.violations}</span>` : ''}
      ${attempt.autoSubmitted ? '<span class="chip bad">تسليم تلقائي</span>' : ''}
      ${attempt.essayCount ? `<span class="chip warn num">🖊️ ${attempt.essayGraded}/${attempt.essayCount} مقالي</span>` : ''}
      ${released && pass && !practice ? `<span class="chip ok num">+${exam.reward?.pass ?? 5} نقطة</span>` : ''}
    </div>
    ${note ? `<div class="ex-note">${esc(note)}</div>` : ''}
    ${attempt.autoReason ? `<div class="ex-note warn">${esc(attempt.autoReason)}</div>` : ''}
    <div class="ex-sec">⏱️ الوقت لكل سؤال</div>
    ${(attempt.perQuestion || []).map((q, i) => `<div class="ex-qbarrow"><span>${i + 1}. ${esc(q.text).slice(0, 60)}</span><div class="progress"><i style="width:${(q.timeSec || 0) * 100 / maxT}%;background:${q.type === 'essay' ? '#3b82f6' : q.correct ? '#22c55e' : '#ef4444'}"></i></div><b class="num">${q.timeSec || 0}ث</b></div>`).join('')}
    ${released || practice ? `<div class="ex-sec">📋 المراجعة</div><div class="ex-review">${(attempt.perQuestion || []).map((q, i) => `<div class="ex-rev ${q.type === 'essay' ? 'essay' : q.correct ? 'ok' : 'bad'}">
      <b>${i + 1}. ${esc(q.text)}</b>
      <div class="hub-muted">إجابتك: <span class="num">${esc(Array.isArray(q.given) ? q.given.join('، ') : String(q.given ?? '—')).slice(0, 200)}</span> · ${q.type === 'essay' ? '🖊️ مقالي' : q.correct ? '✅ صح' : '❌ غلط'} · <span class="num">${q.points}/${q.max}</span>${q.feedback ? ' · 💬 ' + esc(q.feedback) : ''}</div></div>`).join('')}</div>` : ''}
    <div class="ex-nav"><a class="btn btn-primary" href="${pageUrl('student.html')}#grades">📊 كل درجاتي</a><a class="btn btn-ghost" href="${pageUrl('student.html')}">🏠 الرئيسية</a></div>
  </div></div>`;
  toast[released ? (pass ? 'success' : 'info') : 'info'](released ? 'نتيجتك ' + attempt.pct + '%' : 'تم التسليم ✅');
}