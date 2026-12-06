// Finance calendar — settlement day per platform, per-center countdown + debt, and the
// fee-demand list (warn passed & unpaid) with one-tap dashboard/WhatsApp blast.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { avatarHTML, openMessageChooser } from '../components/people.js';
import * as st from '../../domain/settlements.js';
import * as digest from '../../domain/auto-digest.js';
import * as wa from '../../domain/whatsapp.js';
import * as activity from '../components/activity.js';
import { countAll, reveal, bag } from '../components/motion.js';

const SECTION = 'calendar';
const state = { tab: 'centers', picked: [] };
const fmt = n => Number(n || 0).toLocaleString('en-US');
let fx = bag();

export async function mountFinanceCalendar(el, opts = {}){
  fx.dispose(); fx = bag(); activity.ensureCss();
  const user = auth.getCurrentUser();
  const cal = st.calendar();
  const board = st.dueBoard(user);
  const demand = st.demandList(user);
  const soon = board.filter(b => b.soon);
  const debtTotal = board.reduce((s, b) => s + b.debt, 0);
  const demandTotal = demand.reduce((s, r) => s + r.total, 0);
  if(!state.picked.length) state.picked = demand.map(r => r.student.id + '|' + r.group.id);
  const tabs = [['centers', '🏢 مواعيد السناتر'], ['demand', '💰 المطالبات'], ['settings', '⚙️ الإعداد']];
  el.innerHTML = `
    <div class="pg-head"><div><h2>📆 التقويم المالي</h2><p class="pg-sub">ميعاد التسوية مع كل سنتر · المطالبة التلقائية عند الإنذار · الديون</p></div>
      <div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-run-settle>🔔 شغّل تذكير التسوية</button><button class="btn btn-info btn-sm" data-run-demand>💰 شغّل المطالبة</button></div></div>
    <div class="kpi-grid">
      <div class="kpi" data-reveal><span class="ico">📅</span><div class="v num">يوم ${cal.dueDay}</div><div class="l">ميعاد التسوية الشهري</div></div>
      <div class="kpi ${soon.length ? 'is-warn' : 'is-ok'}" data-reveal><span class="ico">${soon.length ? '⏰' : '✅'}</span><div class="v num" data-count="${soon.length}">0</div><div class="l">تسوية قربت/فاتت</div></div>
      <div class="kpi ${debtTotal ? 'is-warn' : 'is-ok'}" data-reveal><span class="ico">🏦</span><div class="v num" data-count="${debtTotal}">0</div><div class="l">ديون على السناتر (ج)</div></div>
      <div class="kpi" data-reveal><span class="ico">💰</span><div class="v num" data-count="${demand.length}">0</div><div class="l">طالب مستحق المطالبة</div></div>
      <div class="kpi" data-reveal><span class="ico">🧾</span><div class="v num" data-count="${demandTotal}">0</div><div class="l">إجمالي المطلوب منهم (ج)</div></div>
    </div>
    <div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('')}</div></div>
    <div id="fcBody"></div>`;
  const rerender = () => mountFinanceCalendar(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  el.querySelector('[data-run-settle]').onclick = () => { const n = digest.runSettlementReminder(user, { force: true }); toast[n ? 'success' : 'info'](n ? 'ات بعت تذكير لـ ' + n + ' سنتر 🔔' : 'مفيش تسوية قريبة دلوقتي'); rerender(); };
  el.querySelector('[data-run-demand]').onclick = () => { const n = digest.runFeeDemand(user, { force: true }); if(n){ confetti(80); toast.success('وصلت مطالبة لـ ' + n + ' طالب 💰'); } else toast.info('مفيش طالب عدّى الإنذار ولسه مدفعش'); rerender(); };
  const body = el.querySelector('#fcBody');
  if(state.tab === 'centers') renderCenters(body, board, cal, rerender);
  else if(state.tab === 'demand') renderDemand(body, demand, rerender);
  else renderSettings(body, cal, rerender);
  fx.add(countAll(body)); fx.add(reveal(body));
  document.addEventListener('ef:section-change', () => fx.dispose(), { once: true });
}
function renderCenters(body, board, cal, rerender){
  body.innerHTML = board.length ? `<div class="fc-grid">${board.map(b => {
    const tone = b.days < 0 ? 'bad' : b.days === 0 ? 'warn' : b.soon ? 'warn' : 'ok';
    const label = b.days < 0 ? 'فات بـ' + Math.abs(b.days) + ' يوم' : b.days === 0 ? 'النهاردة!' : 'بعد ' + b.days + ' يوم';
    return `<div class="card fc-card ${tone}" data-reveal>
      <div class="hub-ghead"><b>🏢 ${esc(b.center)}</b><span class="chip ${tone === 'ok' ? 'ok' : tone === 'warn' ? 'warn' : 'bad'}">${label}</span></div>
      <div class="fc-date"><span>ميعاد التسوية</span><b class="num">${esc(b.next)}</b></div>
      <div class="fc-nums">
        <div><span>مجموعات</span><b class="num">${b.groups}</b></div>
        <div class="${b.debt ? 'warn' : 'ok'}"><span>دين عليه</span><b class="num">${fmt(b.debt)}</b></div>
      </div>
      ${b.last ? `<div class="hub-muted">آخر تسوية <span class="num">${esc(b.last.to)}</span> · مستلم <span class="num">${fmt(b.last.received)}</span> ج${b.last.debt ? ' · فاضل <b class="num">' + fmt(b.last.debt) + '</b>' : ' ✅'}</div>` : '<div class="hub-muted">لسه مفيش تسوية مقفولة</div>'}
      <div class="hub-row-actions"><button class="btn btn-primary btn-sm" data-settle="${esc(b.center)}">🤝 سوّي دلوقتي</button>
        ${b.debt ? `<button class="btn btn-ghost btn-sm" data-debts="${esc(b.center)}">📜 الديون</button>` : ''}</div></div>`;
  }).join('')}</div>
  <div class="card" style="margin-top:14px"><div class="card-title">ℹ️ إزاي بيتحسب الميعاد؟</div>
    <div class="fn-eq">الميعاد = يوم <b class="num">${cal.dueDay}</b> من كل شهر. لو اليوم عدّى أو اتعملت تسوية لنفس الفترة → الميعاد بيتنقل للشهر الجاي.</div>
    <div class="fn-eq">التنبيه بيبدأ قبل الميعاد بـ<b class="num">${cal.remindDaysBefore}</b> يوم، وبيتبعت لك على الداشبورد مرة واحدة لكل سنتر/ميعاد.</div></div>`
    : '<div class="card empty"><span class="ico">🏢</span>مفيش سناتر في نطاقك</div>';
  body.querySelectorAll('[data-settle]').forEach(b => b.onclick = () => { try { sessionStorage.setItem('se_center', b.dataset.settle); } catch {} location.hash = '#settlement'; });
  body.querySelectorAll('[data-debts]').forEach(b => b.onclick = () => {
    const lines = st.debtLines(b.dataset.debts);
    openModal({ title: '📜 ديون ' + b.dataset.debts, wide: true, submitLabel: false,
      bodyHtml: lines.map(d => `<div class="hub-line"><span>تسوية <span class="num">${esc(d.to)}</span>${d.kind === 'pre-system' ? ' <span class="chip">قبل السيستم</span>' : ''}</span><span><b class="num ld-rem">${fmt(d.debt)} ج</b> <button class="btn btn-info btn-sm" data-pay="${esc(d.id)}">سداد</button></span></div>`).join(''),
      onOpen: R => R.querySelectorAll('[data-pay]').forEach(x => x.onclick = () => {
        const s = st.get(x.dataset.pay);
        openModal({ title: 'سداد دين', bodyHtml: modalNote('الدين <b class="num">' + fmt(s.debt) + '</b> ج') + textField('المستلم', 'amount', 'number', s.debt, true), submitLabel: 'سجّل',
          onSubmit: (d, close, RR) => { if(!validateRequired(RR)) return; st.payDebt(s.id, Number(d.amount)); close(true); toast.success('اتسجّل ✅'); R.closest('.efx-backdrop')?.querySelector('.efx-x')?.click(); rerender(); } });
      }) });
  });
}
function renderDemand(body, demand, rerender){
  const selected = demand.filter(r => state.picked.includes(r.student.id + '|' + r.group.id));
  body.innerHTML = demand.length ? `
    <div class="card fc-bar">
      <span class="chip num">${demand.length}</span> طالب عدّى الإنذار ولسه مدفعش
      <span style="flex:1"></span>
      <button class="btn btn-ghost btn-sm" data-all>تحديد الكل</button>
      <button class="btn btn-ghost btn-sm" data-none>إلغاء التحديد</button>
      <button class="btn btn-primary btn-sm" data-send-app ${selected.length ? '' : 'disabled'}>🔔 مطالبة داشبورد (${selected.length})</button>
      <button class="btn btn-success btn-sm" data-send-wa ${selected.length ? '' : 'disabled'}>📦 طابور واتساب</button>
    </div>
    <div class="table-wrap" data-reveal><table><thead><tr><th></th><th>الطالب</th><th>المجموعة</th><th>الدورة</th><th>المتبقي</th><th>متأخرات</th><th>الإجمالي</th><th>فاضل حصص</th><th></th></tr></thead>
      <tbody>${demand.map(r => { const key = r.student.id + '|' + r.group.id;
        return `<tr><td data-th=""><input type="checkbox" data-pick="${esc(key)}" ${state.picked.includes(key) ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--color-primary)"></td>
          <td data-th="الطالب"><div class="ld-person">${avatarHTML(r.student, { size: 32 })}<div><b>${esc(r.student.name)}</b><div class="hub-muted num">${esc(r.student.code || '')}</div></div></div></td>
          <td data-th="المجموعة">${esc(r.group.name)}</td><td data-th="الدورة" class="num">${esc(r.cycle)}</td>
          <td data-th="المتبقي"><b class="num ld-rem">${fmt(r.rem)}</b></td><td data-th="متأخرات" class="num">${fmt(r.arrears)}</td>
          <td data-th="الإجمالي"><b class="num">${fmt(r.total)}</b></td>
          <td data-th="فاضل"><span class="chip warn num">${r.remaining}/${r.warnAt}</span></td>
          <td data-th=""><button class="btn btn-ghost btn-sm" data-one="${esc(r.student.id)}|${esc(r.group.id)}">💬</button></td></tr>`;
      }).join('')}</tbody></table></div>`
    : '<div class="card empty"><span class="ico">🎉</span>مفيش طالب عدّى الإنذار ولسه مدفعش.</div>';
  body.querySelectorAll('[data-pick]').forEach(i => i.onchange = () => { const k = i.dataset.pick; const x = state.picked.indexOf(k); x >= 0 ? state.picked.splice(x, 1) : state.picked.push(k); rerender(); });
  body.querySelector('[data-all]')?.addEventListener('click', () => { state.picked = demand.map(r => r.student.id + '|' + r.group.id); rerender(); });
  body.querySelector('[data-none]')?.addEventListener('click', () => { state.picked = []; rerender(); });
  body.querySelector('[data-send-app]')?.addEventListener('click', () => {
    openModal({ title: '🔔 مطالبة داشبورد', bodyHtml: modalNote('هيوصل إشعار مطالبة لـ <b class="num">' + selected.length + '</b> طالب على داشبورده (مرة واحدة لكل دورة).'), submitLabel: 'ابعت',
      onSubmit: (d, close) => { const n = st.sendDemand(selected, { channel: 'app' }); close(true); confetti(80); toast.success('وصلت لـ ' + n + ' طالب ✅'); rerender(); } });
  });
  body.querySelector('[data-send-wa]')?.addEventListener('click', () => {
    let n = 0;
    for(const r of selected){
      const text = 'أهلاً ' + (r.student.parentName || 'ولي الأمر') + ' 👋\nتذكير بمستحق مجموعة ' + r.group.name + ' — الدورة ' + r.cycle + ': ' + r.rem + ' ج' + (r.arrears ? ' + متأخرات ' + r.arrears + ' ج' : '') + '.\nفاضل ' + r.remaining + ' حصص على نهاية الدورة.';
      try { wa.waPushTargets(r.group.id, 'parents', text); n++; } catch {}
    }
    toast.success('اتحطّ في طابور الواتساب 📦 — راجعه من دفتر التحصيل');
    rerender();
  });
  body.querySelectorAll('[data-one]').forEach(b => b.onclick = () => {
    const [sid, gid] = b.dataset.one.split('|');
    const r = demand.find(x => x.student.id === sid && x.group.id === gid);
    openMessageChooser(r.student, { groupId: gid, title: '💰 مطالبة الشهرية', text: 'أهلاً {name} 👋\nالمتبقي على مجموعة ' + r.group.name + ' — الدورة ' + r.cycle + ': ' + r.rem + ' ج' + (r.arrears ? ' + متأخرات ' + r.arrears + ' ج' : '') + '.\nفاضل ' + r.remaining + ' حصص.' });
  });
}
function renderSettings(body, cal, rerender){
  body.innerHTML = `<div class="card" data-reveal>
    <div class="card-title">⚙️ إعداد التقويم</div>
    <div class="rg-two">
      <div class="efx-field"><label>يوم التسوية من كل شهر</label><input class="input num" id="fcDay" type="number" min="1" max="28" value="${cal.dueDay}"></div>
      <div class="efx-field"><label>التنبيه قبل الميعاد بكام يوم</label><input class="input num" id="fcLead" type="number" min="0" max="14" value="${cal.remindDaysBefore}"></div>
    </div>
    <div class="efx-field efx-check"><label for="fcDemand">مطالبة تلقائية للطلاب عند الإنذار</label><input id="fcDemand" type="checkbox" ${cal.feeDemand ? 'checked' : ''}></div>
    <div class="efx-field"><label>يوم المطالبة من الشهر (0 = كل يوم)</label><input class="input num" id="fcDemandDay" type="number" min="0" max="28" value="${cal.feeDemandDay}"></div>
    <div class="hub-muted">المطالبة بتتبعت للطالب اللي مجموعته عدّت حد الإنذار (افتراضي فاضل 4 حصص) ولسه مدفعش الدورة الحالية. مرة واحدة لكل طالب/دورة.</div>
    <div class="hub-row-actions" style="margin-top:12px"><button class="btn btn-primary" id="fcSave">💾 حفظ</button></div>
    <div class="hub-muted" style="margin-top:10px">آخر تشغيل: تسوية <b class="num">${esc(cal.lastSettleRun || '—')}</b> · مطالبة <b class="num">${esc(cal.lastDemandRun || '—')}</b></div>
  </div>`;
  body.querySelector('#fcSave').onclick = () => {
    st.saveCalendar({ dueDay: Number(body.querySelector('#fcDay').value), remindDaysBefore: Number(body.querySelector('#fcLead').value), feeDemand: body.querySelector('#fcDemand').checked, feeDemandDay: Number(body.querySelector('#fcDemandDay').value) });
    toast.success('اتحفظ التقويم 📆'); rerender();
  };
}