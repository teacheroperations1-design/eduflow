// Core init — window.EduFlow, favicon, guarded manifest/SW (auto-activate when B1.2 files land, D-004),
// database bootstrap, live branding, Drive direct-link helper.
import { repo } from './repo.js';
import { EventBus } from './bus.js';
import { auth } from './auth.js';
import { SeedManager } from './seed.js';
import { EduFlowConfig } from './config.js';
import { initTheme } from './theme.js';
import { assetUrl } from './paths.js';

const FALLBACK_ICON = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#6366f1"/><path d="M32 14 54 24 32 34 10 24Z" fill="#fff"/><path d="M20 29v9c0 4 5 8 12 8s12-4 12-8v-9l-12 5.5Z" fill="#fff" opacity=".9"/></svg>'
);

export function initCore(){
  if(window.EduFlow) return window.EduFlow;
  initTheme();
  ensureFavicon();
  window.EduFlow = {
    Config: EduFlowConfig,
    EventBus,
    repo,
    auth,
    seeder: new SeedManager(repo),
    brand: { ...EduFlowConfig.brand }
  };
  injectManifest();
  registerSW();
  return window.EduFlow;
}

export async function initDatabase(){
  initCore();
  await repo.init();
  await window.EduFlow.seeder.seedIfNeeded();
  await applyBranding();
  return window.EduFlow;
}

export async function applyBranding(){
  const meta = repo.get('meta', 'platform') || {};
  const b = { ...EduFlowConfig.brand, ...(meta.branding || {}) };
  const root = document.documentElement;
  const pc = b.primaryColor || '#6366f1', ac = b.accentColor || '#a78bfa';
  root.style.setProperty('--color-primary', pc);
  root.style.setProperty('--primary-dark', shade(pc, .82));
  root.style.setProperty('--accent', ac);
  root.style.setProperty('--primary-glow', rgba(pc, .35));
  if(b.font && b.font !== 'Cairo'){
    loadFont(b.font);
    root.style.setProperty('--font-ar', `'${b.font}','Cairo',sans-serif`);
  }
  document.querySelectorAll('[data-brand-name]').forEach(el => el.textContent = b.name || 'EduFlow');
  document.querySelectorAll('[data-brand-company]').forEach(el => el.textContent = b.company || 'Habbash Group');
  document.querySelectorAll('[data-brand-support]').forEach(el => el.textContent = b.supportPhone || '01505497845');
  const wa = '2' + String(b.supportPhone || '01505497845').replace(/\D/g, '');
  document.querySelectorAll('[data-brand-wa]').forEach(a => a.href = 'https://wa.me/' + wa);
  const logo = b.logoUrl || assetUrl('icon.svg');
  document.querySelectorAll('[data-brand-logo]').forEach(img => img.src = logo);
  if(b.logoUrl) setFavicon(b.logoUrl);
  if(window.EduFlow) window.EduFlow.brand = { name: b.name, company: b.company, supportPhone: b.supportPhone, wa };
}

export function driveDirect(url){
  const s = String(url || '');
  const m = s.match(/\/file\/d\/([\w-]{10,})/) || s.match(/[?&]id=([\w-]{10,})/);
  return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1200` : url;
}

/* ---------- internals ---------- */
function ensureFavicon(){
  if(!document.querySelector('link[rel~="icon"]')) setFavicon(FALLBACK_ICON);
}
function setFavicon(href){
  let l = document.querySelector('link[rel~="icon"]');
  if(!l){ l = document.createElement('link'); l.rel = 'icon'; document.head.appendChild(l); }
  l.href = href;
}
async function injectManifest(){
  try {
    const r = await fetch(assetUrl('manifest.webmanifest'), { method: 'HEAD' });
    if(r.ok && !document.querySelector('link[rel="manifest"]')){
      const l = document.createElement('link');
      l.rel = 'manifest'; l.href = assetUrl('manifest.webmanifest');
      document.head.appendChild(l);
    }
  } catch { /* B1.2 not delivered yet — silent */ }
}
async function registerSW(){
  if(!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  try {
    const r = await fetch(assetUrl('sw.js'), { method: 'HEAD' });
    if(r.ok) await navigator.serviceWorker.register(assetUrl('sw.js'));
  } catch(e){ console.info('[sw] not active yet:', e.message); }
}
function parseHex(h){
  const m = String(h).replace('#', '');
  const f = m.length === 3 ? m.split('').map(c => c + c).join('') : m;
  return [parseInt(f.slice(0, 2), 16) || 0, parseInt(f.slice(2, 4), 16) || 0, parseInt(f.slice(4, 6), 16) || 0];
}
function shade(h, f){
  const [r, g, b] = parseHex(h);
  return '#' + [r, g, b].map(v => Math.round(v * f).toString(16).padStart(2, '0')).join('');
}
function rgba(h, a){ const [r, g, b] = parseHex(h); return `rgba(${r},${g},${b},${a})`; }
function loadFont(name){
  const id = 'ef-brand-font';
  if(document.getElementById(id)) return;
  const l = document.createElement('link');
  l.id = id; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(name) + ':wght@300;400;600;700;800;900&display=swap';
  document.head.appendChild(l);
}