// Firebase project config + the collection catalogue used by migration and verification.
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
export const PROJECT_LABEL = 'follow-up-ee4cc';
export const CONSOLE_URL = 'https://console.firebase.google.com/project/follow-up-ee4cc/firestore/data';
export const RULES_URL = 'https://console.firebase.google.com/project/follow-up-ee4cc/firestore/rules';
export const AUTH_URL = 'https://console.firebase.google.com/project/follow-up-ee4cc/authentication/providers';
export const SDK_BASE = 'https://www.gstatic.com/firebasejs/10.12.2/';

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
/** Collections that stay on the device by design — never counted as "missing on server". */
export const LOCAL_ONLY = ['auditLog','notifyDedup','notifyReads','printLog','composerLog','followUps'];
/** Collections that MUST be on the server for students to use their phones. */
export const CRITICAL = ['users','groups','centers','cycles','attendance','payments','meta','enrollments','classPosts','manualPoints','exams','examAttempts'];

export const RULES_OPEN = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if true;
    }
  }
}`;
export const RULES_SAFE = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function me() { return get(/databases/$(database)/documents/users/$(request.auth.uid)).data; }
    function isAdmin() { return signedIn() && me().role == 'admin'; }
    function isStaff() { return signedIn() && me().role in ['admin','assistant','teacher']; }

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
    match /{document=**} {
      allow read: if signedIn();
      allow write: if isStaff();
    }
  }
}`;