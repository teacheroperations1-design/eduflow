// Standalone student profile page boot — staff only, ?id=<studentId>
import { bootPage } from './common-page.js';
import { repo } from '../core/repo.js';
import { studentsInScope } from '../domain/assignments.js';
import { mountStudentProfile } from '../ui/users/student-profile-hub.js';
import { pageUrl } from '../core/paths.js';

main();
async function main(){
  const ctx = await bootPage({ roles: ['admin', 'assistant', 'teacher'] });
  if(!ctx) return;
  const id = new URLSearchParams(location.search).get('id');
  const el = document.getElementById('profileRoot');
  const allowed = studentsInScope(ctx.user).some(s => s.id === id);
  if(!id || !allowed){
    el.innerHTML = `<div class="card empty"><span class="ico">🚫</span>الطالب مش موجود أو برّه نطاقك.<div style="margin-top:12px"><a class="btn btn-primary" href="${pageUrl(ctx.auth.routeFor(ctx.user.role).replace(/^pages\//, ''))}">رجوع للوحتك</a></div></div>`;
    return;
  }
  const s = repo.get('users', id);
  const t = document.getElementById('spTitle'); if(t) t.textContent = '👤 ' + s.name;
  await mountStudentProfile(el, { sid: id });
}