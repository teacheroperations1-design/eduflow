// Local storage adapter — IndexedDB (eduflow_db/docs) with localStorage fallback.
// Write-through cache: every mutation is visible immediately, persistence is async.
const DB_NAME = 'eduflow_db', STORE = 'docs', LS_KEY = 'eduflow_repo_fallback';

export class LocalAdapter {
  constructor(cfg = {}){
    this.cfg = cfg;
    this.kind = 'local';
    this.mode = 'memory';
    this._cache = new Map();
    this._db = null;
    this._lsTimer = 0;
  }
  async init(){
    try {
      this._db = await this._open();
      this.mode = 'idb';
      for(const r of await this._all()) if(r && r.col && r.doc) this._put(r.col, r.doc);
    } catch(e){
      console.warn('[local-adapter] IndexedDB unavailable → localStorage', e);
      this.mode = 'ls';
      try {
        const dump = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
        for(const col in dump) for(const id in dump[col]) this._put(col, dump[col][id]);
      } catch(err){ console.error('[local-adapter] fallback parse', err); }
    }
    return this;
  }
  _open(){
    return new Promise((res, rej) => {
      const rq = indexedDB.open(DB_NAME, 1);
      rq.onupgradeneeded = () => {
        const db = rq.result;
        if(!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
      };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
      setTimeout(() => rej(new Error('IDB timeout')), 4000);
    });
  }
  _all(){
    return new Promise((res, rej) => {
      const rq = this._db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      rq.onsuccess = () => res(rq.result || []);
      rq.onerror = () => rej(rq.error);
    });
  }
  _put(col, doc){
    if(!this._cache.has(col)) this._cache.set(col, new Map());
    this._cache.get(col).set(doc.id, doc);
  }
  _persist(col, id, doc){
    const key = col + '::' + id;
    if(this.mode === 'idb'){
      try {
        const st = this._db.transaction(STORE, 'readwrite').objectStore(STORE);
        doc ? st.put({ key, col, id, doc }) : st.delete(key);
      } catch(e){ console.error('[local-adapter] persist', e); }
    } else if(this.mode === 'ls'){
      clearTimeout(this._lsTimer);
      this._lsTimer = setTimeout(() => {
        try { localStorage.setItem(LS_KEY, JSON.stringify(this.dump())); }
        catch(e){ console.error('[local-adapter] quota', e); }
      }, 60);
    }
  }
  list(col){ return [...(this._cache.get(col)?.values() || [])]; }
  get(col, id){ return this._cache.get(col)?.get(id) || null; }
  set(col, id, doc){
    const d = { ...doc, id };
    this._put(col, d);
    this._persist(col, id, d);
    return d;
  }
  remove(col, id){
    this._cache.get(col)?.delete(id);
    this._persist(col, id, null);
    return true;
  }
  bulkSet(entries){
    for(const { col, doc } of entries) if(doc && doc.id) this._put(col, { ...doc });
    if(this.mode === 'idb'){
      try {
        const st = this._db.transaction(STORE, 'readwrite').objectStore(STORE);
        for(const { col, doc } of entries) if(doc && doc.id) st.put({ key: col + '::' + doc.id, col, id: doc.id, doc });
      } catch(e){ console.error('[local-adapter] bulk', e); }
    } else {
      clearTimeout(this._lsTimer);
      try { localStorage.setItem(LS_KEY, JSON.stringify(this.dump())); } catch(e){ console.error(e); }
    }
    return entries.length;
  }
  dump(){
    const out = {};
    for(const [col, m] of this._cache){ out[col] = {}; for(const [id, d] of m) out[col][id] = d; }
    return out;
  }
  async clear(){
    this._cache.clear();
    if(this.mode === 'idb'){
      await new Promise(res => {
        try {
          const tx = this._db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).clear();
          tx.oncomplete = res; tx.onerror = res;
        } catch { res(); }
      });
    } else {
      try { localStorage.removeItem(LS_KEY); } catch {}
    }
    return true;
  }
}
export default LocalAdapter;