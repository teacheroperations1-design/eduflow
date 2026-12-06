// Content hub — exam builder (timing mode, essay, release policy), SUBMISSIONS desk
// (essay grading + regrade, individual/bulk release, targeted notify), rankings, offline grades.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML } from '../components/people.js';
import { groupsInScope } from '../../domain/assignments.js';
import * as content from '../../domain/content.js';
import * as engine from '../../domain/exam-engine.js';
import { filterBarHTML, bindFilterBar, filterGroups, emptyFilters } from '../components/filters.js';

const state = { tab: 'exams', f: emptyFilters(), examId: '', subStatus: '', rankScope: 'group', rankGroup: '', rankGrade: '' };
const fmtT = s => Math.floor((s || 0) / 60) + ':' + String((s || 0) % 60).padStart(2, '0');
const STATUS = { submitted: ['warn', 'مستني اعتماد'], grading: ['info', 'مقالي قيد التصحيح'], graded: ['info', 'متصحح — مستني إفراج'], released: ['ok', 'ظهر للطالب'] };

export async function mountContentHub(el, opts = {}){
  if(opts.tab) state.tab = opts.tab;
  const user = auth.getCurrentUser();
  const groups = filterGroups(groupsInScope(user), state.f);
  const essayQ = engine.essayQueue(user);
  const subs = engine.submissionsFor({ user });
  const waiting = subs.filter(a => a.status !== 'released').length;
  const tabs = [['exams', '📝 الامتحانات'], ['submissions', '📥 التسليمات'], ['rankings', '🏆 الترتيب'], ['grades', '✍️ رصد أوفلاين'], ['results', '📊 النتائج']];
  el.innerHTML = `
    <div class="pg-head"><div><h2>📝 الإنشاء والتقدير</h2><p class="pg-sub">توقيت لكل سؤال أو للامتحان · مقالي بتصحيح يدوي · إفراج فوري أو بعد اعتمادك</p></div>
      ${state.tab === 'exams' ? '<button class="btn btn-primary btn-sm" data-new-exam>➕ امتحان جديد</button>' : ''}</div>
    ${filterBarHTML(state.f, { placeholder: '🔎 مجموعة…' })}
    <div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}${t === 'submissions' && waiting ? ' <span class="badge num">' + waiting + '</span>' : ''}</button>`).join('')}</div>
      ${essayQ.length ? `<span class="chip warn num">🖊️ ${essayQ.length} مقالي مستني</span>` : ''}</div>
    <div id="ctBody"></div>`;
  bindFilterBar(el, state.f, () => mountContentHub(el, opts));
  const rerender = () => mountContentHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  el.querySelector('[data-new-exam]')?.addEventListener('click', () => examModal(null, groups, rerender));
  const body = el.querySelector('#ctBody');
  const gids = new Set(groups.map(g => g.id));
  if(state.tab === 'exams') renderExams(body, groups, gids, rerender);
  else if(state.tab === 'submissions') renderSubmissions(body, groups, gids, rerender);
  else if(state.tab === 'rankings') renderRankings(body, groups, rerender);
  else if(state.tab === 'grades') renderOffline(body, groups, gids, rerender);
  else renderResults(body, gids);
}

/* ---------------- exams list ---------------- */
function renderExams(body, groups, gids, rerender){
  const exams = content.listExams({}).filter(e => e.kind !== 'practice' && (!gids.size || gids.has(e.groupId)));
  body.innerHTML = exams.length ? `<div class="hub-grid">${exams.map(e => {
    const g = repo.get('groups', e.groupId);
    const rows = repo.query('examAttempts', a => a.refId === e.id && a.refType !== 'practice');
    const released = rows.filter(a => a.status === 'released');
    const avg = released.length ? Math.round(released.reduce((s, a) => s + a.pct, 0) / released.length) : 0;
    const t = engine.timingOf(e);
    const essays = (e.questions || []).filter(q => q.type === 'essay').length;
    return `<div class="card ct-exam">
      <div class="hub-ghead"><b>${esc(e.title)}</b><span class="chip ${e.published ? 'ok' : 'warn'}">${e.published ? 'منشور' : 'مسودة'}</span></div>
      <div class="hub-chips"><span class="chip">${e.kind === 'online' ? '🖥️ أونلاين' : '📄 أوفلاين'}</span><span class="chip info">${esc(g?.name || '—')}</span>
        ${e.kind === 'online' ? `<span class="chip num">${t.mode === 'total' ? '⏱️ ' + t.totalMin + ' د للامتحان' : '⏲️ ' + t.perQuestionSec + 'ث لكل سؤال'}</span><span class="chip num">${(e.questions || []).length} سؤال</span>${essays ? `<span class="chip warn num">🖊️ ${essays} مقالي</span>` : ''}<span class="chip ${engine.releaseOf(e) === 'instant' ? 'ok' : 'info'}">${engine.releaseOf(e) === 'instant' ? 'الدرجة فورية' : 'بعد اعتمادك'}</span>` : ''}
        <span class="chip num">${e.points} درجة</span></div>
      <div class="hub-line"><span>تسليمات <b class="num">${rows.length}</b></span><span>ظهرت <b class="num">${released.length}</b></span><span>متوسط <b class="num">${avg}%</b></span></div>
      <div class="hub-row-actions">
        <button class="btn btn-ghost btn-sm" data-edit-exam="${esc(e.id)}">✏️ تعديل</button>
        <button class="btn ${e.published ? 'btn-ghost' : 'btn-success'} btn-sm" data-pub="${esc(e.id)}">${e.published ? 'إخفاء' : 'نشر 🚀'}</button>
        ${e.kind === 'online' ? `<button class="btn btn-info btn-sm" data-subs="${esc(e.id)}">📥 التسليمات</button>` : `<button class="btn btn-info btn-sm" data-off="${esc(e.id)}">✍️ رصد</button>`}
        <button class="btn btn-danger btn-sm" data-del-exam="${esc(e.id)}">🗑️</button>
      </div></div>`;
  }).join('')}</div>` : '<div class="card empty"><span class="ico">📝</span>مفيش امتحانات — اعمل أول امتحان.</div>';
  body.querySelectorAll('[data-edit-exam]').forEach(b => b.onclick = () => examModal(repo.get('exams', b.dataset.editExam), groups, rerender));
  body.querySelectorAll('[data-pub]').forEach(b => b.onclick = () => { const e = repo.get('exams', b.dataset.pub); try { content.setExamPublished(e.id, !e.published); toast[e.published ? 'info' : 'success'](e.published ? 'اتشال من الطلاب' : 'اتنشر 🚀'); if(!e.published) confetti(70); rerender(); } catch(err){ toast.error(err.message); } });
  body.querySelectorAll('[data-subs]').forEach(b => b.onclick = () => { state.examId = b.dataset.subs; state.tab = 'submissions'; rerender(); });
  body.querySelectorAll('[data-off]').forEach(b => b.onclick = () => { state.examId = b.dataset.off; state.tab = 'grades'; rerender(); });
  body.querySelectorAll('[data-del-exam]').forEach(b => b.onclick = () => openModal({ title: 'حذف امتحان', bodyHtml: modalNote('لو عليه محاولات الحذف هيترفض — استخدم الإخفاء.'), submitLabel: 'حذف', onSubmit: (d, close) => { content.removeExam(b.dataset.delExam); close(true); toast.info('اتمسح'); rerender(); } }));
}

/* ---------------- builder ---------------- */
function examModal(exam, groups, onDone){
  if(!groups.length){ toast.warning('اعمل مجموعة الأول'); return; }
  const gid = exam?.groupId || groups[0].id;
  const t = engine.timingOf(exam);
  openModal({
    title: exam ? '✏️ تعديل امتحان' : '📝 امتحان جديد', wide: true, submitLabel: exam ? 'حفظ' : 'إنشاء',
    bodyHtml: textField('عنوان الامتحان', 'title', 'text', exam?.title || '', true) +
      `<div class="rg-two">${selectField('المجموعة', 'groupId', groups.map(g => ({ value: g.id, label: g.name })), gid)}${selectField('النوع', 'kind', [{ value: 'online', label: 'أونلاين (ضد الغش)' }, { value: 'offline', label: 'أوفلاين (رصد يدوي)' }], exam?.kind || 'online')}</div>
      <div class="ct-online">
        <div class="sm-block"><div class="sm-btitle">⏱️ نظام التوقيت</div>
          ${selectField('التوقيت', 'timingMode', [{ value: 'total', label: 'وقت عام للامتحان كله' }, { value: 'perQuestion', label: 'وقت لكل سؤال لوحده' }], t.mode)}
          <div class="rg-two"><div id="tmTotal">${textField('مدة الامتحان (دقيقة)', 'totalMin', 'number', t.totalMin)}</div><div id="tmPer">${textField('الوقت الافتراضي للسؤال (ثانية)', 'perQuestionSec', 'number', t.perQuestionSec)}</div></div>
          <div class="hub-muted" id="tmHint"></div></div>
        <div class="sm-block"><div class="sm-btitle">📤 ظهور الدرجة</div>
          ${selectField('الدرجة تظهر', 'release', [{ value: 'instant', label: 'فوراً بعد تسليم الطالب' }, { value: 'approval', label: 'بعد ما أعتمدها أنا' }], engine.releaseOf(exam))}
          <div class="hub-muted">لو فيها مقالي: الطالب يشوف درجته في الموضوعي فوراً (لو فوري) والمقالي «قيد التصحيح»، وأول ما تصحح يتبلّغ بالدرجة الكاملة.</div></div>
        <div class="rg-two">${textField('درجة النجاح (%)', 'passPct', 'number', exam?.passPct ?? 75)}${textField('نقاط مكافأة النجاح', 'reward', 'number', exam?.reward?.pass ?? 5)}</div>
        <div class="efx-field efx-check"><label for="f_allowRetry">السماح بإعادة المحاولة</label><input id="f_allowRetry" type="checkbox" ${exam?.allowRetry ? 'checked' : ''}></div>
        ${modalNote('ملء شاشة إجباري · خلط أسئلة واختيارات لكل طالب · <b>3 مخالفات = تسليم تلقائي</b> وإشعار لك.')}
        <div class="hub-sub">🧩 الأسئلة</div><div id="ctQs"></div>
        <button class="btn btn-ghost btn-sm" type="button" data-add-q>➕ سؤال</button>
      </div>
      <div class="ct-offline">${textField('الدرجة الكلية', 'points', 'number', exam?.points ?? 100)}</div>
      <div class="efx-field efx-check"><label for="f_published">منشور للطلاب</label><input id="f_published" type="checkbox" ${exam?.published ? 'checked' : ''}></div>`,
    onOpen: R => {
      const box = R.querySelector('#ctQs');
      const kindSel = R.querySelector('#f_kind'), tmSel = R.querySelector('#f_timingMode');
      const syncKind = () => { const on = kindSel.value === 'online'; R.querySelector('.ct-online').style.display = on ? '' : 'none'; R.querySelector('.ct-offline').style.display = on ? 'none' : ''; };
      const syncTiming = () => {
        const per = tmSel.value === 'perQuestion';
        R.querySelector('#tmTotal').style.display = per ? 'none' : '';
        R.querySelector('#tmPer').style.display = per ? '' : 'none';
        R.querySelector('#tmHint').textContent = per ? 'كل سؤال له مؤقت مستقل — لو الوقت خلص بيتقفل السؤال ويتنقل للي بعده تلقائي. تقدر تحدد وقت خاص لأي سؤال.' : 'مؤقت واحد للامتحان كله — الطالب يتنقل بين الأسئلة بحرية لحد ما الوقت يخلص.';
        box.querySelectorAll('.ct-q').forEach(row => { const f = row.querySelector('[data-qsecwrap]'); if(f) f.style.display = per ? '' : 'none'; });
      };
      kindSel.onchange = syncKind; tmSel.onchange = syncTiming;
      const add = q => { box.insertAdjacentHTML('beforeend', questionRow(q || { type: 'mcq', points: 1 }, box.children.length)); const row = box.lastElementChild; paintBody(row, row.querySelector('[data-qtype]').value, q || {}); };
      (exam?.questions?.length ? exam.questions : [{ type: 'mcq', points: 1 }]).forEach(add);
      R.querySelector('[data-add-q]').onclick = () => { add(null); syncTiming(); };
      box.addEventListener('change', e => { const sel = e.target.closest('[data-qtype]'); if(sel) paintBody(sel.closest('.ct-q'), sel.value, {}); });
      box.addEventListener('click', e => { const rm = e.target.closest('[data-rm-q]'); if(rm){ rm.closest('.ct-q').remove(); [...box.children].forEach((r, i) => r.querySelector('.ct-qn').textContent = i + 1); } });
      syncKind(); syncTiming();
    },
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const online = d.kind === 'online';
      const questions = online ? readQuestions(R) : [];
      const payload = {
        id: exam?.id, title: d.title, groupId: d.groupId, kind: d.kind,
        timing: { mode: d.timingMode, totalMin: Number(d.totalMin) || 30, perQuestionSec: Number(d.perQuestionSec) || 45 },
        duration: Number(d.totalMin) || 30,
        release: d.release, passPct: Number(d.passPct) || 75,
        reward: { pass: Number(d.reward) || 0 }, allowRetry: R.querySelector('#f_allowRetry').checked,
        points: online ? questions.reduce((s, q) => s + q.points, 0) : Number(d.points) || 100,
        questions, published: R.querySelector('#f_published').checked
      };
      const saved = content.saveExam(payload);
      close(true); toast.success('اتحفظ «' + saved.title + '» ✅'); onDone?.();
    }
  });
}
function questionRow(q, i){
  const t = engine.timingOf({});
  return `<div class="ct-q">
    <div class="ct-qhead"><b>سؤال <span class="ct-qn num">${i + 1}</span></b>
      <select class="input" data-qtype>${Object.entries(engine.QTYPES).map(([v, l]) => `<option value="${v}" ${q.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input class="input num" data-qpoints type="number" min="1" value="${Number(q.points) || 1}" title="الدرجة">
      <span class="ct-qsecwrap" data-qsecwrap><input class="input num" data-qsec type="number" min="5" value="${Number(q.sec) || t.perQuestionSec}" title="ثانية لهذا السؤال"></span>
      <button class="btn btn-danger btn-sm" type="button" data-rm-q>✕</button></div>
    <textarea class="input" data-qtext rows="2" placeholder="نص السؤال…">${esc(q.text || '')}</textarea>
    <div data-qbody></div></div>`;
}
function paintBody(row, type, q){
  const body = row.querySelector('[data-qbody]');
  const opts = q.options || ['', '', '', ''];
  if(type === 'mcq' || type === 'multi'){
    const multi = type === 'multi';
    const answers = multi ? (q.answers || []) : [q.answer];
    const name = 'c_' + Math.random().toString(36).slice(2, 7);
    body.innerHTML = `<div class="ct-opts">${[0, 1, 2, 3].map(i => `<label class="ct-opt"><input type="${multi ? 'checkbox' : 'radio'}" ${multi ? '' : 'name="' + name + '"'} data-correct value="${i}" ${answers.map(Number).includes(i) ? 'checked' : ''}><input class="input" data-opt="${i}" value="${esc(opts[i] || '')}" placeholder="الاختيار ${i + 1}"></label>`).join('')}</div><div class="hub-muted">${multi ? 'علّم كل الإجابات الصحيحة' : 'علّم الإجابة الصحيحة'}</div>`;
  } else if(type === 'tf'){
    const name = 'tf_' + Math.random().toString(36).slice(2, 7);
    body.innerHTML = `<div class="ct-opts"><label class="ct-opt"><input type="radio" name="${name}" data-tf value="true" ${String(q.answer) === 'true' ? 'checked' : ''}> صح</label><label class="ct-opt"><input type="radio" name="${name}" data-tf value="false" ${String(q.answer) === 'false' ? 'checked' : ''}> غلط</label></div>`;
  } else if(type === 'short'){
    body.innerHTML = `<div class="efx-field ct-acc"><label>الإجابات المقبولة (افصل بفاصلة)</label><input class="input" data-acc value="${esc((q.answers || [q.answer]).filter(Boolean).join('، '))}"></div>`;
  } else {
    body.innerHTML = `<div class="efx-field"><label>إجابة نموذجية / معايير التصحيح (بتظهر لك وأنت بتصحح)</label><textarea class="input" data-model rows="3">${esc(q.modelAnswer || '')}</textarea></div><div class="hub-muted">🖊️ المقالي بيتصحح يدوي من شاشة التسليمات — الطالب يشوف درجته وملاحظتك بعد التصحيح.</div>`;
  }
  row.dataset.qtype = type;
}
function readQuestions(R){
  const rows = [...R.querySelectorAll('.ct-q')];
  if(!rows.length) throw new Error('ضيف سؤال واحد على الأقل');
  return rows.map((row, i) => {
    const type = row.querySelector('[data-qtype]').value;
    const text = row.querySelector('[data-qtext]').value.trim();
    const points = Number(row.querySelector('[data-qpoints]').value) || 1;
    const sec = Number(row.querySelector('[data-qsec]')?.value) || 0;
    if(!text) throw new Error('سؤال ' + (i + 1) + ': اكتب نص السؤال');
    const base = { id: 'q' + (i + 1) + '_' + Math.random().toString(36).slice(2, 6), type, text, points, ...(sec ? { sec } : {}) };
    if(type === 'mcq' || type === 'multi'){
      const options = [...row.querySelectorAll('[data-opt]')].map(x => x.value.trim());
      if(options.some(o => !o)) throw new Error('سؤال ' + (i + 1) + ': كمّل الأربع اختيارات');
      const correct = [...row.querySelectorAll('[data-correct]:checked')].map(x => Number(x.value));
      if(!correct.length) throw new Error('سؤال ' + (i + 1) + ': علّم الإجابة الصحيحة');
      return { ...base, options, ...(type === 'multi' ? { answers: correct } : { answer: correct[0] }) };
    }
    if(type === 'tf'){ const sel = row.querySelector('[data-tf]:checked'); if(!sel) throw new Error('سؤال ' + (i + 1) + ': اختار صح أو غلط'); return { ...base, answer: sel.value === 'true' }; }
    if(type === 'short'){ const acc = (row.querySelector('[data-acc]')?.value || '').split(/[،,]/).map(s => s.trim()).filter(Boolean); if(!acc.length) throw new Error('سؤال ' + (i + 1) + ': اكتب إجابة مقبولة'); return { ...base, answers: acc }; }
    return { ...base, modelAnswer: row.querySelector('[data-model]')?.value.trim() || '' };
  });
}

/* ---------------- submissions desk ---------------- */
function renderSubmissions(body, groups, gids, rerender){
  const user = auth.getCurrentUser();
  const exams = content.listExams({}).filter(e => e.kind === 'online' && (!gids.size || gids.has(e.groupId)));
  if(!state.examId || !exams.some(e => e.id === state.examId)) state.examId = exams[0]?.id || '';
  const rows = engine.submissionsFor({ examId: state.examId || null, status: state.subStatus || null, user });
  const releasable = rows.filter(a => a.status !== 'released' && (a.essayCount || 0) <= (a.essayGraded || 0));
  body.innerHTML = exams.length ? `
    <div class="bd-bar">
      <select class="input" id="sbExam">${exams.map(e => `<option value="${esc(e.id)}" ${e.id === state.examId ? 'selected' : ''}>${esc(e.title)}</option>`).join('')}</select>
      <select class="input hub-f" id="sbStatus"><option value="">كل الحالات</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${state.subStatus === k ? 'selected' : ''}>${v[1]}</option>`).join('')}</select>
      <button class="btn btn-success btn-sm" data-release-all ${releasable.length ? '' : 'disabled'}>📤 أفرج عن الكل (${releasable.length})</button>
      <button class="btn btn-info btn-sm" data-notify-all>📣 إشعار للكل</button>
    </div>
    ${rows.length ? `<div class="ct-subs">${rows.map(a => {
      const s = repo.get('users', a.studentId); const [cls, label] = STATUS[a.status] || ['info', a.status];
      const essays = (a.perQuestion || []).filter(x => x.type === 'essay');
      return `<div class="card ct-sub">
        <div class="ct-subhead">${avatarHTML(s, { size: 38 })}
          <div style="flex:1;min-width:0"><b>${esc(s?.name || 'طالب')}</b><div class="hub-muted num">${new Date(a.at).toLocaleString('ar-EG')} · ${fmtT(a.timeSpentSec)}${a.autoSubmitted ? ' · تسليم تلقائي' : ''}</div></div>
          <span class="chip ${cls}">${label}</span>
          <span class="chip ${a.pct >= 75 ? 'ok' : 'warn'} num">${a.pct}%</span></div>
        <div class="hub-chips"><span class="chip num">موضوعي ${a.autoScore}/${a.max}</span>${a.essayCount ? `<span class="chip ${a.essayGraded >= a.essayCount ? 'ok' : 'warn'} num">مقالي ${a.essayGraded}/${a.essayCount}</span>` : ''}${a.violations ? `<span class="chip bad num">⚠️ ${a.violations}</span>` : ''}</div>
        ${essays.length ? `<div class="ct-essays">${essays.map(q => `<div class="ct-essay ${q.needsGrading ? 'pending' : 'done'}">
          <b>${esc(q.text)}</b>
          <p class="ct-answer">${esc(String(q.given || '— مفيش إجابة —'))}</p>
          ${q.feedback ? `<div class="ct-fb">💬 ${esc(q.feedback)}</div>` : ''}
          <div class="hub-row-actions"><span class="chip num">${q.needsGrading ? 'مستني' : q.essayScore + '/' + q.max}</span>
            <button class="btn ${q.needsGrading ? 'btn-primary' : 'btn-ghost'} btn-sm" data-grade="${esc(a.id)}|${esc(q.qid)}">${q.needsGrading ? '🖊️ صحّح' : '✏️ تعديل التصحيح'}</button></div></div>`).join('')}</div>` : ''}
        <div class="hub-row-actions">
          <button class="btn btn-ghost btn-sm" data-review="${esc(a.id)}">📋 كل الإجابات</button>
          ${a.status !== 'released' ? `<button class="btn btn-success btn-sm" data-release="${esc(a.id)}" ${(a.essayCount || 0) > (a.essayGraded || 0) ? 'disabled' : ''}>📤 أفرج عن الدرجة</button>` : '<span class="chip ok">ظهرت للطالب ✅</span>'}
          <button class="btn btn-ghost btn-sm" data-notify="${esc(a.id)}">📣 إشعار</button>
        </div></div>`;
    }).join('')}</div>` : '<div class="card empty"><span class="ico">📥</span>مفيش تسليمات بالفلاتر دي.</div>'}`
    : '<div class="card empty"><span class="ico">📝</span>اعمل امتحان أونلاين الأول.</div>';

  const on = (s, e, f) => { const n = body.querySelector(s); if(n) n.addEventListener(e, f); };
  on('#sbExam', 'change', e => { state.examId = e.target.value; rerender(); });
  on('#sbStatus', 'change', e => { state.subStatus = e.target.value; rerender(); });
  on('[data-release-all]', 'click', () => openModal({ title: '📤 الإفراج عن الكل', bodyHtml: modalNote('هيتم إظهار الدرجة لـ <b class="num">' + releasable.length + '</b> طالب وإشعار لكل واحد. اللي لسه فيه مقالي متصححش هيتخطّى.') + textareaField('رسالة إضافية (اختياري)', 'msg', '', 2), submitLabel: 'أفرج 📤',
    onSubmit: (d, close) => { const r = engine.releaseAttempts(releasable.map(a => a.id), { message: d.msg }); close(true); toast.success('ظهرت لـ ' + r.ok + ' طالب' + (r.skipped ? ' · اتخطّى ' + r.skipped : '')); confetti(110); rerender(); } }));
  on('[data-notify-all]', 'click', () => notifyModal(rows.map(a => a.studentId), 'للطلاب المعروضين'));
  body.querySelectorAll('[data-grade]').forEach(b => b.onclick = () => { const [aid, qid] = b.dataset.grade.split('|'); gradeModal(aid, qid, rerender); });
  body.querySelectorAll('[data-release]').forEach(b => b.onclick = () => openModal({ title: '📤 إفراج عن الدرجة', bodyHtml: textareaField('رسالة للطالب (اختياري)', 'msg', '', 2), submitLabel: 'أفرج 📤', onSubmit: (d, close) => { engine.releaseAttempt(b.dataset.release, { message: d.msg }); close(true); toast.success('الدرجة ظهرت للطالب ✅'); confetti(70); rerender(); } }));
  body.querySelectorAll('[data-notify]').forEach(b => b.onclick = () => { const a = repo.get('examAttempts', b.dataset.notify); notifyModal([a.studentId], repo.get('users', a.studentId)?.name || 'الطالب'); });
  body.querySelectorAll('[data-review]').forEach(b => b.onclick = () => reviewModal(b.dataset.review));
}
function gradeModal(attemptId, qid, onDone){
  const a = repo.get('examAttempts', attemptId);
  const pq = (a.perQuestion || []).find(x => x.qid === qid);
  const e = engine.getExam(a.refId);
  const q = (e?.questions || []).find(x => x.id === qid);
  openModal({ title: '🖊️ تصحيح مقالي — ' + (repo.get('users', a.studentId)?.name || ''), wide: true, submitLabel: 'حفظ التصحيح ✅',
    bodyHtml: `<div class="ct-gradeq"><b>السؤال</b><p>${esc(pq.text)}</p></div>
      ${q?.modelAnswer ? `<div class="ct-model"><b>الإجابة النموذجية</b><p>${esc(q.modelAnswer)}</p></div>` : ''}
      <div class="ct-gradeans"><b>إجابة الطالب</b><p>${esc(String(pq.given || '— مفيش إجابة —'))}</p></div>
      <div class="rg-two">${textField('الدرجة (من ' + pq.max + ')', 'score', 'number', pq.essayScore ?? 0, true)}${textField('الوقت اللي أخده (ث)', 'time', 'number', pq.timeSec || 0)}</div>
      ${textareaField('ملاحظة تصحيح للطالب', 'feedback', 'إجابتك ناقصة النقطة كذا…', 3).replace('></textarea>', '>' + esc(pq.feedback || '') + '</textarea>')}
      <div class="ct-quick">${[0, 0.25, 0.5, 0.75, 1].map(f => `<button type="button" class="btn btn-ghost btn-sm" data-frac="${f}">${Math.round(f * 100)}%</button>`).join('')}</div>`,
    onOpen: R => { R.querySelectorAll('[data-frac]').forEach(b => b.onclick = () => { R.querySelector('#f_score').value = Math.round(Number(b.dataset.frac) * pq.max * 100) / 100; }); },
    onSubmit: (d, close, R) => { if(!validateRequired(R)) return; const saved = engine.gradeEssay(attemptId, qid, Number(d.score), d.feedback); close(true); toast.success(saved.status === 'released' ? 'اتصحح والدرجة ظهرت للطالب 🎉' : 'اتصحح ✅'); if(saved.status === 'released') confetti(80); onDone?.(); } });
}
function notifyModal(studentIds, label){
  const ids = [...new Set(studentIds)].filter(Boolean);
  openModal({ title: '📣 إشعار — ' + label, bodyHtml: modalNote('هيوصل إشعار داشبورد لـ <b class="num">' + ids.length + '</b> طالب.') + textField('العنوان', 'title', 'text', '📝 عن الامتحان', true) + textareaField('الرسالة', 'msg', 'اكتب رسالتك…', 3, true), submitLabel: 'ابعت 🔔',
    onSubmit: (d, close, R) => { if(!validateRequired(R)) return; import('../../domain/notify.js').then(m => { m.pushToUsers(ids, { title: d.title, message: d.msg, type: 'info', priority: 'high', meta: { event: 'exam:graded', section: 'grades' } }); toast.success('وصل لـ ' + ids.length + ' طالب 🔔'); }); close(true); } });
}
function reviewModal(attemptId){
  const a = repo.get('examAttempts', attemptId);
  const e = engine.getExam(a.refId);
  openModal({ title: '📋 إجابات — ' + (repo.get('users', a.studentId)?.name || ''), wide: true, submitLabel: false,
    bodyHtml: modalNote(`الدرجة <b class="num">${a.score}/${a.max}</b> (<b class="num">${a.pct}%</b>) · الوقت <b class="num">${fmtT(a.timeSpentSec)}</b> · مخالفات <b class="num">${a.violations || 0}</b>`) +
      `<div class="ct-review">${(a.perQuestion || []).map((pq, i) => { const q = (e?.questions || []).find(x => x.id === pq.qid);
        const correctText = q ? (q.type === 'essay' ? (q.modelAnswer || '—') : q.type === 'tf' ? (q.answer ? 'صح' : 'غلط') : q.type === 'short' ? (q.answers || []).join(' / ') : q.type === 'multi' ? (q.answers || []).map(k => q.options?.[k]).join(' + ') : q.options?.[q.answer]) : '—';
        const givenText = pq.type === 'essay' ? String(pq.given || '—') : pq.type === 'tf' ? (String(pq.given) === 'true' ? 'صح' : String(pq.given) === 'false' ? 'غلط' : '—') : (pq.type === 'mcq' || pq.type === 'multi') ? (Array.isArray(pq.given) ? pq.given.map(k => q?.options?.[k]).join(' + ') : q?.options?.[pq.given] ?? '—') : String(pq.given ?? '—');
        return `<div class="ct-rev ${pq.type === 'essay' ? (pq.needsGrading ? 'pending' : 'ok') : pq.correct ? 'ok' : 'bad'}">
          <b>${i + 1}. ${esc(pq.text)}</b>
          <div class="ct-revrow"><span>إجابته: ${esc(givenText)}</span><span>الصح: ${esc(correctText)}</span></div>
          <div class="hub-chips"><span class="chip num">${pq.points}/${pq.max}</span><span class="chip num">${pq.timeSec || 0}ث</span><span class="chip">${engine.QTYPES[pq.type] || pq.type}</span></div>
          ${pq.feedback ? `<div class="ct-fb">💬 ${esc(pq.feedback)}</div>` : ''}</div>`; }).join('')}</div>` });
}

/* ---------------- rankings ---------------- */
function renderRankings(body, groups, rerender){
  const user = auth.getCurrentUser();
  const grades = engine.gradesInScope(user);
  if(!state.rankGroup) state.rankGroup = groups[0]?.id || '';
  if(!state.rankGrade) state.rankGrade = grades[0] || '';
  const rows = engine.rankings({ groupId: state.rankScope === 'group' ? state.rankGroup : null, grade: state.rankScope === 'grade' ? state.rankGrade : null, user });
  body.innerHTML = `
    <div class="bd-bar"><div class="tabs">
      <button class="tab ${state.rankScope === 'group' ? 'active' : ''}" data-scope="group">👥 مجموعة واحدة</button>
      <button class="tab ${state.rankScope === 'grade' ? 'active' : ''}" data-scope="grade">🎓 الصف كامل (كل السناتر)</button></div>
      ${state.rankScope === 'group' ? `<select class="input hub-f" id="rkG">${groups.map(g => `<option value="${esc(g.id)}" ${g.id === state.rankGroup ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>`
        : `<select class="input hub-f" id="rkGr">${grades.map(g => `<option ${g === state.rankGrade ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>`}
      <span class="chip num">${rows.length} طالب</span></div>
    ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>#</th><th>الطالب</th><th>المجموعة</th><th>أفضل نتيجة</th><th>الدرجة</th><th>الوقت</th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td data-th="#" class="num">${['🥇', '🥈', '🥉'][i] || i + 1}</td>
        <td data-th="الطالب"><div class="hub-person">${avatarHTML(r.student, { size: 32 })}<div><b>${esc(r.student.name)}</b><span class="num hub-code">${esc(r.student.code || '')}</span></div></div></td>
        <td data-th="المجموعة">${esc(r.group?.name || '')}</td>
        <td data-th="النتيجة"><div class="at-pct"><div class="progress"><i style="width:${r.attempt.pct}%"></i></div><b class="num">${r.attempt.pct}%</b></div></td>
        <td data-th="الدرجة" class="num">${r.attempt.score}/${r.attempt.max}</td><td data-th="الوقت" class="num">${fmtT(r.attempt.timeSpentSec)}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card empty"><span class="ico">🏆</span>مفيش نتائج مفرّج عنها في النطاق ده لسه.</div>'}`;
  body.querySelectorAll('[data-scope]').forEach(b => b.onclick = () => { state.rankScope = b.dataset.scope; rerender(); });
  const on = (s, f) => { const n = body.querySelector(s); if(n) n.onchange = e => { f(e.target.value); rerender(); }; };
  on('#rkG', v => state.rankGroup = v); on('#rkGr', v => state.rankGrade = v);
}

/* ---------------- offline grades ---------------- */
function renderOffline(body, groups, gids, rerender){
  const exams = content.listExams({}).filter(e => !gids.size || gids.has(e.groupId));
  if(!exams.length){ body.innerHTML = '<div class="card empty"><span class="ico">📄</span>اعمل امتحان الأول.</div>'; return; }
  if(!state.examId || !exams.some(e => e.id === state.examId)) state.examId = exams.find(e => e.kind === 'offline')?.id || exams[0].id;
  const exam = repo.get('exams', state.examId);
  const students = engine.studentsForExam(exam.id);
  const prev = {}; repo.query('examAttempts', a => a.refId === exam.id).sort((a, b) => a.at - b.at).forEach(a => prev[a.studentId] = a);
  body.innerHTML = `<div class="card"><div class="bd-bar">
      <select class="input" id="grExam">${exams.map(e => `<option value="${esc(e.id)}" ${e.id === exam.id ? 'selected' : ''}>${esc(e.title)}</option>`).join('')}</select>
      <span class="chip num">الدرجة الكلية ${exam.points}</span>
      <button class="btn btn-ghost btn-sm" data-full>الكل درجة كاملة</button>
      <button class="btn btn-primary btn-sm" data-save>💾 حفظ الدرجات</button></div>
    ${modalNote('الرصد الأوفلاين بيتسجّل ويظهر للطالب فوراً مع إشعار.')}
    <div class="at-manual">${students.map(s => `<div class="at-mrow">${avatarHTML(s, { size: 30 })}<b>${esc(s.name)}</b><span class="num hub-code">${esc(s.code || '')}</span>
      ${prev[s.id] ? `<span class="chip ok num">${prev[s.id].score}/${prev[s.id].max}</span>` : ''}
      <input class="input num ct-score" data-sid="${esc(s.id)}" type="number" min="0" max="${exam.points}" value="${prev[s.id]?.score ?? ''}" placeholder="—"></div>`).join('') || '<div class="hub-muted">مفيش طلاب</div>'}</div></div>`;
  const on = (s, e, f) => { const n = body.querySelector(s); if(n) n.addEventListener(e, f); };
  on('#grExam', 'change', e => { state.examId = e.target.value; rerender(); });
  on('[data-full]', 'click', () => body.querySelectorAll('.ct-score').forEach(i => i.value = exam.points));
  on('[data-save]', 'click', () => {
    let n = 0;
    body.querySelectorAll('.ct-score').forEach(i => { if(i.value === '') return; try { engine.recordOfflineGrade({ examId: exam.id, studentId: i.dataset.sid, score: Number(i.value), max: exam.points }); n++; } catch(e){ toast.error(e.message); } });
    if(n){ toast.success('اتسجّلت ' + n + ' درجة ✅'); confetti(80); } else toast.info('مفيش درجات جديدة');
    rerender();
  });
}
function renderResults(body, gids){
  const rows = repo.list('examAttempts').filter(a => (!gids.size || gids.has(a.groupId))).sort((a, b) => b.at - a.at).slice(0, 80);
  body.innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>الطالب</th><th>الامتحان</th><th>الدرجة</th><th>%</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${rows.map(a => { const [cls, label] = STATUS[a.status] || ['info', a.status];
      return `<tr><td data-th="الطالب"><b>${esc(repo.get('users', a.studentId)?.name || '—')}</b></td>
        <td data-th="الامتحان">${esc(a.examTitle)}<div class="hub-muted">${a.refType === 'practice' ? '🎯 تدريب' : a.kind === 'offline' ? 'أوفلاين' : 'أونلاين'}</div></td>
        <td data-th="الدرجة" class="num">${a.score}/${a.max}</td><td data-th="%"><b class="num">${a.pct}%</b></td>
        <td data-th="الحالة"><span class="chip ${cls}">${a.refType === 'practice' ? 'تدريب' : label}</span></td>
        <td data-th=""><button class="btn btn-ghost btn-sm" data-rev="${esc(a.id)}">تفاصيل</button></td></tr>`; }).join('')}</tbody></table></div>`
    : '<div class="card empty"><span class="ico">📊</span>مفيش محاولات لسه.</div>';
  body.querySelectorAll('[data-rev]').forEach(b => b.onclick = () => reviewModal(b.dataset.rev));
}