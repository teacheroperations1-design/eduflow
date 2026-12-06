// Notification policy matrix: event × role + WhatsApp default. Gate used by notify.push.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { ROLES } from '../core/roles.js';

export const ROLES_LIST = [ROLES.ADMIN, ROLES.ASSISTANT, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT];
export { ROLES_LIST as ROLES };

export const EVENTS = [
  'welcome', 'payment:recorded', 'payment:reminder', 'session:reminder',
  'attendance:pending', 'attendance:approved', 'attendance:rejected', 'attendance:checkin',
  'dispute:new', 'dispute:resolved', 'points:added', 'store:order', 'store:resolved',
  'exam:published', 'exam:graded', 'exam:violation', 'challenge:won', 'board:published',
  'request:new', 'request:resolved', 'leader:payment', 'barcode:new',
  'group:changed', 'schedule:changed', 'cycle:closed', 'digest:daily'
];

const staff = { admin: true, assistant: true, teacher: true, student: false, parent: false };
const family = { admin: false, assistant: false, teacher: false, student: true, parent: true };
const everyone = { admin: true, assistant: true, teacher: true, student: true, parent: true };

export const DEFAULT_POLICY = {
  'welcome': { roles: everyone, wa: false },
  'payment:recorded': { roles: { ...family, assistant: true }, wa: true },
  'payment:reminder': { roles: family, wa: true },
  'session:reminder': { roles: family, wa: true },
  'attendance:pending': { roles: staff, wa: false },
  'attendance:approved': { roles: { ...family, teacher: true }, wa: false },
  'attendance:rejected': { roles: staff, wa: false },
  'attendance:checkin': { roles: staff, wa: false },
  'dispute:new': { roles: staff, wa: false },
  'dispute:resolved': { roles: { ...family, assistant: true }, wa: true },
  'points:added': { roles: family, wa: false },
  'store:order': { roles: staff, wa: false },
  'store:resolved': { roles: family, wa: false },
  'exam:published': { roles: family, wa: true },
  'exam:graded': { roles: { ...family, teacher: true }, wa: false },
  'exam:violation': { roles: staff, wa: false },
  'challenge:won': { roles: { ...family, teacher: true }, wa: false },
  'board:published': { roles: family, wa: true },
  'request:new': { roles: staff, wa: false },
  'request:resolved': { roles: staff, wa: false },
  'leader:payment': { roles: staff, wa: false },
  'barcode:new': { roles: staff, wa: false },
  'group:changed': { roles: everyone, wa: false },
  'schedule:changed': { roles: everyone, wa: true },
  'cycle:closed': { roles: { ...family, assistant: true }, wa: false },
  'digest:daily': { roles: staff, wa: false }
};

export function getPolicy(){
  const meta = repo.get('meta', 'platform') || {};
  const saved = meta.notifyPolicy || {};
  const out = {};
  for(const ev of EVENTS){
    const base = DEFAULT_POLICY[ev] || { roles: staff, wa: false };
    const s = saved[ev] || {};
    out[ev] = { roles: { ...base.roles, ...(s.roles || {}) }, wa: s.wa ?? base.wa };
  }
  return out;
}

export function savePolicy(policy){
  const user = auth.getCurrentUser();
  requireCap(user, 'notifyPolicy');
  const meta = repo.get('meta', 'platform') || { id: 'platform' };
  const clean = {};
  for(const ev in (policy || {})){
    const p = policy[ev] || {};
    clean[ev] = { roles: { ...(p.roles || {}) }, wa: !!p.wa };
  }
  repo.set('meta', 'platform', { ...meta, notifyPolicy: clean });
  auth.auditLog('notify-policy', 'platform', { events: Object.keys(clean).length });
  EventBus.publish('notify:policy', clean);
  return getPolicy();
}

export function allowed(event, role){
  if(!event) return true;
  const p = getPolicy()[event];
  if(!p) return true; // unknown event → domains already target correctly
  return !!p.roles?.[role];
}

export function waDefault(event){
  const p = getPolicy()[event];
  return !!(p ? p.wa : false);
}