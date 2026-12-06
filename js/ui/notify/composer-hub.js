// WhatsApp composer — saved templates, insertable variable chips, live preview on a real student,
// single send, bulk queue, group links manager, and send history.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { avatarHTML, openMessageChooser } from '../components/people.js';
import { groupsInScope, studentsOfGroup } from '../../domain/assignments.js';
import * as wa from '../../domain/whatsapp.js';
import * as groups from '../../domain/groups.js';
import * as payments from '../../domain/payments.js';
import * as cycles from '../../domain/cycles.js';
import { openWaQueueModal } from '../ledger/ledger-modals.js';
import { filterBarHTML, bindFilterBar, filterGroups, emptyFilters } from '../components/filters.js';

const state = { tab: 'compose', f: emptyFilters(), gid: '', sid: '', tpl: '', targets: 'all' };
export const VARS = [
  ['{name}', 'اسم الطالب'], ['{parent}', 'اسم ولي الأمر'], ['{group}', 'المجموعة'], ['{center}', 'السنتر'],
  ['{grade}', 'الصف'], ['{teacher}', 'الأستاذ'], ['{code}', 'كود الطالب'], ['{cycle}', 'الدورة الحالية'],
  ['{due}', 'المتبقي (ج)'], ['{fee}', 'الشهرية (ج)'], ['{time}', 'ميعاد الحصة'], ['{date}', 'تاريخ اليوم']
];

function varsFor(s, g){
  const cycle = g ? cycles.openRangeOf(g).key : '';
  const due = g && s ? payments.dueMonths(s.id, g).find(r => r.month === cycle)?.rem || 0 : 0;
  return {
    name: s?.name || '', parent: s?.parentName || 'ولي الأمر', group: g?.name || '', center: g?.center || '',
    grade: s?.grade || g?.grade || '', teacher: repo.get('users', g?.teacherId)?.name || '',
    code: s?.code || '', cycle, due, fee: g ? payments.feeOf(g) : 0, time: g?.schedules?.[0]?.time || '', date: cycles.isoToday()
  };
}
function insertAtCursor(ta, text){
  const start = ta.selectionStart ?? ta.value.length;
  const end = ta.selectionEnd ?? start;
  ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
  ta.focus();
  const pos = start + text.length;
  ta.setSelectionRange(pos, pos);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

export async function mountComposerHub(el, opts = {}){
  const user = auth.getCurrentUser();
  const gs = filterGroups(groupsInScope(user), state.f);
  if(!state.gid || !gs.some(g => g.id === state.gid)) state.gid = gs[0]?.id || '';
  const templates = wa.listTemplates();
  if(!state.tpl || !templates.some(t => t.id === state.tpl)) state.tpl = templates[0]?.id || '';
  const tabs = [['compose', '✍️ رسالة'], ['templates', '🧩 القوالب'], ['groups', '👥 جروبات الواتساب'], ['history', '🧾 السجل']];
  el.innerHTML = `
    <div class="pg-head"><div><h2>💬 واتساب والقوالب</h2><p class="pg-sub">قوالب محفوظة · متغيرات تتحط بضغطة · معاينة على طالب حقيقي · الإرسال الجماعي عبر الطابور</p></div>
      <button class="btn btn-ghost btn-sm" data-queue>📦 الطابور</button></div>
    ${filterBarHTML(state.f, { placeholder: '🔎 مجموعة…' })}
    <div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('')}</div></div>
    <div id="cmBody"></div>`;
  bindFilterBar(el, state.f, () => mountComposerHub(el, opts));
  const rerender = () => mountComposerHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  el.querySelector('[data-queue]').onclick = () => openWaQueueModal({ onDone: rerender, groupsList: gs });
  const body = el.querySelector('#cmBody');
  if(state.tab === 'compose') renderCompose(body, gs, templates, rerender);
  else if(state.tab === 'templates') renderTemplates(body, templates, rerender);
  else if(state.tab === 'groups') renderGroups(body, gs, rerender);
  else renderHistory(body);
}

function renderCompose(body, gs, templates, rerender){
  if(!gs.length){ body.innerHTML = '<div class="card empty"><span class="ico">👥</span>مفيش مجموعات في نطاقك.</div>'; return; }
  const g = repo.get('groups', state.gid) || gs[0];
  const students = studentsOfGroup(g.id);
  if(!state.sid || !students.some(s => s.id === state.sid)) state.sid = students[0]?.id || '';
  const sample = repo.get('users', state.sid);
  const tpl = templates.find(t => t.id === state.tpl) || templates[0];
  const text = tpl?.body || 'أهلاً {name} 👋\n';
  const preview = sample ? wa.renderTemplate(text, varsFor(sample, g)) : 'مفيش طلاب في المجموعة';
  body.innerHTML = `<div class="cm-split">
    <div class="card">
      <div class="card-title">✍️ soạn الرسالة</div>
      <div class="rg-two">
        <div class="efx-field"><label>المجموعة</label><select class="input" id="cmG">${gs.map(x => `<option value="${esc(x.id)}" ${x.id === g.id ? 'selected' : ''}>${esc(x.name)} (${(x.studentIds || []).length})</option>`).join('')}</select></div>
        <div class="efx-field"><label>القالب</label><select class="input" id="cmT">${templates.map(t => `<option value="${esc(t.id)}" ${t.id === tpl?.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
      </div>
      <div class="efx-field"><label>الجمهور</label><select class="input" id="cmA">
        <option value="all" ${state.targets === 'all' ? 'selected' : ''}>الطلاب + أولياء الأمور</option>
        <option value="students" ${state.targets === 'students' ? 'selected' : ''}>الطلاب بس</option>
        <option value="parents" ${state.targets === 'parents' ? 'selected' : ''}>أولياء الأمور بس</option></select></div>
      <div class="efx-field"><label>نص الرسالة</label><textarea class="input cm-text" id="cmText" rows="7">${esc(text)}</textarea></div>
      <div class="cm-vars">${VARS.map(([v, label]) => `<button type="button" class="cm-var" data-var="${esc(v)}" title="${esc(label)}">${esc(v)}<small>${esc(label)}</small></button>`).join('')}</div>
      <div class="hub-row-actions" style="margin-top:12px">
        <button class="btn btn-primary" data-bulk>📦 حط الكل في الطابور</button>
        <button class="btn btn-ghost" data-single>✉️ ابعت للطالب المعروض</button>
        <button class="btn btn-ghost btn-sm" data-save-tpl>💾 احفظ كقالب</button>
      </div>
      ${modalNote('الإرسال الجماعي بيتمر على <b>الطابور</b> — رسالة رسالة بإيدك، مفيش نوافذ بتتفتح لوحدها.')}
    </div>
    <div class="card">
      <div class="card-title">👁️ معاينة حية</div>
      <div class="efx-field"><label>جرّب على طالب</label><select class="input" id="cmS">${students.map(s => `<option value="${esc(s.id)}" ${s.id === state.sid ? 'selected' : ''}>${esc(s.name)} · ${esc(s.code || '')}</option>`).join('') || '<option>مفيش طلاب</option>'}</select></div>
      ${sample ? `<div class="cm-who">${avatarHTML(sample, { size: 38 })}<div><b>${esc(sample.name)}</b><div class="hub-muted">${esc(sample.grade || '')} · ولي الأمر: ${esc(sample.parentName || '—')}</div></div></div>` : ''}
      <pre class="cm-preview" id="cmPrev">${esc(preview)}</pre>
      <div class="cm-targets">
        <div><span>طلاب برقم</span><b class="num">${students.filter(s => wa.clean(s.phone).length >= 11).length}</b></div>
        <div><span>أولياء أمور برقم</span><b class="num">${students.filter(s => wa.clean(s.parentPhone).length >= 11).length}</b></div>
        <div><span>هيتبعت</span><b class="num" id="cmCount">0</b></div>
      </div>
      <div class="hub-muted">نسخة ولي الأمر بتتباد تلقائي باسم الطالب.</div>
    </div></div>`;

  const ta = body.querySelector('#cmText');
  const prev = body.querySelector('#cmPrev');
  const countEl = body.querySelector('#cmCount');
  const currentGroup = () => repo.get('groups', body.querySelector('#cmG').value);
  const currentStudent = () => repo.get('users', body.querySelector('#cmS')?.value);
  const sync = () => {
    const s = currentStudent(), gg = currentGroup();
    prev.textContent = s ? wa.renderTemplate(ta.value, varsFor(s, gg)) : 'مفيش طلاب';
    const list = gg ? studentsOfGroup(gg.id) : [];
    const t = body.querySelector('#cmA').value;
    let n = 0;
    if(t !== 'parents') n += list.filter(x => wa.clean(x.phone).length >= 11).length;
    if(t !== 'students') n += list.filter(x => wa.clean(x.parentPhone).length >= 11).length;
    countEl.textContent = n;
  };
  ta.addEventListener('input', sync);
  body.querySelector('#cmA').onchange = e => { state.targets = e.target.value; sync(); };
  body.querySelector('#cmS')?.addEventListener('change', e => { state.sid = e.target.value; sync(); });
  body.querySelector('#cmG').onchange = e => { state.gid = e.target.value; state.sid = ''; rerender(); };
  body.querySelector('#cmT').onchange = e => { state.tpl = e.target.value; rerender(); };
  body.querySelectorAll('[data-var]').forEach(b => b.onclick = () => insertAtCursor(ta, b.dataset.var));
  body.querySelector('[data-bulk]').onclick = () => {
    try {
      const n = wa.waPushTargets(body.querySelector('#cmG').value, body.querySelector('#cmA').value, ta.value);
      if(!n) return toast.warning('مفيش أرقام صالحة في المجموعة دي');
      toast.success('اتحطّ ' + n + ' رسالة في الطابور 📦');
      openWaQueueModal({ onDone: rerender, groupsList: gs });
    } catch(e){ toast.error(e.message); }
  };
  body.querySelector('[data-single]').onclick = () => {
    const s = currentStudent(); const gg = currentGroup();
    if(!s) return toast.warning('مفيش طالب معروض');
    const t = body.querySelector('#cmA').value;
    const phone = t === 'parents' ? s.parentPhone : s.phone;
    if(wa.clean(phone).length < 11) return toast.error('مفيش رقم صالح للوجهة دي');
    const msg = wa.renderTemplate(ta.value, varsFor(s, gg));
    window.open(wa.waMe(phone, msg), '_blank', 'noopener');
    wa.logComposer({ to: phone, role: t === 'parents' ? 'parent' : 'student', text: msg, channel: 'single', groupId: gg?.id });
    toast.success('اتفتحت الرسالة ✉️');
  };
  body.querySelector('[data-save-tpl]').onclick = () => tplModal({ body: ta.value, targets: body.querySelector('#cmA').value }, rerender);
  sync();
}

function renderTemplates(body, templates, rerender){
  body.innerHTML = `<div class="hub-toolbar"><div class="hub-meta" style="flex:1"><span class="chip num">${templates.length}</span> قالب محفوظ</div><button class="btn btn-primary btn-sm" data-new-tpl>➕ قالب جديد</button></div>
    <div class="cm-tplvars">${VARS.map(([v, l]) => `<span class="cm-varchip">${esc(v)} <small>${esc(l)}</small></span>`).join('')}</div>
    <div class="hub-grid">${templates.map(t => `<div class="card cm-tpl">
      <div class="hub-ghead"><b>${esc(t.name)}</b><span class="chip">${t.targets === 'parents' ? 'أولياء الأمور' : t.targets === 'students' ? 'الطلاب' : 'الكل'}</span></div>
      <pre class="cm-preview">${esc(t.body)}</pre>
      <div class="hub-row-actions">
        <button class="btn btn-primary btn-sm" data-use-tpl="${esc(t.id)}">استخدم ✍️</button>
        <button class="btn btn-ghost btn-sm" data-edit-tpl="${esc(t.id)}">✏️ تعديل</button>
        <button class="btn btn-danger btn-sm" data-del-tpl="${esc(t.id)}">🗑️</button>
      </div></div>`).join('')}</div>`;
  body.querySelector('[data-new-tpl]').onclick = () => tplModal(null, rerender);
  body.querySelectorAll('[data-edit-tpl]').forEach(b => b.onclick = () => tplModal(templates.find(t => t.id === b.dataset.editTpl), rerender));
  body.querySelectorAll('[data-use-tpl]').forEach(b => b.onclick = () => { state.tpl = b.dataset.useTpl; state.tab = 'compose'; rerender(); });
  body.querySelectorAll('[data-del-tpl]').forEach(b => b.onclick = () => openModal({ title: 'حذف القالب', bodyHtml: modalNote('هيتمسح القالب من كل الأجهزة على المنصة.'), submitLabel: 'حذف', onSubmit: (d, close) => { wa.removeTemplate(b.dataset.delTpl); close(true); toast.info('اتمسح القالب'); rerender(); } }));
}
function tplModal(t, onDone){
  openModal({ title: t?.id ? '✏️ تعديل قالب' : '🧩 قالب جديد', wide: true, submitLabel: 'حفظ القالب',
    bodyHtml: textField('اسم القالب', 'name', 'text', t?.name || '', true) +
      selectField('الجمهور', 'targets', [{ value: 'all', label: 'الكل' }, { value: 'students', label: 'الطلاب' }, { value: 'parents', label: 'أولياء الأمور' }], t?.targets || 'all') +
      textareaField('النص', 'body', 'أهلاً {name} 👋 …', 7, true).replace('></textarea>', '>' + esc(t?.body || '') + '</textarea>') +
      `<div class="cm-vars" id="tplVars">${VARS.map(([v, l]) => `<button type="button" class="cm-var" data-tvar="${esc(v)}" title="${esc(l)}">${esc(v)}<small>${esc(l)}</small></button>`).join('')}</div>`,
    onOpen: R => { const ta = R.querySelector('#f_body'); R.querySelectorAll('[data-tvar]').forEach(b => b.onclick = () => insertAtCursor(ta, b.dataset.tvar)); },
    onSubmit: (d, close, R) => { if(!validateRequired(R)) return; wa.saveTemplate({ id: t?.id, name: d.name, body: d.body, targets: d.targets }); close(true); toast.success('اتحفظ القالب 🧩'); onDone?.(); } });
}
function renderGroups(body, gs, rerender){
  body.innerHTML = gs.length ? `<div class="card as-inbox">${gs.map(g => `<div class="as-irow">
      <div style="flex:1;min-width:220px"><b>${esc(g.name)}</b><div class="hub-muted num">${(g.studentIds || []).length} طالب</div>
        <input class="input" data-link="${esc(g.id)}" value="${esc(g.whatsappLink || '')}" placeholder="https://chat.whatsapp.com/…" style="margin-top:6px"></div>
      <div class="hub-row-actions">
        <button class="btn btn-primary btn-sm" data-save-link="${esc(g.id)}">💾 حفظ</button>
        ${g.whatsappLink ? `<button class="btn btn-success btn-sm" data-open-link="${esc(g.id)}">افتح 💬</button><button class="btn btn-ghost btn-sm" data-copy-link="${esc(g.id)}">📋 نسخ</button>` : '<span class="chip warn">مفيش رابط</span>'}
      </div></div>`).join('')}</div>` : '<div class="card empty"><span class="ico">👥</span>مفيش مجموعات.</div>';
  body.querySelectorAll('[data-save-link]').forEach(b => b.onclick = () => {
    try { groups.updateGroup(b.dataset.saveLink, { whatsappLink: body.querySelector('[data-link="' + b.dataset.saveLink + '"]').value.trim() }); toast.success('اتحفظ الرابط 🔗'); rerender(); }
    catch(e){ toast.error(e.message); }
  });
  body.querySelectorAll('[data-open-link]').forEach(b => b.onclick = () => wa.share(repo.get('groups', b.dataset.openLink), ''));
  body.querySelectorAll('[data-copy-link]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(repo.get('groups', b.dataset.copyLink).whatsappLink); toast.success('اتنسخ 📋'); } catch { toast.error('النسخ مش متاح'); } });
}
function renderHistory(body){
  const rows = wa.composerHistory(60);
  const total = rows.length;
  const byChannel = rows.reduce((a, r) => { a[r.channel] = (a[r.channel] || 0) + 1; return a; }, {});
  body.innerHTML = `<div class="kpi-grid" style="margin-bottom:14px">
      <div class="kpi"><span class="ico">🧾</span><div class="v num">${total}</div><div class="l">رسالة مسجّلة</div></div>
      <div class="kpi"><span class="ico">📦</span><div class="v num">${byChannel.queue || 0}</div><div class="l">من الطابور</div></div>
      <div class="kpi"><span class="ico">✉️</span><div class="v num">${byChannel.single || 0}</div><div class="l">مباشر</div></div>
      <div class="kpi"><span class="ico">👥</span><div class="v num">${byChannel.group || 0}</div><div class="l">جروبات</div></div>
    </div>
    ${rows.length ? `<div class="card as-inbox">${rows.map(r => `<div class="as-irow"><div style="flex:1;min-width:0">
      <b class="num">${esc(r.to || '—')}</b> <span class="chip">${r.role === 'parent' ? 'ولي أمر' : 'طالب'}</span> <span class="chip info">${r.channel === 'queue' ? 'طابور' : r.channel === 'group' ? 'جروب' : 'مباشر'}</span>
      ${r.groupId ? `<span class="chip">${esc(repo.get('groups', r.groupId)?.name || '')}</span>` : ''}
      <div class="hub-muted cm-hist">${esc(r.text)}</div></div>
      <span class="hub-muted num">${new Date(r.at).toLocaleString('ar-EG')}</span></div>`).join('')}</div>` : '<div class="card empty"><span class="ico">🧾</span>مفيش رسائل مرسلة لسه.</div>'}`;
}