// Motivation arbitration — loot probability + prize weights + dry simulation, points rules, stats.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { groupsInScope } from '../../domain/assignments.js';
import * as points from '../../domain/points.js';
import * as store from '../../domain/store-shop.js';

const state = { tab: 'loot' };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const DEFAULT_LOOT = {
  enabled: true, appearChance: 0.35, cost: 10, openFrom: 16, openTo: 22,
  prizes: [
    { kind: 'points', icon: '✨', label: '5 نقاط', points: 5, weight: 40 },
    { kind: 'points', icon: '🔥', label: '10 نقاط', points: 10, weight: 30 },
    { kind: 'points', icon: '💎', label: '20 نقطة', points: 20, weight: 15 },
    { kind: 'voucher', icon: '🎟️', label: 'خصم 10% على الشهرية', points: 0, weight: 10 },
    { kind: 'points', icon: '👑', label: '50 نقطة!', points: 50, weight: 5 }
  ]
};

export async function mountMotivationHub(el, opts = {}){
  const tabs = [['loot', '🎁 صندوق الحظ'], ['rules', '⚙️ قواعد النقاط'], ['stats', '📊 الإحصائيات']];
  el.innerHTML = `<div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('')}</div></div><div id="moBody"></div>`;
  const rerender = () => mountMotivationHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  const body = el.querySelector('#moBody');
  if(state.tab === 'loot') renderLoot(body, rerender);
  else if(state.tab === 'rules') renderRules(body, rerender);
  else renderStats(body);
}

function prizeRow(p){
  return `<div class="pt-prize mo-prize">
    <input class="input" data-i value="${esc(p.icon || '🎁')}" title="أيقونة">
    <input class="input" data-l value="${esc(p.label || '')}" placeholder="اسم الجايزة">
    <select class="input" data-k><option value="points" ${p.kind !== 'voucher' ? 'selected' : ''}>نقاط</option><option value="voucher" ${p.kind === 'voucher' ? 'selected' : ''}>قسيمة</option></select>
    <input class="input num" data-p type="number" min="0" value="${Number(p.points) || 0}" title="نقاط">
    <input class="input num" data-w type="number" min="0" value="${Number(p.weight) || 0}" title="وزن">
    <button class="btn btn-danger btn-sm" type="button" data-rm>✕</button></div>`;
}

function renderLoot(body, rerender){
  const cfg = points.getLootConfig();
  body.innerHTML = `<div class="card">
    <div class="card-title">🎁 تحكيم صندوق الحظ</div>
    ${modalNote('التعديل هنا بيتطبّق على كل الطلاب. <b>المحاكاة مش بت حفظ</b> — بتوريك توزيع الجوايز المتوقع قبل ما تعتمد.')}
    <div class="pt-loot-grid">
      <div class="efx-field efx-check"><label for="moOn">الصندوق مفعّل</label><input id="moOn" type="checkbox" ${cfg.enabled ? 'checked' : ''}></div>
      <div class="efx-field"><label>تكلفة الفتح (نقطة)</label><input class="input num" id="moCost" type="number" min="0" value="${cfg.cost}"></div>
      <div class="efx-field"><label>يفتح من (ساعة)</label><input class="input num" id="moFrom" type="number" min="0" max="23" value="${cfg.openFrom}"></div>
      <div class="efx-field"><label>لحد (ساعة)</label><input class="input num" id="moTo" type="number" min="1" max="24" value="${cfg.openTo}"></div>
    </div>
    <div class="efx-field"><label>احتمال ظهور الصندوق للطالب: <b class="num" id="moChanceV">${Math.round(cfg.appearChance * 100)}%</b></label>
      <input type="range" class="pt-range" id="moChance" min="0" max="100" value="${Math.round(cfg.appearChance * 100)}"></div>
    <div class="hub-sub">🎲 الجوايز والأوزان <span class="hub-muted" id="moWeight"></span></div>
    <div id="moPrizes">${cfg.prizes.map(prizeRow).join('')}</div>
    <div class="hub-row-actions" style="margin-top:10px">
      <button class="btn btn-ghost btn-sm" data-add>➕ جايزة</button>
      <button class="btn btn-info btn-sm" data-sim>🎲 محاكاة 1000 سحب</button>
      <button class="btn btn-ghost btn-sm" data-default>↩️ الافتراضي</button>
      <button class="btn btn-primary btn-sm" data-save>💾 اعتماد</button>
    </div>
    <div id="moSim"></div>
  </div>`;

  const read = () => ({
    enabled: body.querySelector('#moOn').checked,
    cost: Number(body.querySelector('#moCost').value) || 0,
    openFrom: Number(body.querySelector('#moFrom').value) || 0,
    openTo: Number(body.querySelector('#moTo').value) || 24,
    appearChance: Number(body.querySelector('#moChance').value) / 100,
    prizes: [...body.querySelectorAll('.mo-prize')].map(r => ({
      kind: r.querySelector('[data-k]').value,
      icon: r.querySelector('[data-i]').value || '🎁',
      label: r.querySelector('[data-l]').value || 'جايزة',
      points: Number(r.querySelector('[data-p]').value) || 0,
      weight: Number(r.querySelector('[data-w]').value) || 0
    }))
  });
  const syncWeight = () => {
    const c = read(), total = c.prizes.reduce((s, p) => s + p.weight, 0);
    body.querySelector('#moWeight').textContent = '· مجموع الأوزان ' + total + (total ? '' : ' — ضيف وزن واحد على الأقل');
  };
  body.querySelector('#moChance').oninput = e => { body.querySelector('#moChanceV').textContent = e.target.value + '%'; };
  body.addEventListener('input', syncWeight);
  body.querySelector('[data-add]').onclick = () => { body.querySelector('#moPrizes').insertAdjacentHTML('beforeend', prizeRow({ kind: 'points', icon: '✨', label: 'جايزة جديدة', points: 5, weight: 10 })); syncWeight(); };
  body.addEventListener('click', e => { if(e.target.closest('[data-rm]')){ e.target.closest('.mo-prize').remove(); syncWeight(); } });
  body.querySelector('[data-sim]').onclick = () => {
    const c = read();
    const total = c.prizes.reduce((s, p) => s + p.weight, 0);
    if(!total){ toast.warning('مفيش أوزان — ضيف وزن للجايزة الأول'); return; }
    const hits = c.prizes.map(() => 0);
    for(let i = 0; i < 1000; i++){
      let r = Math.random() * total;
      for(let j = 0; j < c.prizes.length; j++){ r -= c.prizes[j].weight; if(r <= 0){ hits[j]++; break; } }
    }
    const avg = c.prizes.reduce((s, p, i) => s + p.points * hits[i], 0) / 1000;
    body.querySelector('#moSim').innerHTML = `<div class="hub-sub">📊 نتيجة المحاكاة — متوسط الجايزة <b class="num">${avg.toFixed(2)}</b> نقطة · صافي الطالب <b class="num">${(avg - c.cost).toFixed(2)}</b> · ظهور متوقع لكل 100 زيارة <b class="num">${Math.round(c.appearChance * 100)}</b></div>` +
      c.prizes.map((p, i) => `<div class="pt-simrow"><span>${esc(p.icon)} ${esc(p.label)}</span><div class="progress"><i style="width:${hits[i] / 10}%"></i></div><b class="num">${(hits[i] / 10).toFixed(1)}%</b></div>`).join('');
    toast.info('محاكاة بس — مفيش حاجة اتحفظت 🎲');
  };
  body.querySelector('[data-default]').onclick = () => openModal({
    title: '↩️ رجوع للافتراضي', bodyHtml: modalNote('هترجع إعدادات الصندوق الافتراضية (35% ظهور · 10 نقاط · 4م–10م · 5 جوايز).'), submitLabel: 'رجّع',
    onSubmit: (d, close) => { points.saveLootConfig(DEFAULT_LOOT); close(true); toast.success('رجعت الإعدادات الافتراضية'); rerender(); }
  });
  body.querySelector('[data-save]').onclick = () => {
    const c = read();
    if(!c.prizes.length) return toast.error('لازم جايزة واحدة على الأقل');
    if(!c.prizes.some(p => p.weight > 0)) return toast.error('لازم وزن موجب لواحد على الأقل');
    if(c.openTo <= c.openFrom) return toast.error('ساعة النهاية لازم بعد البداية');
    try { points.saveLootConfig(c); toast.success('اتعتمدت إعدادات الصندوق 🎁'); confetti(80); }
    catch(e){ toast.error(e.message); }
  };
  syncWeight();
}

function renderRules(body, rerender){
  const r = points.getRules();
  body.innerHTML = `<div class="grid-2">
    <div class="card"><div class="card-title">⚙️ قواعد النقاط</div>
      <div class="efx-field"><label>الحضور</label><input class="input num" id="ruA" type="number" min="0" value="${r.attendance}"></div>
      <div class="efx-field"><label>التقييم / الامتحان</label><input class="input num" id="ruE" type="number" min="0" value="${r.eval}"></div>
      <div class="efx-field"><label>التفاعل</label><input class="input num" id="ruI" type="number" min="0" value="${r.interaction}"></div>
      <div class="efx-field"><label>الحد اليومي للطالب</label><input class="input num" id="ruL" type="number" min="0" value="${r.dailyLimit}"></div>
      ${modalNote('الحد اليومي بيمنع تضخّم النقاط. جوايز صندوق الحظ ونقاط النجاح بتتخطّاه عن قصد.')}
      <button class="btn btn-primary" data-save-rules>💾 اعتماد القواعد</button></div>
    <div class="card"><div class="card-title">🧮 حاسبة سريعة</div>
      <div class="mo-calc" id="moCalc"></div>
      <div class="hub-muted">بتتحدّث لايف مع الأرقام اللي فوق قبل الحفظ.</div></div>
  </div>`;
  const calc = () => {
    const a = Number(body.querySelector('#ruA').value) || 0, l = Number(body.querySelector('#ruL').value) || 0;
    const perMonth = a * 8, capped = Math.min(perMonth, l * 30);
    body.querySelector('#moCalc').innerHTML = `
      <div class="hub-line"><span>8 حصص حضور في الشهر</span><b class="num">${perMonth} نقطة</b></div>
      <div class="hub-line"><span>بعد الحد اليومي (30 يوم)</span><b class="num">${capped} نقطة</b></div>
      <div class="hub-line"><span>نقاط إكمال البروفايل</span><b class="num">10</b></div>
      <div class="hub-line"><span>نشر سبورة (ليدر)</span><b class="num">5</b></div>
      <div class="hub-line"><span>تعويض اعتراض مقبول</span><b class="num">2</b></div>`;
  };
  body.querySelectorAll('input').forEach(i => i.oninput = calc);
  calc();
  body.querySelector('[data-save-rules]').onclick = () => {
    try {
      points.saveRules({ attendance: Number(body.querySelector('#ruA').value), eval: Number(body.querySelector('#ruE').value), interaction: Number(body.querySelector('#ruI').value), dailyLimit: Number(body.querySelector('#ruL').value) });
      toast.success('اتعتمدت القواعد ⚙️'); rerender();
    } catch(e){ toast.error(e.message); }
  };
}

function renderStats(body){
  const groups = groupsInScope(auth.getCurrentUser());
  const gids = groups.map(g => g.id);
  const board = points.leaderboard(gids);
  const ledger = repo.list('manualPoints');
  const dayOf = t => new Date(t || 0).toISOString().slice(0, 10);
  const todayStr = dayOf(Date.now());
  const granted = ledger.filter(p => p.points > 0);
  const loot = repo.list('lootHistory');
  const orders = store.listOrders();
  const reasons = {};
  granted.forEach(p => { const k = (p.reason || 'أخرى').split(' ').slice(0, 3).join(' '); reasons[k] = (reasons[k] || 0) + p.points; });
  const top = Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const max = Math.max(1, ...top.map(t => t[1]));
  body.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><span class="ico">✨</span><div class="v num">${fmt(granted.reduce((s, p) => s + p.points, 0))}</div><div class="l">نقاط ممنوحة</div></div>
      <div class="kpi"><span class="ico">📅</span><div class="v num">${fmt(granted.filter(p => dayOf(p.at) === todayStr).reduce((s, p) => s + p.points, 0))}</div><div class="l">نقاط النهاردة</div></div>
      <div class="kpi"><span class="ico">🎁</span><div class="v num">${loot.length}</div><div class="l">فتح صندوق</div></div>
      <div class="kpi"><span class="ico">🛍️</span><div class="v num">${orders.length}</div><div class="l">طلبات استبدال</div></div>
      <div class="kpi"><span class="ico">🏆</span><div class="v num">${board.length}</div><div class="l">طلاب في الترتيب</div></div>
    </div>
    <div class="grid-2 rp-2">
      <div class="card"><div class="card-title">🏅 أكتر أسباب المنح</div>
        ${top.length ? top.map(([k, v]) => `<div class="pt-simrow"><span>${esc(k)}</span><div class="progress"><i style="width:${v * 100 / max}%"></i></div><b class="num">${fmt(v)}</b></div>`).join('') : '<div class="hub-muted">مفيش نقاط لسه</div>'}</div>
      <div class="card"><div class="card-title">🏆 توب 10</div>
        ${board.length ? board.slice(0, 10).map((r, i) => `<div class="hub-line"><span>${['🥇', '🥈', '🥉'][i] || (i + 1) + '.'} ${esc(r.student.name)}</span><b class="num">${r.points}</b></div>`).join('') : '<div class="hub-muted">مفيش ترتيب لسه</div>'}</div>
    </div>`;
}