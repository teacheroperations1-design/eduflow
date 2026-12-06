// Registration requests — review/approve (creates student + optional enroll) / reject + link generator.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { pageUrl } from '../../core/paths.js';
import { qrDataURI } from '../../core/qr.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { groupsInScope, enrollStudent } from '../../domain/assignments.js';
import * as requests from '../../domain/requests.js';
import * as wa from '../../domain/whatsapp.js';
import { EduFlowConfig } from '../../core/config.js';

const state = { status: 'pending' };
const allGrades = () => Object.values(EduFlowConfig.educationLevels).flatMap(l => l.grades);

export async function mountRequestsHub(el, opts = {}){
  const groups = groupsInScope(auth.getCurrentUser());
  const all = requests.listRegRequests();
  const list = state.status ? all.filter(r => r.status === state.status) : all;
  const S = { pending: ['warn', 'مستني'], approved: ['ok', 'مقبول'], rejected: ['bad', 'مرفوض'] };
  el.innerHTML = `
    <div class="bd-bar">
      <select class="input hub-f" id="rqStatus"><option value="">كل الحالات</option>${Object.entries(S).map(([k, v]) => `<option value="${k}" ${state.status === k ? 'selected' : ''}>${v[1]}</option>`).join('')}</select>
      <div class="hub-meta" style="flex:1"><span class="chip num">${list.length}</span> طلب · مستني <span class="chip warn num">${all.filter(r => r.status === 'pending').length}</span></div>
      <button class="btn btn-info btn-sm" data-link>🔗 مولّد رابط التسجيل</button>
      <button class="btn btn-primary btn-sm" data-new-req>➕ طلب يدوي</button>
    </div>
    ${list.length ? `<div class="hub-grid">${list.map(r => {
      const [cls, label] = S[r.status] || ['info', r.status];
      return `<div class="card rq-card ${r.status === 'pending' ? 'is-pending' : ''}">
        <div class="hub-ghead"><b>${esc(r.name)}</b><span class="chip ${cls}">${label}</span></div>
        <div class="hub-chips"><span class="chip info">${esc(r.grade || '—')}</span>${r.center ? `<span class="chip">🏢 ${esc(r.center)}</span>` : ''}</div>
        <div class="hub-line"><span>📱 الطالب</span><b class="num">${esc(r.phone)}</b></div>
        <div class="hub-line"><span>👨‍👩‍👦 ولي الأمر</span><b class="num">${esc(r.parentPhone || '—')}</b></div>
        ${r.note ? `<p class="md-summary">${esc(r.note)}</p>` : ''}
        <div class="hub-muted num">${new Date(r.at).toLocaleString('ar-EG')}</div>
        ${r.studentCode ? `<div class="hub-line"><span>اتعمل حساب</span><b class="num">${esc(r.studentCode)}</b></div>` : ''}
        ${r.reason ? `<div class="ob-reply">⛔ ${esc(r.reason)}</div>` : ''}
        <div class="hub-row-actions">
          ${r.status === 'pending' ? `<button class="btn btn-success btn-sm" data-ok="${esc(r.id)}">قبول ✅</button><button class="btn btn-danger btn-sm" data-no="${esc(r.id)}">رفض</button>` : ''}
          <button class="btn btn-ghost btn-sm" data-wa="${esc(r.id)}">💬 تواصل</button>
        </div></div>`;
    }).join('')}</div>` : '<div class="card empty"><span class="ico">📝</span>مفيش طلبات بالحالة دي — ابعت رابط التسجيل للطلاب.</div>'}`;

  const rerender = () => mountRequestsHub(el, opts);
  el.querySelector('#rqStatus').onchange = e => { state.status = e.target.value; rerender(); };
  el.querySelector('[data-link]').onclick = () => linkModal(groups);
  el.querySelector('[data-new-req]').onclick = () => manualModal(groups, rerender);
  el.querySelectorAll('[data-ok]').forEach(b => b.onclick = () => {
    const r = repo.get('requests', b.dataset.ok);
    openModal({
      title: '✅ قبول ' + r.name,
      bodyHtml: modalNote('هيتعمل حساب طالب بكود تلقائي' + (r.parentPhone ? ' وحساب ولي أمر لو مش موجود' : '') + '.') +
        selectField('ضمّه لمجموعة (اختياري)', 'groupId', [{ value: '', label: '— بعدين —' }, ...groups.map(g => ({ value: g.id, label: g.name }))], r.groupId || ''),
      submitLabel: 'قبول وإنشاء',
      onSubmit: (d, close) => {
        const res = requests.approveRegRequest(r.id);
        if(d.groupId) enrollStudent(res.student.id, d.groupId, { source: 'request' });
        close(true); toast.success('اتعمل ' + res.student.name + ' — ' + res.student.code + ' 🎉'); confetti(90); rerender();
      }
    });
  });
  el.querySelectorAll('[data-no]').forEach(b => b.onclick = () => openModal({
    title: 'رفض الطلب', bodyHtml: textField('سبب الرفض', 'reason', 'text', '', true), submitLabel: 'رفض',
    onSubmit: (d, close) => { if(!d.reason) throw new Error('اكتب السبب'); requests.rejectRegRequest(b.dataset.no, d.reason); close(true); toast.info('اترفض الطلب'); rerender(); }
  }));
  el.querySelectorAll('[data-wa]').forEach(b => b.onclick = () => {
    const r = repo.get('requests', b.dataset.wa);
    const msg = r.status === 'approved'
      ? 'أهلاً ' + r.name + ' 🎉 اتقبل طلبك في EduFlow — كودك: ' + (r.studentCode || '') + '. ادخل من صفحة المنصة.'
      : 'أهلاً ' + r.name + ' 👋 بخصوص طلب التسجيل في EduFlow…';
    window.open(wa.waMe(r.phone, msg), '_blank', 'noopener');
    wa.logComposer({ to: r.phone, role: 'student', text: msg, channel: 'single' });
  });
}

function linkModal(groups){
  const base = new URL(pageUrl('register.html'), location.href).href;
  const build = (gid, center) => {
    const u = new URL(base);
    if(gid) u.searchParams.set('group', gid);
    if(center) u.searchParams.set('center', center);
    return u.href;
  };
  openModal({
    title: '🔗 رابط التسجيل', wide: true, submitLabel: false,
    bodyHtml: modalNote('ابعت الرابط للطلاب أو اطبعه QR على باب السنتر. الطالب يملأ الطلب وأنت تراجع هنا.') +
      selectField('مجموعة محددة (اختياري)', 'gid', [{ value: '', label: '— عام —' }, ...groups.map(g => ({ value: g.id, label: g.name }))], '') +
      `<div class="rq-link"><input class="input num" id="rqUrl" value="${esc(base)}" readonly><button class="btn btn-primary btn-sm" data-copy>📋 نسخ</button></div>
       <div class="rq-qr"><img id="rqQr" src="${qrDataURI(base)}" alt="QR"></div>
       <div class="hub-row-actions" style="justify-content:center"><button class="btn btn-ghost btn-sm" data-dl>⬇️ تنزيل QR</button><button class="btn btn-success btn-sm" data-share>💬 واتساب</button></div>`,
    onOpen: R => {
      const input = R.querySelector('#rqUrl'), img = R.querySelector('#rqQr');
      const sync = () => { const url = build(R.querySelector('#f_gid').value, R.querySelector('#f_gid').selectedOptions[0]?.textContent); input.value = url; img.src = qrDataURI(url); };
      R.querySelector('#f_gid').onchange = sync;
      R.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(input.value); toast.success('اتنسخ الرابط 📋'); } catch { input.select(); toast.info('انسخ يدوي'); } };
      R.querySelector('[data-share]').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent('سجّل في EduFlow من هنا 👇\n' + input.value), '_blank', 'noopener');
      R.querySelector('[data-dl]').onclick = () => {
        const svg = decodeURIComponent(img.src.split(',')[1]);
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
        const a = document.createElement('a'); a.href = url; a.download = 'eduflow-register-qr.svg'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1200); toast.success('اتنزّل ⬇️');
      };
    }
  });
}

function manualModal(groups, onDone){
  openModal({
    title: '➕ طلب تسجيل يدوي', wide: true, submitLabel: 'تسجيل الطلب',
    bodyHtml: modalNote('للطالب اللي جه السنتر بنفسه — بيتسجّل كطلب ثم تعتمده.') +
      textField('الاسم ثلاثي', 'name', 'text', '', true) + textField('موبايل الطالب', 'phone', 'tel', '', true) +
      textField('موبايل ولي الأمر', 'parentPhone', 'tel', '') + textField('اسم ولي الأمر', 'parentName', 'text', '') +
      selectField('الصف', 'grade', allGrades(), allGrades()[6]) +
      selectField('المجموعة (اختياري)', 'groupId', [{ value: '', label: '— بعدين —' }, ...groups.map(g => ({ value: g.id, label: g.name }))], '') +
      textareaField('ملاحظة', 'note', '', 2),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      requests.createRegRequest(d);
      close(true); toast.success('اتسجّل الطلب 📝'); onDone?.();
    }
  });
}