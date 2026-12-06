// Repo facade over a pluggable adapter (local by default). Public API unchanged:
// init · list · get · set · remove · query · mode  (+ dump/clear/bulkSet/useAdapter for backup & settings).
const ADAPTER_KEY = 'eduflow_adapter';

function readConfig(){
  try { return JSON.parse(localStorage.getItem(ADAPTER_KEY) || 'null') || { kind: 'local' }; }
  catch { return { kind: 'local' }; }
}
async function build(cfg){
  if(cfg.kind === 'rest'){ const m = await import('../adapters/rest-adapter.js'); return new m.RestAdapter(cfg); }
  if(cfg.kind === 'firebase'){ const m = await import('../adapters/firebase-adapter.js'); return new m.FirebaseAdapter(cfg); }
  const m = await import('../adapters/local-adapter.js');
  return new m.LocalAdapter(cfg);
}

class Repo {
  constructor(){ this._a = null; this._ready = false; this.mode = 'memory'; this.config = { kind: 'local' }; }
  async init(opts = {}){
    if(this._ready) return this;
    const cfg = opts.adapter || readConfig();
    this.config = cfg;
    try {
      this._a = await build(cfg);
      await this._a.init();
    } catch(e){
      console.warn('[repo] adapter "' + cfg.kind + '" failed → local fallback', e);
      const m = await import('../adapters/local-adapter.js');
      this._a = new m.LocalAdapter({});
      await this._a.init();
      this.config = { kind: 'local', fallbackFrom: cfg.kind };
    }
    this.mode = this._a.mode;
    this._ready = true;
    return this;
  }
  get adapter(){ return this._a; }
  list(col){ return this._a ? this._a.list(col) : []; }
  get(col, id){ return this._a ? this._a.get(col, id) : null; }
  set(col, id, doc){ return this._a.set(col, id, doc); }
  remove(col, id){ return this._a.remove(col, id); }
  query(col, pred){ return this.list(col).filter(pred); }
  dump(){ return this._a ? this._a.dump() : {}; }
  bulkSet(entries){ return this._a.bulkSet(entries); }
  async clear(){ await this._a.clear(); return true; }
  async useAdapter(cfg){
    try { this._a?.dispose?.(); } catch {}
    this._ready = false;
    localStorage.setItem(ADAPTER_KEY, JSON.stringify(cfg));
    await this.init({ adapter: cfg });
    return { kind: this.config.kind, mode: this.mode };
  }
}
export const repo = new Repo();