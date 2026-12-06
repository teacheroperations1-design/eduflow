// WhatsApp — queue with studentId, auto-fill for warn-passed unpaid, two-button modal support.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';
import { requireCap } from './permissions.js';
import { studentsOfGroup, assertGroupScope } from './assignments.js';
import * as notify from './notify.js';
import * as payments from './payments.js';

const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const DEFAULT_TEMPLATES = [
  { id: 'tpl_due', name: 'تذكير دفعة', body: 'أهلاً {name} 👋\nتذكير بمستر {group} — دورة {cycle}: المتبقي {due} ج.\nشكراً 🌹', targets: 'all' },
  { id: 'tpl_session', name: 'تذكير حصة', body: 'يا {name} 🎒\nحصتنا النهاردة {group} الساعة {time}.\nمتتأخرش عشان نقاط الحضور ✨', targets: 'students' },
  { id: 'tpl_absent', name: 'غياب', body: 'أهلاً {parent} 👋\n{name} كان غايب حصة {group} بتاريخ {date}.\nنتمنى يكون كل حاجة تمام 🌷', targets: 'parents' },
  { id: 'tpl_welcome', name: 'ترحيب', body: 'أهلاً {name} 🎉\nاتسجلت في {group}.\nكودك: {code} — احتفظ بيه عشان التشيك-إن.', targets: 'students' }
];
export function clean(phone){ let d = String(phone ?? '').replace(/\D/g, ''); if(d.startsWith('00')) d = d.slice(2); if(d.startsWith('20')) return d; if(d.startsWith('0')) return '2' + d; if(d.length === 10 && d.startsWith('1')) return '20' + d; return d; }
export function waMe(phone, text = ''){ const p = clean(phone); return 'https://wa.me/' + p + (text ? '?text=' + encodeURIComponent(text) : ''); }
export function groupLink(g){ return String(g?.whatsappLink || '').trim(); }
export function parentMsg(student, text){ const p = student?.parentPhone || ''; if(!clean(p)) throw new Error('مفيش رقم ولي أمر مسجّل'); return waMe(p, text); }
export function share(g, text){ const link = groupLink(g); if(link){ try { navigator.clipboard?.writeText(text || ''); } catch {} window.open(link, '_blank', 'noopener'); EventBus.publish('wa:shared', { groupId: g?.id, channel: 'group' }); return { opened: 'group', copied: !!text }; } window.open('https://wa.me/?text=' + encodeURIComponent(text || ''), '_blank', 'noopener'); EventBus.publish('wa:shared', { groupId: g?.id, channel: 'picker' }); return { opened: 'picker' }; }
export function renderTemplate(text, vars = {}){ return String(text || '').replace(/\{(\w+)\}/g, (m, k) => vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m); }
export function enqueue({ groupId, to, role = 'student', msg, studentId = null }){
  requireCap(auth.getCurrentUser(), 'waQueue');
  const phone = clean(to); if(phone.length < 11) throw new Error('رقم واتساب مش صحيح');
  const id = uid('wq_'); const doc = { id, groupId: groupId || null, studentId, to: phone, role, msg: msg || '', status: 'pending', at: Date.now() };
  repo.set('waQueue', id, doc); EventBus.publish('wa:queue', { id }); return doc;
}
export function waPushTargets(gid, targets = 'all', text = ''){
  requireCap(auth.getCurrentUser(), 'waQueue'); assertGroupScope(auth.getCurrentUser(), gid);
  const g = repo.get('groups', gid); if(!g) throw new Error('المجموعة مش موجودة'); let n = 0;
  for(const s of studentsOfGroup(gid)){
    const body = renderTemplate(text || 'أهلاً {name} 👋 — {group}', { name: s.name, group: g.name, code: s.code || '', parent: s.parentName || '' });
    if((targets === 'all' || targets === 'students') && clean(s.phone).length >= 11){ enqueue({ groupId: gid, studentId: s.id, to: s.phone, role: 'student', msg: body }); n++; }
    if((targets === 'all' || targets === 'parents') && clean(s.parentPhone).length >= 11){ enqueue({ groupId: gid, studentId: s.id, to: s.parentPhone, role: 'parent', msg: 'ولي أمر ' + s.name + ' — ' + body }); n++; }
  }
  return n;
}
export function autoQueueOverdue(groups){
  requireCap(auth.getCurrentUser(), 'waQueue');
  const list = payments.warnPassedUnpaid(groups); let n = 0;
  const existing = new Set(repo.list('waQueue').filter(q => q.status === 'pending').map(q => q.studentId + ':' + q.role + ':' + q.groupId));
  for(const r of list){
    const vars = { name: r.student.name, group: r.group.name, cycle: r.cycle, due: r.rem, parent: r.student.parentName || 'ولي الأمر' };
    const body = renderTemplate('أهلاً {name} 👋\nعدّينا الإنذار في {group} ({cycle}) ولسه متبقي {due} ج.\nلو دفعت بالفعل ابعتلنا إثبات من المنصة 🌹', vars);
    if(clean(r.student.phone).length >= 11 && !existing.has(r.student.id + ':student:' + r.group.id)){ enqueue({ groupId: r.group.id, studentId: r.student.id, to: r.student.phone, role: 'student', msg: body }); n++; }
    if(clean(r.student.parentPhone).length >= 11 && !existing.has(r.student.id + ':parent:' + r.group.id)){ enqueue({ groupId: r.group.id, studentId: r.student.id, to: r.student.parentPhone, role: 'parent', msg: renderTemplate('أهلاً {parent} 👋\nابنك/بنتك {name} عدّى الإنذار في {group} ولسه متبقي {due} ج ({cycle}).', vars) }); n++; }
    notify.pushOncePerUser('wa-overdue-' + r.group.id + '-' + r.cycle, r.student.id, { title: '⏰ تذكير دفعة', message: 'عدّينا الإنذار في ' + r.group.name + ' ولسه متبقي ' + r.rem + ' ج.', type: 'warning', meta: { event: 'payment:reminder', refId: r.group.id, groupId: r.group.id, section: 'ledger' } });
  }
  return n;
}
export function listQueue(status = 'pending'){ return repo.list('waQueue').filter(q => !status || q.status === status).sort((a, b) => (a.at || 0) - (b.at || 0)); }
export function removeQueue(id){ repo.remove('waQueue', id); EventBus.publish('wa:queue', { id, removed: true }); return true; }
export function clearQueue(){ const l = repo.list('waQueue'); l.forEach(q => repo.remove('waQueue', q.id)); EventBus.publish('wa:queue', { cleared: true }); return l.length; }
export function markSent(id){ const q = repo.get('waQueue', id); if(!q) return null; const s = repo.set('waQueue', id, { ...q, status: 'sent', sentAt: Date.now() }); logComposer({ to: q.to, role: q.role, text: q.msg, channel: 'queue', groupId: q.groupId }); EventBus.publish('wa:queue', { id, sent: true }); return s; }
export function notifyGroup(gid, { title, message, url = '' }){ const g = repo.get('groups', gid); if(!g) throw new Error('المجموعة مش موجودة'); let n = 0; for(const s of studentsOfGroup(gid)) if(notify.push({ targetUserId: s.id, title, message, type: 'info', meta: { event: 'group:changed', refId: gid, section: 'posts', url } })) n++; return n; }
export function blastGroup(gid, { text, targets = 'all' } = {}){ return { queued: waPushTargets(gid, targets, text) }; }
export function listTemplates(){ const meta = repo.get('meta', 'platform') || {}; const saved = Array.isArray(meta.waTemplates) ? meta.waTemplates : null; return (saved && saved.length ? saved : DEFAULT_TEMPLATES).map(t => ({ ...t })); }
export function saveTemplate(tpl){ requireCap(auth.getCurrentUser(), 'waTemplate'); const name = String(tpl.name || '').trim(), body = String(tpl.body || '').trim(); if(!name || !body) throw new Error('اكتب اسم القالب ونصّه'); const list = listTemplates(); const id = tpl.id || uid('tpl_'); const doc = { id, name, body, targets: tpl.targets || 'all' }; const i = list.findIndex(t => t.id === id); if(i >= 0) list[i] = doc; else list.push(doc); const meta = repo.get('meta', 'platform') || { id: 'platform' }; repo.set('meta', 'platform', { ...meta, waTemplates: list }); EventBus.publish('wa:queue', { template: id }); return doc; }
export function removeTemplate(id){ requireCap(auth.getCurrentUser(), 'waTemplate'); const list = listTemplates().filter(t => t.id !== id); const meta = repo.get('meta', 'platform') || { id: 'platform' }; repo.set('meta', 'platform', { ...meta, waTemplates: list.length ? list : DEFAULT_TEMPLATES }); EventBus.publish('wa:queue', { template: id, removed: true }); return true; }
export function logComposer({ to, role, text, channel = 'single', groupId = null }){ const user = auth.getCurrentUser(); const id = uid('cl_'); const doc = { id, to: clean(to), role, text, channel, groupId, by: user?.id || null, byName: user?.name || '', at: Date.now() }; repo.set('composerLog', id, doc); return doc; }
export function composerHistory(limit = 40){ return repo.list('composerLog').sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, limit); }