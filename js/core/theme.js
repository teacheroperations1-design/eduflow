// Theme — dark default, persisted, delegated toggle for any [data-theme-toggle] button
const KEY = 'eduflow_theme';
export function getTheme(){ return localStorage.getItem(KEY) || 'dark'; }
export function setTheme(t){
  const v = t === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', v);
  localStorage.setItem(KEY, v);
  syncToggles();
}
export function toggleTheme(){ setTheme(getTheme() === 'dark' ? 'light' : 'dark'); }
export function initTheme(){
  setTheme(getTheme());
  if(!window.__efThemeBound){
    window.__efThemeBound = true;
    document.addEventListener('click', e => {
      if(e.target.closest('[data-theme-toggle]')) toggleTheme();
    });
  }
}
function syncToggles(){
  const dark = getTheme() === 'dark';
  document.querySelectorAll('[data-theme-toggle]').forEach(b => {
    b.textContent = dark ? '☀️' : '🌙';
    b.title = dark ? 'التبديل للوضع الفاتح' : 'التبديل للوضع الداكن';
    b.setAttribute('aria-label', b.title);
  });
}