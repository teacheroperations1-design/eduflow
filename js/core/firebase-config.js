// Firebase + media config. apiKey is public by design; security comes from Rules.
// Cloudinary is UNSIGNED — no API secret anywhere in the client.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBj2wM0CgWbXVohSTI8y5fIPmT1vNw3Jl8',
  authDomain: 'follow-up-ee4cc.firebaseapp.com',
  databaseURL: 'https://follow-up-ee4cc-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'follow-up-ee4cc',
  storageBucket: 'follow-up-ee4cc.firebasestorage.app',
  messagingSenderId: '470554698600',
  appId: '1:470554698600:web:0ae9fa5a6f263930fe2cdd',
  measurementId: 'G-B31RT3KJDP'
};
/** Cloudinary — image bytes live here, Firestore keeps only the URL. */
export const CLOUDINARY = {
  cloudName: 'awx9bmx8',
  uploadPreset: 'eduflow_unsigned',
  folder: 'eduflow'
};
export const PROJECT_LABEL = 'follow-up-ee4cc';
export const CONSOLE_URL = 'https://console.firebase.google.com/project/follow-up-ee4cc/firestore/data';
export const RULES_URL = 'https://console.firebase.google.com/project/follow-up-ee4cc/firestore/rules';
export const AUTH_URL = 'https://console.firebase.google.com/project/follow-up-ee4cc/authentication/providers';
export const USAGE_URL = 'https://console.firebase.google.com/project/follow-up-ee4cc/firestore/usage';
export const CLOUDINARY_URL = 'https://console.cloudinary.com/app/c-30b9de56eae62924d9c1583a64e342/settings/upload/presets';
export const SDK_VER = '10.12.2';
export const SDK_BASE = 'https://www.gstatic.com/firebasejs/' + SDK_VER + '/';

export const ALL_COLLECTIONS = [
  'users','groups','centers','cycles','attendance','checkIns','payments','legacyDue','virtualDue',
  'settlements','disputes','manualPoints','exams','examAttempts','challenges','challengeAttempts',
  'videos','materials','classPosts','notifications','notifyReads','notifySettings','notifyDedup',
  'scheduleChangeLog','dayOverrides','cancelledSessions','storeCatalog','storeOrders','lootHistory',
  'requests','barcodeRequests','leaderPayments','followUps','composerLog','waQueue','auditLog',
  'ledgerLog','printLog','enrollments','legacyArchive','ssoHandoffs','meta','pushSubs','images'
];
export const LEGACY_COLLECTIONS = [
  'students','teachers','assistants','admins','parents','sessions','sessionLogs','fees','invoices',
  'expenses','centersShare','monthlyFees','attendanceLogs','grades','results','examsOld','questions',
  'questionBanks','posts','announcements','messages','chats','notificationsOld','tokens','devices',
  'settings','config','counters','logs','activity','activityLogs','audit','backups','imports','exports',
  'legacy','legacyData','oldData','archive','archives','temp','cache','drafts','trash','deleted',
  'points','pointsLog','rewards','coupons','vouchers','orders','products','books','cart','checkout'
];
export const LOCAL_ONLY = ['auditLog','notifyDedup','notifyReads','printLog','composerLog','followUps'];
export const CRITICAL = ['users','groups','centers','cycles','attendance','payments','meta','enrollments','classPosts','manualPoints','exams','examAttempts'];

export const RULES_OPEN = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} { allow read, write: if true; }
  }
}`;
export const RULES_SAFE = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function me() { return get(/databases/$(database)/documents/users/$(request.auth.uid)).data; }
    function isAdmin() { return signedIn() && me().role == 'admin'; }
    function isStaff() { return signedIn() && me().role in ['admin','assistant','teacher']; }
    match /auditLog/{id} { allow read, write: if false; }
    match /notifyDedup/{id} { allow read, write: if false; }
    match /notifyReads/{id} { allow read, write: if false; }
    match /printLog/{id} { allow read, write: if false; }
    match /composerLog/{id} { allow read, write: if false; }
    match /followUps/{id} { allow read, write: if isStaff(); }
    match /ssoHandoffs/{code} {
      allow read, create: if true;
      allow update: if request.resource.data.used == true && resource.data.used == false;
      allow delete: if isAdmin();
    }
    match /users/{uid} {
      allow read: if signedIn() && (request.auth.uid == uid || isStaff());
      allow create, delete: if isAdmin();
      allow update: if isAdmin() || (signedIn() && request.auth.uid == uid);
    }
    match /{document=**} { allow read: if signedIn(); allow write: if isStaff(); }
  }
}`;
export const RULES_AUTH = RULES_SAFE;
export const RULES_LIMITED = RULES_OPEN;
export const SECURITY_NOTES = [
  ['🔑','apiKey مش سر','الأمان من القواعد مش من إخفاء المفتاح.'],
  ['🖼️','Cloudinary Unsigned','الرفع من المتصفح بدون API secret — الرابط بس بيتخزن في Firestore.'],
  ['📊','القراءات كانت الخطر','العدّاد بقى مستند واحد بدل مسح 44 كولكشن كل 90 ثانية.'],
  ['🛡️','ميزانية يومية صارمة','45 ألف قراءة حد أقصى — المنصة بتوقف القراءة قبل ما تتعدى الحد.'],
  ['👑','تاب واحد بيسأل','تاب واحد بس بيعمل polling كل 5 دقايق = ~288 قراءة/يوم للمنصة كلها.'],
  ['⚠️','لو الـAPI Secret اتعرض','اعمل Generate New API Key من Cloudinary — المنصة مش بتستخدمه فمفيش تأثير.']
];