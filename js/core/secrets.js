// Secrets at rest — plain passwords never persist. ZERO recursion.
// FIX: login verification reads the RAW doc, bypassing the read-guard that strips
// passwordEnc when no viewer is signed in (that was breaking every login).
import { FIREBASE_CONFIG } from './firebase-config.js';

const SALT='eduflow-v1-'+(FIREBASE_CONFIG.projectId||'local');
const STAFF=['admin','assistant','teacher'];
const SESSION_KEYS=['eduflow_session','eduflow_auth','eduflow_user','eduflow_current_user'];
let keyP=null, installed=false, raw=null;
let viewer={ id:null, role:null };
const plainCache=new Map(), sealedCache=new Map();

const b64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function key(){
  if(keyP) return keyP;
  keyP=(async()=>{
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(SALT));
    return crypto.subtle.importKey('raw',hash,{name:'AES-GCM'},false,['encrypt','decrypt']);
  })();
  return keyP;
}
export async function encrypt(plain){
  if(!plain) return '';
  const k=await key();
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(String(plain)));
  return b64(iv)+'.'+b64(ct);
}
export async function decrypt(payload){
  if(!payload||!String(payload).includes('.')) return '';
  try{
    const [iv,ct]=String(payload).split('.');
    const k=await key();
    const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},k,unb64(ct));
    return new TextDecoder().decode(pt);
  }catch{ return ''; }
}
export function setViewer(user){ viewer={ id:user?.id||null, role:user?.role||null }; plainCache.clear(); }
function readViewer(){
  if(viewer.id) return viewer;
  for(const k of SESSION_KEYS){
    try{ const v=JSON.parse(localStorage.getItem(k)||'null'); const u=v?.user||v;
      if(u?.id){ viewer={ id:u.id, role:u.role||null }; return viewer; } }catch{}
  }
  return viewer;
}
function mayRead(userId){
  const v=readViewer();
  if(!v.id) return false;
  if(STAFF.includes(v.role)) return true;
  return String(v.id)===String(userId);
}
const hintOf=p=>{ const s=String(p); return s.length<=2?'••':s[0]+'•'.repeat(Math.max(2,s.length-2))+s.slice(-1); };
/** Raw doc read — never goes through the sanitizing wrapper. */
function rawUser(id){
  try{ return (raw?raw.get:window.__efRepoGet)?.('users',id) || null; }catch{ return null; }
}
export function initSecrets(repo){
  if(installed||!repo) return;
  installed=true;
  raw={ get:repo.get.bind(repo), list:repo.list.bind(repo), set:repo.set.bind(repo),
    query:typeof repo.query==='function'?repo.query.bind(repo):null };
  window.__efRepoGet=raw.get;
  readViewer();

  repo.get=function(col,id){
    const doc=raw.get(col,id);
    if(col!=='users'||!doc) return doc;
    if(!doc.passwordEnc) return doc;
    if(!mayRead(id)){ const { passwordEnc, ...rest }=doc; return rest; }
    const p=plainCache.get(String(id));
    return p?{ ...doc, password:p }:doc;
  };
  repo.list=function(col){
    const rows=raw.list(col);
    if(col!=='users') return rows;
    return rows.map(d=>{
      if(!d?.passwordEnc) return d;
      if(!mayRead(d.id)){ const { passwordEnc, ...rest }=d; return rest; }
      const p=plainCache.get(String(d.id));
      return p?{ ...d, password:p }:d;
    });
  };
  if(raw.query) repo.query=function(col,fn){ const rows=repo.list(col); return typeof fn==='function'?rows.filter(fn):rows; };
  repo.set=function(col,id,doc){
    if(col!=='users'||!doc||doc.password===undefined||doc.password===null||doc.password==='') return raw.set(col,id,doc);
    const plain=String(doc.password);
    const cached=sealedCache.get(String(id));
    if(cached&&cached.plain===plain){
      const out={ ...doc, passwordEnc:cached.enc, passwordHint:cached.hint, passwordSealedAt:Date.now() };
      delete out.password;
      plainCache.set(String(id),plain);
      return raw.set(col,id,out);
    }
    const provisional={ ...doc }; delete provisional.password; provisional.passwordPending=true;
    const res=raw.set(col,id,provisional);
    encrypt(plain).then(enc=>{
      sealedCache.set(String(id),{ enc, hint:hintOf(plain), plain });
      plainCache.set(String(id),plain);
      const cur=raw.get(col,id)||provisional;
      const out={ ...cur, passwordEnc:enc, passwordHint:hintOf(plain), passwordSealedAt:Date.now() };
      delete out.password; delete out.passwordPending;
      raw.set(col,id,out);
    }).catch(()=>{});
    return res;
  };
}
/** Does this account actually have a secret? Reads raw, ignores the viewer. */
export function hasSecret(userId){
  const d=rawUser(userId);
  return !!(d?.passwordEnc||d?.password);
}
/**
 * LOGIN verification — works with no session, reads the raw doc.
 * kind: 'password' | 'access' (parent follow-up code).
 */
export async function verifyLogin(userId, plain, kind='password'){
  const d=rawUser(userId);
  if(!d) return { ok:false, reason:'no-user' };
  const val=String(plain??'');
  if(kind==='access'){
    const code=String(d.parentAccess||'');
    if(code) return { ok:code===val };
    if(d.passwordEnc){ const p=await decrypt(d.passwordEnc); return p?{ ok:p===val }:{ ok:false, reason:'no-secret' }; }
    if(d.password) return { ok:String(d.password)===val };
    return { ok:false, reason:'no-secret' };
  }
  if(d.passwordEnc){
    const cached=plainCache.get(String(userId));
    const p=cached||await decrypt(d.passwordEnc);
    if(!p) return { ok:false, reason:'decrypt-failed' };
    if(p===val){ plainCache.set(String(userId),p); return { ok:true }; }
    return { ok:false, reason:'wrong' };
  }
  if(d.password) return { ok:String(d.password)===val };
  return { ok:false, reason:'no-secret' };
}
/** Reveal a password for staff display (uses raw + viewer check). */
export async function reveal(userId){
  if(!mayRead(userId)) return '';
  const d=rawUser(userId);
  if(!d) return '';
  if(d.password) return String(d.password);
  return d.passwordEnc?await decrypt(d.passwordEnc):'';
}
export async function warm(){
  if(!raw) return 0;
  readViewer();
  if(!viewer.id) return 0;
  let n=0, rows=[];
  try{ rows=raw.list('users'); }catch{ return 0; }
  for(const d of rows){
    if(!d?.passwordEnc||!mayRead(d.id)) continue;
    if(plainCache.has(String(d.id))){ n++; continue; }
    const p=await decrypt(d.passwordEnc);
    if(p){ plainCache.set(String(d.id),p); n++; }
  }
  return n;
}
export async function sealAllPlain(){
  if(!raw) return 0;
  let n=0, rows=[];
  try{ rows=raw.list('users'); }catch{ return 0; }
  for(const d of rows){
    if(!d?.password||d.passwordEnc) continue;
    const plain=String(d.password);
    try{
      const enc=await encrypt(plain);
      const out={ ...d, passwordEnc:enc, passwordHint:hintOf(plain), passwordSealedAt:Date.now() };
      delete out.password;
      raw.set('users',d.id,out);
      sealedCache.set(String(d.id),{ enc, hint:hintOf(plain), plain });
      if(mayRead(d.id)) plainCache.set(String(d.id),plain);
      n++;
    }catch{}
  }
  return n;
}
export async function verifyPassword(user, plain){
  if(!user) return false;
  const r=await verifyLogin(user.id, plain, 'password');
  return r.ok;
}
export async function setPassword(userId, plain){
  const d=rawUser(userId);
  if(!d) throw new Error('الحساب مش موجود');
  const enc=await encrypt(String(plain));
  const out={ ...d, passwordEnc:enc, passwordHint:hintOf(plain), passwordSealedAt:Date.now(), updatedAt:Date.now() };
  delete out.password; delete out.passwordPending;
  raw.set('users',userId,out);
  sealedCache.set(String(userId),{ enc, hint:hintOf(plain), plain:String(plain) });
  if(mayRead(userId)) plainCache.set(String(userId),String(plain));
  return true;
}
export function generatePassword(){ return 'Ef'+Math.random().toString(36).slice(2,7)+'#'+Math.floor(10+Math.random()*89); }
export function redact(obj){
  if(Array.isArray(obj)) return obj.map(redact);
  if(obj&&typeof obj==='object'){
    const out={};
    for(const k of Object.keys(obj)){
      if(['password','passwordenc','passwordhint','pw','pass','pin','parentaccess','token','apikey'].includes(k.toLowerCase())) continue;
      out[k]=redact(obj[k]);
    }
    return out;
  }
  return obj;
}
export default initSecrets;