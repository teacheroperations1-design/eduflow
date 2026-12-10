// Project inventory — verified against the current tree (199 files).
export const DELETED = [
  'js/core/migrate-legacy.js','js/domain/centers-compat.js',
  'pages/diagnose.html','js/boot/diagnose.js','pages/integrity.html','js/boot/integrity.js',
  'pages/export-legacy.html','js/boot/export-legacy.js','pages/import.html','js/boot/import.js','js/core/legacy-import.js',
  'pages/setup.html','js/boot/setup.js',
  'js/ui/notify/notify-panel.js','js/ui/portal/grades-page.js','js/ui/portal/portal-shell.js',
  'js/ui/users/users-hub.js','js/ui/family/content-cards.js','js/ui/family/cycles-cards.js',
  'js/boot/rescue.js','pages/rescue.html',
  'js/boot/online.js','pages/online.html','js/ui/admin/online-hub.js',
  'js/boot/verify.js','pages/verify.html',
  'js/boot/media-setup.js','pages/media.html',
  'js/boot/login.js','workers/wa-sender.js','js/domain/wa-cloud.js'
];
export const ROOT_FILES = ['index.html','student-qr.html','scan.html','icon.svg','manifest.json','manifest.webmanifest','sw.js','assets/icon.svg','vercel.json'];
export const CSS_CORE = ['css/tokens.css','css/base.css','css/components.css','css/ui-fixes.css','css/mobile.css'];
export const CSS_PAGES = ['admin-home','admin','attendance','dashboard','door','exam','finance','ledger','points','portal-pro','portal','portals','print','public','schedule','student-pro','student-profile','users'].map(n=>'css/pages/'+n+'.css');
export const PAGES = ['about','academic','admin','assistant','checkin','cloud','door-poster','exam-taker','go','login','parent','print-qr','register','report','sso','student-profile','student','teacher','teachers','ticket'].map(n=>'pages/'+n+'.html');
export const ADAPTERS = ['firebase-adapter','local-adapter','rest-adapter'].map(n=>'js/adapters/'+n+'.js');
export const BOOT = ['admin','assistant','checkin','common-page','door-poster','exam-taker','health-check','parent','portal-hub','print-qr','public-pages','register','report','scan','sso-receiver','student-profile','student','teacher','ticket'].map(n=>'js/boot/'+n+'.js');
export const CORE = ['assets','auth','backup','budget','bus','cloud','cloud-index','config','firebase-config','images','init','inventory','live','media','paths','perf','push','qr','repo','roles','scheduler','secrets','seed','sso','sync','theme','wipe-all'].map(n=>'js/core/'+n+'.js');
export const DOMAIN = ['admin-controls','assignments','attendance','auto-digest','barcode-requests','centers','challenges','content','cycles','disputes','enrollment-guard','exam-engine','geo','groups','leaders','money','notify-policy','notify','ops','payments','permissions','points','printing','profile','requests','scan-access','schedule-overrides','schedule','settlements','site-content','store-shop','student-health','system-health','teacher-report','users','whatsapp'].map(n=>'js/domain/'+n+'.js');
export const UI = {
  admin: ['accounts-hub','admin-home','audit-hub','cleanup-hub','controls-hub','ecosystem-hub','motivation-hub','readiness-hub','reports-hub','settings-hub','site-hub','status-hub','students-analytics','viewas-hub'],
  assistant: ['barcode-requests-hub','board-publisher','centers-hub','geo-hub','leaders-hub','praise-hub','scanner','session-actions'],
  attendance: ['attendance-hub','objections-hub'],
  challenges: ['battles-hub','challenges'],
  components: ['activity','confetti','filters','group-filter','modal','motion','people','sync-badge','toast','tooltip'],
  content: ['content-hub','media-hub'],
  exam: ['exam-taker','photo-answer'],
  family: ['attendance-rating','platform-links','self-attendance'],
  groups: ['groups-hub'],
  ledger: ['ledger-modals','ledger-page','squares-strip'],
  money: ['accounting-hub','finance-calendar','money-page','settlement-hub'],
  notify: ['composer-hub','policy-hub'],
  ops: ['ops-hub','teacher-report-hub'],
  points: ['points-hub'],
  portal: ['leader-panel','learn-pages','parent-home','portal-content','priority-alerts','rewards-card','settings-page','student-home','student-shell','teacher-home','welcome-page'],
  print: ['print-engine'],
  schedule: ['board-modals','board'],
  store: ['store-hub'],
  users: ['academic-actions','enroll-fix','requests-hub','student-detail','student-profile-hub','students-hub']
};
export const UI_FILES = Object.entries(UI).flatMap(([d,ns])=>ns.map(n=>`js/ui/${d}/${n}.js`));
export const ALL = [...ROOT_FILES,...CSS_CORE,...CSS_PAGES,...PAGES,...ADAPTERS,...BOOT,...CORE,...DOMAIN,...UI_FILES];
export const ENTRY = new Set([...ROOT_FILES,...PAGES,...BOOT]);
export const COLLECTIONS = [
  'users','groups','centers','cycles','attendance','checkIns','payments','legacyDue','virtualDue',
  'settlements','disputes','manualPoints','exams','examAttempts','challenges','challengeAttempts',
  'videos','materials','classPosts','notifications','notifyReads','notifySettings','notifyDedup',
  'scheduleChangeLog','dayOverrides','cancelledSessions','storeCatalog','storeOrders','lootHistory',
  'requests','barcodeRequests','leaderPayments','followUps','composerLog','waQueue','auditLog',
  'ledgerLog','printLog','enrollments','legacyArchive','ssoHandoffs','meta','pushSubs','images','events'
];
export const LOCAL_ONLY = ['auditLog','notifyDedup','notifyReads','printLog','composerLog','followUps'];
export const isText = f => /\.(js|css|html|json|webmanifest|svg)$/i.test(f);
export const count = () => ALL.length;