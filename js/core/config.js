// Connection config — Firebase is the DEFAULT because its settings live in the code,
// so a fresh origin (new domain) still connects automatically.
// Exports every name any module may import: EduFlowConfig · getConfig · saveConfig · config · loadConfig.
import { FIREBASE_CONFIG } from './firebase-config.js';

export const CFG_KEY = 'eduflow_adapter_cfg';
export const ADAPTER_KEY = 'eduflow_adapter';
const LOCAL_MODES = new Set(['local', 'ls', 'idb', 'indexeddb', 'memory']);

export const DEFAULT_CONFIG = { kind: 'firebase', ...FIREBASE_CONFIG };

export function getConfig(){
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch {}
  const forced = String(localStorage.getItem(ADAPTER_KEY) || '').toLowerCase();
  // an explicit local choice on THIS device wins (developer testing)
  if(forced && LOCAL_MODES.has(forced)) return { kind: 'local' };
  if(stored && stored.kind && LOCAL_MODES.has(String(stored.kind).toLowerCase())) return { kind: 'local' };
  // otherwise Firebase from code, merged with any saved overrides
  const merged = { ...DEFAULT_CONFIG, ...(stored || {}) };
  if(!merged.projectId || !merged.apiKey) return { ...DEFAULT_CONFIG };
  merged.kind = forced && !LOCAL_MODES.has(forced) ? forced : (merged.kind || 'firebase');
  return merged;
}
export function saveConfig(patch){
  const next = { ...getConfig(), ...(patch || {}) };
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify(next));
    localStorage.setItem(ADAPTER_KEY, next.kind || 'firebase');
  } catch {}
  return next;
}
export function resetConfig(){
  try { localStorage.removeItem(CFG_KEY); localStorage.setItem(ADAPTER_KEY, 'firebase'); } catch {}
  return { ...DEFAULT_CONFIG };
}
export function isLocal(){ return LOCAL_MODES.has(String(getConfig().kind || '').toLowerCase()); }
export function isRemote(){ return !isLocal(); }
export function adapterKind(){ return String(getConfig().kind || 'firebase').toLowerCase(); }

/**
 * EduFlowConfig — the namespace init.js imports.
 * Works as a method bag (get/save/reset) AND as a live property bag (kind/projectId/apiKey…).
 */
export const EduFlowConfig = {
  get: getConfig,
  save: saveConfig,
  reset: resetConfig,
  load: getConfig,
  set: saveConfig,
  isLocal,
  isRemote,
  kindOf: adapterKind,
  defaults: DEFAULT_CONFIG,
  KEY: CFG_KEY,
  ADAPTER_KEY,
  get kind(){ return adapterKind(); },
  get projectId(){ return getConfig().projectId || ''; },
  get apiKey(){ return getConfig().apiKey || ''; },
  get authDomain(){ return getConfig().authDomain || ''; },
  get appId(){ return getConfig().appId || ''; },
  get storageBucket(){ return getConfig().storageBucket || ''; },
  get messagingSenderId(){ return getConfig().messagingSenderId || ''; },
  get databaseURL(){ return getConfig().databaseURL || ''; },
  get measurementId(){ return getConfig().measurementId || ''; },
  get baseUrl(){ return getConfig().baseUrl || ''; },
  get token(){ return getConfig().token || ''; },
  get firebase(){ const c = getConfig(); return { apiKey:c.apiKey, authDomain:c.authDomain, projectId:c.projectId, storageBucket:c.storageBucket, messagingSenderId:c.messagingSenderId, appId:c.appId, measurementId:c.measurementId, databaseURL:c.databaseURL }; },
  toJSON(){ return getConfig(); }
};

export const config = getConfig;
export const loadConfig = getConfig;
export const CONFIG = EduFlowConfig;
export const AppConfig = EduFlowConfig;
export default EduFlowConfig;