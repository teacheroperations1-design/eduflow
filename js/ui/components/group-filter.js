// Reusable group filter bar — enrollment reality, stage, grade, center, teacher, cycle, search.
// Persisted per screen so the user sets it once. Used by money-page, settlement-hub, accounting-hub.
import { repo } from '../../core/repo.js';
import { auth } from '../../core/auth.js';
import { groupsInScope } from '../../domain/assignments.js';
import { STAGES } from './filters.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = (v,d=0) => Number.isFinite(Number(v)) ? Number(v) : d;
const norm = s => String(s??'').toLowerCase().replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
const KEY = k => 'eduflow_gf_' + k;

export const REALITY = [
  { key:'all',      ar:'كل المجموعات',      hint:'الحقيقي والافتراضي مع بعض' },
  { key:'real',     ar:'مسجّل واقعي',       hint:'فيها طلاب فعلاً' },
  { key:'empty',    ar:'فاضبة',             hint:'مفيش ولا طالب' },
  { key:'virtual',  ar:'افتراضي / متوقع',   hint:'العدد المتوقع أكبر من المسجّل' },
  { key:'gap',      ar:'ناقص طلاب',         hint:'المسجّل أقل من المتوقع' },
  { key:'over',     ar:'زيادة عن المتوقع',  hint:'المسجّل أكتر من المتوقع' },
  { key:'full',     ar:'مكتملة',            hint:'المسجّل = المتوقع' }
];
const DEFAULTS = { q:'', reality:'all', stage:'', grade:'', center:'', teacher:'', cycle:'', sort:'name' };

export function loadState(screen){
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY(screen)) || '{}'), q:'' }; }
  catch { return { ...DEFAULTS }; }
}
export function saveState(screen, st){
  try {
    const { reality, stage, grade, center, teacher, cycle, sort } = st;
    localStorage.setItem(KEY(screen), JSON.stringify({ reality, stage, grade, center, teacher, cycle, sort }));
  } catch {}
}
export function resetState(screen){ try { localStorage.removeItem(KEY(screen)); } catch {} return { ...DEFAULTS }; }

/** Classify a group's enrollment reality. */
export function realityOf(g){
  const real = (g.studentIds || []).length;
  const expected = num(g.expectedStudents, 0);
  return { real, expected, virtual: Math.max(0, expected - real),
    isEmpty: real === 0, hasGap: expected > real, isOver: real > expected,
    isFull: expected > 0 && real === expected, isVirtualOnly: real === 0 && expected > 0 };
}
function matchReality(g, key){
  if(key === 'all') return true;
  const r = realityOf(g);
  if(key === 'real') return r.real > 0;
  if(key === 'empty') return r.isEmpty;
  if(key === 'virtual') return r.expected > 0;
  if(key === 'gap') return r.hasGap;
  if(key === 'over') return r.isOver;
  if(key === 'full') return r.isFull;
  return true;
}
export function applyFilter(groups, st){
  let rows = groups.filter(g => matchReality(g, st.reality));
  if(st.stage) rows = rows.filter(g => (g.stage||'') === st.stage);
  if(st.grade) rows = rows.filter(g => (g.grade||'') === st.grade);
  if(st.center) rows = rows.filter(g => (g.center||'') === st.center);
  if(st.teacher) rows = rows.filter(g => g.teacherId === st.teacher);
  if(st.cycle === 'open') rows = rows.filter(g => { const c = repo.get('cycles', g.id); return !!c && Object.keys(c.months||{}).length > 0; });
  if(st.cycle === 'none') rows = rows.filter(g => { const c = repo.get('cycles', g.id); return !c || !Object.keys(c.months||{}).length; });
  if(st.q){ const k = norm(st.q); rows = rows.filter(g => norm(g.name).includes(k) || norm(g.center).includes(k) || norm(g.grade).includes(k)); }
  const by = {
    name:(a,b)=>String(a.name).localeCompare(String(b.name),'ar'),
    students:(a,b)=>(b.studentIds||[]).length-(a.studentIds||[]).length,
    gap:(a,b)=>realityOf(b).virtual-realityOf(a).virtual,
    fee:(a,b)=>num(b.monthlyFee)-num(a.monthlyFee),
    grade:(a,b)=>String(a.grade||'').localeCompare(String(b.grade||''),'ar')
  };
  return [...rows].sort(by[st.sort] || by.name);
}
export function summary(groups){
  let real = 0, expected = 0, empty = 0, gap = 0, over = 0;
  for(const g of groups){
    const r = realityOf(g);
    real += r.real; expected += r.expected;
    if(r.isEmpty) empty++;
    if(r.hasGap) gap++;
    if(r.isOver) over++;
  }
  return { groups: groups.length, real, expected, virtual: Math.max(0, expected - real), empty, gap, over };
}

const CSS = `
.gf{--line:rgba(146,152,255,.2);--line2:rgba(150,164,190,.14);--txt:#f0f3ff;--txt2:#c6cfe8;--mute:#8b97ba;--dim:#606d92;
 --iris:#7c6df2;--iris2:#a78bfa;--cyan:#22d3ee;--jade:#10b981;--jade2:#34d399;--amber:#f59e0b;--amber2:#fbbf24;--rose:#ef4444;--rose2:#f87171;
 display:flex;flex-direction:column;gap:10px;font-family:var(--font-ar,'Cairo',sans-serif);color:var(--txt)}
.gf *{box-sizing:border-box}
.gf-bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:linear-gradient(135deg,rgba(14,19,50,.85),rgba(9,13,36,.7));border:1px solid var(--line);border-radius:15px;padding:12px 14px}
.gf-bar input,.gf-bar select{padding:10px 12px;border-radius:11px;border:1px solid var(--line2);background:rgba(4,6,26,.65);color:var(--txt);font-family:inherit;font-size:12.5px;font-weight:700;transition:.16s}
.gf-bar input{flex:2;min-width:170px}
.gf-bar select{flex:1;min-width:126px;max-width:180px}
.gf-bar input:focus,.gf-bar select:focus{outline:none;border-color:var(--iris);box-shadow:0 0 0 3px rgba(124,109,242,.16)}
.gf-chips{display:flex;gap:6px;flex-wrap:wrap}
.gf-chip{padding:7px 13px;border-radius:99px;border:1px solid var(--line2);background:rgba(4,6,26,.55);color:var(--txt2);font-family:inherit;font-size:11px;font-weight:800;cursor:pointer;transition:.15s;white-space:nowrap}
.gf-chip:hover{border-color:var(--iris);color:var(--iris2)}
.gf-chip.on{background:linear-gradient(135deg,var(--iris),#5b4fd6);color:#fff;border-color:transparent;box-shadow:0 5px 14px rgba(92,79,214,.3)}
.gf-chip .n{font-family:'Poppins',monospace;opacity:.85;margin-inline-start:4px}
.gf-sum{display:flex;gap:8px;flex-wrap:wrap}
.gf-s{flex:1;min-width:88px;background:rgba(4,6,26,.55);border:1px solid var(--line2);border-radius:12px;padding:10px 8px;text-align:center}
.gf-s b{display:block;font-family:'Poppins',monospace;font-size:18px;font-weight:800;color:var(--iris2);line-height:1.1}
.gf-s.jade b{color:var(--jade2)}.gf-s.amber b{color:var(--amber2)}.gf-s.rose b{color:var(--rose2)}
.gf-s span{display:block;font-size:9px;color:var(--mute);font-weight:700;margin-top:3px}
.gf-scope{display:inline-flex;align-items:center;gap:6px;font-size:10.5px;font-weight:800;padding:5px 12px;border-radius:99px;background:linear-gradient(135deg,rgba(124,109,242,.2),rgba(34,211,238,.1));border:1px solid rgba(124,109,242,.4);color:var(--iris2);white-space:nowrap}
.gf-reset{padding:9px 13px;border-radius:11px;border:1px solid var(--line2);background:rgba(4,6,26,.55);color:var(--txt2);font-family:inherit;font-size:11px;font-weight:800;cursor:pointer;transition:.16s;white-space:nowrap}
.gf-reset:hover{border-color:rgba(167,139,250,.5);color:var(--iris2)}
@media (max-width:640px){.gf-bar input,.gf-bar select{flex:1 1 calc(50% - 5px);max-width:100%}.gf-bar input{flex:1 1 100%}.gf-s{min-width:calc(33.33% - 6px)}}
`;
function css(){ if(document.getElementById('gfCss')) return; const s=document.createElement('style'); s.id='gfCss'; s.textContent=CSS; document.head.appendChild(s); }

/**
 * Renders the bar + summary into `el`, returns the filtered groups.
 * onChange(filteredGroups, state) fires on every change.
 */
export function mountGroupFilter(el, { screen, state, onChange, showSummary = true, user = null }){
  css();
  const me = user || auth.getCurrentUser();
  const all = groupsInScope(me);
  const centersList = [...new Set(all.map(g=>g.center).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  const gradesList = [...new Set(all.filter(g=>!state.stage||g.stage===state.stage).map(g=>g.grade).filter(Boolean))];
  const teachersList = repo.query('users', u => u.role === 'teacher');
  const counts = Object.fromEntries(REALITY.map(r => [r.key, all.filter(g => matchReality(g, r.key)).length]));
  const filtered = applyFilter(all, state);
  const S = summary(filtered);
  const scope = [state.center && '🏢 '+state.center, state.teacher && '🧑‍🏫 '+(repo.get('users',state.teacher)?.name||''), state.grade && '🎓 '+state.grade, REALITY.find(r=>r.key===state.reality)?.ar].filter(Boolean).join(' · ');

  el.innerHTML = `<div class="gf">
    <div class="gf-chips">${REALITY.map(r => `<button class="gf-chip ${state.reality===r.key?'on':''}" data-r="${r.key}" title="${esc(r.hint)}">${esc(r.ar)}<span class="n">${counts[r.key]}</span></button>`).join('')}</div>
    <div class="gf-bar">
      <input data-q placeholder="🔎 مجموعة / سنتر / صف…" value="${esc(state.q)}">
      <select data-center><option value="">🏢 كل السناتر</option>${centersList.map(c=>`<option ${state.center===c?'selected':''}>${esc(c)}</option>`).join('')}</select>
      <select data-teacher><option value="">🧑‍🏫 كل الأساتذة</option>${teachersList.map(t=>`<option value="${esc(t.id)}" ${state.teacher===t.id?'selected':''}>${esc(t.name)}</option>`).join('')}</select>
      <select data-stage><option value="">كل المراحل</option>${STAGES.map(s=>`<option ${state.stage===s?'selected':''}>${esc(s)}</option>`).join('')}</select>
      <select data-grade><option value="">كل الصفوف</option>${gradesList.map(g=>`<option ${state.grade===g?'selected':''}>${esc(g)}</option>`).join('')}</select>
      <select data-cycle><option value="">كل الدورات</option><option value="open" ${state.cycle==='open'?'selected':''}>دورة مفتوحة</option><option value="none" ${state.cycle==='none'?'selected':''}>بدون دورة</option></select>
      <select data-sort><option value="name">الاسم</option><option value="students" ${state.sort==='students'?'selected':''}>الأكثر طلاب</option><option value="gap" ${state.sort==='gap'?'selected':''}>الأكبر نقص</option><option value="fee" ${state.sort==='fee'?'selected':''}>الأعلى شهرية</option><option value="grade" ${state.sort==='grade'?'selected':''}>الصف</option></select>
      <button class="gf-reset" data-reset>↩️ مسح</button>
    </div>
    ${showSummary?`<div class="gf-sum">
      <div class="gf-s"><b>${S.groups}</b><span>مجموعة</span></div>
      <div class="gf-s jade"><b>${S.real}</b><span>مسجّل واقعي</span></div>
      <div class="gf-s"><b>${S.expected}</b><span>متوقع</span></div>
      <div class="gf-s amber"><b>${S.virtual}</b><span>افتراضي</span></div>
      <div class="gf-s ${S.empty?'rose':''}"><b>${S.empty}</b><span>فاضبة</span></div>
      <div class="gf-s ${S.gap?'amber':''}"><b>${S.gap}</b><span>ناقص</span></div>
      <div class="gf-s ${S.over?'rose':''}"><b>${S.over}</b><span>زيادة</span></div>
    </div>`:''}
    <span class="gf-scope">${esc(scope || 'كل المجموعات')}</span>
  </div>`;

  const fire = () => { saveState(screen, state); onChange?.(applyFilter(all, state), state); };
  el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { state.reality = b.dataset.r; fire(); });
  let t = 0;
  const qi = el.querySelector('[data-q]');
  qi.oninput = () => { clearTimeout(t); const v = qi.value, c = qi.selectionStart; t = setTimeout(() => { state.q = v; saveState(screen, state); onChange?.(applyFilter(all, state), state); const n = el.querySelector('[data-q]'); if(n){ n.focus(); try{ n.setSelectionRange(c,c); }catch{} } }, 220); };
  const bind = (sel, key, resetGrade = false) => { const s = el.querySelector(sel); if(s) s.onchange = () => { state[key] = s.value; if(resetGrade) state.grade = ''; fire(); }; };
  bind('[data-center]','center'); bind('[data-teacher]','teacher'); bind('[data-stage]','stage',true);
  bind('[data-grade]','grade'); bind('[data-cycle]','cycle'); bind('[data-sort]','sort');
  el.querySelector('[data-reset]').onclick = () => { Object.assign(state, resetState(screen)); fire(); };
  return filtered;
}
export default mountGroupFilter;