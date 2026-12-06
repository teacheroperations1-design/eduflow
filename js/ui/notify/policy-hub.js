// Notification policy matrix — events × roles + WhatsApp default column, with bulk toggles.
import { toast } from '../components/toast.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import * as policy from '../../domain/notify-policy.js';

const ROLE_LABEL = { admin: 'أدمن', assistant: 'أسست', teacher: 'أستاذ', student: 'طالب', parent: 'ولي أمر' };
const EVENT_LABEL = {
  'welcome': 'ترحيب', 'payment:recorded': 'دفعة اتسجلت', 'payment:reminder': 'تذكير دفعة',
  'session:reminder': 'تذكير حصة', 'attendance:pending': 'رصد مستني', 'attendance:approved': 'حضور اتاعتمد',
  'attendance:rejected': 'رصد اترفض', 'attendance:checkin': 'تشيك-إن', 'dispute:new': 'اعتراض جديد',
  'dispute:resolved': 'اعتراض اتحسم', 'points:added': 'نقاط', 'store:order': 'طلب استبدال',
  'store:resolved': 'طلب اتحسم', 'exam:published': 'امتحان اتنشر', 'exam:graded': 'نتيجة امتحان',
  'exam:violation': 'مخالفة امتحان', 'challenge:won': 'تحدي مكسوب', 'board:published': 'سبورة',
  'request:new': 'طلب تسجيل', 'request:resolved': 'طلب اتحسم', 'leader:payment': 'بلاغ ليدر',
  'barcode:new': 'طلب باركود', 'group:changed': 'تغيير مجموعة', 'schedule:changed': 'تغيير جدول',
  'cycle:closed': 'دورة اتقفلت', 'digest:daily': 'بريفينج يومي'
};
let draft = null, filter = '';

export async function mountPolicyHub(el, opts = {}){
  if(!draft) draft = policy.getPolicy();
  const roles = policy.ROLES;
  const events = policy.EVENTS.filter(e => !filter || e.includes(filter) || (EVENT_LABEL[e] || '').includes(filter));
  const dirty = JSON.stringify(draft) !== JSON.stringify(policy.getPolicy());
  el.innerHTML = `
    <div class="bd-bar">
      <input class="input hub-search" id="poQ" placeholder="🔎 دوّر على حدث…" value="${esc(filter)}">
      <div class="hub-meta" style="flex:1"><span class="chip num">${events.length}</span> حدث × <span class="chip num">${roles.length}</span> أدوار ${dirty ? '<span class="chip warn">في تغييرات مش محفوظة</span>' : '<span class="chip ok">محفوظ</span>'}</div>
      <button class="btn btn-ghost btn-sm" data-reset>↩️ الافتراضي</button>
      <button class="btn btn-primary btn-sm" data-save ${dirty ? '' : 'disabled'}>💾 حفظ السياسة</button>
    </div>
    ${modalNote('كل خانة = الدور ده هيوصله إشعار بالحدث ده. عمود <b>واتساب</b> = القالب يتهيّأ للإرسال واتساب كمان (الإرسال نفسه دايماً عبر الطابور).')}
    <div class="table-wrap po-wrap"><table class="po-table">
      <thead><tr><th>الحدث</th>${roles.map(r => `<th><div class="po-th">${ROLE_LABEL[r] || r}<button class="po-bulk" data-col="${r}" title="تبديل العمود">⇅</button></div></th>`).join('')}<th>💬 واتساب</th><th>الكل</th></tr></thead>
      <tbody>${events.map(ev => {
        const p = draft[ev] || { roles: {}, wa: false };
        return `<tr><td class="po-ev"><b>${esc(EVENT_LABEL[ev] || ev)}</b><small class="num">${esc(ev)}</small></td>
          ${roles.map(r => `<td><label class="po-cell"><input type="checkbox" data-ev="${esc(ev)}" data-role="${r}" ${p.roles?.[r] ? 'checked' : ''}><span>${p.roles?.[r] ? '✓' : '—'}</span></label></td>`).join('')}
          <td><label class="po-cell po-wa"><input type="checkbox" data-wa="${esc(ev)}" ${p.wa ? 'checked' : ''}><span>${p.wa ? '💬' : '—'}</span></label></td>
          <td><button class="po-bulk" data-row="${esc(ev)}">⇅</button></td></tr>`;
      }).join('')}</tbody></table></div>`;

  const rerender = () => mountPolicyHub(el, opts);
  let t = 0;
  el.querySelector('#poQ').oninput = e => { clearTimeout(t); const v = e.target.value; t = setTimeout(() => { filter = v.trim(); rerender(); }, 220); };
  el.querySelectorAll('[data-ev]').forEach(cb => cb.onchange = () => {
    const ev = cb.dataset.ev, r = cb.dataset.role;
    draft[ev] = draft[ev] || { roles: {}, wa: false };
    draft[ev].roles = { ...draft[ev].roles, [r]: cb.checked };
    rerender();
  });
  el.querySelectorAll('[data-wa]').forEach(cb => cb.onchange = () => {
    const ev = cb.dataset.wa;
    draft[ev] = draft[ev] || { roles: {}, wa: false };
    draft[ev].wa = cb.checked;
    rerender();
  });
  el.querySelectorAll('[data-row]').forEach(b => b.onclick = () => {
    const ev = b.dataset.row, p = draft[ev] || { roles: {}, wa: false };
    const all = roles.every(r => p.roles?.[r]);
    draft[ev] = { ...p, roles: Object.fromEntries(roles.map(r => [r, !all])) };
    rerender();
  });
  el.querySelectorAll('[data-col]').forEach(b => b.onclick = () => {
    const r = b.dataset.col;
    const all = policy.EVENTS.every(ev => draft[ev]?.roles?.[r]);
    for(const ev of policy.EVENTS){
      draft[ev] = draft[ev] || { roles: {}, wa: false };
      draft[ev].roles = { ...draft[ev].roles, [r]: !all };
    }
    rerender();
  });
  el.querySelector('[data-save]').onclick = () => {
    try { policy.savePolicy(draft); draft = policy.getPolicy(); toast.success('اتحفظت سياسة الإشعارات 🔔'); rerender(); }
    catch(e){ toast.error(e.message); }
  };
  el.querySelector('[data-reset]').onclick = () => openModal({
    title: '↩️ رجوع للسياسة الافتراضية',
    bodyHtml: modalNote('هترجع مصفوفة الأحداث×الأدوار الافتراضية زي ما اتصممت.'),
    submitLabel: 'رجّع',
    onSubmit: (d, close) => { policy.savePolicy(policy.DEFAULT_POLICY); draft = policy.getPolicy(); close(true); toast.success('رجعت السياسة الافتراضية'); rerender(); }
  });
}