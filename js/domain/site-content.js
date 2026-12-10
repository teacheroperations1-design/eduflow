// Public site content — student-first messaging, plus the door announcement and public news.
import { repo } from '../core/repo.js';
import { EventBus } from '../core/bus.js';
import { auth } from '../core/auth.js';

const ID='site';
export const DEFAULTS = {
  id: ID,
  brand:{ name:'EduFlow', company:'Habbash Group', tagline:'منصة الطالب والأستاذ وولي الأمر',
    phone:'01505497845', email:'', address:'', wa:'', fb:'', ig:'', yt:'', logoUrl:'' },
  home:{
    eyebrow:'منصة الطالب والأستاذ وولي الأمر',
    title:'دراستك', highlight:'منظّمة وواضحة',
    sub:'مواعيدك وحصصك في مكان واحد · حضورك بالباركود في ثانية · تحصيلك الأكاديمي ودرجاتك قدامك · مسابقات ونقاط تحفّزك · وولي الأمر يتابع مستواك من موبايله.',
    showStats:true, showTeachers:true, showCenters:true,
    features:[
      { icon:'📅', title:'مواعيدك وحصصك', text:'جدولك الأسبوعي كامل، الحصة الشغالة دلوقتي، وعدّ تنازلي لأقرب حصة — من غير ما تسأل حد.', tags:['جدول أسبوعي','الحصة الآن','عد تنازلي'] },
      { icon:'📸', title:'حضورك في ثانية', text:'امسح كارنيهك وقت الحصة فيتسجّل حضورك. تقييم مواظبة يوضّح التزامك من غير أرقام تلخبطك.', tags:['كارنيه QR','تقييم الالتزام','اعتراض'] },
      { icon:'📊', title:'تحصيلك الأكاديمي', text:'درجاتك في كل امتحان، سبورة كل حصة والواجب، ومراجعة الحلول بعد التصحيح.', tags:['درجات','سبورات','مراجعة'] },
      { icon:'📝', title:'امتحانات أونلاين', text:'6 أنواع أسئلة · مؤقت لكل سؤال أو للامتحان · تصوير حلّك المكتوب · تصحيح فوري أو بعد اعتماد الأستاذ.', tags:['6 أنواع','تصوير الحل','مؤقت'] },
      { icon:'✨', title:'مسابقات ونقاط', text:'كل حضور ونجاح وتحدي بيدي نقاط. تبدّلها من المتجر، وتنافس زمايلك في التحديات.', tags:['تحديات','متجر','ترتيب'] },
      { icon:'👨‍👩‍👦', title:'ولي الأمر يتابع', text:'نفس اللي الطالب يشوفه: المواظبة والدرجات والمدفوعات — متابعة فقط من غير تعديل.', tags:['نفس الحساب','تقرير مطبوع'] }
    ],
    steps:[
      { title:'استلم كارنيهك', text:'الكود بتاعك هو مفتاح حسابك — امسحه من موبايلك تدخل على طول.' },
      { title:'شوف مواعيدك', text:'جدولك وحصصك والمستحق عليك — كل حاجة قدامك من أول دخول.' },
      { title:'احضر وامتحن', text:'امسح وقت الحصة، وادخل الامتحان من داشبوردك لما يوصلك إشعار.' },
      { title:'تابع مستواك', text:'درجاتك ونقاطك وتقييم التزامك — وولي الأمر شايف نفس الحاجة.' }
    ]
  },
  about:{
    title:'من نحن', lead:'منصة بتخدم الطالب والأستاذ وولي الأمر — مش نظام إدارة مُعاد تسميته.',
    story:'بدأنا من سؤال بسيط: الطالب مش عارف ميعاد حصته بدقة، وولي الأمر مش عارف ابنه بيحضر ولا لأ، والأستاذ مش شايف مستوى طلابه بوضوح. بنينا EduFlow عشان التلاتة يشوفوا نفس الحقيقة في نفس اللحظة — من غير دفاتر ولا شيتات ولا مكالمات.',
    mission:'نخلّي الطالب منظّم وعارف مستواه، والأستاذ شايف طلابه بوضوح، وولي الأمر مطمّن.',
    vision:'كل طالب يعرف مواعيده ودرجاته وتقييم التزامه من موبايله — وكل ولي أمر يتابع من غير ما يسأل.',
    values:[
      { icon:'🎯', title:'الطالب أولاً', text:'كل شاشة بتبدأ من سؤال: الطالب محتاج إيه دلوقتي؟ مواعيده، درجته، ولا مستحق عليه.' },
      { icon:'🔍', title:'شفافية للطرفين', text:'الطالب وولي الأمر يشوفوا نفس البيانات. مفيش معلومة عند الإدارة ومش عند الأسرة.' },
      { icon:'⚡', title:'سرعة في الاستخدام', text:'مسح كارنيه في ثانية، دخول من غير باسورد للطلاب، وإشعار يوصل فوراً.' },
      { icon:'🛡️', title:'خصوصية البيانات', text:'الباسوردات مشفّرة، جهازين بس لكل حساب، والصور على CDN منفصل.' }
    ],
    timeline:[
      { year:'البداية', title:'سؤال الطالب', text:'«أنا ميعاد حصتي إمتى؟ ودرجتي كام؟» — سؤال بيتكرر كل يوم في كل سنتر.' },
      { year:'التصميم', title:'الحضور كتقييم', text:'بدل أرقام تخلق جدال، تقييم التزام واضح: ملتزم جداً · ملتزم · مقصر · سئي.' },
      { year:'البناء', title:'6 أدوار منفصلة', text:'طالب · ولي أمر · أستاذ · مساعد · مدير · ليدر — كل واحد يشوف اللي يخصه.' },
      { year:'النشر', title:'سحابة + CDN', text:'Firestore للبيانات وCloudinary للصور — سرعة عالية وتكلفة قريبة من الصفر.' }
    ],
    faq:[
      { q:'الطالب لازم يكون معاه موبايل؟', a:'مش شرط. الأسست يقدر يسجّل الحضور من جهازه، والطالب يتابع من أي متصفح.' },
      { q:'ولي الأمر ليه حساب منفصل؟', a:'لأ. نفس كود الطالب — أول مرة بتختار «أنا ولي الأمر» والجهاز بيفتكر الاختيار.' },
      { q:'لو نسيت الباسورد؟', a:'امسح كارنيهك من موبايلك تدخل على طول. أو كلّم تيم الأستاذ يعيّن لك باسورد جديد.' },
      { q:'بياناتي آمنة؟', a:'الباسوردات مشفّرة، جهازين بس لكل حساب، وأي جهاز جديد بيوصلك تنبيه.' },
      { q:'لو النت قطع؟', a:'الشغال بيتحفظ على الجهاز ويتزامن أول ما النت يرجع.' }
    ],
    stats:[ {n:'6',l:'أدوار'}, {n:'2',l:'جهاز لكل حساب'}, {n:'1',l:'كود للطالب وولي الأمر'}, {n:'0',l:'تركيب'} ]
  },
  teachers:{
    title:'الأساتذة', lead:'كل أستاذ والسناتر اللي بيشتغل فيها والمجموعات المتاحة لصفك.',
    groupBy:'center', showCenters:true, showGroups:true, showPhone:true, featured:[], extra:[]
  },
  doorAd:{
    enabled:true, icon:'📣', title:'أهلاً بيك في السنتر',
    text:'سجّل حضورك من كارنيهك، وتابع مواعيدك ودرجاتك من داشبوردك. لو لسه مش مسجّل، ابدأ من هنا.',
    image:'', ctaText:'📝 سجّل طالب جديد', ctaUrl:''
  },
  news:[
    { title:'المنصة اشتغلت', text:'كل طالب يقدر يدخل بكوده من الكارنيه ويتابع مواعيده ودرجاته.', at:0 }
  ],
  footer:{ note:'كل الحقوق محفوظة', links:true }
};
const merge=(base,over)=>{
  if(Array.isArray(base)) return Array.isArray(over)?over:base;
  if(base&&typeof base==='object'){
    const out={ ...base };
    for(const k of Object.keys(over||{})){
      const b=base[k], o=over[k];
      out[k]=(b&&typeof b==='object'&&!Array.isArray(b))?merge(b,o):(o??b);
    }
    return out;
  }
  return over??base;
};
export function site(){
  let stored=null;
  try{ stored=repo.get('meta',ID); }catch{}
  const s=merge(DEFAULTS,stored||{});
  try{
    const m=repo.get('meta','platform')||{}, b=m.branding||{};
    if(m.name) s.brand.name=m.name;
    if(m.company) s.brand.company=m.company;
    if(m.supportPhone) s.brand.phone=m.supportPhone;
    if(b.logoUrl) s.brand.logoUrl=b.logoUrl;
    if(m.about&&!stored?.about?.story) s.about.story=m.about;
  }catch{}
  return s;
}
export function saveSite(patch){
  const me=auth.getCurrentUser();
  if(me?.role!=='admin') throw new Error('للأدمن بس 🚫');
  const next=merge(site(),patch||{});
  next.id=ID; next.updatedAt=Date.now(); next.by=me.id;
  repo.set('meta',ID,next);
  try{
    const m=repo.get('meta','platform')||{ id:'platform' };
    repo.set('meta','platform',{ ...m, name:next.brand.name, company:next.brand.company,
      supportPhone:next.brand.phone, branding:{ ...(m.branding||{}), logoUrl:next.brand.logoUrl||m.branding?.logoUrl||'' } });
    localStorage.setItem('eduflow_brand',JSON.stringify({ name:next.brand.name, company:next.brand.company,
      supportPhone:next.brand.phone, logoUrl:next.brand.logoUrl||'' }));
  }catch{}
  EventBus.publish('settings:changed',{site:true});
  EventBus.publish('site:changed',{});
  return next;
}
export function resetSite(){
  const me=auth.getCurrentUser();
  if(me?.role!=='admin') throw new Error('للأدمن بس 🚫');
  repo.set('meta',ID,{ ...DEFAULTS, updatedAt:Date.now() });
  EventBus.publish('site:changed',{});
  return DEFAULTS;
}
export function liveStats(){
  const users=repo.list('users');
  return {
    students:users.filter(u=>u.role==='student'&&u.active!==false).length,
    teachers:users.filter(u=>u.role==='teacher'&&u.active!==false).length,
    groups:repo.list('groups').length,
    centers:repo.list('centers').filter(c=>c.active!==false).length
  };
}
/** Public news = admin-written items + latest published boards. */
export function publicNews(limit=4){
  const S=site();
  const own=(S.news||[]).map(n=>({ title:n.title, text:n.text, at:num(n.at) }));
  const boards=repo.list('classPosts').sort((a,b)=>num(b.at)-num(a.at)).slice(0,limit)
    .map(p=>({ title:p.title||'سبورة حصة', text:p.summary||p.groupName||'', at:num(p.at) }));
  return [...own,...boards].sort((a,b)=>b.at-a.at).slice(0,limit);
}
const num=v=>Number.isFinite(Number(v))?Number(v):0;
export function waLink(p){
  const d=String(p||'').replace(/\D/g,'');
  if(!d) return '';
  const intl=d.startsWith('00')?d.slice(2):(d.startsWith('0')?'2'+d:d);
  return 'https://wa.me/'+intl;
}
export default site;