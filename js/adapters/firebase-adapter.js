// Firestore adapter — modern persistent cache (no deprecated API), IndexedDB mirror,
// budget-gated, ZERO realtime listeners. Warm device = 0 reads per page.
import { SDK_BASE, FIREBASE_CONFIG, ALL_COLLECTIONS, LEGACY_COLLECTIONS } from '../core/firebase-config.js';
import * as budget from '../core/budget.js';

const MIRROR_DB='eduflow_fs_mirror', MIRROR_STORE='cols';
const FRESH_MS=10*60*1000;
let sdk=null, booting=null, mdb=null, warnedWatch=false;
const hot=new Map();

function mirrorDb(){
  if(mdb) return mdb;
  mdb=new Promise((res,rej)=>{
    if(!('indexedDB' in window)) return rej(new Error('no idb'));
    const r=indexedDB.open(MIRROR_DB,1);
    r.onupgradeneeded=()=>{ const d=r.result; if(!d.objectStoreNames.contains(MIRROR_STORE)) d.createObjectStore(MIRROR_STORE,{keyPath:'col'}); };
    r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);
  }).catch(()=>null);
  return mdb;
}
async function mGet(col){
  if(hot.has(col)) return hot.get(col);
  const d=await mirrorDb(); if(!d) return null;
  const rec=await new Promise(r=>{ try{ const t=d.transaction(MIRROR_STORE,'readonly').objectStore(MIRROR_STORE).get(col);
    t.onsuccess=()=>r(t.result||null); t.onerror=()=>r(null); }catch{ r(null); } });
  if(rec) hot.set(col,rec);
  return rec;
}
async function mPut(col,docs){
  const rec={ col, docs, at:Date.now() };
  hot.set(col,rec);
  const d=await mirrorDb(); if(!d) return;
  try{ d.transaction(MIRROR_STORE,'readwrite').objectStore(MIRROR_STORE).put(rec); }catch{}
}
async function mPatch(col,id,doc){
  const rec=(await mGet(col))||{ col, docs:{}, at:0 };
  const docs={ ...(rec.docs||{}) };
  if(doc) docs[String(id)]=doc; else delete docs[String(id)];
  await mPut(col,docs);
}
async function loadSdk(){
  if(sdk) return sdk;
  const [a,f]=await Promise.all([
    import(/* @vite-ignore */ SDK_BASE+'firebase-app.js'),
    import(/* @vite-ignore */ SDK_BASE+'firebase-firestore.js')
  ]);
  sdk={ ...a, ...f };
  return sdk;
}
const strip=d=>{ const o={ ...(d||{}) }; delete o.__id; return o; };
const rowsOf=rec=>Object.entries(rec?.docs||{}).map(([id,d])=>({ ...strip(d), id }));

export async function createAdapter(cfg={}){
  if(!booting){
    booting=(async()=>{
      const S=await loadSdk();
      const conf={ ...FIREBASE_CONFIG, ...(cfg||{}) };
      if(!conf.projectId||!conf.apiKey) throw new Error('إعدادات Firebase ناقصة');
      const apps=S.getApps?.()||[];
      const app=apps.find(a=>a.name==='eduflow')||S.initializeApp(conf,'eduflow');
      // modern multi-tab persistent cache — replaces enableIndexedDbPersistence
      let D;
      if(S.initializeFirestore && S.persistentLocalCache){
        try {
          D=S.initializeFirestore(app,{
            localCache: S.persistentLocalCache(
              S.persistentMultipleTabManager ? { tabManager: S.persistentMultipleTabManager() } : undefined
            ),
            experimentalAutoDetectLongPolling: true
          });
        } catch { D=S.getFirestore(app); }
      } else D=S.getFirestore(app);
      return { S, D, conf };
    })();
  }
  const { S, D, conf } = await booting;
  const ref=(col,id)=>S.doc(D,col,String(id));
  const coll=col=>S.collection(D,col);
  const known=()=>[...new Set([...ALL_COLLECTIONS,...LEGACY_COLLECTIONS])];

  const api={
    kind:'firebase',
    label:'Firestore · '+conf.projectId,
    async ping(){
      if(!budget.spend('reads',1)) throw new Error('⛔ حد القراءات النهارده');
      const t0=Date.now();
      await S.getDocs(S.query(coll('meta'),S.limit(1)));
      return { ok:true, ms:Date.now()-t0, project:conf.projectId };
    },
    async list(col){
      const rec=await mGet(col);
      if(rec && Date.now()-(rec.at||0)<FRESH_MS) return rowsOf(rec);
      if(!budget.can('reads',1)){
        if(rec) return rowsOf(rec);
        throw new Error('⛔ حد القراءات — ومفيش نسخة محلية لـ'+col);
      }
      budget.spend('reads',1);
      const snap=await S.getDocs(coll(col));
      const docs={};
      snap.docs.forEach(d=>{ docs[d.id]={ ...strip(d.data()), id:d.id }; });
      budget.charge('reads',Math.max(0,snap.size-1));
      await mPut(col,docs);
      return Object.entries(docs).map(([id,d])=>({ ...d, id }));
    },
    async ids(col){ return (await api.list(col)).map(d=>d.id); },
    async get(col,id){
      const rec=await mGet(col);
      const hit=rec?.docs?.[String(id)];
      if(hit) return { ...strip(hit), id:String(id) };
      if(rec && Date.now()-(rec.at||0)<FRESH_MS) return null;
      if(!budget.spend('reads',1)) return null;
      const snap=await S.getDoc(ref(col,id));
      if(!snap.exists()){ await mPatch(col,id,null); return null; }
      const doc={ ...strip(snap.data()), id:snap.id };
      await mPatch(col,id,doc);
      return doc;
    },
    async set(col,id,doc){
      if(!budget.spend('writes',1)) throw new Error('⛔ حد الكتابات');
      await S.setDoc(ref(col,id),strip(doc),{ merge:true });
      await mPatch(col,id,{ ...strip(doc), id:String(id) });
      return doc;
    },
    async remove(col,id){
      if(!budget.spend('deletes',1)) throw new Error('⛔ حد الحذف');
      await S.deleteDoc(ref(col,id));
      await mPatch(col,id,null);
      return true;
    },
    async bulkSet(col,docs){
      const e=Object.entries(docs||{});
      if(!e.length) return 0;
      if(!budget.spend('writes',e.length)) throw new Error('⛔ حد الكتابات — محتاج '+e.length);
      let n=0;
      for(let i=0;i<e.length;i+=400){
        const b=S.writeBatch(D);
        for(const [id,doc] of e.slice(i,i+400)){ b.set(ref(col,id),strip(doc),{ merge:true }); n++; }
        await b.commit();
      }
      const rec=(await mGet(col))||{ docs:{} };
      const merged={ ...(rec.docs||{}) };
      for(const [id,doc] of e) merged[String(id)]={ ...strip(doc), id:String(id) };
      await mPut(col,merged);
      return n;
    },
    async bulkRemove(col,ids){
      const list=(ids||[]).map(String);
      if(!list.length) return 0;
      if(!budget.spend('deletes',list.length)) throw new Error('⛔ حد الحذف');
      let n=0;
      for(let i=0;i<list.length;i+=400){
        const b=S.writeBatch(D);
        for(const id of list.slice(i,i+400)){ b.delete(ref(col,id)); n++; }
        await b.commit();
      }
      const rec=(await mGet(col))||{ docs:{} };
      const merged={ ...(rec.docs||{}) };
      for(const id of list) delete merged[id];
      await mPut(col,merged);
      return n;
    },
    async count(col){ return (await api.list(col)).length; },
    async counts(cols=ALL_COLLECTIONS){
      const out={};
      for(const c of cols){ const rec=await mGet(c); out[c]=rec?Object.keys(rec.docs||{}).length:0; }
      return out;
    },
    async dump(cols=ALL_COLLECTIONS){
      const out={}, missing=[];
      for(const c of cols){
        const rec=await mGet(c);
        if(rec){ if(Object.keys(rec.docs||{}).length) out[c]={ ...(rec.docs||{}) }; }
        else missing.push(c);
      }
      if(missing.length && budget.can('reads',missing.length)){
        for(const c of missing){
          try{ const rows=await api.list(c); if(rows.length){ out[c]={}; rows.forEach(d=>{ out[c][d.id]=d; }); } }catch{}
        }
      }
      return out;
    },
    async wipeCollection(col,onProgress){
      let removed=0, guard=0;
      while(guard++<300){
        if(!budget.can('deletes',1)) break;
        const snap=await S.getDocs(S.query(coll(col),S.limit(400)));
        budget.charge('reads',Math.max(1,snap.size));
        if(!snap.size) break;
        if(!budget.spend('deletes',snap.size)) break;
        const b=S.writeBatch(D);
        snap.docs.forEach(d=>b.delete(d.ref));
        await b.commit();
        removed+=snap.size;
        onProgress?.(col,removed);
        if(snap.size<400) break;
      }
      await mPut(col,{});
      return removed;
    },
    async wipeCollections(cols,onProgress){
      const detail={};
      for(const c of cols){
        try{ detail[c]=await api.wipeCollection(c,onProgress); }
        catch(e){ detail[c]=0; console.info('[wipe]',c,e?.message); }
      }
      return detail;
    },
    async wipeAll({ includeLegacy=true, onProgress }={}){ return api.wipeCollections(includeLegacy?known():ALL_COLLECTIONS,onProgress); },
    async clear(){ return api.wipeAll({ includeLegacy:false }); },
    watch(col,cb){
      if(!warnedWatch){ warnedWatch=true; console.info('[firebase] realtime off — mirror + live bridge'); }
      mGet(col).then(rec=>{ try{ cb?.(rowsOf(rec)); }catch{} });
      return ()=>{};
    },
    async refresh(col){
      if(!budget.spend('reads',1)) throw new Error('⛔ حد القراءات');
      const snap=await S.getDocs(coll(col));
      const docs={};
      snap.docs.forEach(d=>{ docs[d.id]={ ...strip(d.data()), id:d.id }; });
      budget.charge('reads',Math.max(0,snap.size-1));
      await mPut(col,docs);
      return Object.entries(docs).map(([id,d])=>({ ...d, id }));
    },
    async invalidate(col=null){
      if(col){ hot.delete(col); const d=await mirrorDb(); if(d){ try{ d.transaction(MIRROR_STORE,'readwrite').objectStore(MIRROR_STORE).delete(col); }catch{} } return; }
      hot.clear();
      const d=await mirrorDb(); if(d){ try{ d.transaction(MIRROR_STORE,'readwrite').objectStore(MIRROR_STORE).clear(); }catch{} }
    },
    async mirrorStats(){
      const d=await mirrorDb(); if(!d) return { cols:0, docs:0 };
      const all=await new Promise(r=>{ try{ const t=d.transaction(MIRROR_STORE,'readonly').objectStore(MIRROR_STORE).getAll();
        t.onsuccess=()=>r(t.result||[]); t.onerror=()=>r([]); }catch{ r([]); } });
      return { cols:all.length, docs:all.reduce((s,r)=>s+Object.keys(r.docs||{}).length,0) };
    }
  };
  return api;
}
export const create=createAdapter;
export default createAdapter;