// Secrets at rest — plain passwords never persist. ZERO recursion:
// this layer never calls auth or the public repo API; it uses captured raw accessors
// and a viewer identity set explicitly by the boot layer.
import { FIREBASE_CONFIG } from './firebase-config.js';

const SALT = 'eduflow-v1-' + (FIREBASE_CONFIG.projectId || 'local');
const STAFF = ['admin', 'assistant', 'teacher'];
const SESSION_KEYS = ['eduflow_session', 'eduflow_auth', 'eduflow_user', 'eduflow_current_user'];
let keyP = null, installed = false;
let raw = null;                       // captured raw repo accessors
let viewer = { id: null, role: null };
const plainCache = new Map();         // userId → plaintext (authorized only)
const sealedCache = new Map();        // userId → { enc, hint, plain }

const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function key(){
  if(keyP) return keyP;
  keyP = (async () => {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SALT));
    return crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  })();
  return keyP;
}
export async function encrypt(plain){
  if(!plain) return '';
  const k = await key();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(String(plain)));
  return b64(iv) + '.' + b64(ct);
}
export async function decrypt(payload){
  if(!payload || !String(payload).includes('.')) return '';
  try {
    const [iv, ct] = String(payload).split('.');
    const k = await key();
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, k, unb64(ct));
    return new TextDecoder().decode(pt);
  } catch { return ''; }
}
/** Viewer comes from the boot layer or storage — NEVER from repo/auth. */
export function setViewer(user){
  viewer = { id: user?.id || null, role: user?.role || null };
  plainCache.clear();
}
function readViewer(){
  if(viewer.id) return viewer;
  for(const k of SESSION_KEYS){
    try {
      const v = JSON.parse(localStorage.getItem(k) || 'null');
      const u = v?.user || v;
      if(u?.id){ viewer = { id: u.id, role: u.role || null }; return viewer; }
    } catch {}
  }
  return viewer;
}
function mayRead(userId){
  const v = readViewer();
  if(!v.id) return false;
  if(STAFF.includes(v.role)) return true;
  return String(v.id) === String(userId);
}
function hintOf(p){
  const s = String(p);
  return s.length <= 2 ? '••' : s[0] + '•'.repeat(Math.max(2, s.length - 2)) + s.slice(-1);
}

/**
 * Install once. Captures the repo accessors that exist RIGHT NOW and uses only those
 * inside the wrappers, so no wrapper can ever re-enter this layer.
 */
export function initSecrets(repo){
  if(installed || !repo) return;
  installed = true;
  raw = {
    get: repo.get.bind(repo),
    list: repo.list.bind(repo),
    set: repo.set.bind(repo),
    query: typeof repo.query === 'function' ? repo.query.bind(repo) : null
  };
  readViewer();

  repo.get = function(col, id){
    const doc = raw.get(col, id);
    if(col !== 'users' || !doc) return doc;
    if(!doc.passwordEnc) return doc;
    if(!mayRead(id)) { const { passwordEnc, ...rest } = doc; return rest; }
    const p = plainCache.get(String(id));
    return p ? { ...doc, password: p } : doc;
  };
  repo.list = function(col){
    const rows = raw.list(col);
    if(col !== 'users') return rows;
    const v = readViewer();
    return rows.map(d => {
      if(!d?.passwordEnc) return d;
      if(!mayRead(d.id)) { const { passwordEnc, ...rest } = d; return rest; }
      const p = plainCache.get(String(d.id));
      return p ? { ...d, password: p } : d;
    });
  };
  if(raw.query) repo.query = function(col, fn){
    const rows = repo.list(col);
    return typeof fn === 'function' ? rows.filter(fn) : rows;
  };
  repo.set = function(col, id, doc){
    if(col !== 'users' || !doc || doc.password === undefined || doc.password === null || doc.password === ''){
      return raw.set(col, id, doc);
    }
    const plain = String(doc.password);
    const cached = sealedCache.get(String(id));
    if(cached && cached.plain === plain){
      const out = { ...doc, passwordEnc: cached.enc, passwordHint: cached.hint, passwordSealedAt: Date.now() };
      delete out.password;
      plainCache.set(String(id), plain);
      return raw.set(col, id, out);
    }
    // write ciphertext-free placeholder now, seal async, then rewrite through RAW only
    const provisional = { ...doc };
    delete provisional.password;
    provisional.passwordPending = true;
    const res = raw.set(col, id, provisional);
    encrypt(plain).then(enc => {
      sealedCache.set(String(id), { enc, hint: hintOf(plain), plain });
      plainCache.set(String(id), plain);
      const cur = raw.get(col, id) || provisional;
      const out = { ...cur, passwordEnc: enc, passwordHint: hintOf(plain), passwordSealedAt: Date.now() };
      delete out.password; delete out.passwordPending;
      raw.set(col, id, out);
    }).catch(() => {});
    return res;
  };
}
/** Populate the plaintext cache using RAW accessors only. Safe, single pass, no recursion. */
export async function warm(repo){
  if(!raw) return 0;
  readViewer();
  if(!viewer.id) return 0;
  let n = 0;
  let rows = [];
  try { rows = raw.list('users'); } catch { return 0; }
  for(const d of rows){
    if(!d?.passwordEnc || !mayRead(d.id)) continue;
    if(plainCache.has(String(d.id))) { n++; continue; }
    const p = await decrypt(d.passwordEnc);
    if(p){ plainCache.set(String(d.id), p); n++; }
  }
  return n;
}
/** Migrate legacy plaintext passwords to ciphertext. Uses RAW accessors only. */
export async function sealAllPlain(){
  if(!raw) return 0;
  let n = 0;
  let rows = [];
  try { rows = raw.list('users'); } catch { return 0; }
  for(const d of rows){
    if(!d?.password || d.passwordEnc) continue;
    const plain = String(d.password);
    try {
      const enc = await encrypt(plain);
      const out = { ...d, passwordEnc: enc, passwordHint: hintOf(plain), passwordSealedAt: Date.now() };
      delete out.password;
      raw.set('users', d.id, out);
      sealedCache.set(String(d.id), { enc, hint: hintOf(plain), plain });
      if(mayRead(d.id)) plainCache.set(String(d.id), plain);
      n++;
    } catch {}
  }
  return n;
}
export async function verifyPassword(user, plain){
  if(!user) return false;
  if(user.passwordEnc){
    const cached = plainCache.get(String(user.id));
    const p = cached || await decrypt(user.passwordEnc);
    return p === String(plain);
  }
  return String(user.password || '') === String(plain);
}
export async function setPassword(repo, userId, plain){
  const u = repo.get('users', userId);
  if(!u) throw new Error('الحساب مش موجود');
  repo.set('users', userId, { ...u, password: String(plain), updatedAt: Date.now() });
  return true;
}
export function generatePassword(){
  return 'Ef' + Math.random().toString(36).slice(2, 7) + '#' + Math.floor(10 + Math.random() * 89);
}
export function redact(obj){
  if(Array.isArray(obj)) return obj.map(redact);
  if(obj && typeof obj === 'object'){
    const out = {};
    for(const k of Object.keys(obj)){
      if(['password','passwordenc','passwordhint','pw','pass','pin','parentaccess','token','apikey'].includes(k.toLowerCase())) continue;
      out[k] = redact(obj[k]);
    }
    return out;
  }
  return obj;
}
export default initSecrets;