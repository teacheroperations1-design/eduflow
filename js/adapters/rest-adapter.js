// REST adapter — talks to a simple JSON API. Optimistic cache + retry queue so the UI never blocks.
// Endpoints: GET {base}/_dump · GET {base}/{col} · PUT {base}/{col}/{id} · DELETE {base}/{col}/{id}
const COLLECTIONS = ['users', 'groups', 'centers', 'cycles', 'attendance', 'checkIns', 'payments', 'legacyDue', 'virtualDue', 'manualPoints', 'exams', 'examAttempts', 'challenges', 'challengeAttempts', 'videos', 'materials', 'classPosts', 'notifications', 'notifySettings', 'notifyDedup', 'disputes', 'scheduleChangeLog', 'dayOverrides', 'cancelledSessions', 'storeCatalog', 'storeOrders', 'lootHistory', 'requests', 'barcodeRequests', 'leaderPayments', 'followUps', 'composerLog', 'auditLog', 'waQueue', 'ledgerLog', 'printLog', 'enrollments', 'meta', 'pushSubs'];

export class RestAdapter {
  constructor(cfg = {}){
    this.cfg = cfg;
    this.kind = 'rest';
    this.mode = 'rest';
    this.base = String(cfg.baseUrl || '').replace(/\/$/, '');
    this._cache = new Map();
    this._queue = [];
    this._timer = 0;
    this.pending = 0;
  }
  _headers(){
    const h = { 'Content-Type': 'application/json', ...(this.cfg.headers || {}) };
    if(this.cfg.token) h.Authorization = 'Bearer ' + this.cfg.token;
    return h;
  }
  async _fetch(path, opts = {}){
    const r = await fetch(this.base + path, { ...opts, headers: this._headers() });
    if(!r.ok) throw new Error('REST ' + r.status);
    return r.status === 204 ? null : r.json().catch(() => null);
  }
  async init(){
    if(!this.base) throw new Error('REST baseUrl مش مضبوط');
    try {
      const dump = await this._fetch('/_dump');
      for(const col in (dump || {})) for(const id in dump[col]) this._put(col, dump[col][id]);
    } catch {
      await Promise.all(COLLECTIONS.map(async col => {
        try {
          const rows = await this._fetch('/' + col);
          for(const doc of (Array.isArray(rows) ? rows : [])) if(doc?.id) this._put(col, doc);
        } catch { /* collection not exposed yet */ }
      }));
    }
    this._timer = setInterval(() => this._flush(), 8000);
    return this;
  }
  _put(col, doc){
    if(!this._cache.has(col)) this._cache.set(col, new Map());
    this._cache.get(col).set(doc.id, doc);
  }
  _enqueue(job){
    this._queue.push({ ...job, tries: 0 });
    this.pending = this._queue.length;
    this._flush();
  }
  async _flush(){
    if(!this._queue.length) return;
    const job = this._queue[0];
    try {
      if(job.op === 'set') await this._fetch('/' + job.col + '/' + job.id, { method: 'PUT', body: JSON.stringify(job.doc) });
      else if(job.op === 'remove') await this._fetch('/' + job.col + '/' + job.id, { method: 'DELETE' });
      this._queue.shift();
    } catch(e){
      job.tries++;
      if(job.tries >= 3){ console.error('[rest-adapter] dropped job', job, e); this._queue.shift(); }
    }
    this.pending = this._queue.length;
  }
  list(col){ return [...(this._cache.get(col)?.values() || [])]; }
  get(col, id){ return this._cache.get(col)?.get(id) || null; }
  set(col, id, doc){
    const d = { ...doc, id };
    this._put(col, d);
    this._enqueue({ op: 'set', col, id, doc: d });
    return d;
  }
  remove(col, id){
    this._cache.get(col)?.delete(id);
    this._enqueue({ op: 'remove', col, id });
    return true;
  }
  bulkSet(entries){
    for(const { col, doc } of entries){
      if(!doc?.id) continue;
      this._put(col, doc);
      this._enqueue({ op: 'set', col, id: doc.id, doc });
    }
    return entries.length;
  }
  dump(){
    const out = {};
    for(const [col, m] of this._cache){ out[col] = {}; for(const [id, d] of m) out[col][id] = d; }
    return out;
  }
  async clear(){
    const entries = [];
    for(const [col, m] of this._cache) for(const id of m.keys()) entries.push({ col, id });
    this._cache.clear();
    for(const { col, id } of entries){
      try { await this._fetch('/' + col + '/' + id, { method: 'DELETE' }); } catch(e){ console.error('[rest-adapter] clear', e); }
    }
    this._queue = []; this.pending = 0;
    return true;
  }
  dispose(){ clearInterval(this._timer); }
}
export default RestAdapter;