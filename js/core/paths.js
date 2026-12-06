// Path helpers — context aware. moduleUrl() fixes dynamic-import base bugs (ui/ui, js/js, pages/pages).
export function isInPages(){ return location.pathname.includes('/pages/'); }
export function rootPath(){ return isInPages() ? '../' : ''; }
export function pageUrl(name){ return rootPath() + 'pages/' + String(name).replace(/^pages\//, ''); }
export function assetUrl(p){ return rootPath() + String(p).replace(/^\//, ''); }
export function indexUrl(){ return rootPath() + 'index.html'; }
/** Resolve a module specifier against the CALLER's import.meta.url (never against the loader's). */
export function moduleUrl(spec, base){
  try { return new URL(spec, base || location.href).href; }
  catch { return spec; }
}
/** Absolute page URL safe from any depth (no doubled /pages/pages/). */
export function pageHref(name){ return new URL(pageUrl(name), location.href).href; }