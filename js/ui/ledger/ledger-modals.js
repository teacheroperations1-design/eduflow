// Ledger modals — redesigned collection modal, modern squares editor (state/reason/note, no expected field),
// 3-way end-of-day settlement, message router, freeze, retro dues, WA queue, seen report.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { avatarHTML, openMessageChooser } from '../components/people.js';
import * as cycles from '../../domain/cycles.js';
import * as payments from '../../domain/payments.js';
import * as attendance from '../../domain/attendance.js';
import * as groups from '../../domain/groups.js';
import * as wa from '../../domain/whatsapp.js';
import * as notify from '../../domain/notify.js';
import { studentsInScope, studentsOfGroup, groupsInScope } from '../../domain/assignments.js';
export { openStudentDetail as openStudentDetails } from '../users/student-detail.js';

const cycleOpts = g => Array.from({ length: cycles.openRangeOf(g).n }, (_, i) => cycles.cycKey(i + 1));
const scoped = () => groupsInScope(auth.getCurrentUser());
const fmt = n => Number(n || 0).toLocaleString('en-US');
export { openMessageChooser };

export function openPayModal({ studentId, groupId, cycle, onDone } = {}){
  const g = repo.get('groups', groupId), s = repo.get('users', studentId);
  if(!g || !s) throw new Error('الطالب أو المجموعة مش موجودين');
  const rows = payments.dueMonths(studentId, g);
  const target = cycle || rows.find(r => r.rem > 0)?.month || cycles.openRangeOf(g).key;
  const row = rows.find(r => r.month === target) || { rem: payments.feeOf(g), fee: payments.feeOf(g), paid: 0, legacy: 0 };
  openModal({
    title: '💵 تحصيل دفعة', wide: true, submitLabel: 'تسجيل الدفعة 💰',
    bodyHtml: `<div class="pm-head">${avatarHTML(s, { size: 46 })}<div style="flex:1;min-width:0"><b>${esc(s.name)}</b><div class="hub-muted">${esc(g.name)} · <span class="num">${esc(s.code || '')}</span></div></div>
        <div class="pm-due"><span>المتبقي</span><b class="num" id="pmDue">${fmt(row.rem)}</b><small>ج</small></div></div>
      <div class="pm-cycles">${rows.map(r => `<button type="button" class="pm-cyc ${r.month === target ? 'on' : ''} ${r.rem === 0 ? 'clear' : r.overdue ? 'late' : ''}" data-cyc="${esc(r.month)}" data-rem="${r.rem}">
        <b class="num">${esc(r.month.replace('cycle-', 'دورة '))}</b><span class="num">${fmt(r.paid)} / ${fmt(r.totalDue)}</span><em>${r.rem === 0 ? 'خالص ✅' : r.overdue ? 'متأخر ⚠️' : 'جاري'}</em></button>`).join('')}</div>
      <div class="rg-two">${selectField('الدورة', 'cycle', [...cycleOpts(g), payments.PRE_SYSTEM], target)}${textField('المبلغ (ج)', 'amount', 'number', row.rem || row.fee, true)}</div>
      <div class="rg-two">${textField('التاريخ', 'date', 'date', cycles.isoToday())}${textField('ملاحظة', 'note', 'text', '')}</div>
      <div class="pm-quick"><button type="button" class="btn btn-ghost btn-sm" data-full>المبلغ كامل</button><button type="button" class="btn btn-ghost btn-sm" data-half>نص المبلغ</button><button type="button" class="btn btn-ghost btn-sm" data-msg>💬 رسالة للطالب</button></div>`,
    onOpen: R => {
      const cycSel = R.querySelector('#f_cycle'), amt = R.querySelector('#f_amount'), due = R.querySelector('#pmDue');
      const sync = key => { const r = rows.find(x => x.month === key); if(!r) return; amt.value = r.rem || r.fee; due.textContent = fmt(r.rem); cycSel.value = key;
        R.querySelectorAll('.pm-cyc').forEach(b => b.classList.toggle('on', b.dataset.cyc === key)); };
      R.querySelectorAll('.pm-cyc').forEach(b => b.onclick = () => sync(b.dataset.cyc));
      cycSel.onchange = () => sync(cycSel.value);
      R.querySelector('[data-full]').onclick = () => { const r = rows.find(x => x.month === cycSel.value); amt.value = r ? (r.rem || r.fee) : amt.value; };
      R.querySelector('[data-half]').onclick = () => { amt.value = Math.round((Number(amt.value) || 0) / 2); };
      R.querySelector('[data-msg]').onclick = () => openMessageChooser(s, { groupId, title: '💰 تذكير دفعة', text: 'أهلاً {name} 👋\nتذكير بمستحق مجموعة ' + g.name + ' — المتبقي ' + (rows.find(x => x.month === cycSel.value)?.rem ?? '') + ' ج.' });
    },
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const doc = payments.recordPayment({ studentId, groupId, cycle: d.cycle, amount: Number(d.amount), note: d.note, date: d.date });
      close(true); toast.success('اتسجلت ' + doc.amount + ' ج ✅'); onDone?.();
    }
  });
}
export function openEditPaymentModal(id, { onDone } = {}){
  const p = repo.get('payments', id); if(!p) throw new Error('الدفعة مش موجودة'); const g = repo.get('groups', p.groupId);
  openModal({ title: '✏️ تعديل دفعة', bodyHtml: textField('المبلغ (ج)', 'amount', 'number', p.amount, true) + textField('التاريخ', 'date', 'date', p.date) + selectField('الدورة', 'cycle', [...cycleOpts(g), payments.PRE_SYSTEM], p.cycle) + textField('ملاحظة', 'note', 'text', p.note || ''), submitLabel: 'حفظ',
    onSubmit: (d, close, R) => { if(!validateRequired(R)) return; payments.updatePayment(id, { amount: Number(d.amount), date: d.date, cycle: d.cycle, note: d.note }); close(true); toast.success('اتعدّلت ✏️'); onDone?.(); } });
}
export function openHistoryModal(studentId, groupId, { onDone } = {}){
  const s = repo.get('users', studentId);
  const pays = repo.query('payments', p => p.studentId === studentId && (!groupId || p.groupId === groupId)).sort((a, b) => (b.at || 0) - (a.at || 0));
  const legacy = repo.query('legacyDue', d => d.studentId === studentId && (!groupId || d.groupId === groupId));
  openModal({ title: '📜 سجل ' + (s?.name || ''), wide: true, submitLabel: false,
    bodyHtml: `<div class="hub-sub">💵 الدفعات (${pays.length})</div>${pays.length ? pays.map(p => `<div class="hub-line"><span><span class="num">${esc(p.date)}</span> · <span class="num">${esc(p.cycle)}</span>${p.editedAt ? ' <span class="chip warn">معدّلة</span>' : ''}</span><span><b class="num">${p.amount} ج</b> <button class="btn btn-ghost btn-sm" data-edit-pay="${esc(p.id)}">✏️</button> <button class="btn btn-danger btn-sm" data-del-pay="${esc(p.id)}">🗑️</button></span></div>`).join('') : '<div class="hub-muted">مفيش</div>'}
      <div class="hub-sub">🧾 رجعي (${legacy.length})</div>${legacy.length ? legacy.map(d => `<div class="hub-line"><span><span class="num">${esc(d.cycle)}</span> · ${esc(d.note || '')}</span><span><b class="num">${d.amount}</b> <button class="btn btn-danger btn-sm" data-del-legacy="${esc(d.id)}">✕</button></span></div>`).join('') : '<div class="hub-muted">مفيش</div>'}`,
    onOpen: R => {
      R.querySelectorAll('[data-edit-pay]').forEach(b => b.onclick = () => openEditPaymentModal(b.dataset.editPay, { onDone: () => { onDone?.(); R.closest('.efx-backdrop').querySelector('.efx-x').click(); openHistoryModal(studentId, groupId, { onDone }); } }));
      R.querySelectorAll('[data-del-pay]').forEach(b => b.onclick = () => openModal({ title: 'حذف دفعة', bodyHtml: modalNote('هتتمسح ويرجع المتبقي يزيد.'), submitLabel: 'حذف', onSubmit: (d, close) => { payments.removePayment(b.dataset.delPay); close(true); onDone?.(); R.closest('.efx-backdrop').querySelector('.efx-x').click(); } }));
      R.querySelectorAll('[data-del-legacy]').forEach(b => b.onclick = () => { payments.removeLegacyDue(b.dataset.delLegacy); b.closest('.hub-line').remove(); onDone?.(); });
    } });
}
export function openAddStudentModal(groupId, { onDone } = {}){
  const g = repo.get('groups', groupId); const cand = studentsInScope(auth.getCurrentUser()).filter(s => !(g.studentIds || []).includes(s.id));
  openModal({ title: '➕ ضم — ' + g.name, wide: true, submitLabel: 'ضمّ',
    bodyHtml: cand.length ? `<input class="input" id="asQ" placeholder="🔎"><div class="hub-pick">${cand.map(s => `<label class="hub-pickrow"><input type="checkbox" value="${esc(s.id)}"><span>${esc(s.name)}</span><span class="num hub-code">${esc(s.code || '')}</span></label>`).join('')}</div>` : modalNote('كل طلابك موجودين.'),
    onOpen: R => R.querySelector('#asQ')?.addEventListener('input', e => { const k = e.target.value.toLowerCase(); R.querySelectorAll('.hub-pickrow').forEach(r => r.style.display = r.textContent.toLowerCase().includes(k) ? '' : 'none'); }),
    onSubmit: (d, close, R) => { const ids = [...R.querySelectorAll('.hub-pick input:checked')].map(i => i.value); if(!ids.length) throw new Error('اختار طالب'); groups.addStudents(groupId, ids); close(true); toast.success('اتضمّ ' + ids.length); onDone?.(); } });
}
export function openConfirmSessionModal(groupId, date, { onDone } = {}){
  const g = repo.get('groups', groupId); const ins = attendance.listCheckIns({ groupId, date });
  openModal({ title: '🌙 تسوية حصة ' + date, submitLabel: false,
    bodyHtml: modalNote(`<b>${esc(g.name)}</b> — دور الحصة جه في الجدول. أكّد إنها اتأخذت فعلاً ولا اتلغت. تشيك-إن مسجّل: <b class="num">${ins.length}</b>`) +
      `<div class="ld-settle-actions"><button class="btn btn-success" data-took>✅ اتأخذت</button><button class="btn btn-info" data-madeup>🔵 تعويضية</button><button class="btn btn-danger" data-cancel>🚫 اتلغت</button></div>`,
    onOpen: R => {
      const shut = () => R.closest('.efx-backdrop').querySelector('.efx-x').click();
      R.querySelector('[data-took]').onclick = () => {
        try { if(ins.length){ const a = attendance.buildAttendanceFromCheckIns(groupId, date); attendance.approveAttendance(a.id); } else cycles.approveSessionNoAtt(groupId, date);
          cycles.markSessionByDate(groupId, date, 'normal'); shut(); toast.success('اتسجلت الحصة ✅'); onDone?.(); } catch(e){ toast.error(e.message); }
      };
      R.querySelector('[data-madeup]').onclick = () => openModal({ title: '🔵 حصة تعويضية', bodyHtml: textField('تاريخ التعويض', 'date', 'date', date, true) + textareaField('ملاحظة التعويض', 'note', 'اتعوضت يوم… لأن…', 2), submitLabel: 'تسجيل',
        onSubmit: (d, close) => { cycles.markSessionByDate(groupId, date, 'madeup', '', d.note); close(true); shut(); toast.success('اتسجلت تعويضية 🔵'); onDone?.(); } });
      R.querySelector('[data-cancel]').onclick = () => openModal({ title: '🚫 إلغاء الحصة', bodyHtml: textField('سبب الإلغاء', 'reason', 'text', '', true) + textareaField('ملاحظة', 'note', '', 2), submitLabel: 'إلغاء (+1 نصاب)',
        onSubmit: (d, close) => { if(!d.reason) throw new Error('اكتب السبب'); cycles.markSessionByDate(groupId, date, 'cancelled', d.reason, d.note); close(true); shut(); toast.info('اتلغت والنصاب زاد — الطلاب اتبلّغوا'); onDone?.(); } });
    } });
}
export function openSettleRound(groupsList, { onDone } = {}){
  const list = groupsList || scoped();
  const rows = []; for(const g of list) for(const p of cycles.pendingSessionDates(g)) rows.push({ g, ...p });
  openModal({ title: '🌙 جولة آخر اليوم', wide: true, submitLabel: false,
    bodyHtml: modalNote('كل حصص النهاردة اللي دورها جه في الجدول ولسه متسوّتش. أكّد لكل واحدة: اتأخذت / تعويضية / اتلغت.') +
      (rows.length ? rows.map((r, i) => `<div class="sr-row" data-row="${i}"><div><b>${esc(r.g.name)}</b> <span class="num hub-code">${esc(r.date)}</span></div>
        <div class="hub-row-actions"><button class="btn btn-success btn-sm" data-took="${esc(r.g.id)}|${esc(r.date)}">✅ اتأخذت</button><button class="btn btn-info btn-sm" data-madeup="${esc(r.g.id)}|${esc(r.date)}">🔵 تعويضية</button><button class="btn btn-danger btn-sm" data-cancel="${esc(r.g.id)}|${esc(r.date)}">🚫 اتلغت</button></div></div>`).join('') : '<div class="empty">🎉 مفيش حصص مستنية تسوية</div>'),
    onOpen: R => {
      const drop = b => b.closest('.sr-row')?.remove();
      R.querySelectorAll('[data-took]').forEach(b => b.onclick = () => { const [gid, date] = b.dataset.took.split('|'); try { cycles.approveSessionNoAtt(gid, date); cycles.markSessionByDate(gid, date, 'normal'); drop(b); toast.success('اتأخذت ✅'); onDone?.(); } catch(e){ toast.error(e.message); } });
      R.querySelectorAll('[data-madeup]').forEach(b => b.onclick = () => { const [gid, date] = b.dataset.madeup.split('|'); openModal({ title: '🔵 تعويضية', bodyHtml: textareaField('ملاحظة التعويض', 'note', '', 2), submitLabel: 'تسجيل', onSubmit: (d, close) => { cycles.markSessionByDate(gid, date, 'madeup', '', d.note); close(true); drop(b); toast.success('تعويضية 🔵'); onDone?.(); } }); });
      R.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => { const [gid, date] = b.dataset.cancel.split('|'); openModal({ title: '🚫 إلغاء', bodyHtml: textField('السبب', 'reason', 'text', '', true), submitLabel: 'إلغاء (+1)', onSubmit: (d, close) => { if(!d.reason) throw new Error('اكتب السبب'); cycles.markSessionByDate(gid, date, 'cancelled', d.reason); close(true); drop(b); toast.info('اتلغت — الطلاب اتبلّغوا'); onDone?.(); } }); });
    } });
}
export function openCountControl({ onDone } = {}){
  const meta = cycles.getMeta();
  openModal({ title: '🎛️ العدّ', bodyHtml: `<div class="efx-field efx-check"><label for="f_active">العدّ شغال</label><input id="f_active" type="checkbox" ${meta.countingActive ? 'checked' : ''}></div>` + textField('من تاريخ', 'since', 'date', meta.countingSince || cycles.isoToday(), true) + `<button class="btn btn-info btn-sm" data-normalize>تطبيع مجموعاتي 🔄</button>`, submitLabel: 'حفظ',
    onOpen: R => R.querySelector('[data-normalize]').onclick = () => { scoped().forEach(g => cycles.normalizeCycles(g)); toast.success('اتطبّعت'); onDone?.(); },
    onSubmit: (d, close, R) => { cycles.setMeta({ countingActive: R.querySelector('#f_active').checked, countingSince: d.since }); scoped().forEach(g => cycles.normalizeCycles(g)); close(true); onDone?.(); } });
}
export function openFreezeModal(gid, { onDone } = {}){
  const g = repo.get('groups', gid);
  openModal({ title: (g.frozen ? '▶️ فك' : '🧊 تجميد') + ' عدّ ' + g.name, bodyHtml: modalNote(g.frozen ? 'هيرجع العدّ التلقائي.' : 'هيوقف العدّ التلقائي للمجموعة.') + textField('السبب', 'reason', 'text', g.freezeReason || ''), submitLabel: g.frozen ? 'فك ▶️' : 'تجميد 🧊', onSubmit: (d, close) => { groups.setFrozen(gid, !g.frozen, d.reason); close(true); onDone?.(); } });
}
export function openRetroDueModal({ studentId, groupId, onDone } = {}){
  const g = repo.get('groups', groupId); const students = studentsOfGroup(groupId);
  openModal({ title: '🧾 مستحق رجعي', wide: true,
    bodyHtml: modalNote('اختار الطالب والدورة، أو «قبل السيستم» للشهور القديمة.') +
      selectField('الطالب', 'studentId', students.map(s => ({ value: s.id, label: s.name + ' · ' + s.code })), studentId || students[0]?.id) +
      selectField('الدورة', 'cycle', [...cycleOpts(g), { value: payments.PRE_SYSTEM, label: 'قبل السيستم' }], cycles.openRangeOf(g).key) +
      textField('المبلغ (ج)', 'amount', 'number', '', true) + textareaField('ملاحظة', 'note', 'شهر أكتوبر قبل السيستم', 2),
    submitLabel: 'إضافة 🧾',
    onSubmit: (d, close, R) => { if(!validateRequired(R)) return; payments.addRetroDue({ studentId: d.studentId, groupId, cycle: d.cycle, preSystem: d.cycle === payments.PRE_SYSTEM, amount: Number(d.amount), note: d.note }); close(true); toast.success('اتضاف 🧾'); onDone?.(); } });
}
export function openLegacyDueModal(args){ return openRetroDueModal(args); }

/* ---------- modern squares editor ---------- */
export function openSquaresEditor(gid, key, { onDone } = {}){
  const g = repo.get('groups', gid);
  const stateLabel = { normal: ['✅', 'اتأخذت', 'ok'], madeup: ['🔵', 'تعويضية', 'info'], cancelled: ['🚫', 'اتلغت', 'bad'], manual: ['✍️', 'يدوي', 'ok'], empty: ['⬜', 'جاية', ''] };
  const render = R => {
    const v = cycles.squaresView(gid, key);
    R.querySelector('#sqCount').innerHTML = `<b class="num">${v.done}</b> / <b class="num">${v.required}</b> · فاضل <b class="num">${v.remaining}</b>`;
    R.querySelector('#sqWarn').value = v.warnAt;
    R.querySelector('#sqList').innerHTML = v.cells.map(c => {
      const [ico, label, cls] = stateLabel[c.state] || stateLabel.normal;
      return `<div class="sqe-row ${c.state}" style="--i:${c.i}">
        <div class="sqe-badge ${cls}">${ico}</div>
        <div class="sqe-main"><b>مربع ${c.i + 1}</b><span class="chip ${cls || 'info'}">${label}</span>
          <div class="hub-muted num">${c.date || 'بدون تاريخ'}</div>
          ${c.reason ? `<div class="sqe-note">سبب: ${esc(c.reason)}</div>` : ''}${c.note ? `<div class="sqe-note">ملاحظة: ${esc(c.note)}</div>` : ''}</div>
        ${c.state === 'empty' ? '' : `<div class="sqe-acts">
          <button class="btn btn-ghost btn-sm" data-edit="${c.i}" title="تعديل">✏️</button>
          <button class="btn btn-danger btn-sm" data-rm="${c.i}" title="حذف">🗑️</button></div>`}
      </div>`;
    }).join('') || '<div class="hub-muted">مفيش مربعات</div>';
    R.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { cycles.removeSquareAt(gid, key, Number(b.dataset.rm)); render(R); onDone?.(); });
    R.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
      const i = Number(b.dataset.edit);
      const c = cycles.squaresView(gid, key).cells[i];
      openModal({ title: '✏️ تعديل مربع ' + (i + 1), wide: true,
        bodyHtml: `<div class="sqe-states">
            <button type="button" class="sqe-state ok ${c.state === 'normal' || c.state === 'manual' ? 'on' : ''}" data-st="normal"><span>✅</span>اتأخذت</button>
            <button type="button" class="sqe-state info ${c.state === 'madeup' ? 'on' : ''}" data-st="madeup"><span>🔵</span>تعويضية</button>
            <button type="button" class="sqe-state bad ${c.state === 'cancelled' ? 'on' : ''}" data-st="cancelled"><span>🚫</span>اتلغت</button></div>` +
          textField('تاريخ الحصة', 'date', 'date', c.date || cycles.isoToday()) +
          textField('السبب (للإلغاء)', 'reason', 'text', c.reason || '') +
          textareaField('ملاحظة التعويض', 'note', 'اتعوضت يوم… لأن…', 2).replace('></textarea>', '>' + esc(c.note || '') + '</textarea>') +
          modalNote('الإلغاء بيزوّد نصاب الدورة +1 وبيبلّغ الطلاب لو الحصة لسه جاية. التعويضية بتتحسب أخضر/أزرق ومبتزودش النصاب.'),
        submitLabel: 'حفظ التعديل',
        onOpen: RR => { let st = c.state === 'manual' ? 'normal' : c.state;
          RR.querySelectorAll('[data-st]').forEach(x => x.onclick = () => { st = x.dataset.st; RR.querySelectorAll('[data-st]').forEach(y => y.classList.toggle('on', y === x)); });
          RR.dataset.st = st;
          RR.querySelectorAll('[data-st]').forEach(x => x.addEventListener('click', () => { RR.dataset.st = x.dataset.st; }));
        },
        onSubmit: (d, close, RR) => {
          const st = RR.dataset.st || 'normal';
          if(st === 'cancelled' && !d.reason) throw new Error('اكتب سبب الإلغاء');
          cycles.setSquareState(gid, key, i, { state: st, date: d.date, reason: d.reason, note: d.note });
          close(true); toast.success('اتعدّل المربع ✅'); render(R); onDone?.();
        } });
    });
  };
  openModal({ title: '✏️ مربعات حصص — ' + g.name, wide: true, submitLabel: false,
    bodyHtml: `<div class="sqe-head"><div><span class="hub-muted">التقدّم</span><div id="sqCount" class="sqe-count"></div></div>
        <div class="sqe-warn"><label>🔔 إنذار الدفع عند المتبقي</label><div><input class="input num" id="sqWarn" type="number" min="0"><button class="btn btn-ghost btn-sm" data-save-warn>💾</button></div></div></div>
      <div class="sqe-add"><input class="input" id="sqDate" type="date" value="${cycles.isoToday()}">
        <button class="btn btn-success btn-sm" data-add="normal">➕ اتأخذت</button>
        <button class="btn btn-info btn-sm" data-add="madeup">🔵 تعويضية</button>
        <button class="btn btn-danger btn-sm" data-add="cancelled">🚫 ملغية</button>
        <button class="btn btn-ghost btn-sm" data-undated>➕ بدون تاريخ</button></div>
      <div class="hub-sub">المربعات</div><div id="sqList" class="sqe-list"></div>`,
    onOpen: R => {
      render(R);
      R.querySelector('[data-save-warn]').onclick = () => { cycles.setCycleSettings(gid, key, { warnAt: Number(R.querySelector('#sqWarn').value) }); toast.success('اتحفظ الإنذار 🔔'); render(R); onDone?.(); };
      R.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
        const d = R.querySelector('#sqDate').value; if(!d) return toast.warning('اختار تاريخ');
        const st = b.dataset.add;
        try { if(st === 'cancelled') cycles.cancelSquare(gid, key, d, 'إضافة يدوية'); else cycles.addDatedSquare(gid, key, d, st); toast.success('اتضاف مربع ✅'); render(R); onDone?.(); }
        catch(e){ toast.error(e.message); }
      });
      R.querySelector('[data-undated]').onclick = () => { cycles.addUndatedSquare(gid, key); render(R); onDone?.(); };
    } });
}
export function openWaQueueModal({ onDone, groupsList } = {}){
  const render = R => {
    const q = wa.listQueue('pending'); const byStudent = new Map();
    for(const m of q){ const k = (m.studentId || m.to) + ':' + m.groupId; if(!byStudent.has(k)) byStudent.set(k, { studentId: m.studentId, groupId: m.groupId, student: null, parent: null }); const e = byStudent.get(k); if(m.role === 'parent') e.parent = m; else e.student = m; }
    const rows = [...byStudent.values()];
    R.querySelector('#wqCount').textContent = q.length;
    R.querySelector('#wqList').innerHTML = rows.length ? rows.map(r => { const s = r.studentId ? repo.get('users', r.studentId) : null;
      return `<div class="hub-line wq-row"><span><b>${esc(s?.name || r.student?.to || '')}</b><div class="hub-muted">${esc(repo.get('groups', r.groupId)?.name || '')}</div></span><span class="hub-row-actions">${r.student ? `<button class="btn btn-success btn-sm" data-open="${esc(r.student.id)}">📱 الطالب</button>` : ''}${r.parent ? `<button class="btn btn-info btn-sm" data-open="${esc(r.parent.id)}">👨‍👩‍👦 ولي الأمر</button>` : ''}<button class="btn btn-ghost btn-sm" data-rm="${esc(r.student?.id || r.parent?.id)}">✕</button></span></div>`; }).join('') : '<div class="empty">📭 فاضي</div>';
    R.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { const m = repo.get('waQueue', b.dataset.open); window.open(wa.waMe(m.to, m.msg), '_blank', 'noopener'); wa.markSent(m.id); render(R); onDone?.(); });
    R.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { wa.removeQueue(b.dataset.rm); render(R); });
  };
  openModal({ title: '📦 طابور واتساب', wide: true, submitLabel: false,
    bodyHtml: modalNote('زرين لكل طالب: الطالب وولي الأمر — رسالة رسالة.') + `<div class="hub-meta">مستني: <span class="chip num" id="wqCount">0</span><button class="btn btn-info btn-sm" data-auto>⚡ تعمير تلقائي</button><button class="btn btn-danger btn-sm" data-clear>مسح</button></div><div id="wqList"></div>`,
    onOpen: R => { render(R); R.querySelector('[data-auto]').onclick = () => { const n = wa.autoQueueOverdue(groupsList || scoped()); toast.success('اتحطّ ' + n + ' ⚡'); render(R); }; R.querySelector('[data-clear]').onclick = () => { wa.clearQueue(); render(R); }; } });
}
export function openSeenReportModal({ groupId } = {}){
  const rows = notify.seenReport({ event: 'payment:reminder', groupId });
  openModal({ title: '👁️ تقرير مشاهدة إشعارات التأخير', wide: true, submitLabel: false,
    bodyHtml: rows.length ? rows.map(r => `<div class="card" style="margin-bottom:10px"><div class="hub-line"><b>${esc(r.notif.title)}</b><span class="chip ${r.seen === r.total ? 'ok' : 'warn'} num">${r.seen}/${r.total}</span></div>${r.rows.map(x => `<div class="hub-line"><span>${esc(x.user.name)}</span>${x.seen ? '<span class="chip ok">👁️ شاف</span>' : '<span class="chip bad">لسه</span>'}</div>`).join('')}</div>`).join('') : '<div class="empty">مفيش إشعارات تأخير لسه</div>' });
}