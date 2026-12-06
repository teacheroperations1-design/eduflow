// EduFlow service worker — offline-first shell, stale-while-revalidate for code/assets,
// network-first for documents, never caches API calls. Versioned and self-cleaning.
const VERSION = 'eduflow-v7';
const SHELL = VERSION + '-shell';
const RUNTIME = VERSION + '-runtime';

const CORE = [
  './', 'index.html', 'icon.svg', 'assets/icon.svg', 'manifest.json', 'manifest.webmanifest',
  'css/tokens.css', 'css/base.css', 'css/components.css', 'css/ui-fixes.css',
  'css/pages/dashboard.css', 'css/pages/users.css', 'css/pages/ledger.css', 'css/pages/schedule.css',
  'css/pages/attendance.css', 'css/pages/finance.css', 'css/pages/points.css', 'css/pages/admin.css',
  'css/pages/admin-home.css', 'css/pages/student-pro.css', 'css/pages/exam.css', 'css/pages/portal.css',
  'css/pages/portal-pro.css', 'css/pages/portals.css', 'css/pages/print.css', 'css/pages/public.css',
  'css/pages/door.css', 'css/pages/student-profile.css',
  'pages/login.html', 'pages/admin.html', 'pages/assistant.html', 'pages/teacher.html',
  'pages/student.html', 'pages/parent.html', 'pages/checkin.html', 'pages/exam-taker.html',
  'pages/print-qr.html', 'pages/register.html', 'pages/about.html', 'pages/teachers.html',
  'pages/integrity.html', 'pages/diagnose.html', 'pages/student-profile.html',
  'pages/door-poster.html', 'pages/report.html', 'pages/ticket.html',
  'js/boot/health-check.js'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.allSettled(CORE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => {
  if(e.data === 'SKIP_WAITING') self.skipWaiting();
  if(e.data === 'CLEAR_CACHE') e.waitUntil(caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))));
});

const isApi = url => /\/(api|rest|firestore|googleapis)\//i.test(url.pathname) || url.origin !== self.location.origin;

self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(isApi(url)) return;                       // never cache writes/remote data
  if(url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isDoc = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if(isDoc){
    e.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const c = await caches.open(SHELL);
        c.put(req, fresh.clone()).catch(() => {});
        return fresh;
      } catch {
        const cached = await caches.match(req, { ignoreSearch: true }) || await caches.match(req);
        if(cached) return cached;
        const shell = await caches.match('pages/assistant.html') || await caches.match('index.html');
        return shell || new Response('<!doctype html><meta charset="utf-8"><div style="font-family:sans-serif;padding:40px;text-align:center"><h2>📴 مفيش نت</h2><p>افتح المنصة مرة واحدة وانت متصل عشان تشتغل بدون نت بعدها.</p></div>', { headers: { 'Content-Type': 'text/html;charset=utf-8' } });
      }
    })());
    return;
  }
  // code + assets: stale-while-revalidate
  e.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    const network = fetch(req).then(res => {
      if(res && res.status === 200 && res.type === 'basic'){
        caches.open(RUNTIME).then(c => c.put(req, res.clone())).catch(() => {});
      }
      return res;
    }).catch(() => null);
    return cached || (await network) || new Response('', { status: 504 });
  })());
});