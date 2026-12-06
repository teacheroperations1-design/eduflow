// EventBus — isolated handlers, unsubscribe returns. PATH IS js/core/bus.js (domain imports ../core/bus.js)
class EventBusClass {
  constructor(){ this._m = new Map(); }
  subscribe(ev, fn){
    if(!this._m.has(ev)) this._m.set(ev, new Set());
    this._m.get(ev).add(fn);
    return () => this.unsubscribe(ev, fn);
  }
  unsubscribe(ev, fn){ this._m.get(ev)?.delete(fn); }
  once(ev, fn){
    const off = this.subscribe(ev, data => { off(); fn(data); });
    return off;
  }
  publish(ev, data){
    this._m.get(ev)?.forEach(fn => {
      try { fn(data); } catch(e){ console.error('[bus]', ev, e); }
    });
  }
}
export const EventBus = new EventBusClass();