// Self-service profile — completion reward (+10 once) and password change. No cap gate: owner only.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import * as points from './points.js';

export const FIELDS = [
  { key: 'phone', label: 'موبايلك' },
  { key: 'parentPhone', label: 'موبايل ولي الأمر' },
  { key: 'address', label: 'العنوان' },
  { key: 'school', label: 'المدرسة' },
  { key: 'grade', label: 'الصف' }
];
const filled = (u, k) => String(u?.[k] ?? '').trim().length > 0;

export function completion(u){
  const done = FIELDS.filter(f => filled(u, f.key)).length;
  return Math.round(done * 100 / FIELDS.length);
}
export function missing(u){ return FIELDS.filter(f => !filled(u, f.key)); }

export function updateProfile(patch){
  const user = auth.getCurrentUser();
  if(!user) throw new Error('لازم تسجّل دخول الأول');
  const allowed = {};
  for(const f of FIELDS) if(patch[f.key] !== undefined) allowed[f.key] = String(patch[f.key]).trim();
  if(patch.name !== undefined) allowed.name = String(patch.name).trim();
  if(allowed.phone && !/^01[0125][0-9]{8}$/.test(allowed.phone)) throw new Error('موبايلك مش مصري صحيح');
  if(allowed.parentPhone && !/^01[0125][0-9]{8}$/.test(allowed.parentPhone)) throw new Error('موبايل ولي الأمر مش مصري صحيح');
  if(allowed.name && allowed.name.length < 3) throw new Error('الاسم قصير أوي');
  const saved = repo.set('users', user.id, { ...user, ...allowed });
  const pct = completion(saved);
  let rewarded = 0;
  if(pct === 100){
    const res = points.addManualPoints(user.id, 10, 'إكمال البروفايل 🎯', user.id, null, 'profile:' + user.id);
    rewarded = res.granted || 0;
  }
  auth.auditLog('profile-update', user.id, Object.keys(allowed));
  EventBus.publish('users:changed', { id: user.id });
  return { user: saved, completion: pct, rewarded };
}

export function changePassword(cur, next, confirm){
  const user = auth.getCurrentUser();
  if(!user) throw new Error('لازم تسجّل دخول الأول');
  if(String(user.password || '') !== String(cur || '')) throw new Error('الباسورد الحالي غلط');
  if(String(next || '').length < 6) throw new Error('الباسورد الجديد 6 أحرف على الأقل');
  if(String(next) !== String(confirm)) throw new Error('التأكيد مش مطابق');
  repo.set('users', user.id, { ...user, password: String(next) });
  auth.auditLog('password-change', user.id, {});
  return true;
}