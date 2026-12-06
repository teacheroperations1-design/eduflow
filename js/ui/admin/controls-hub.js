// Control desk — rewards, freeze (admin: platform/teacher · assistant: groups), fresh start, security.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, paintAvatars } from '../components/people.js';
import * as ctl from '../../domain/admin-controls.js';
import { imageStats } from '../../core/images.js';
import { groupsInScope } from '../../domain/assignments.js';
import { countAll, reveal, bag } from '../components/motion.js';

const CSS = `
.ct{--a:#7b7bf3;--b:#a5a5ff;display:flex;flex-direction:column;gap:14px;font-family:var(--font-ar,'Cairo',sans-serif)}
.ct *{box-sizing:border-box}
.ct-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:3px;scrollbar-width:none}
.ct-tabs::-webkit-scrollbar{display:none}
.ct-tab{flex:none;padding:10px 17px;border-radius:99px;border:1px solid var(--border,rgba(148,163,184,.2));background:var(--surface-solid,#0f172a);color:var(--text-2,#cbd5e1);font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;transition:.16s}
.ct-tab.on{background:linear-gradient(135deg,var(--a),#6d6df2);color:#fff;border-color:transparent}
.ct-card{background:var(--surface,rgba(30,41,59,.55));border:1px solid var(--border,rgba(148,163,184,.18));border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:11px}
.ct-head{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.ct-head b{flex:1;min-width:130px;font-size:15px;font-weight:900}
.ct-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:12px}
.ct-rw{display:flex;align-items:center;gap:10px;padding:11px 13px;border:1px solid var(--border,rgba(148,163,184,.16));border-radius:12px;background:var(--surface-solid,#0f172a);flex-wrap:wrap}
.ct-rw .n{flex:1;min-width:120px}
.ct-rw .n b{display:block;font-size:12.5px;line-height:1.4}
.ct-rw .n small{display:block;font-size:9.5px;color:var(--muted,#94a3b8);margin-top:2px}
.ct-rw input[type=number]{width:70px;padding:7px 9px;border-radius:9px;border:1px solid var(--border);background:var(--input-bg,rgba(15,23,42,.6));color:var(--text);font-family:var(--font-en);font-size:14px;font-weight:800;text-align:center}
.ct-sw{position:relative;width:44px;height:25px;flex:none}
.ct-sw input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer;z-index:2}
.ct-sw i{position:absolute;inset:0;border-radius:99px;background:rgba(148,163,184,.3);transition:.2s}
.ct-sw i::after{content:"";position:absolute;top:3px;inset-inline-start:3px;width:19px;height:19px;border-radius:50%;background:#fff;transition:.2s}
.ct-sw input:checked + i{background:linear-gradient(135deg,#22c55e,#16a34a)}
.ct-sw input:checked + i::after{inset-inline-start:22px}
.ct-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:10px 15px;border-radius:11px;border:none;background:linear-gradient(135deg,var(--a),#6d6df2);color:#fff;font-family:inherit;font-size:12px;font-weight:800;cursor:pointer;transition:.16s}
.ct-btn:hover{transform:translateY(-2px);box-shadow:0 9px 22px rgba(123,123,243,.3)}
.ct-btn.gh{background:var(--surface-solid,#0f172a);border:1px solid var(--border,rgba(148,163,184,.24));color:var(--text-2,#cbd5e1)}
.ct-btn.ok{background:linear-gradient(135deg,#22c55e,#16a34a)}
.ct-btn.bd{background:linear-gradient(135deg,#ef4444,#dc2626)}
.ct-btn.wn{background:linear-gradient(135deg,#f59e0b,#d97706)}
.ct-acts{display:flex;gap:8px;flex-wrap:wrap}
.ct-acts .ct-btn{flex:1 1 auto;min-width:120px}
.ct-note{border-radius:12px;padding:11px 14px;font-size:11.5px;line-height:1.8;background:rgba(59,130,246,.09);border:1px solid rgba(59,130,246,.3);color:var(--text-2,#cbd5e1)}
.ct-note.wn{background:rgba(245,158,11,.1);border-color:rgba(245,158,11,.35)}
.ct-note.bd{background:rgba(239,68,68,.09);border-color:rgba(239,68,68,.35)}
.ct-note.ok{background:rgba(34,197,94,.09);border-color:rgba(34,197,94,.32)}
.ct-chk{display:flex;align-items:flex-start;gap:10px;padding:11px 13px;border:1px solid var(--border,rgba(148,163,184,.16));border-radius:12px;background:var(--surface-solid,#0f172a);cursor:pointer;transition:.15s}
.ct-chk:hover{border-color:var(--a)}
.ct-chk.on{border-color:rgba(59,130,246,.5);background:rgba(59,130,246,.07)}
.ct-chk input{width:18px;height:18px;accent-color:#3b82f6;flex:none;margin-top:2px}
.ct-chk .n{flex:1;min-width:0}
.ct-chk b{display:block;font-size:12.5px;line-height:1.4}
.ct-chk small{display:block;font-size:10px;color:var(--muted,#94a3b8);margin-top:2px;line-height:1.5}
.ct-chk .cnt{font-family:var(--font-en);font-size:14px;font-weight:800;color:#f59e0b;flex:none}
.ct-risk{font-size:8.5px;font-weight:800;padding:2px 7px;border-radius:99px;flex:none}
.ct-risk.critical{background:rgba(239,68,68,.2);color:#ef4444}
.ct-risk.high{background:rgba(245,158,11,.2);color:#f59e0b}
.ct-risk.medium{background:rgba(59,130,246,.2);color:#60a5fa}
.ct-risk.low{background:rgba(148,163,184,.2);color:#94a3b8}
.ct-line{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px dashed var(--border,rgba(148,163,184,.18));font-size:12px;flex-wrap:wrap}
.ct-line:last-child{border:none}
.ct-line span{color:var(--muted,#94a3b8);font-weight:700}
.ct-line b{font-family:var(--font-en);font-weight:800}
.ct-fz{display:flex;align-items:center;gap:12px;padding:15px;border-radius:15px;flex-wrap:wrap}
.ct-fz.on{background:linear-gradient(135deg,rgba(59,130,246,.16),rgba(34,211,238,.07));border:1px solid rgba(59,130,246,.4)}
.ct-fz.off{background:var(--surface-solid,#0f172a);border:1px solid var(--border)}
.ct-fz .ic{font-size:30px;flex:none}
.ct-fz .tx{flex:1;min-width:160px}
.ct-fz b{display:block;font-size:15px;font-weight:900}
.ct-fz small{display:block;font-size:11px;color:var(--muted,#94a3b8);margin-top:3px;line-height:1.6}
.ct-code{width:100%;min-height:170px;font-family:var(--font-en);font-size:11px;line-height:1.65;direction:ltr;text-align:left;background:var(--surface-solid,#0f172a);border:1px solid var(--border);border-radius:11px;padding:12px;color:var(--text-2);resize:vertical}
.ct-pick{max-height:40vh;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding-inline-end:4px;scrollbar-width:thin;scrollbar-color:#7b7bf3 rgba(123,123,243,.08)}
.ct-pick::-webkit-scrollbar{width:8px}
.ct-pick::-webkit-scrollbar-track{background:rgba(123,123,243,.08);border-radius:99px}
.ct-pick::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#7b7bf3,#a5a5ff);border-radius:99px}
.ct-prow{display:flex;align-items:center;gap:9px;padding:9px 11px;border:1px solid var(--border,rgba(148,163,184,.16));border-radius:10px;background:var(--surface-solid,#0f172a);cursor:pointer;font-size:12px}
.ct-prow input{width:17px;height:17px;accent-color:#7b7bf3;flex:none}
@media (max-width:640px){.ct-grid{grid-template-columns:1fr}.ct-acts .ct-btn{flex:1 1 calc(50% - 4px);min-width:0}}
`;
function css(){ if(document.getElementById('ctCss')) return; const s = document.createElement('style'); s.id = 'ctCss'; s.textContent = CSS; document.head.appendChild(s); }
const state = { tab: 'rewards', wipe: [] };
const fmt = n => Number(n || 0).toLocaleString('en-US');
let fx = bag();
const MODE_AR = { once: 'مرة واحدة', daily: 'كل يوم', weekly: 'كل أسبوع', yearly: 'كل سنة', perRef: 'لكل حدث' };

export async function mountControlsHub(el, opts = {}){
  css(); fx.dispose(); fx = bag();
  const isAdmin = auth.getCurrentUser()?.role === 'admin';
  const tabs = isAdmin
    ? [['rewards', '🎁 النقاط'], ['freeze', '🧊 تجميد الترم'], ['fresh', '🧹 ابدأ على نضافة'], ['security', '🛡️ الأمان']]
    : [['freeze', '🧊 تجميد المجموعات']];
  if(!tabs.some(t => t[0] === state.tab)) state.tab = tabs[0][0];
  el.innerHTML = `<div class="ct">
    <div class="pg-head"><div><h2>🎛️ التحكم</h2><p class="pg-sub">${isAdmin ? 'النقاط · التجميد · المسح · الأمان' : 'تجميد المجموعات والتحكم فيها'}</p></div></div>
    <div class="ct-tabs">${tabs.map(([k, l]) => `<button class="ct-tab ${state.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="ctBody"></div></div>`;
  const re = () => mountControlsHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; re(); });
  const body = el.querySelector('#ctBody');
  if(state.tab === 'rewards') rewardsTab(body, re);
  else if(state.tab === 'freeze') freezeTab(body, re, isAdmin);
  else if(state.tab === 'fresh') freshTab(body, re);
  else await securityTab(body, re);
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
/** Assistant entry point — freeze only. */
export async function mountFreezeHub(el, opts = {}){
  state.tab = 'freeze';
  return mountControlsHub(el, opts);
}
function rewardsTab(body, re){
  const rules = ctl.rewards();
  const log = ctl.rewardLog(null, 25);
  const total = repo.list('manualPoints').filter(p => p.rewardKey).reduce((s, p) => s + Number(p.points || 0), 0);
  body.innerHTML = `<div class="ct">
    <div class="ct-note">كل حدث ليه نقاط قابلة للتعديل ومفتاح تشغيل. <b>مرة واحدة</b> = أول مرة بس · <b>لكل حدث</b> = كل امتحان منفصل · <b>يومي/أسبوعي</b> = تتجدد.</div>
    <div class="ct-card"><div class="ct-head"><b>🎁 قواعد المكافآت</b><span class="ct-btn gh" style="pointer-events:none">${fmt(total)} نقطة</span>
      <button class="ct-btn ok" data-save-rw>💾 حفظ الكل</button></div>
      <div class="ct-grid">${ctl.REWARD_DEFS.map(([k, label, def, mode]) => { const r = rules[k] || { points: def, mode, enabled: true };
        return `<div class="ct-rw"><div class="n"><b>${label}</b><small>${MODE_AR[r.mode] || MODE_AR[mode]}</small></div>
          <input type="number" min="0" max="1000" value="${r.points}" data-rw-p="${k}">
          <label class="ct-sw"><input type="checkbox" data-rw-e="${k}" ${r.enabled ? 'checked' : ''}><i></i></label></div>`; }).join('')}</div></div>
    <div class="ct-card"><div class="ct-head"><b>⚡ منح يدوي</b></div>
      <div class="ct-acts"><button class="ct-btn" data-grant>🎁 امنح نقاط لطلاب</button></div></div>
    <div class="ct-card"><div class="ct-head"><b>🧾 آخر المكافآت</b></div>
      ${log.length ? log.map(p => `<div class="ct-line"><span>${esc(repo.get('users', p.studentId)?.name || '—')} · ${esc(p.reason)}</span><b style="color:#22c55e">+${p.points}</b></div>`).join('') : '<div class="ct-note">مفيش مكافآت لسه</div>'}</div>
  </div>`;
  body.querySelector('[data-save-rw]').onclick = () => {
    const patch = {};
    body.querySelectorAll('[data-rw-p]').forEach(i => { const k = i.dataset.rwP; patch[k] = { points: Number(i.value) || 0, enabled: !!body.querySelector('[data-rw-e="' + k + '"]')?.checked }; });
    ctl.saveRewards(patch); confetti(70); toast.success('اتحفظت ✅'); re();
  };
  body.querySelector('[data-grant]').onclick = () => {
    const students = repo.query('users', u => u.role === 'student');
    openModal({ title: '🎁 منح نقاط', wide: true, submitLabel: 'امنح ✅',
      bodyHtml: textField('عدد النقاط (سالب للخصم)', 'points', 'number', '10', true) + textField('السبب', 'reason', 'text', '', true) +
        `<div class="efx-field"><label>الطلاب</label><input class="input" id="grQ" placeholder="🔎 اسم أو كود…"><div class="ct-pick" id="grList">${students.slice(0, 300).map(s => `<label class="ct-prow"><input type="checkbox" value="${esc(s.id)}">${avatarHTML(s, { size: 26 })}<span style="flex:1">${esc(s.name)}</span></label>`).join('')}</div></div>`,
      onOpen: R => { R.querySelector('#grQ').addEventListener('input', e => { const k = e.target.value.toLowerCase(); R.querySelectorAll('.ct-prow').forEach(r => r.style.display = r.textContent.toLowerCase().includes(k) ? '' : 'none'); }); paintAvatars(R).catch(() => {}); },
      onSubmit: (d, close, R) => { if(!validateRequired(R)) return;
        const ids = [...R.querySelectorAll('#grList input:checked')].map(i => i.value);
        if(!ids.length) throw new Error('اختار طالب');
        const n = ctl.manualGrant(ids, Number(d.points), d.reason);
        close(true); confetti(100); toast.success('اتمنحت لـ' + n + ' ✅'); re(); } });
  };
}
function freezeTab(body, re, isAdmin){
  const f = ctl.freezeSummary();
  const teachers = ctl.teachers();
  const myGroups = groupsInScope(auth.getCurrentUser());
  const frozen = ctl.frozenGroupIds();
  const hist = ctl.freezeHistory();
  body.innerHTML = `<div class="ct">
    <div class="ct-fz ${f.active ? 'on' : 'off'}"><span class="ic">${f.active ? '🧊' : '☀️'}</span>
      <div class="tx"><b>${f.active ? 'فيه تجميد نشط — ' + f.frozenCount + ' مجموعة واقفة' : 'كل المجموعات شغالة'}</b>
        <small>${f.active ? 'النطاق: ' + (f.scope === 'platform' ? 'المنصة كلها' : f.scope === 'teacher' ? 'أساتذة محددين' : 'مجموعات محددة') + ' · من ' + esc(f.from || '') + (f.reason ? ' · ' + esc(f.reason) : '') : 'مفيش تجميد'}</small></div>
      ${isAdmin ? '<button class="ct-btn wn" data-freeze-admin>🧊 جمّد ترم</button>' : '<button class="ct-btn wn" data-freeze-groups>🧊 جمّد مجموعات</button>'}
      ${f.active ? '<button class="ct-btn ok" data-release>▶️ فك التجميد</button>' : ''}</div>
    <div class="ct-note bd"><b>التجميد = شبح.</b> المجموعة المتجمّدة بتوقف تماماً: حضور · تحصيل · مطالبات · نقاط · امتحانات · إشعارات. مفيش أي عملية بتتسجّل عليها لحد الفك.</div>
    ${isAdmin ? `<div class="ct-card"><div class="ct-head"><b>🧑‍🏫 حالة الأساتذة</b></div>
      <div class="ct-grid">${teachers.map(t => { const gs = ctl.groupsOfTeacher(t.id); const fz = gs.filter(g => frozen.has(g.id)).length;
        return `<div class="ct-rw">${avatarHTML(t, { size: 32 })}<div class="n"><b>${esc(t.name)}</b><small>${gs.length} مجموعة · ${fz} متجمّدة</small></div>
          <span class="ct-risk ${fz === gs.length && gs.length ? 'critical' : fz ? 'high' : 'low'}">${fz === gs.length && gs.length ? 'متجمّد' : fz ? 'جزئي' : 'شغال'}</span></div>`; }).join('') || '<div class="ct-note">مفيش أساتذة</div>'}</div></div>` : ''}
    <div class="ct-card"><div class="ct-head"><b>🗂️ المجموعات</b><span class="ct-btn gh" style="pointer-events:none">${f.frozenCount} متجمّدة · ${f.activeCount} شغالة</span></div>
      <div class="ct-grid">${myGroups.map(g => `<div class="ct-rw"><div class="n"><b>${esc(g.name)}</b><small>${esc(g.center || '')} · ${(g.studentIds || []).length} طالب</small></div>
        <span class="ct-risk ${frozen.has(g.id) ? 'critical' : 'low'}">${frozen.has(g.id) ? '🧊 متجمّدة' : '☀️ شغالة'}</span>
        ${frozen.has(g.id) ? `<button class="ct-btn ok" data-unfreeze="${esc(g.id)}">▶️ فك</button>` : `<button class="ct-btn gh" data-freeze-one="${esc(g.id)}">🧊</button>`}</div>`).join('') || '<div class="ct-note">مفيش مجموعات</div>'}</div></div>
    ${hist.length ? `<div class="ct-card"><div class="ct-head"><b>📜 سجل التجميد</b></div>
      ${hist.slice().reverse().map(h => `<div class="ct-line"><span>${esc(h.from || '')} → ${esc(h.to || '')} · ${h.count} مجموعة</span><b>${h.resumeMode === 'restart' ? '🆕 دورة جديدة' : '▶️ كمّل'}</b></div>`).join('')}</div>` : ''}
  </div>`;
  paintAvatars(body).catch(() => {});
  body.querySelector('[data-freeze-admin]')?.addEventListener('click', () => adminFreezeModal(teachers, re));
  body.querySelector('[data-freeze-groups]')?.addEventListener('click', () => groupFreezeModal(myGroups.filter(g => !frozen.has(g.id)), re));
  body.querySelectorAll('[data-freeze-one]').forEach(b => b.onclick = () => { ctl.setFreeze({ active: true, scope: 'groups', groupIds: [b.dataset.freezeOne], reason: 'تجميد فردي' }); toast.success('اتجمّدت 🧊'); re(); });
  body.querySelectorAll('[data-unfreeze]').forEach(b => b.onclick = () => releaseModal([b.dataset.unfreeze], re));
  body.querySelector('[data-release]')?.addEventListener('click', () => releaseModal(null, re));
}
function adminFreezeModal(teachers, done){
  openModal({ title: '🧊 تجميد ترم', wide: true, submitLabel: '🧊 جمّد',
    bodyHtml: selectField('نوع التجميد', 'kind', [{ value: 'midterm', label: '🌗 منتصف الترم' }, { value: 'final', label: '🏁 نهاية الترم' }], 'midterm') +
      selectField('لمين؟', 'scope', [{ value: 'platform', label: '🌍 المنصة كلها' }, { value: 'teacher', label: '🧑‍🏫 أساتذة محددين' }], 'teacher') +
      `<div id="fzT"></div>` + textField('السبب', 'reason', 'text', '', true) +
      modalNote('المجموعة المتجمّدة بتوقف تماماً في كل حاجة. لما تفك هتختار: يكمّل العد القديم ولا يبدأ دورة جديدة من رقم 1.'),
    onOpen: R => {
      const sc = R.querySelector('#f_scope'), box = R.querySelector('#fzT');
      const paint = () => {
        box.innerHTML = sc.value === 'teacher'
          ? `<div class="efx-field"><label>اختار الأساتذة</label><div class="ct-pick" id="fzList">${teachers.map(t => `<label class="ct-prow"><input type="checkbox" value="${esc(t.id)}">${avatarHTML(t, { size: 26 })}<span style="flex:1">${esc(t.name)}</span><small style="color:#94a3b8">${ctl.groupsOfTeacher(t.id).length} مجموعة</small></label>`).join('')}</div></div>`
          : '<div class="ct-note wn">كل مجموعات المنصة هتتجمّد.</div>';
        paintAvatars(box).catch(() => {});
      };
      sc.onchange = paint; paint();
    },
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const tids = d.scope === 'teacher' ? [...R.querySelectorAll('#fzList input:checked')].map(i => i.value) : [];
      if(d.scope === 'teacher' && !tids.length) throw new Error('اختار أستاذ واحد على الأقل');
      ctl.setFreeze({ active: true, kind: d.kind, scope: d.scope, teacherIds: tids, reason: d.reason });
      close(true); toast.success('اتجمّد الترم 🧊'); done?.();
    } });
}
function groupFreezeModal(groups, done){
  if(!groups.length){ toast.info('كل مجموعاتك متجمّدة بالفعل'); return; }
  openModal({ title: '🧊 تجميد مجموعات', wide: true, submitLabel: '🧊 جمّد',
    bodyHtml: modalNote('اختار المجموعات اللي هتقف تماماً.') +
      `<div class="ct-pick" id="gfList">${groups.map(g => `<label class="ct-prow"><input type="checkbox" value="${esc(g.id)}"><span style="flex:1">${esc(g.name)}</span><small style="color:#94a3b8">${esc(g.center || '')}</small></label>`).join('')}</div>` +
      textField('السبب', 'reason', 'text', '', true),
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const ids = [...R.querySelectorAll('#gfList input:checked')].map(i => i.value);
      if(!ids.length) throw new Error('اختار مجموعة');
      ctl.setFreeze({ active: true, scope: 'groups', groupIds: ids, reason: d.reason });
      close(true); toast.success('اتجمّدت ' + ids.length + ' مجموعة 🧊'); done?.();
    } });
}
function releaseModal(groupIds, done){
  const count = groupIds?.length || ctl.frozenGroupIds().size;
  openModal({ title: '▶️ فك التجميد', wide: true, submitLabel: '▶️ فك ✅',
    bodyHtml: modalNote('هيتفك تجميد <b class="num">' + count + '</b> مجموعة. اختار تبدأ إزاي:') +
      selectField('بعد الفك', 'resume', [
        { value: 'continue', label: '▶️ يكمّل على العد القديم — نفس الدورة ونفس المربعات' },
        { value: 'restart', label: '🆕 بداية دورة جديدة — الدورة الأولى من رقم 1 والمربعات فاضية' }
      ], 'continue') +
      textField('ملاحظة', 'note', 'text', '') +
      modalNote('«دورة جديدة» بتحفظ الدورات القديمة في الأرشيف وبتبدأ cycle-01 نضيفة.'),
    onSubmit: (d, close) => {
      const r = ctl.releaseAll({ resumeMode: d.resume, groupIds, note: d.note });
      close(true); confetti(120);
      toast.success(r.resumeMode === 'restart' ? 'اتفك التجميد وبدأت دورة جديدة من 1 🆕' : 'اتفك التجميد — كمّلوا من مكانكم ▶️');
      done?.();
    } });
}
function freshTab(body, re){
  const plan = ctl.wipePreview(ctl.WIPE_GROUPS.map(g => g.id));
  const chosen = ctl.wipePreview(state.wipe);
  const tot = chosen.reduce((s, g) => s + g.count, 0);
  const hist = ctl.freshHistory();
  body.innerHTML = `<div class="ct">
    <div class="ct-note bd"><b>⚠️ منطقة الخطر.</b> اختار بالظبط إيه اللي يتمسح. نسخة احتياطية كاملة بتتاخد تلقائياً قبل المسح. حساب الأدمن مش بيتلمس.</div>
    <div class="ct-card"><div class="ct-head"><b>🧹 اختار اللي يتمسح</b><span class="ct-btn gh" style="pointer-events:none">${state.wipe.length} مجموعة · ${fmt(tot)} سجل</span>
      <button class="ct-btn gh" data-none>إلغاء</button><button class="ct-btn bd" data-wipe ${state.wipe.length ? '' : 'disabled'}>🗑️ امسح</button></div>
      <div class="ct-grid">${plan.map(g => `<label class="ct-chk ${state.wipe.includes(g.id) ? 'on' : ''}"><input type="checkbox" data-w="${g.id}" ${state.wipe.includes(g.id) ? 'checked' : ''}>
        <div class="n"><b>${g.label}</b><small>${g.desc}</small></div><span class="ct-risk ${g.risk}">${g.risk === 'critical' ? 'حرج' : g.risk === 'high' ? 'عالي' : g.risk === 'medium' ? 'متوسط' : 'آمن'}</span><span class="cnt">${fmt(g.count)}</span></label>`).join('')}</div></div>
    <div class="ct-card"><div class="ct-head"><b>💡 سيناريوهات جاهزة</b></div>
      <div class="ct-note">ترم جديد مع الاحتفاظ بالطلاب والمجموعات والمواعيد: اختار الحضور والمدفوعات والدورات والنقاط والطلبات والإشعارات والسجلات.</div>
      <div class="ct-acts"><button class="ct-btn wn" data-preset-term>📅 ترم جديد</button><button class="ct-btn gh" data-preset-soft>🧽 تنظيف خفيف</button></div></div>
    ${hist.length ? `<div class="ct-card"><div class="ct-head"><b>📜 عمليات سابقة</b></div>${hist.slice().reverse().map(h => `<div class="ct-line"><span>${new Date(h.at).toLocaleString('ar-EG')}</span><b>${fmt(h.removed)} سجل</b></div>`).join('')}</div>` : ''}
  </div>`;
  body.querySelectorAll('[data-w]').forEach(i => i.onchange = () => { const id = i.dataset.w, k = state.wipe.indexOf(id); k >= 0 ? state.wipe.splice(k, 1) : state.wipe.push(id); re(); });
  body.querySelector('[data-none]').onclick = () => { state.wipe = []; re(); };
  body.querySelector('[data-preset-term]').onclick = () => { state.wipe = ['activity','money','cycles','points','requests','comms','logs','schedule','exams','games']; re(); toast.info('اتحدد ترم جديد'); };
  body.querySelector('[data-preset-soft]').onclick = () => { state.wipe = ['comms','logs','sso']; re(); toast.info('تنظيف خفيف'); };
  body.querySelector('[data-wipe]')?.addEventListener('click', () => {
    const p = ctl.wipePreview(state.wipe), t = p.reduce((s, g) => s + g.count, 0);
    openModal({ title: '🗑️ تأكيد المسح', wide: true, submitLabel: '🗑️ امسح نهائياً',
      bodyHtml: modalNote('هيتمسح <b class="num">' + fmt(t) + '</b> سجل. النسخة الاحتياطية هتتاخد الأول.') +
        p.map(g => `<div class="ct-line"><span>${g.label}</span><b>${fmt(g.count)}</b></div>`).join('') +
        textField('اكتب «امسح» للتأكيد', 'confirm', 'text', '', true),
      onSubmit: async (d, close, R) => { if(!validateRequired(R)) return;
        const r = await ctl.freshStart(state.wipe, { confirm: d.confirm });
        close(true); state.wipe = []; confetti(120); toast.success('اتمسح ' + fmt(r.removed) + ' سجل ✅'); re(); } });
  });
}
async function securityTab(body, re){
  const a = ctl.securityAudit();
  const imgs = await imageStats();
  body.innerHTML = `<div class="ct">
    <div class="ct-fz ${a.score >= 80 ? 'off' : 'on'}"><span class="ic">${a.score >= 80 ? '🛡️' : '⚠️'}</span>
      <div class="tx"><b>درجة الأمان ${a.score}%</b><small>وضع التخزين: ${esc(a.mode)}</small></div></div>
    <div class="ct-card"><div class="ct-head"><b>🔍 الفحص</b></div>
      ${a.rows.map(r => `<div class="ct-rw"><span>${r.level === 'ok' ? '✅' : r.level === 'warn' ? '⚠️' : '⛔'}</span><div class="n"><b>${esc(r.label)}</b><small>${esc(r.detail)}</small></div></div>`).join('')}</div>
    <div class="ct-card"><div class="ct-head"><b>🔐 الباسوردات</b></div>
      <div class="ct-note ok">الباسوردات الحالية <b>مش بتتغيّر</b>. اللي بيتعمل: توليد للي ماعندوش بس.</div>
      <div class="ct-acts"><button class="ct-btn ok" data-fixpw>🔧 ولّد لللي ماعندوش (${a.noPw})</button></div></div>
    <div class="ct-card"><div class="ct-head"><b>🖼️ الصور</b></div>
      <div class="ct-line"><span>العدد</span><b>${fmt(imgs.count)}</b></div>
      <div class="ct-line"><span>الحجم</span><b>${imgs.mb} MB</b></div></div>
    <div class="ct-card"><div class="ct-head"><b>🔒 قواعد Firestore</b><button class="ct-btn gh" data-copy-rules>📋 نسخ</button></div>
      <div class="ct-note wn">بعد تفعيل Firebase Auth الصق القواعد دي في Console → Firestore → Rules.</div>
      <textarea class="ct-code" readonly>${esc(ctl.FIRESTORE_RULES)}</textarea></div>
  </div>`;
  body.querySelector('[data-fixpw]').onclick = () => { const n = ctl.fixMissingPasswords(); toast.success(n ? 'اتولّد لـ' + n + ' ✅' : 'كلهم عندهم باسورد'); re(); };
  body.querySelector('[data-copy-rules]').onclick = async () => { try { await navigator.clipboard.writeText(ctl.FIRESTORE_RULES); toast.success('اتنسخت 📋'); } catch {} };
}
export default mountControlsHub;