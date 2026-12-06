// Firestore adapter — modular SDK from CDN. ids() enables exact local↔server diffing.
import { SDK_BASE, FIREBASE_CONFIG, ALL_COLLECTIONS, LEGACY_COLLECTIONS } from '../core/firebase-config.js';

let sdk = null, booting = null;
async function loadSdk(){
  if(sdk) return sdk;
  const [a, f] = await Promise.all([
    import(/* @vite-ignore */ SDK_BASE + 'firebase-app.js'),
    import(/* @vite-ignore */ SDK_BASE + 'firebase-firestore.js')
  ]);
  sdk = { ...a, ...f };
  return sdk;
}
const strip = d => { const o = { ...(d || {}) }; delete o.__id; return o; };

export async function createAdapter(cfg = {}){
  if(!booting){
    booting = (async () => {
      const S = await loadSdk();
      const conf = { ...FIREBASE_CONFIG, ...(cfg || {}) };
      if(!conf.projectId || !conf.apiKey) throw new Error('إعدادات Firebase ناقصة');
      const apps = S.getApps?.() || [];
      const app = apps.find(a => a.name === 'eduflow') || S.initializeApp(conf, 'eduflow');
      return { S, D: S.getFirestore(app), conf };
    })();
  }
  const { S, D, conf } = await booting;
  const ref = (col, id) => S.doc(D, col, String(id));
  const coll = col => S.collection(D, col);

  const api = {
    kind: 'firebase',
    label: 'Firestore · ' + conf.projectId,
    async ping(){
      const t0 = Date.now();
      await S.getDocs(S.query(coll('meta'), S.limit(1)));
      return { ok: true, ms: Date.now() - t0, project: conf.projectId };
    },
    async list(col){ const s = await S.getDocs(coll(col)); return s.docs.map(d => ({ ...strip(d.data()), id: d.id })); },
    /** IDs only — cheap enough to diff every collection. */
    async ids(col){ const s = await S.getDocs(coll(col)); return s.docs.map(d => d.id); },
    async get(col, id){ const s = await S.getDoc(ref(col, id)); return s.exists() ? { ...strip(s.data()), id: s.id } : null; },
    async set(col, id, doc){ await S.setDoc(ref(col, id), strip(doc), { merge: true }); return doc; },
    async remove(col, id){ await S.deleteDoc(ref(col, id)); return true; },
    async bulkSet(col, docs){
      const e = Object.entries(docs || {});
      let n = 0;
      for(let i = 0; i < e.length; i += 400){
        const b = S.writeBatch(D);
        for(const [id, doc] of e.slice(i, i + 400)){ b.set(ref(col, id), strip(doc), { merge: true }); n++; }
        await b.commit();
      }
      return n;
    },
    async bulkRemove(col, ids){
      let n = 0;
      for(let i = 0; i < ids.length; i += 400){
        const b = S.writeBatch(D);
        for(const id of ids.slice(i, i + 400)){ b.delete(ref(col, id)); n++; }
        await b.commit();
      }
      return n;
    },
    async count(col){ try { return (await S.getDocs(coll(col))).size; } catch { return 0; } },
    async counts(cols = ALL_COLLECTIONS){ const o = {}; for(const c of cols) o[c] = await api.count(c); return o; },
    async dump(cols = ALL_COLLECTIONS){
      const out = {};
      for(const c of cols){
        const s = await S.getDocs(coll(c));
        if(!s.size) continue;
        out[c] = {};
        s.docs.forEach(d => { out[c][d.id] = { ...strip(d.data()), id: d.id }; });
      }
      return out;
    },
    async wipeCollection(col, onProgress){
      let removed = 0, guard = 0;
      while(guard++ < 300){
        const s = await S.getDocs(S.query(coll(col), S.limit(400)));
        if(!s.size) break;
        const b = S.writeBatch(D);
        s.docs.forEach(d => b.delete(d.ref));
        await b.commit();
        removed += s.size;
        onProgress?.(col, removed);
        if(s.size < 400) break;
      }
      return removed;
    },
    async wipeCollections(cols, onProgress){
      const detail = {};
      for(const c of cols){
        try { detail[c] = await api.wipeCollection(c, onProgress); }
        catch(e){ detail[c] = 0; console.info('[wipe]', c, e?.message); }
      }
      return detail;
    },
    async wipeAll({ includeLegacy = true, onProgress } = {}){
      const cols = includeLegacy ? [...new Set([...ALL_COLLECTIONS, ...LEGACY_COLLECTIONS])] : ALL_COLLECTIONS;
      return api.wipeCollections(cols, onProgress);
    },
    async clear(){ return api.wipeAll({ includeLegacy: false }); },
    watch(col, cb){ return S.onSnapshot(coll(col), s => cb(s.docs.map(d => ({ ...strip(d.data()), id: d.id }))), e => console.info('[watch]', e?.message)); }
  };
  return api;
}
export const create = createAdapter;
export default createAdapter;