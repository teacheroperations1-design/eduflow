// Praise hub — pick a group → pick a student → grant points with ready reasons
// + one-tap formal WhatsApp modal to the parent. Scoped to the caller's groups.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, openMessageChooser, parentUserOf } from '../components/people.js';
import { groupsInScope, studentsOfGroup } from '../../domain/assignments.js';
import * as points from '../../domain/points.js';
import * as attendance from '../../domain/attendance.js';
import { filterBarHTML, bindFilterBar, filterGroups, emptyFilters } from '../components/filters.js';

const REASONS = [['مشاركة مميزة في الحصة', 5], ['اجتهاد وتحسّن ملحوظ', 5], ['حل الواجب كامل', 3], ['التزام بالمواعيد', 3], ['مساعدة زميله', 4], ['تفوّق في الامتحان', 10]];
const state = { f: emptyFilters(), gid: '' };

export async function mountPraiseHub(el, opts = {}){
  const user = auth.getCurrentUser();
  const groups = filterGroups(groupsInScope(user), state.f);
  if(!state.gid || !groups.some(g => g.id === state.gid)) state.gid = groups[0]?.id || '';
  const g = state.gid ? repo.get('groups', state.gid) : null;
  const students = g ? studentsOfGroup(g.id) : [];
  el.innerHTML = `
    <div class="pg-head"><div><h2>🌟 ثناء على الطالب</h2><p class="pg-sub">اختار المجموعة والطالب → نقاط بسبب جاهز + رسالة رسمية لولي الأمر</p></div></div>
    ${filterBarHTML(state.f, { placeholder: '🔎 مجموعة…' })}
    ${g ? `<div class="card" style="margin-bottom:14px"><div class="hub-ghead"><b>${esc(g.name)}</b><span class="chip info">${esc(g.grade || '')}</span><span class="chip num">${students.length} طالب</span></div></div>
      ${students.length ? `<div class="pr-grid">${students.map(s => { const st = attendance.studentMonthStats(s.id);
        return `<div class="card pr-card"><div class="pr-head">${avatarHTML(s, { size: 44 })}<div style="flex:1;min-width:0"><b>${esc(s.name)}</b><div class="hub-muted num">${esc(s.code || '')}</div></div></div>
          <div class="pr-stats"><span class="chip">✨ <b class="num">${points.pointsBalance(s.id)}</b></span><span class="chip info">📸 <b class="num">${st.pct}%</b></span><span class="chip ok">🔥 <b class="num">${attendance.studentStreak(s.id)}</b></span></div>
          <div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-praise="${esc(s.id)}">🌟 ثناء +نقاط</button><button class="btn btn-ghost btn-sm" data-parent="${esc(s.id)}">💬 ولي الأمر</button></div></div>`; }).join('')}</div>`
        : '<div class="card empty"><span class="ico">🧑‍🎓</span>مفيش طلاب في المجموعة دي.</div>'}`
      : '<div class="card empty"><span class="ico">🗂️</span>مفيش مجموعات في نطاقك.</div>'}`;
  bindFilterBar(el, state.f, () => mountPraiseHub(el, opts));
  const rerender = () => mountPraiseHub(el, opts);
  el.querySelectorAll('[data-praise]').forEach(b => b.onclick = () => praiseModal(repo.get('users', b.dataset.praise), g, rerender));
  el.querySelectorAll('[data-parent]').forEach(b => b.onclick = () => {
    const s = repo.get('users', b.dataset.parent);
    openMessageChooser(s, { groupId: g?.id, target: 'parent', tone: 'formal', title: '🌟 ثناء على الطالب', text: parentTemplate(s, 'اجتهاده ومشاركته المميزة في الحصة') });
  });
}
function parentTemplate(s, why){
  return `السيد/ة ولي أمر الطالب: ${s.name}\nالسلام عليكم ورحمة الله وبركاته،\nيسرّنا أن نحيط سيادتكم علماً بأن ابنكم/ابنتكم قد ${why}، وقد تم منحه نقاط تميّز تقديرية على ذلك.\nشاكرين لكم حسن متابعتكم وتعاونكم.\nمع خالص التحية والتقدير.`;
}
function praiseModal(s, g, onDone){
  openModal({ title: '🌟 ثناء — ' + s.name, wide: true, submitLabel: 'منح النقاط ✨',
    bodyHtml: `<div class="pr-modalhead">${avatarHTML(s, { size: 46 })}<div><b>${esc(s.name)}</b><div class="hub-muted">${esc(g?.name || '')} · رصيد <span class="num">${points.pointsBalance(s.id)}</span></div></div></div>
      <div class="pr-reasons">${REASONS.map(([r, p], i) => `<button type="button" class="pr-reason ${i === 0 ? 'on' : ''}" data-r="${i}">${esc(r)} <b class="num">+${p}</b></button>`).join('')}</div>
      <div class="rg-two">${textField('النقاط', 'pts', 'number', REASONS[0][1], true)}${textField('السبب', 'reason', 'text', REASONS[0][0], true)}</div>
      <div class="efx-field efx-check"><label for="f_notifyParent">ابعت رسالة رسمية لولي الأمر على داشبورده كمان</label><input id="f_notifyParent" type="checkbox" ${parentUserOf(s) ? 'checked' : ''}></div>`,
    onOpen: R => {
      R.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
        const [r, p] = REASONS[Number(b.dataset.r)];
        R.querySelector('#f_reason').value = r; R.querySelector('#f_pts').value = p;
        R.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', x === b));
      });
    },
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const res = points.addManualPoints(s.id, Number(d.pts), '🌟 ' + d.reason, auth.getCurrentUser()?.id, g?.teacherId || null);
      if(!res.granted) toast.warning('اتخطّى (الحد اليومي أو صفر)');
      else { toast.success('+' + res.granted + ' نقطة 🌟'); confetti(80); }
      if(R.querySelector('#f_notifyParent').checked){
        const p = parentUserOf(s);
        if(p) openMessageChooser(s, { groupId: g?.id, target: 'parent', channel: 'app', tone: 'formal', title: '🌟 ثناء على الطالب', text: parentTemplate(s, d.reason) });
        else toast.info('مفيش حساب ولي أمر مرتبط');
      }
      close(true); onDone?.();
    } });
}
export function openPraiseFor(student, group, onDone){ praiseModal(student, group, onDone); }