// View As — enter any real account with a guaranteed safe return path (eduflow_prev_session).
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { ROLE_LABELS } from '../../core/roles.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';

const state = { q: '', role: '' };
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('');
const norm = s => String(s ?? '').toLowerCase().replace(/[\s\-.]/g, '');

export async function mountViewAsHub(el, opts = {}){
  const me = auth.getCurrentUser();
  let list = repo.list('users').filter(u => u.id !== me?.id);
  if(state.role) list = list.filter(u => u.role === state.role);
  const k = norm(state.q);
  if(k) list = list.filter(u => norm(u.name).includes(k) || norm(u.code).includes(k) || String(u.phone || '').includes(k));
  const order = { assistant: 0, teacher: 1, student: 2, parent: 3, admin: 4 };
  list.sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9) || a.name.localeCompare(b.name, 'ar'));
  const origin = auth.viewAsOrigin();

  el.innerHTML = `
    ${origin ? `<div class="va-banner">👁 في جلسة معاينة محفوظة باسم <b>${esc(origin.name)}</b> — <button class="btn btn-ghost btn-sm" data-return>رجوع لحسابي</button></div>` : ''}
    ${modalNote('بتدخل بحساب أي مستخدم حقيقي عشان تشوف اللي بيشوفه بالظبط. جلسة الأدمن بتتحفظ وبترجع بضغطة واحدة من الشريط اللي هيظهر تحت في أي صفحة.')}
    <div class="hub-toolbar">
      <input class="input hub-search" id="vaQ" placeholder="🔎 اسم / كود / موبايل…" value="${esc(state.q)}">
      <select class="input hub-f" id="vaRole"><option value="">كل الأدوار</option>${Object.entries(ROLE_LABELS).map(([r, l]) => `<option value="${r}" ${state.role === r ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div class="hub-meta"><span class="chip num">${list.length}</span> حساب</div>
    </div>
    ${list.length ? `<div class="table-wrap"><table><thead><tr><th>الاسم</th><th>الدور</th><th>الكود</th><th>الموبايل</th><th>الحالة</th><th></th></tr></thead>
      <tbody>${list.map(u => `<tr>
        <td data-th="الاسم"><div class="hub-person"><span class="avatar">${esc(initials(u.name))}</span><div><b>${esc(u.name)}</b><div class="hub-muted">${esc(u.grade || u.subject || '')}</div></div></div></td>
        <td data-th="الدور"><span class="chip">${ROLE_LABELS[u.role] || u.role}</span></td>
        <td data-th="الكود"><span class="num">${esc(u.code || '—')}</span></td>
        <td data-th="الموبايل"><span class="num">${esc(u.phone || '—')}</span></td>
        <td data-th="الحالة">${u.active === false ? '<span class="chip bad">موقوف</span>' : '<span class="chip ok">نشط</span>'}</td>
        <td data-th=""><button class="btn btn-primary btn-sm" data-enter="${esc(u.id)}" ${u.active === false ? 'disabled' : ''}>دخول كـ 👁</button></td>
      </tr>`).join('')}</tbody></table></div>` : '<div class="card empty"><span class="ico">👁</span>مفيش حسابات مطابقة</div>'}`;

  const rerender = () => mountViewAsHub(el, opts);
  let t = 0;
  el.querySelector('#vaQ').oninput = e => { clearTimeout(t); const v = e.target.value; t = setTimeout(() => { state.q = v; rerender(); }, 220); };
  el.querySelector('#vaRole').onchange = e => { state.role = e.target.value; rerender(); };
  el.querySelector('[data-return]')?.addEventListener('click', returnToOrigin);
  el.querySelectorAll('[data-enter]').forEach(b => b.onclick = () => {
    const u = repo.get('users', b.dataset.enter);
    openModal({
      title: '👁 دخول كـ ' + u.name,
      bodyHtml: modalNote(`هتفتح بوابة <b>${ROLE_LABELS[u.role] || u.role}</b> بنفس اللي بيشوفه بالظبط.<br>جلسة الأدمن بتاعك محفوظة وهترجع لها من الشريط أسفل الشاشة.`),
      submitLabel: 'ادخل 👁',
      onSubmit: async (d, close) => {
        close(true);
        try {
          const target = auth.viewAs(u.id);
          const url = auth.routeFor(target.role);
          const ok = await fetch(url, { method: 'HEAD' }).then(r => r.ok).catch(() => false);
          if(ok) location.assign(url);
          else {
            auth.returnFromViewAs();
            toast.info('🚧 بوابة ' + (ROLE_LABELS[target.role] || target.role) + ' لسه بتتبنى — رجّعناك لحسابك');
            rerender();
          }
        } catch(e){ toast.error(e.message); }
      }
    });
  });
}

export function returnToOrigin(){
  try {
    const me = auth.returnFromViewAs();
    toast.success('رجعت لحساب ' + (me?.name || 'الأدمن') + ' ✅');
    location.assign(auth.routeFor(me?.role || 'admin'));
  } catch(e){ toast.error(e.message); }
}