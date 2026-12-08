// Theme engine — exports every name any module may import.
// FIX: settings-page.js imports `applyTheme`; it was missing → the whole settings section crashed.
const KEY = 'eduflow_theme';
export const THEME_KEY = KEY;
export const THEMES = ['dark', 'light', 'auto'];
const listeners = new Set();
let media = null;

const systemDark = () => {
  try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch { return true; }
};
export function getTheme(){
  try { const v = localStorage.getItem(KEY); return THEMES.includes(v) ? v : 'dark'; } catch { return 'dark'; }
}
export const currentTheme = getTheme;
export function resolvedTheme(pref = getTheme()){
  return pref === 'auto' ? (systemDark() ? 'dark' : 'light') : pref;
}
/** Apply a theme to <html> and notify listeners. Accepts 'dark' | 'light' | 'auto'. */
export function applyTheme(pref = getTheme()){
  const mode = THEMES.includes(pref) ? pref : 'dark';
  const real = resolvedTheme(mode);
  const root = document.documentElement;
  root.dataset.theme = real;
  root.setAttribute('data-theme', real);
  root.dataset.themePref = mode;
  root.style.colorScheme = real;
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute('content', real === 'light' ? '#f4f6ff' : '#7c6df2');
  try { localStorage.setItem(KEY, mode); } catch {}
  listeners.forEach(f => { try { f({ pref: mode, resolved: real }); } catch {} });
  try { window.dispatchEvent(new CustomEvent('ef:theme', { detail: { pref: mode, resolved: real } })); } catch {}
  return real;
}
export function setTheme(pref){ return applyTheme(pref); }
export function toggleTheme(){
  return applyTheme(resolvedTheme(getTheme()) === 'dark' ? 'light' : 'dark');
}
export function initTheme(){
  const real = applyTheme(getTheme());
  if(!media){
    try {
      media = matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => { if(getTheme() === 'auto') applyTheme('auto'); };
      media.addEventListener ? media.addEventListener('change', onChange) : media.addListener(onChange);
    } catch {}
  }
  return real;
}
export function watchTheme(fn){
  listeners.add(fn);
  try { fn({ pref: getTheme(), resolved: resolvedTheme() }); } catch {}
  return () => listeners.delete(fn);
}
export const onThemeChange = watchTheme;
export function isDark(){ return resolvedTheme() === 'dark'; }
export function resetTheme(){ try { localStorage.removeItem(KEY); } catch {} return applyTheme('dark'); }
export default { getTheme, setTheme, applyTheme, initTheme, toggleTheme, watchTheme, resolvedTheme, isDark, resetTheme, THEMES, THEME_KEY };