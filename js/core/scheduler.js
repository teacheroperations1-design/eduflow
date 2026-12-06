// Named interval registry — one place to register/unregister every ticker in the platform.
const jobs = new Map();
export function register(name, fn, ms = 1000, { skipHidden = false, immediate = false } = {}){
  unregister(name);
  if(typeof fn !== 'function') return null;
  const id = setInterval(() => {
    if(skipHidden && document.hidden) return;
    try { fn(); } catch(e){ console.error('[scheduler]', name, e); }
  }, Math.max(50, Number(ms) || 1000));
  jobs.set(name, id);
  if(immediate){ try { fn(); } catch(e){ console.error('[scheduler]', name, e); } }
  return id;
}
export function unregister(name){
  const id = jobs.get(name);
  if(id !== undefined){ clearInterval(id); jobs.delete(name); }
  return true;
}
export function unregisterAll(){ for(const name of [...jobs.keys()]) unregister(name); return true; }
export function hasJob(name){ return jobs.has(name); }
export function listJobs(){ return [...jobs.keys()]; }
addEventListener('pagehide', unregisterAll);