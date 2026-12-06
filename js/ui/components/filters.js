// Filters — text search filters the DOM LIVE (no re-render → focus/caret never lost).
// Selects re-render normally. Focus is also restored defensively after any re-render.
import { esc } from './modal.js';

export const STAGES = ['ابتدائي', 'إعدادي', 'ثانوي'];
const GRADES = {
  'ابتدائي': ['الأول الابتدائي', 'الثاني الابتدائي', 'الثالث الابتدائي', 'الرابع الابتدائي', 'الخامس الابتدائي', 'السادس الابتدائي'],
  'إعدادي': ['الأول الإعدادي', 'الثاني الإعدادي', 'الثالث الإعدادي'],
  'ثانوي': ['الأول الثانوي', 'الثاني الثانوي', 'الثالث الثانوي']
};
export const gradesOf = stage => GRADES[stage] || GRADES['ثانوي'];
export const allGrades = () => [...GRADES['ابتدائي'], ...GRADES['إعدادي'], ...GRADES['ثانوي']];
export const emptyFilters = () => ({ center: '', stage: '', grade: '', group: '', q: '' });
const norm = s => String(s ?? '').toLowerCase().replace(/[\s\-_.،]/g, '');

export function filterGroups(list, f){
  let out = [...list];
  if(f.center) out = out.filter(g => (g.center || '') === f.center);
  if(f.stage) out = out.filter(g => g.stage === f.stage);
  if(f.grade) out = out.filter(g => g.grade === f.grade);
  if(f.group) out = out.filter(g => g.id === f.group);
  if(f.q){ const k = norm(f.q); out = out.filter(g => norm(g.name).includes(k) || norm(g.center).includes(k) || norm(g.grade).includes(k)); }
  return out;
}
export function filterStudents(list, f, groups = []){
  let out = [...list];
  const inGroup = f.group ? new Set((groups.find(g => g.id === f.group)?.studentIds) || []) : null;
  if(inGroup) out = out.filter(s => inGroup.has(s.id));
  if(f.center || f.stage || f.grade){
    const gids = new Set(filterGroups(groups, { ...f, group: '', q: '' }).map(g => g.id));
    const ids = new Set();
    groups.filter(g => gids.has(g.id)).forEach(g => (g.studentIds || []).forEach(id => ids.add(id)));
    out = out.filter(s => ids.has(s.id));
  }
  if(f.q){ const k = norm(f.q); out = out.filter(s => [s.name, s.code, s.legacyCode, s.phone, s.parentPhone, s.school].some(v => norm(v).includes(k))); }
  return out;
}
export function filterBarHTML(f, { placeholder = '🔎 بحث…', groups = [], showGroup = true } = {}){
  const centers = [...new Set(groups.map(g => g.center).filter(Boolean))];
  const grades = [...new Set(groups.filter(g => !f.stage || g.stage === f.stage).map(g => g.grade).filter(Boolean))];
  const gOpts = groups.filter(g => (!f.center || (g.center || '') === f.center) && (!f.stage || g.stage === f.stage) && (!f.grade || g.grade === f.grade));
  return `<div class="fb-bar">
    <select class="input fb-f" data-f="center"><option value="">🏢 كل السناتر</option>${centers.map(c => `<option ${c === f.center ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <select class="input fb-f" data-f="stage"><option value="">🎓 كل المراحل</option>${STAGES.map(s => `<option ${s === f.stage ? 'selected' : ''}>${s}</option>`).join('')}</select>
    <select class="input fb-f" data-f="grade"><option value="">📚 كل الصفوف</option>${(grades.length ? grades : allGrades()).map(g => `<option ${g === f.grade ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
    ${showGroup && groups.length ? `<select class="input fb-f" data-f="group"><option value="">👥 كل المجموعات</option>${gOpts.map(g => `<option value="${esc(g.id)}" ${g.id === f.group ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>` : ''}
    <input class="input fb-q" data-f="q" placeholder="${esc(placeholder)}" value="${esc(f.q)}" autocomplete="off">
  </div>`;
}
/** Live text filter over rendered rows/cards — keeps typing uninterrupted. */
export function applyTextFilter(root, q){
  const k = norm(q);
  const targets = root.querySelectorAll('.table-wrap tbody tr, .hub-grid > .card, .gh-grid > .card, .ac-grid > .card, .se-lines > .card, .fc-grid > .card, .ld-group, .as-inbox > .as-irow, .sh-drop > .sh-card');
  let shown = 0;
  targets.forEach(el => {
    const hit = !k || norm(el.textContent).includes(k);
    el.style.display = hit ? '' : 'none';
    if(hit) shown++;
  });
  const meta = root.querySelector('.fb-count');
  if(meta) meta.textContent = shown;
  return shown;
}
export function bindFilterBar(root, f, rerender, { liveSearch = true } = {}){
  const active = document.activeElement;
  const focusKey = active?.dataset?.f || active?.id || null;
  const caret = active?.selectionStart ?? null;
  const restore = () => {
    if(!focusKey) return;
    const el = root.querySelector(`[data-f="${focusKey}"]`) || (root.querySelector('#' + CSS.escape(focusKey)) ?? null);
    if(el && el.focus){ el.focus({ preventScroll: true }); if(caret !== null && el.setSelectionRange){ try { el.setSelectionRange(caret, caret); } catch {} } }
  };
  root.querySelectorAll('[data-f]').forEach(inp => {
    const key = inp.dataset.f;
    if(key === 'q' && liveSearch){
      inp.addEventListener('input', () => { f.q = inp.value; applyTextFilter(root, f.q); });
      inp.addEventListener('keydown', e => { if(e.key === 'Escape'){ inp.value = ''; f.q = ''; applyTextFilter(root, ''); } });
      return;
    }
    inp.addEventListener('change', () => {
      f[key] = inp.value;
      if(key === 'stage'){ f.grade = ''; f.group = ''; }
      if(key === 'center') f.group = '';
      rerender();
      requestAnimationFrame(restore);
    });
  });
  if(f.q && liveSearch) requestAnimationFrame(() => applyTextFilter(root, f.q));
}