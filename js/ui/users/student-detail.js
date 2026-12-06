// Quick student modal → full profile, parent report, latest receipt, and sibling-platform handoff.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { pageUrl } from '../../core/paths.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { avatarHTML, openMessageChooser } from '../components/people.js';
import { can } from '../../domain/permissions.js';
import { groupsInScope, groupsOfStudent, enrollStudent, unenrollStudent } from '../../domain/assignments.js';
import * as points from '../../domain/points.js';
import * as attendance from '../../domain/attendance.js';
import * as payments from '../../domain/payments.js';
import * as profile from '../../domain/profile.js';
import { platformActionsHTML, bindPlatformActions } from '../family/platform-links.js';

export function profileUrl(sid){ return pageUrl('student-profile.html') + '?id=' + encodeURIComponent(sid); }
export function reportUrl(sid){ return pageUrl('report.html') + '?student=' + encodeURIComponent(sid); }
export function ticketUrl(pid){ return pageUrl('ticket.html') + '?payment=' + encodeURIComponent(pid); }
export function openStudentProfilePage(sid){ window.open(profileUrl(sid), '_blank', 'noopener'); }
const digits = s => String(s ?? '').replace(/\D/g, '');
const siblingsOf = u => { const p = digits(u.parentPhone).slice(-10); return p.length < 10 ? [] : repo.query('users', x => x.role === 'student' && x.id !== u.id && digits(x.parentPhone).slice(-10) === p); };
const fmt = n => Number(n || 0).toLocaleString('en-US');

export function detailHTML(sid){
  const u = repo.get('users', sid);
  if(!u) return '<div class="empty">الطالب مش موجود</div>';
  const editable = can(auth.getCurrentUser(), 'studentUpdate');
  const gs = groupsOfStudent(sid);
  const scoped = groupsInScope(auth.getCurrentUser());
  const mine = gs.filter(g => scoped.some(x => x.id === g.id));
  const others = scoped.filter(g => !(g.studentIds || []).includes(sid));
  const all = attendance.studentAllStats(sid);
  const sib = siblingsOf(u);
  const dues = mine.map(g => ({ g, rows: payments.dueMonths(sid, g).filter(m => m.rem > 0) }));
  const totalDue = dues.reduce((s, d) => s + d.rows.reduce((x, m) => x + m.rem, 0), 0);
  const lastPay = repo.query('payments', p => p.studentId === sid).sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  return `
    <div class="ud-head">${avatarHTML(u, { size: 56 })}
      <div style="flex:1;min-width:0"><b style="font-size:17px">${esc(u.name)}</b>
        <div class="hub-muted">${esc(u.grade || '—')} · <span class="num">${esc(u.code || '')}</span></div>
        <div class="hub-chips" style="margin-top:6px"><span class="chip">✨ <b class="num">${points.pointsBalance(sid)}</b></span><span class="chip info">📸 <b class="num">${all.pct}%</b></span><span class="chip ok">🔥 <b class="num">${attendance.studentStreak(sid)}</b></span><span class="chip ${totalDue ? 'warn' : 'ok'}">💰 <b class="num">${fmt(totalDue)}</b> ج</span></div></div></div>
    <a class="btn btn-primary" href="${profileUrl(sid)}" target="_blank" rel="noopener" style="width:100%;margin-bottom:8px;padding:12px">📂 افتح الملف المفصّل الكامل ↗</a>
    <div class="ud-actions" style="margin-bottom:8px">
      <a class="btn btn-ghost btn-sm" href="${reportUrl(sid)}" target="_blank" rel="noopener">📄 تقرير ولي الأمر</a>
      ${lastPay ? `<a class="btn btn-ghost btn-sm" href="${ticketUrl(lastPay.id)}" target="_blank" rel="noopener">🧾 آخر إيصال</a>` : ''}
      <button class="btn btn-ghost btn-sm" data-ud-msg>💬 رسالة</button>
      ${editable ? '<button class="btn btn-ghost btn-sm" data-ud-edit>✏️ تعديل</button>' : ''}
    </div>
    ${platformActionsHTML(u)}
    ${modalNote(`<b>📱</b> <span class="num">${esc(u.phone || '—')}</span> · <b>ولي الأمر:</b> ${esc(u.parentName || '—')} <span class="num">${esc(u.parentPhone || '—')}</span><br><b>🏫</b> ${esc(u.school || '—')} · <b>البروفايل</b> <span class="num">${profile.completion(u)}%</span>${u.requestId || u.source === 'link' ? '<br><b>🔗 سجّل عن طريق رابط التسجيل</b>' : ''}${u.legacyCode ? '<br><b>🕰️ كود قديم:</b> <span class="num">' + esc(u.legacyCode) + '</span>' : ''}`)}
    ${sib.length ? '<div class="hub-sub">👨‍👩‍👧 الإخوة</div>' + sib.map(s => `<div class="hub-line"><span>${esc(s.name)}</span><span class="num hub-code">${esc(s.code)}</span></div>`).join('') : ''}
    <div class="hub-sub">🗂️ المجموعات والمستحقات</div>
    ${mine.length ? mine.map(g => { const rows = payments.dueMonths(sid, g).filter(m => m.rem > 0);
      return `<div class="ud-group"><div class="hub-line"><b>${esc(g.name)}</b>${editable ? `<button class="btn btn-ghost btn-sm" data-ud-unenroll="${esc(g.id)}">إزالة</button>` : ''}</div>
        ${rows.length ? rows.map(m => `<div class="hub-line hub-muted"><span class="num">${m.month}</span><span>متبقي <b class="num">${fmt(m.rem)}</b> ج ${m.overdue ? '<span class="chip bad">متأخر</span>' : ''}</span></div>`).join('') : '<div class="hub-muted">خالص 🎉</div>'}</div>`; }).join('') : '<div class="hub-muted">مش متسجّل في مجموعات في نطاقك</div>'}
    ${editable && others.length ? `<div class="hub-add-group"><select class="input" id="udGroup">${others.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select><button class="btn btn-primary btn-sm" data-ud-enroll>ضمّ ➕</button></div>` : ''}`;
}
function bind(R, sid, onChanged){
  const u = repo.get('users', sid); if(!u) return;
  const refresh = () => { const b = R.querySelector('.efx-body') || R; b.innerHTML = detailHTML(sid); bind(R, sid, onChanged); };
  bindPlatformActions(R, onChanged);
  R.querySelector('[data-ud-msg]')?.addEventListener('click', () => openMessageChooser(u, { groupId: groupsOfStudent(sid)[0]?.id || null }));
  R.querySelector('[data-ud-edit]')?.addEventListener('click', async () => { const m = await import('./students-hub.js'); m.openStudentEditor({ id: sid, onDone: () => { onChanged?.(); refresh(); } }); });
  R.querySelector('[data-ud-enroll]')?.addEventListener('click', () => { try { enrollStudent(sid, R.querySelector('#udGroup').value); toast.success('اتضمّ ✅'); onChanged?.(); refresh(); } catch(e){ toast.error(e.message); } });
  R.querySelectorAll('[data-ud-unenroll]').forEach(b => b.onclick = () => { try { unenrollStudent(sid, b.dataset.udUnenroll); toast.info('اتشال'); onChanged?.(); refresh(); } catch(e){ toast.error(e.message); } });
}
export function openStudentDetail(sid, { onChanged } = {}){
  openModal({ title: '👤 ملف الطالب', wide: true, submitLabel: false, bodyHtml: detailHTML(sid), onOpen: R => bind(R, sid, onChanged) });
}
export async function mountStudentDetail(el, sid, { onChanged } = {}){
  el.innerHTML = `<div class="card ud-card">${detailHTML(sid)}</div>`;
  bind(el, sid, onChanged);
}