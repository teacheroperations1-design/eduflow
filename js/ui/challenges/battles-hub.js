// Inter-group battles — filters, basis preview, new battle form, live standings, settle.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { toast } from '../components/toast.js';
import { confetti } from '../components/confetti.js';
import { openModal, modalNote, esc } from '../components/modal.js';
import { groupsInScope } from '../../domain/assignments.js';
import * as challenges from '../../domain/challenges.js';
import { filterBarHTML, bindFilterBar, filterGroups, emptyFilters } from '../components/filters.js';

const state = { f: emptyFilters(), basis: 'points', preview: '' };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const BASIS = [['points', 'كل النقاط'], ['attendance', 'الحضور'], ['exams', 'الامتحانات']];

export async function mountBattlesHub(el, opts = {}){
  const user = auth.getCurrentUser();
  const groups = filterGroups(groupsInScope(user), state.f);
  const battles = challenges.listBattles(user);
  const gOpts = groups.map(g => ({ value: g.id, label: g.name }));
  const preview = state.preview ? challenges.battleStandings(state.preview) : null;
  el.innerHTML = `
    <div class="bt-head"><h2>⚔️ التحديات والتصفيات</h2><p class="bt-sub">معارك بين المجموعات — المجموعة اللي طلابها يجيبوا أعلى نقاط تفوز</p></div>
    <div class="card bt-card"><div class="card-title">🔎 فلتر وتدقيق إعدادات المعركة</div>
      ${filterBarHTML(state.f, { placeholder: 'بحث باسم المجموعة…' })}
      <div class="bt-row"><div class="efx-field"><label>🎯 أساس احتساب النقاط</label><select class="input" id="btBasis">${BASIS.map(([v, l]) => `<option value="${v}" ${state.basis === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="efx-field"><label>📊 معاينة النتيجة الحالية</label><select class="input" id="btPreview"><option value="">اختار المجموعة الأولى</option>${battles.map(b => `<option value="${esc(b.id)}" ${state.preview === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></div></div>
      ${preview ? `<div class="bt-score"><div class="bt-side ${preview.leader === preview.battle.groupA ? 'win' : ''}"><b>${esc(repo.get('groups', preview.battle.groupA)?.name || '')}</b><span class="num">${fmt(preview.a)}</span></div><span class="bt-vs">VS</span><div class="bt-side ${preview.leader === preview.battle.groupB ? 'win' : ''}"><b>${esc(repo.get('groups', preview.battle.groupB)?.name || '')}</b><span class="num">${fmt(preview.b)}</span></div></div>` : ''}
    </div>
    <div class="card bt-card"><div class="card-title">⚔️ معركة جديدة</div>
      <div class="bt-row"><div class="efx-field"><label>المجموعة الأولى</label><select class="input" id="btA"><option value="">-- اختار --</option>${gOpts.map(g => `<option value="${esc(g.value)}">${esc(g.label)}</option>`).join('')}</select></div>
      <div class="efx-field"><label>المجموعة الثانية</label><select class="input" id="btB"><option value="">-- اختار --</option>${gOpts.map(g => `<option value="${esc(g.value)}">${esc(g.label)}</option>`).join('')}</select></div></div>
      <div class="bt-row"><div class="efx-field"><label>اسم المعركة</label><input class="input" id="btName" placeholder="مثال: معركة الأسبوع"></div>
      <div class="efx-field"><label>مكافأة الفوز (نقاط لكل طالب)</label><input class="input num" id="btReward" type="number" value="50"></div></div>
      <div class="bt-row"><div class="efx-field"><label>📅 تاريخ البداية</label><input class="input" id="btFrom" type="date" value="${new Date().toISOString().slice(0, 10)}"></div>
      <div class="efx-field"><label>📅 تاريخ النهاية</label><input class="input" id="btTo" type="date" value="${new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)}"></div></div>
      <button class="btn btn-primary bt-start" data-start>⚔️ ابدأ المعركة</button>
    </div>
    <div class="bt-list">${battles.length ? battles.map(b => battleCard(b)).join('') : '<div class="card empty"><span class="ico">⚔️</span>مفيش معارك — ابدأ أول معركة من الفورم فوق</div>'}</div>`;

  bindFilterBar(el, state.f, () => mountBattlesHub(el, opts));
  const on = (s, e, f) => { const n = el.querySelector(s); if(n) n.addEventListener(e, f); };
  on('#btBasis', 'change', e => { state.basis = e.target.value; });
  on('#btPreview', 'change', e => { state.preview = e.target.value; mountBattlesHub(el, opts); });
  on('[data-start]', 'click', () => {
    try {
      const b = challenges.createBattle({ name: el.querySelector('#btName').value, groupA: el.querySelector('#btA').value, groupB: el.querySelector('#btB').value, reward: Number(el.querySelector('#btReward').value), from: el.querySelector('#btFrom').value, to: el.querySelector('#btTo').value, basis: state.basis });
      toast.success('ابتدت المعركة ⚔️'); confetti(90); mountBattlesHub(el, opts);
    } catch(e){ toast.error(e.message); }
  });
  el.querySelectorAll('[data-settle]').forEach(b => b.onclick = () => openModal({ title: '🏆 حسم المعركة', bodyHtml: modalNote('هتتوزع المكافأة على طلاب المجموعة الفايزة دلوقتي.'), submitLabel: 'احسم 🏆', onSubmit: (d, close) => { const r = challenges.settleBattle(b.dataset.settle); close(true); toast.success(r.draw ? 'تعادل 🤝' : 'اتحسمت 🏆'); confetti(140); mountBattlesHub(el, opts); } }));
  el.querySelectorAll('[data-rm-battle]').forEach(b => b.onclick = () => { challenges.removeBattle(b.dataset.rmBattle); toast.info('اتمسحت'); mountBattlesHub(el, opts); });
}
function battleCard(b){
  const st = challenges.battleStandings(b.id);
  const ga = repo.get('groups', b.groupA), gb = repo.get('groups', b.groupB);
  const total = (st.a + st.b) || 1;
  return `<div class="card bt-battle ${b.status === 'settled' ? 'settled' : ''}">
    <div class="hub-ghead"><b>⚔️ ${esc(b.name)}</b><span class="chip ${b.status === 'settled' ? 'ok' : 'warn'}">${b.status === 'settled' ? (b.draw ? 'تعادل' : 'اتحسمت 🏆') : 'شغالة'}</span><span class="chip num">🎁 ${b.reward}</span></div>
    <div class="hub-muted num">${esc(b.from)} → ${esc(b.to)} · ${BASIS.find(x => x[0] === b.basis)?.[1] || ''}</div>
    <div class="bt-score"><div class="bt-side ${st.leader === b.groupA || b.winner === b.groupA ? 'win' : ''}"><b>${esc(ga?.name || '')}</b><span class="num">${fmt(st.a)}</span></div><span class="bt-vs">VS</span><div class="bt-side ${st.leader === b.groupB || b.winner === b.groupB ? 'win' : ''}"><b>${esc(gb?.name || '')}</b><span class="num">${fmt(st.b)}</span></div></div>
    <div class="bt-bar"><i style="width:${Math.round(st.a * 100 / total)}%"></i></div>
    <div class="hub-row-actions">${b.status !== 'settled' ? `<button class="btn btn-success btn-sm" data-settle="${esc(b.id)}">🏆 احسم</button>` : ''}<button class="btn btn-danger btn-sm" data-rm-battle="${esc(b.id)}">🗑️</button></div>
  </div>`;
}