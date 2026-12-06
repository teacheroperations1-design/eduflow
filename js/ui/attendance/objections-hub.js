// Objections desk — attendance / payment / fault disputes with REAL actions:
// accept attendance → rewrites the record + approves + green square
// accept payment   → records the payment
// accept fault     → opens the group editor
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML } from '../components/people.js';
import { groupsInScope } from '../../domain/assignments.js';
import * as attendance from '../../domain/attendance.js';
import * as payments from '../../domain/payments.js';
import * as cycles from '../../domain/cycles.js';

const state = { tab: 'pending', type: '' };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const TYPE = { attendance: ['📸', 'حضور'], payment: ['💵', 'دفعة'], group: ['⚠️', 'عطل'], grade: ['📊', 'درجة'] };
const dt = t => new Date(t || 0).toLocaleString('ar-EG', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function teamOf(g){ const t = repo.get('users', g?.teacherId); return t?.name ? 'تيم ' + t.name : 'تيم الأستاذ'; }
function scoped(user){
  const ids = new Set(groupsInScope(user).map(g => g.id));
  return repo.list('disputes').filter(d => user?.role === 'admin' || ids.has(d.groupId)).sort((a, b) => (b.at || 0) - (a.at || 0));
}
function notifyStudent(d, title, message, type){
  const id = 'nt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  repo.set('notifications', id, { id, targetUserId: d.studentId, title, message, type, priority: 'high',
    meta: { event: 'dispute:resolved', refId: d.id, groupId: d.groupId, section: 'home' }, read: false, reads: {}, at: Date.now() });
}
export async function mountObjectionsHub(el, opts = {}){
  const user = auth.getCurrentUser();
  const all = scoped(user);
  const readOnly = user?.role === 'admin';
  let rows = all;
  if(state.tab !== 'all') rows = rows.filter(d => d.status === state.tab);
  if(state.type) rows = rows.filter(d => d.type === state.type);
  const counts = { pending: all.filter(d => d.status === 'pending').length, accepted: all.filter(d => d.status === 'accepted').length, rejected: all.filter(d => d.status === 'rejected').length };
  const tabs = [['pending', '⏳ مستنية', counts.pending], ['accepted', '✅ مقبولة', counts.accepted], ['rejected', '❌ مرفوضة', counts.rejected], ['all', 'الكل', all.length]];
  el.innerHTML = `
    <div class="pg-head"><div><h2>⚖️ الاعتراضات والبلاغات</h2><p class="pg-sub">حضور · دفعات · أعطال المجموعات — القبول بيطبّق الإصلاح فعلياً</p></div></div>
    <div class="bd-bar">
      <div class="tabs">${tabs.map(([t, l, n]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}${n ? ' <span class="badge num">' + n + '</span>' : ''}</button>`).join('')}</div>
      <select class="input hub-f" id="obType"><option value="">كل الأنواع</option>${Object.entries(TYPE).map(([k, v]) => `<option value="${k}" ${state.type === k ? 'selected' : ''}>${v[0]} ${v[1]}</option>`).join('')}</select>
    </div>
    ${rows.length ? `<div class="ob-grid">${rows.map(d => {
      const s = repo.get('users', d.studentId);
      const g = repo.get('groups', d.groupId);
      const [ico, label] = TYPE[d.type] || ['📝', d.type];
      const att = d.type === 'attendance' ? attendance.attendanceFor(d.groupId, d.date) : null;
      const rec = att ? (att.records || []).find(r => r.studentId === d.studentId) : null;
      return `<div class="card ob-card ${d.status}">
        <div class="ob-head"><span class="ob-ico">${ico}</span>
          <div class="ob-main"><b>${esc(label)} — ${esc(d.studentName || s?.name || '')}</b>
            <div class="hub-muted">${esc(d.groupName || g?.name || '')} · <span class="num">${esc(d.date || '')}</span> · ${dt(d.at)}</div></div>
          <span class="chip ${d.status === 'pending' ? 'warn' : d.status === 'accepted' ? 'ok' : 'bad'}">${d.status === 'pending' ? '⏳ مستني' : d.status === 'accepted' ? '✅ مقبول' : '❌ مرفوض'}</span></div>
        <div class="ob-reason">${esc(d.reason || '')}</div>
        ${d.type === 'attendance' ? `<div class="ob-meta">الحالة الحالية: <b class="${rec?.status === 'absent' ? 'ld-rem' : 'ah-net'}">${rec ? (rec.status === 'absent' ? '❌ غايب' : '✅ حاضر') : 'مفيش سجل'}</b>${att ? ' · ' + (att.status === 'approved' ? 'معتمد' : 'مستني اعتماد') : ''}</div>` : ''}
        ${d.type === 'payment' ? `<div class="ob-meta">المبلغ المبلّغ: <b class="num">${fmt(d.amount)} ج</b> · ${esc(String(d.cycle || '').replace('cycle-', 'دورة '))} · دفعت لـ${esc(d.paidTo === 'leader' ? 'الليدر' : d.paidTo === 'online' ? 'أونلاين' : 'السنتر')}${d.note ? ' · ' + esc(d.note) : ''}</div>` : ''}
        ${d.reply ? `<div class="ob-reply"><b>الرد:</b> ${esc(d.reply)}${d.applied ? ' · <span class="ah-net">' + esc(d.applied) + '</span>' : ''}</div>` : ''}
        ${d.status === 'pending' && !readOnly ? `<div class="ob-acts">
          <button class="btn btn-success btn-sm" data-accept="${esc(d.id)}">✅ قبول وتطبيق</button>
          <button class="btn btn-danger btn-sm" data-reject="${esc(d.id)}">❌ رفض</button>
          ${d.type === 'group' ? `<button class="btn btn-ghost btn-sm" data-fix-group="${esc(d.groupId)}">✏️ صلّح المجموعة</button>` : ''}
          ${s?.phone || s?.parentPhone ? `<button class="btn btn-ghost btn-sm" data-call="${esc(s.id)}">💬 كلّمه</button>` : ''}
        </div>` : ''}
      </div>`;
    }).join('')}</div>` : '<div class="card empty"><span class="ico">🎉</span>مفيش اعتراضات في التبويب ده</div>'}`;

  const rerender = () => mountObjectionsHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  el.querySelector('#obType').onchange = e => { state.type = e.target.value; rerender(); };
  el.querySelectorAll('[data-accept]').forEach(b => b.onclick = () => acceptModal(b.dataset.accept, rerender));
  el.querySelectorAll('[data-reject]').forEach(b => b.onclick = () => {
    const d = repo.get('disputes', b.dataset.reject);
    openModal({ title: '❌ رفض الاعتراض', bodyHtml: modalNote('اكتب سبب واضح عشان الطالب يفهم.') + textareaField('السبب', 'reply', 'مثال: راجعنا الدفتر وملقيناش حضورك…', 3, true), submitLabel: 'ارفض',
      onSubmit: (dd, close, R) => { if(!validateRequired(R)) return;
        repo.set('disputes', d.id, { ...d, status: 'rejected', reply: dd.reply, resolvedBy: user.id, resolvedByName: user.name, resolvedAt: Date.now() });
        notifyStudent(d, '❌ اعتراضك اترفض', dd.reply, 'warning');
        close(true); toast.info('اترفض'); rerender(); } });
  });
  el.querySelectorAll('[data-fix-group]').forEach(b => b.onclick = async () => {
    try { const m = await import('../groups/groups-hub.js'); m.openGroupEditor({ id: b.dataset.fixGroup, onDone: rerender }); }
    catch { location.hash = '#groups'; }
  });
  el.querySelectorAll('[data-call]').forEach(b => b.onclick = async () => {
    const s = repo.get('users', b.dataset.call);
    try { const m = await import('../components/people.js'); m.openMessageChooser(s, {}); }
    catch { const ph = String(s?.phone || s?.parentPhone || '').replace(/\D/g, ''); if(ph) window.open('https://wa.me/' + (ph.startsWith('0') ? '2' + ph : ph), '_blank', 'noopener'); }
  });
}
function acceptModal(id, onDone){
  const user = auth.getCurrentUser();
  const d = repo.get('disputes', id);
  const g = repo.get('groups', d.groupId);
  const isAtt = d.type === 'attendance', isPay = d.type === 'payment';
  openModal({
    title: '✅ قبول — ' + (TYPE[d.type]?.[1] || ''), wide: true, submitLabel: 'اقبل وطبّق ✅',
    bodyHtml: modalNote(isAtt ? 'هيتم تعديل سجل الحصة لـ<b>حاضر</b> واعتماده، والمربع هيبقى أخضر، والطالب هياخد نقاط الحضور.'
      : isPay ? 'هيتم <b>تسجيل الدفعة</b> بمبلغ <b class="num">' + fmt(d.amount) + '</b> ج عن ' + String(d.cycle || '').replace('cycle-', 'دورة ') + '.'
      : 'هيتم تعليم البلاغ مقبول — صلّح بيانات المجموعة من زر «صلّح المجموعة».') +
      (isAtt ? `<div class="efx-field efx-check"><label for="obMark">علّم الطالب حاضر</label><input id="obMark" type="checkbox" checked></div>` : '') +
      (isPay ? `<div class="efx-field efx-check"><label for="obPay">سجّل الدفعة</label><input id="obPay" type="checkbox" checked></div>` : '') +
      textareaField('رد للطالب (اختياري)', 'reply', 'راجعنا الدفتر وتأكدنا…', 2),
    onSubmit: (dd, close, R) => {
      let applied = '';
      if(isAtt && R.querySelector('#obMark')?.checked){
        const att = attendance.attendanceFor(d.groupId, d.date);
        const records = att?.records?.length
          ? att.records.map(r => r.studentId === d.studentId ? { ...r, status: 'present', via: 'dispute', by: user.id, at: Date.now() } : r)
          : [{ studentId: d.studentId, status: 'present', via: 'dispute', by: user.id, at: Date.now() }];
        const doc = attendance.saveManualAttendance({ groupId: d.groupId, date: d.date, records, by: user.id, source: 'dispute', status: 'approved', via: 'dispute' });
        try { attendance.approveAttendance(doc.id, user.id); } catch {}
        try { cycles.stampDate(d.groupId, d.date, 'normal'); } catch { try { cycles.markSessionByDate(d.groupId, d.date, 'normal'); } catch {} }
        applied = 'اتعدّل الحضور لحاضر ✅';
      } else if(isPay && R.querySelector('#obPay')?.checked){
        payments.recordPayment({ studentId: d.studentId, groupId: d.groupId, cycle: d.cycle, amount: Number(d.amount), date: d.date, note: 'اعتراض مقبول — ' + (d.note || d.paidTo || ''), by: user.id });
        applied = 'اتسجّلت الدفعة ' + fmt(d.amount) + ' ج ✅';
      } else if(d.type === 'group'){ applied = 'اتقبل البلاغ'; }
      repo.set('disputes', id, { ...d, status: 'accepted', reply: dd.reply || '', applied, resolvedBy: user.id, resolvedByName: user.name, resolvedAt: Date.now() });
      notifyStudent(d, '✅ اعتراضك اتقبل', (g?.name || '') + (applied ? ' · ' + applied : '') + (dd.reply ? ' · ' + dd.reply : ''), 'success');
      close(true); confetti(80); toast.success(applied || 'اتقبل ✅'); onDone?.();
    }
  });
}