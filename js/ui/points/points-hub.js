// Motivation — leaderboard / grant (single+bulk) / loot box config with live simulation / rules / stats.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { openModal, textField, selectField, textareaField, modalNote, validateRequired, esc } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { groupsInScope, studentsOfGroup, studentsInScope } from '../../domain/assignments.js';
import * as points from '../../domain/points.js';

const state = { tab: 'board', gid: '' };
const MEDAL = ['🥇', '🥈', '🥉'];

export async function mountPointsHub(el, opts = {}){
  const groups = groupsInScope(auth.getCurrentUser());
  const tabs = [['board', '🏆 الترتيب'], ['grant', '✨ منح نقاط'], ['loot', '🎁 صندوق الحظ'], ['rules', '⚙️ القواعد'], ['stats', '📊 إحصائيات']];
  el.innerHTML = `<div class="bd-bar"><div class="tabs">${tabs.map(([t, l]) => `<button class="tab ${state.tab === t ? 'active' : ''}" data-tab="${t}">${l}</button>`).join('')}</div>
    ${state.tab === 'board' ? `<select class="input hub-f" id="ptG"><option value="">كل المجموعات</option>${groups.map(g => `<option value="${esc(g.id)}" ${g.id === state.gid ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>` : ''}</div><div id="ptBody"></div>`;
  const rerender = () => mountPointsHub(el, opts);
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; rerender(); });
  el.querySelector('#ptG')?.addEventListener('change', e => { state.gid = e.target.value; rerender(); });
  const body = el.querySelector('#ptBody');
  if(state.tab === 'board') renderBoard(body, groups, rerender);
  else if(state.tab === 'grant') renderGrant(body, groups, rerender);
  else if(state.tab === 'loot') renderLoot(body);
  else if(state.tab === 'rules') renderRules(body);
  else renderStats(body, groups);
}

function renderBoard(body, groups, rerender){
  const gids = state.gid ? [state.gid] : groups.map(g => g.id);
  const rows = points.leaderboard(gids);
  body.innerHTML = rows.length ? `
    <div class="pt-podium">${rows.slice(0, 3).map((r, i) => `<div class="pt-pod pt-p${i}"><span class="pt-medal">${MEDAL[i]}</span>
      <span class="avatar" style="width:46px;height:46px;font-size:16px">${esc((r.student.name || '?')[0])}</span>
      <b>${esc(r.student.name)}</b><span class="num pt-score">${r.points}</span><span class="hub-muted">رصيد ${r.balance} · 🔥 ${r.streak}</span></div>`).join('')}</div>
    <div class="table-wrap" style="margin-top:16px"><table><thead><tr><th>#</th><th>الطالب</th><th>مجموع النقاط</th><th>الرصيد</th><th>سلسلة</th><th></th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td data-th="#" class="num">${i + 1}</td><td data-th="الطالب"><b>${esc(r.student.name)}</b><div class="hub-muted num">${esc(r.student.code || '')}</div></td>
        <td data-th="النقاط"><b class="num">${r.points}</b></td><td data-th="الرصيد" class="num">${r.balance}</td><td data-th="سلسلة" class="num">${r.streak}</td>
        <td data-th=""><button class="btn btn-ghost btn-sm" data-grant="${esc(r.student.id)}">✨ منح</button></td></tr>`).join('')}</tbody></table></div>`
    : '<div class="card empty"><span class="ico">🏆</span>مفيش نقاط لسه — امنح أول نقاط أو اعتمد حضور.</div>';
  body.querySelectorAll('[data-grant]').forEach(b => b.onclick = () => grantModal(b.dataset.grant, rerender));
}

function grantModal(sid, onDone){
  const s = repo.get('users', sid);
  openModal({
    title: '✨ منح نقاط — ' + s.name,
    bodyHtml: modalNote('الرصيد الحالي: <b class="num">' + points.pointsBalance(sid) + '</b> · الحد اليومي <b class="num">' + points.getRules().dailyLimit + '</b> نقطة. السالب بيخصم من غير حد.') +
      textField('النقاط (±)', 'points', 'number', '5', true) + textField('السبب', 'reason', 'text', 'مشاركة مميزة في الحصة', true),
    submitLabel: 'منح ✨',
    onSubmit: (d, close, R) => {
      if(!validateRequired(R)) return;
      const res = points.addManualPoints(sid, Number(d.points), d.reason, auth.getCurrentUser()?.id, null, null);
      close(true);
      if(res.skipped && !res.granted) toast.warning(res.reason === 'daily-limit' ? 'الطالب وصل الحد اليومي 🚫' : 'مفيش تغيير');
      else { toast.success('اتمنحت ' + res.granted + ' نقطة ✨'); confetti(70); }
      onDone?.();
    }
  });
}

function renderGrant(body, groups, rerender){
  const students = studentsInScope(auth.getCurrentUser());
  body.innerHTML = `<div class="grid-2">
    <div class="card"><div class="card-title">✨ منح فردي</div>
      <div class="efx-field"><label>الطالب</label><select class="input" id="grS">${students.map(s => `<option value="${esc(s.id)}">${esc(s.name)} · ${esc(s.code || '')}</option>`).join('')}</select></div>
      <div class="efx-field"><label>النقاط (±)</label><input class="input num" id="grP" type="number" value="5"></div>
      <div class="efx-field"><label>السبب</label><input class="input" id="grR" value="مشاركة مميزة"></div>
      <button class="btn btn-primary" data-grant-one>منح ✨</button></div>
    <div class="card"><div class="card-title">👥 منح جماعي لمجموعة</div>
      <div class="efx-field"><label>المجموعة</label><select class="input" id="grG">${groups.map(g => `<option value="${esc(g.id)}">${esc(g.name)} (${(g.studentIds || []).length})</option>`).join('')}</select></div>
      <div class="efx-field"><label>النقاط لكل طالب</label><input class="input num" id="grBP" type="number" value="2"></div>
      <div class="efx-field"><label>السبب</label><input class="input" id="grBR" value="تفاعل الحصة"></div>
      ${modalNote('المنح الجماعي بيحترم الحد اليومي لكل طالب — اللي وصل الحد بيتخطّى.')}
      <button class="btn btn-primary" data-grant-bulk>منح للكل 👥</button></div>
  </div>`;
  body.querySelector('[data-grant-one]').onclick = () => {
    try {
      const res = points.addManualPoints(body.querySelector('#grS').value, Number(body.querySelector('#grP').value), body.querySelector('#grR').value, auth.getCurrentUser()?.id);
      if(!res.granted) toast.warning('اتخطّى (الحد اليومي أو صفر)');
      else { toast.success('اتمنحت ' + res.granted + ' نقطة ✨'); confetti(60); }
      rerender();
    } catch(e){ toast.error(e.message); }
  };
  body.querySelector('[data-grant-bulk]').onclick = () => {
    const gid = body.querySelector('#grG').value, p = Number(body.querySelector('#grBP').value), r = body.querySelector('#grBR').value;
    let ok = 0, skip = 0;
    for(const s of studentsOfGroup(gid)){
      const res = points.addManualPoints(s.id, p, r, auth.getCurrentUser()?.id, repo.get('groups', gid)?.teacherId);
      res.granted ? ok++ : skip++;
    }
    toast.success('اتمنح ' + ok + ' طالب' + (skip ? ' · اتخطّى ' + skip : ''));
    if(ok) confetti(110);
    rerender();
  };
}

function renderLoot(body){
  const cfg = points.getLootConfig();
  body.innerHTML = `<div class="card">
    <div class="card-title">🎁 إعدادات صندوق الحظ</div>
    <div class="pt-loot-grid">
      <div class="efx-field efx-check"><label for="ltOn">مفعّل</label><input id="ltOn" type="checkbox" ${cfg.enabled ? 'checked' : ''}></div>
      <div class="efx-field"><label>تكلفة الفتح (نقطة)</label><input class="input num" id="ltCost" type="number" value="${cfg.cost}"></div>
      <div class="efx-field"><label>يفتح من (ساعة)</label><input class="input num" id="ltFrom" type="number" min="0" max="23" value="${cfg.openFrom}"></div>
      <div class="efx-field"><label>لحد (ساعة)</label><input class="input num" id="ltTo" type="number" min="1" max="24" value="${cfg.openTo}"></div>
    </div>
    <div class="efx-field"><label>احتمال الظهور: <b class="num" id="ltChanceV">${Math.round(cfg.appearChance * 100)}%</b></label>
      <input type="range" id="ltChance" min="0" max="100" value="${Math.round(cfg.appearChance * 100)}" class="pt-range"></div>
    <div class="hub-sub">🎲 الجوائز والأوزان</div>
    <div id="ltPrizes">${cfg.prizes.map((p, i) => prizeRow(p, i)).join('')}</div>
    <div class="hub-row-actions" style="margin-top:10px">
      <button class="btn btn-ghost btn-sm" data-add-prize>➕ جايزة</button>
      <button class="btn btn-info btn-sm" data-sim>🎲 محاكاة 1000 سحب (بدون حفظ)</button>
      <button class="btn btn-primary btn-sm" data-save-loot>💾 حفظ</button>
    </div>
    <div id="ltSim"></div>
  </div>`;
  const read = () => ({
    enabled: body.querySelector('#ltOn').checked,
    cost: Number(body.querySelector('#ltCost').value) || 0,
    openFrom: Number(body.querySelector('#ltFrom').value) || 0,
    openTo: Number(body.querySelector('#ltTo').value) || 24,
    appearChance: Number(body.querySelector('#ltChance').value) / 100,
    prizes: [...body.querySelectorAll('.pt-prize')].map(r => ({
      kind: r.querySelector('[data-k]').value, icon: r.querySelector('[data-i]').value || '🎁',
      label: r.querySelector('[data-l]').value || 'جايزة', points: Number(r.querySelector('[data-p]').value) || 0,
      weight: Number(r.querySelector('[data-w]').value) || 0
    }))
  });
  body.querySelector('#ltChance').oninput = e => body.querySelector('#ltChanceV').textContent = e.target.value + '%';
  body.querySelector('[data-add-prize]').onclick = () => body.querySelector('#ltPrizes').insertAdjacentHTML('beforeend', prizeRow({ kind: 'points', icon: '✨', label: 'جايزة جديدة', points: 5, weight: 10 }, Date.now()));
  body.addEventListener('click', e => { const x = e.target.closest('[data-rm-prize]'); if(x) x.closest('.pt-prize').remove(); });
  body.querySelector('[data-sim]').onclick = () => {
    const c = read(), total = c.prizes.reduce((s, p) => s + p.weight, 0) || 1;
    const hits = c.prizes.map(() => 0);
    for(let i = 0; i < 1000; i++){
      let r = Math.random() * total;
      for(let j = 0; j < c.prizes.length; j++){ r -= c.prizes[j].weight; if(r <= 0){ hits[j]++; break; } }
    }
    const avg = c.prizes.reduce((s, p, i) => s + p.points * hits[i], 0) / 1000;
    body.querySelector('#ltSim').innerHTML = `<div class="hub-sub">📊 نتيجة المحاكاة (متوسط الجايزة ${avg.toFixed(2)} نقطة · صافي ${(avg - c.cost).toFixed(2)})</div>` +
      c.prizes.map((p, i) => `<div class="pt-simrow"><span>${esc(p.icon)} ${esc(p.label)}</span><div class="progress"><i style="width:${hits[i] / 10}%"></i></div><b class="num">${(hits[i] / 10).toFixed(1)}%</b></div>`).join('');
    toast.info('محاكاة بس — مفيش حاجة اتحفظت 🎲');
  };
  body.querySelector('[data-save-loot]').onclick = () => {
    try { points.saveLootConfig(read()); toast.success('اتحفظت إعدادات الصندوق 🎁'); }
    catch(e){ toast.error(e.message); }
  };
}
const prizeRow = (p, i) => `<div class="pt-prize">
  <input class="input" data-i value="${esc(p.icon || '🎁')}" title="أيقونة">
  <input class="input" data-l value="${esc(p.label || '')}" placeholder="اسم الجايزة">
  <select class="input" data-k><option value="points" ${p.kind === 'points' ? 'selected' : ''}>نقاط</option><option value="voucher" ${p.kind === 'voucher' ? 'selected' : ''}>قسيمة</option></select>
  <input class="input num" data-p type="number" value="${Number(p.points) || 0}" title="نقاط">
  <input class="input num" data-w type="number" value="${Number(p.weight) || 0}" title="وزن">
  <button class="btn btn-danger btn-sm" data-rm-prize>✕</button></div>`;

function renderRules(body){
  const r = points.getRules();
  body.innerHTML = `<div class="card" style="max-width:560px"><div class="card-title">⚙️ قواعد النقاط</div>
    <div class="efx-field"><label>الحضور</label><input class="input num" id="ruA" type="number" value="${r.attendance}"></div>
    <div class="efx-field"><label>التقييم / الامتحان</label><input class="input num" id="ruE" type="number" value="${r.eval}"></div>
    <div class="efx-field"><label>التفاعل</label><input class="input num" id="ruI" type="number" value="${r.interaction}"></div>
    <div class="efx-field"><label>الحد اليومي للطالب</label><input class="input num" id="ruL" type="number" value="${r.dailyLimit}"></div>
    ${modalNote('الحد اليومي بيمنع تضخّم النقاط — جوائز صندوق الحظ بتتخطّاه.')}
    <button class="btn btn-primary" data-save-rules>💾 حفظ القواعد</button></div>`;
  body.querySelector('[data-save-rules]').onclick = () => {
    points.saveRules({ attendance: Number(body.querySelector('#ruA').value), eval: Number(body.querySelector('#ruE').value), interaction: Number(body.querySelector('#ruI').value), dailyLimit: Number(body.querySelector('#ruL').value) });
    toast.success('اتحفظت القواعد ⚙️');
  };
}

function renderStats(body, groups){
  const gids = new Set(groups.map(g => g.id));
  const ids = new Set(); groups.forEach(g => (g.studentIds || []).forEach(s => ids.add(s)));
  const ledger = repo.list('manualPoints').filter(p => ids.has(p.studentId));
  const today = new Date().toISOString().slice(0, 10);
  const dayOf = t => new Date(t).toISOString().slice(0, 10);
  const granted = ledger.filter(p => p.points > 0);
  const reasons = {};
  granted.forEach(p => { const k = (p.reason || 'أخرى').split(' ').slice(0, 3).join(' '); reasons[k] = (reasons[k] || 0) + p.points; });
  const top = Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const max = Math.max(1, ...top.map(t => t[1]));
  const loot = repo.list('lootHistory').filter(l => ids.has(l.studentId));
  body.innerHTML = `<div class="kpi-grid">
      <div class="kpi"><span class="ico">✨</span><div class="v num">${granted.reduce((s, p) => s + p.points, 0)}</div><div class="l">إجمالي النقاط الممنوحة</div></div>
      <div class="kpi"><span class="ico">📅</span><div class="v num">${granted.filter(p => dayOf(p.at) === today).reduce((s, p) => s + p.points, 0)}</div><div class="l">نقاط النهاردة</div></div>
      <div class="kpi"><span class="ico">🎁</span><div class="v num">${loot.length}</div><div class="l">مرات فتح الصندوق</div></div>
      <div class="kpi"><span class="ico">🧑‍🎓</span><div class="v num">${ids.size}</div><div class="l">طلاب في النطاق</div></div>
    </div>
    <div class="card" style="margin-top:16px"><div class="card-title">🏅 أكتر أسباب المنح</div>
      ${top.length ? top.map(([k, v]) => `<div class="pt-simrow"><span>${esc(k)}</span><div class="progress"><i style="width:${v * 100 / max}%"></i></div><b class="num">${v}</b></div>`).join('') : '<div class="hub-muted">مفيش نقاط لسه</div>'}</div>`;
}