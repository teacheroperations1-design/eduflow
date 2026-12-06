// Leaders — assign/manage student leaders, approve their payment reports, review their activity.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { groupsInScope, studentsOfGroup } from '../../domain/assignments.js';
import * as leaders from '../../domain/leaders.js';
import * as groups from '../../domain/groups.js';
import { openStudentDetail } from '../users/student-detail.js';
import { openPayModal } from '../ledger/ledger-modals.js';

const state = { tab: 'leaders' };

export async function mountLeadersHub(el, opts = {}){
  const gs = groupsInScope(auth.getCurrentUser());
  const gids = new Set(gs.map(g => g.id));
  const payments = leaders.listLeaderPayments().filter(p => gids.has(p.groupId));
  const pending = payments.filter(p => p.status === 'pending');
  const tabs = [['leaders', '👑 الليدرز'], ['payments', '💰 بلاغات الدفع'], ['activity', '📊 النشاط']];
  el.innerHTML = `<div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}${t === 'payments' && pending.length ? ' <span class="badge num">' + pending.length + '</span>' : ''}</button>`).join('')}</div></div><div id="ldBody"></div>`;
  const rerender = () => mountLeadersHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  const body = el.querySelector('#ldBody');
  if(state.tab === 'leaders') renderLeaders(body, gs, rerender);
  else if(state.tab === 'payments') renderPayments(body, payments, rerender);
  else renderActivity(body, gs);
}

function renderLeaders(body, gs, rerender){
  const withLeader = gs.filter(g => g.leaderId);
  body.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><span class="ico">👑</span><div class="v num">${withLeader.length}</div><div class="l">مجموعة عليها ليدر</div></div>
      <div class="kpi"><span class="ico">🗂️</span><div class="v num">${gs.length - withLeader.length}</div><div class="l">من غير ليدر</div></div>
      <div class="kpi"><span class="ico">📋</span><div class="v num">${repo.query('classPosts', p => p.byLeader && gs.some(g => g.id === p.groupId)).length}</div><div class="l">سبورة من ليدر</div></div>
    </div>
    ${modalNote('الليدر طالب من المجموعة: يرصد حضور <b>مستني اعتمادك</b>، يبلّغ دفعات، وينشر سبورة (+5 نقاط).')}
    <div class="card as-inbox">${gs.length ? gs.map(g => {
      const lead = g.leaderId ? repo.get('users', g.leaderId) : null;
      return `<div class="as-irow"><div><b>${esc(g.name)}</b>
        <div class="hub-muted">${lead ? '👑 ' + esc(lead.name) + ' · <span class="num">' + esc(lead.code || '') + '</span>' : 'مفيش ليدر · <span class="num">' + (g.studentIds || []).length + '</span> طالب'}</div></div>
        <div class="hub-row-actions">
          ${lead ? `<button class="btn btn-ghost btn-sm" data-detail="${esc(lead.id)}">ملف الطالب</button>` : ''}
          <button class="btn btn-primary btn-sm" data-assign="${esc(g.id)}">${lead ? 'تغيير' : 'تعيين ليدر'}</button>
          ${lead ? `<button class="btn btn-danger btn-sm" data-unassign="${esc(g.id)}">إلغاء</button>` : ''}
        </div></div>`;
    }).join('') : '<div class="empty"><span class="ico">🗂️</span>مفيش مجموعات</div>'}</div>`;
  body.querySelectorAll('[data-assign]').forEach(b => b.onclick = () => {
    const g = repo.get('groups', b.dataset.assign);
    const members = studentsOfGroup(g.id);
    if(!members.length){ toast.warning('ضمّ طلاب للمجموعة الأول'); return; }
    openModal({
      title: '👑 ليدر ' + g.name,
      bodyHtml: selectField('الطالب', 'sid', [{ value: '', label: '— من غير —' }, ...members.map(s => ({ value: s.id, label: s.name + ' · ' + s.code }))], g.leaderId || ''),
      submitLabel: 'حفظ',
      onSubmit: (d, close) => { groups.setLeader(g.id, d.sid || null); close(true); toast.success('اتحدّث الليدر 👑'); confetti(60); rerender(); }
    });
  });
  body.querySelectorAll('[data-unassign]').forEach(b => b.onclick = () => { groups.setLeader(b.dataset.unassign, null); toast.info('اتشال الليدر'); rerender(); });
  body.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => openStudentDetail(b.dataset.detail, { onChanged: rerender }));
}

function renderPayments(body, payments, rerender){
  const S = { pending: ['warn', 'مستني'], approved: ['ok', 'اتسجّل'], rejected: ['bad', 'مرفوض'] };
  body.innerHTML = payments.length ? `<div class="card as-inbox">${payments.map(p => {
    const [cls, label] = S[p.status] || ['info', p.status];
    const student = repo.get('users', p.studentId), reporter = repo.get('users', p.reportedBy), g = repo.get('groups', p.groupId);
    return `<div class="as-irow"><div><b>${esc(student?.name || 'طالب')} — <span class="num">${p.amount}</span> ج</b>
      <div class="hub-muted">${esc(g?.name || '')} · بلّغ: ${esc(reporter?.name || '—')} · <span class="num">${new Date(p.at).toLocaleString('ar-EG')}</span>${p.note ? ' · ' + esc(p.note) : ''}</div></div>
      <div class="hub-row-actions"><span class="chip ${cls}">${label}</span>
        ${p.status === 'pending' ? `<button class="btn btn-success btn-sm" data-ok="${esc(p.id)}">تسجيل الدفعة 💰</button>
          <button class="btn btn-ghost btn-sm" data-edit="${esc(p.id)}">تعديل المبلغ</button>
          <button class="btn btn-danger btn-sm" data-no="${esc(p.id)}">رفض</button>` : ''}
      </div></div>`;
  }).join('')}</div>` : '<div class="card empty"><span class="ico">💰</span>مفيش بلاغات دفعات من الليدرز</div>';
  body.querySelectorAll('[data-ok]').forEach(b => b.onclick = () => {
    try { leaders.approveLeaderPayment(b.dataset.ok); toast.success('اتسجلت الدفعة ✅'); confetti(70); rerender(); }
    catch(e){ toast.error(e.message); }
  });
  body.querySelectorAll('[data-no]').forEach(b => b.onclick = () => openModal({
    title: 'رفض البلاغ', bodyHtml: textField('سبب الرفض', 'reason', 'text', '', true), submitLabel: 'رفض',
    onSubmit: (d, close) => { if(!d.reason) throw new Error('اكتب السبب'); leaders.rejectLeaderPayment(b.dataset.no, d.reason); close(true); toast.info('اترفض البلاغ'); rerender(); }
  }));
  body.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
    const p = repo.get('leaderPayments', b.dataset.edit);
    openPayModal({ studentId: p.studentId, groupId: p.groupId, onDone: () => { leaders.approveLeaderPayment(p.id); toast.success('اتسجّل بالبلاغ ✅'); rerender(); } });
  });
}

function renderActivity(body, gs){
  const gids = new Set(gs.map(g => g.id));
  const rows = gs.filter(g => g.leaderId).map(g => {
    const sid = g.leaderId;
    const att = repo.query('attendance', a => a.groupId === g.id && a.submittedBy === sid).length;
    const posts = repo.query('classPosts', p => p.groupId === g.id && p.byLeader).length;
    const pays = repo.query('leaderPayments', p => p.groupId === g.id && p.reportedBy === sid);
    return { g, s: repo.get('users', sid), att, posts, pays: pays.length, approved: pays.filter(p => p.status === 'approved').length };
  });
  body.innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>الليدر</th><th>المجموعة</th><th>رصد حضور</th><th>سبورات</th><th>بلاغات</th><th>مقبولة</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td data-th="الليدر"><b>${esc(r.s?.name || '—')}</b></td><td data-th="المجموعة">${esc(r.g.name)}</td>
      <td data-th="رصد" class="num">${r.att}</td><td data-th="سبورات" class="num">${r.posts}</td>
      <td data-th="بلاغات" class="num">${r.pays}</td><td data-th="مقبولة" class="num">${r.approved}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="card empty"><span class="ico">📊</span>عيّن ليدر الأول عشان تشوف نشاطه</div>';
}