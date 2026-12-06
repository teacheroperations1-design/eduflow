# 🏗️ EduFlow — خريطة المشروع الكاملة + عقد البيانات
> **آخر تحديث:** 2026-11-29 · **D-202**
> **للاستئناف في أي شات جديد:** الصق الملف ده **كامل** وقول «كمل من الحالة دي بنفس عقد EduFlow».
> **قاعدة الردود:** **رد واحد فقط في كل رسالة** — الكود والملفات والإضافة في نفس الرد.

---

## أ — الهوية والتقنيات
**EduFlow** · **Habbash Group** · دعم `01505497845` (wa `201505497845`)
Vanilla JS ES Modules + CSS · **مفيش مكتبات ولا build** (استثناء: Firebase SDK من CDN في صفحات SSO) · Cairo + Poppins · Live Server على **جذر المشروع** (منفذ 5503) · Vercel static · عربي RTL · كود إنجليزي · dark افتراضي.
سايدبار 280px (طالب/ولي أمر 272 · rail 78) · هيدر 66px (56 على الموبايل).
**ألوان الطالب:** كروت `#7b7bf3→#9494f7` · هيرو `#6d6df2→#8f8ff5→#a5a5ff` · عدّاد `#a5a5ff`.
**z-index:** fx0 · topbar60 · overlay1150 · sidebar1200 · modal9000 · game9500 · bell9600 · lightbox9700 · scan9800 · exam-lock9900 · toast10000 · viewas10400 · slide10500 · drag-ghost10600 · tooltip10800 · health-banner10900 · confetti11000.

## ب — القواعد الملزمة (خرقها = عطل)
1. **رد واحد** في كل رسالة.
2. **ملف كامل** عند أي تعديل — ممنوع «أضف في الآخر» لملف موجود. الاستثناء: كتلة CSS لكلاسات جديدة تماماً.
3. **مسارات الاستيراد** (أهم قاعدة — 90% من الأعطال منها):
   | من | إلى core | إلى domain | إلى ui/components | إلى boot |
   |---|---|---|---|---|
   | `js/boot/x.js` | `../core/` | `../domain/` | `../ui/components/` | `./` |
   | `js/ui/<dir>/x.js` | `../../core/` | `../../domain/` | `../components/` | `../../boot/` |
   | `js/domain/x.js` | `../core/` | `./` | ❌ ممنوع | ❌ |
   | `js/core/x.js` | `./` | `../domain/` | ❌ | ❌ |
   | `pages/x.html` | `../js/core/` | — | — | `../js/boot/` |
   | `x.html` (جذر) | `js/core/` | — | — | `js/boot/` |
4. **كل import = export موجود.** لو أضفت export جديد لملف، **الملف اللي بيستورده لازم يتسلّم في نفس الرد**. وإلا dynamic import + fallback محلي.
5. **ممنوع** أي أداة فحص تعمل `import()` لملف في `js/boot/` غير `common-page.js` (entry points بتنفّذ نفسها وبتحوّل حسب الدور).
6. كل حفظ عبر الدومين · `safeMount` لكل قسم · `window._pageReady = true` بدري.
7. مفيش `super_admin` · `checkIns` اسم واحد · واتساب جماعي = طابور · الحضور **حاضر/غايب فقط** والنِسب مئوية.
8. أي رقم في نص بيتمر على `num()` — **ممنوع `undefined` في الواجهة**.
9. **الأدمن إداري اطلاع فقط + إعدادات** (تحت).

## ج — الأدوار والصلاحيات
| الدور | يقدر يعمل | ممنوع عليه |
|---|---|---|
| `admin` | إعدادات المنصة · حسابات الموظفين · السناتر (إعداد) · صور الأساتذة · النسخ/الاستعادة/التنظيف · إشعار مخصص · **اطلاع على كل حاجة كإحصائيات** | حضور/اعتماد · دفعات/تسويات/مربعات · ضمّ/نقل طلاب · تعديل مجموعات · نقاط/متجر · فض اعتراضات · مسح باركود |
| `assistant` | كل التشغيل الأكاديمي والإداري **في نطاق أستاذه** | خارج نطاقه |
| `teacher` | أكاديمي **في نطاق مجموعاته** | الإدارية والمالية العميقة |
| `student` | يشوف بياناته · يسجّل حضور ذاتي · يعترض (آخر حصة بس / دفعة / عطل) · يغيّر باسورده وبروفايله | أي تعديل على الحضور أو المالية |
| `parent` | **متابعة فقط** لأبنائه | أي اعتراض أو تعديل |

**المنع من طبقتين:** `domain/permissions.js` (`ADMIN_CAPS` / `OPS_CAPS` / `requireCap`) + `common-page.applyReadOnly()` بتعطّل ~90 data-hook كتابي للأدمن تلقائياً.

## د — 🗄️ عقد التخزين
### د-1 الطبقة
`core/repo.js`: `init · list · get · set · remove · query · dump · bulkSet · clear · useAdapter · mode · config · adapter`
أدابترز: `local-adapter` (افتراضي) · `rest-adapter` · `firebase-adapter` — أي فشل → fallback محلي.
**IndexedDB:** `eduflow_db` / store `docs` / keyPath `key` / صف `{key:"<col>::<id>", col, id, doc}`
**localStorage fallback:** `eduflow_repo_fallback` = dump `{col:{id:doc}}`
**طابور المزامنة:** DB منفصلة `eduflow_sync` / store `outbox` — مش بيلمس `eduflow_db`.

### د-2 الكولكشنز (43)
| الكولكشن | الحقول الأساسية |
|---|---|
| `users` | id, role, name, code, **legacyCode, legacyCodes[], studentId**, phone, email, password, active, parentId, parentPhone, parentName, **parentAccess**, stage, grade, school, address, photoUrl, bio, subject, teacherId, teamPhone, customFee, source, requestId, **welcomeAckAt, welcomeAckDevice**, devices[{token,at,ua}], streaks{}, mergedFrom[], createdAt, updatedAt |
| `groups` | id, name, teacherId, center, centerShare, stage, grade, monthlyFee, feeMode, duration(60\|120), sessionsPerMonth(8\|4), **expectedStudents(=الإجمالي)**, capacity, warnAt(4), whatsappLink, schedules[{day,time}], day, time, studentIds[], **leaderId**, frozen, freezeReason, sessionFee, legacy{}, createdAt, updatedAt |
| `centers` | id, name, manager, phone, address, active, shareDefault, shareByStage{ابتدائي:25,إعدادي:25,ثانوي:30}, whatsappLink, notes, geo{lat,lng,radiusM} |
| `cycles` | id=groupId, months{'cycle-NN':{required,warnAt,events[{d,t:'normal\|madeup\|cancelled\|postponed\|emergency\|manual',reason?,note?}]}} + `id='meta'{countingActive,countingSince}` |
| `attendance` | id='att_<gid>_<date>', groupId, groupName, date, records[{studentId,status:'present\|absent',via,at,by}], status:'pending\|approved\|rejected', source, noAtt, submittedBy, approvedBy, rejectReason, updatedAt |
| `checkIns` | id='ci_<sid>_<gid>_<date>', studentId, groupId, date, at, method:'qr\|self', via:'door\|self', by, status, geo{} |
| `payments` | id, studentId?, groupId, cycle, amount, date, note, by, byName, at, **unregistered?, count?, unpaidCount?**, editedBy?, editedAt? |
| `legacyDue` | id, studentId, groupId, cycle('cycle-NN'\|'pre-system'), amount, note, by, at |
| `virtualDue` | id, groupId, cycle, count, note, at |
| `settlements` | id, kind:'normal\|pre-system', center, from, to, groupIds[], lines[], registeredCollected, unregisteredCollected, total, centerShare, teacherDue, carriedDebt, totalDue, received, debt, status:'open\|closed', by, closedBy, closedAt |
| `disputes` | id, studentId, studentName, groupId, groupName, type:'attendance\|payment\|group\|grade', typeLabel, date, reason, status:'pending\|accepted\|rejected', byStudent, reply, applied, cycle?, amount?, paidTo?, kind?, resolvedBy, resolvedAt, at |
| `manualPoints` | id, studentId, points(±), reason, by, teacherId, ref, at — **الدفتر الوحيد** |
| `exams` | id, title, groupId, kind:'online\|offline\|practice', timing{mode,totalMin,perQuestionSec}, release:'instant\|approval', questions[], points, passPct, reward{}, allowRetry, shuffle, published, duration, at |
| `examAttempts` | id, studentId, refType, refId, examTitle, groupId, autoScore, manualScore, score, max, pct, essayCount, perQuestion[], timeSpentSec, violations, autoSubmitted, status:'submitted\|grading\|graded\|released', released, releasedAt, at |
| `challenges` | id, kind:∅\|'battle', title, emoji, groupId, timePerQ, lives, reward, questions[] · battle{groupA,groupB,from,to,status,winner} |
| `challengeAttempts` | id, challengeId, studentId, correct, total, timeSec, combo, score, awarded, at |
| `videos` / `materials` | id, title, platform/type, url, groupId, desc, at |
| `classPosts` | id, title, summary, homeworkText, boardImages[], groupId, groupName, date, byLeader, by, at |
| `notifications` | id, targetUserId?, targetRole?, title, message, type, priority, meta{event,refId,section,url,groupId}, read, reads{uid:at}, snoozedUntil, doneAt, at — **الموجّه لشخص بيتشال بعد القراءة** |
| `notifyReads` | id='nr_<nid>_<uid>', notifId, userId, title, event, groupId, section, at |
| `notifySettings` | id=userId, push, sound, types{attendance,payment,exam,posts,points,schedule} |
| `notifyDedup` | id=key, at |
| `scheduleChangeLog` | id, a{gid,si,from,to}, b{}, by, byName, at |
| `dayOverrides` | id=date, date, times{gid:'HH:MM'}, **extra[{gid,time,reason,kind,by,at}]**, swaps[] |
| `cancelledSessions` | id='cs_<date>', date, groups[], reason, **details{gid:{kind:'cancelled'\|'postponed',reason,toDate,toTime}}**, by, at |
| `storeCatalog` / `storeOrders` | catalog{id,title,icon,pointsCost,active} · orders{id,studentId,itemId,title,points,status,by,resolvedAt} |
| `lootHistory` | id, studentId, prize, kind, points, voucher, at |
| `requests` | id, type, name, phone, parentPhone, grade, center, groupId, status, studentId, studentCode, reason, at |
| `barcodeRequests` | id, studentId, studentName, reason, status, by, resolvedBy, at |
| `leaderPayments` | id, groupId, studentId, amount, note, reportedBy, status, paymentId, at |
| `followUps` | id, studentId?, groupId, note, dueAt?, status, by, doneAt, at |
| `composerLog` / `waQueue` | log{id,to,role,text,channel,groupId,by,at} · queue{id,groupId,to,role,msg,status,sentAt} |
| `auditLog` | id, action, target, details{}, by, at |
| `ledgerLog` | id, action, text, amount, date?, groupId, groupName, by, byName, at |
| `printLog` | id, studentId, by, at |
| `enrollments` | id='en_<sid>_<gid>', studentId, groupId, teacherId, status, enrolledAt, removedAt, source |
| `legacyArchive` | id=col, col, count, docs[], at |
| `ssoHandoffs` | id(48 hex), target:'learn\|ketabi\|eduflow', uid, code, payload{}, createdAt, exp, used, usedAt, by, at |
| `meta` | id='platform'{name,company,supportPhone,branding{},autoRules{},geo{},pointsRules{},storeConfig{},waTemplates[],**financeCalendar{dueDay:15,remindDaysBefore:3,feeDemand,feeDemandDay,lastDemandRun,lastSettleRun}**,**ecosystem{enabled,ttlSec:90,platforms{learn,ketabi}}**,**readiness{}**,legacyImport{}} |
| `pushSubs` | id=userId, sub, at |

### د-3 مفاتيح التخزين المحلي
`eduflow_theme` · `eduflow_session{userId,role,name,at}` · `eduflow_login_attempts` · `eduflow_prev_session` · `eduflow_adapter` · `eduflow_backup_snapshot` · `eduflow_repo_fallback` · `eduflow_device{token,studentId,at}` · `eduflow_ui_sound` · `eduflow_rail` · **`eduflow_section_seen{sec:{last,prev,read[]}}`** · `eduflow_reduce_motion` · `eduflow_font` · `eduflow_auto_backups` · `eduflow_backup_meta` · `eduflow_sync_state` · `ef_exam_<eid>_<sid>` · `efx_draft_<key>`
**sessionStorage:** `se_center` (تمرير السنتر بين الشاشات)
**CacheStorage:** `eduflow-v7-shell` · `eduflow-v7-runtime`

### د-4 القواعد الحسابية
- **المتوقع = إجمالي طلاب المجموعة.** `unregistered = expected − registered` (محسوب، بيقل تلقائي لما تضم طالب، والمتوقع بيرتفع لو الفعلي زاد).
- **السعر:** سعر الطالب − حق السنتر = حق الأستاذ (افتراضي الأستاذ 80).
- **حق السنتر:** من **المحصّل فعلاً** = `collected × (centerShare ÷ fee)` — مسجلين + غير مسجلين.
- **حصة الإنذار:** `warnSession = required − warnAt + 1` (مثال 8−4+1 = الحصة 5). تاريخها من أحداث الدورة أو متوقّع من الجدول.
- **التسوية:** نافذة `from→to` **مستقلة عن دورات المجموعات** · المطلوب = حق الأستاذ + دين مرحّل (رقم واحد) · مفيش تعديل بأثر رجعي بعد القفل · غير المسجلين اللي لسه مدفعوش يترحّلوا كعدد.
- **الدورات:** إلغاء → **مربع أحمر + required+1** · تأجيل → برتقالي + حصة إضافية في اليوم الجديد · تعويضية → أزرق · `pendingSessionDates` بتشتغل **بعد ما وقت الحصة يعدي**.
- **الحضور:** نافذة ±15 دقيقة · present/absent · نسبة = present ÷ sessions · نقاط بعد الاعتماد.
- **النقاط:** manualPoints الدفتر الوحيد · balance = Σpoints − Σ(orders approved/delivered) · dailyLimit 50.
- **الامتحانات:** 3 مخالفات = تسليم تلقائي · مقالي يدوي · تدريب بدون نقاط/ترتيب.
- **الليدر:** `g.leaderId === sid` صريح — سبورة +5 · تحدي مرة/يوم + كاملة +5 · اعتراض مقبول +2.

## هـ — شجرة الملفات (189 ✅)
```
index.html · student-qr.html · icon.svg · manifest.json · manifest.webmanifest · sw.js · ARCHITECTURE.md
assets/icon.svg
css/{tokens,base,components,ui-fixes,mobile}.css
css/pages/{admin-home,admin,attendance,dashboard,door,exam,finance,ledger,points,portal-pro,portal,portals,print,public,schedule,student-pro,student-profile,users}.css
js/adapters/{local,rest,firebase}-adapter.js
js/core/{auth,backup,bus,config,init,inventory,paths,push,qr,repo,roles,scheduler,seed,sso,sync,theme,wipe-all}.js
js/domain/{assignments,attendance,auto-digest,barcode-requests,centers,challenges,content,cycles,disputes,exam-engine,groups,leaders,money,notify-policy,notify,ops,payments,permissions,points,printing,profile,requests,schedule-overrides,schedule,settlements,store-shop,student-health,system-health,teacher-report,users,whatsapp}.js
js/ui/components/{activity,confetti,filters,modal,motion,people,sync-badge,toast,tooltip}.js
js/ui/admin/{admin-home,audit-hub,cleanup-hub,ecosystem-hub,motivation-hub,readiness-hub,reports-hub,settings-hub,students-analytics,viewas-hub}.js
js/ui/assistant/{barcode-requests-hub,board-publisher,centers-hub,leaders-hub,praise-hub,scanner,session-actions}.js
js/ui/attendance/{attendance-hub,objections-hub}.js
js/ui/challenges/{battles-hub,challenges}.js
js/ui/content/{content-hub,media-hub}.js
js/ui/exam/exam-taker.js
js/ui/family/{content-cards,cycles-cards,platform-links,self-attendance}.js
js/ui/groups/groups-hub.js
js/ui/ledger/{ledger-modals,ledger-page,squares-strip}.js
js/ui/money/{accounting-hub,finance-calendar,money-page,settlement-hub}.js
js/ui/notify/{composer-hub,notify-panel,policy-hub}.js
js/ui/ops/{ops-hub,teacher-report-hub}.js
js/ui/points/points-hub.js
js/ui/portal/{grades-page,leader-panel,learn-pages,parent-home,portal-content,portal-shell,settings-page,student-home,student-shell,teacher-home}.js
js/ui/print/print-engine.js
js/ui/schedule/{board,board-modals}.js
js/ui/store/store-hub.js
js/ui/users/{enroll-fix,requests-hub,student-detail,student-profile-hub,students-hub,users-hub}.js
js/boot/{admin,assistant,checkin,common-page,door-poster,exam-taker,health-check,login,parent,portal-hub,print-qr,public-pages,register,report,sso-receiver,student-profile,student,teacher,ticket}.js
pages/{about,admin,assistant,checkin,door-poster,exam-taker,go,login,parent,print-qr,register,report,sso,student-profile,student,teacher,teachers,ticket}.html
```
**اتحذف نهائياً (13):** migrate-legacy · centers-compat · diagnose(html+js) · integrity(html+js) · export-legacy(html+js) · import(html+js) · legacy-import · setup(html+js)

## و — كل صفحة ووظيفتها
| الصفحة | الوظيفة | Boot |
|---|---|---|
| `index.html` | موجّه حسب الدور | inline |
| `student-qr.html` | **الباركود المطبوع بيفتحها** — أول مرة ترحيب كامل (كود+باسورد+تغييره+مجموعات) · بعدها حضور تلقائي + كارت المنصات · تستقبل `?h=` | inline |
| `pages/go.html` | البوابة بدون باركود + كارت المنصات + استقبال SSO | portal-hub |
| `pages/sso.html` | استقبال الدخول الموحّد `?h=&next=` | sso-receiver |
| `pages/login.html` | دخول (موظف بالكود/موبايل · طالب بالكود · ولي أمر بموبايل+parentAccess) | login |
| `pages/student.html` | داشبورد الطالب (12 قسم + الليدر للمعيّن فقط) | student → student-shell |
| `pages/parent.html` | متابعة ولي الأمر (6 أقسام · كل حاجة باسم الابن · مفيش معاينة) | parent |
| `pages/teacher.html` | لوحة الأستاذ (أكاديمي) | teacher |
| `pages/assistant.html` | لوحة الأسست (25 قسم) | assistant |
| `pages/admin.html` | لوحة الأدمن (اطلاع + إعدادات + جاهزية + منظومة + تنظيف) | admin |
| `pages/door-poster.html` | غرفة المتابعة المركزية (شاشة حيط) | door-poster |
| `pages/checkin.html` | موجّه قديم للباركود | checkin |
| `pages/exam-taker.html` | شاشة الامتحان (ملء شاشة · مؤقت · 5 أنواع · مخالفات) | exam-taker |
| `pages/student-profile.html` | الملف المفصّل (7 تبويبات) | student-profile |
| `pages/print-qr.html` | طباعة كارنيهات QR | print-qr |
| `pages/report.html` | تقرير ولي أمر مطبوع | report |
| `pages/ticket.html` | إيصال دفع مطبوع | ticket |
| `pages/register.html` | طلب تسجيل طالب | register |
| `pages/about.html` / `teachers.html` | عام | public-pages |

## ز — السيناريوهات المحفوظة
### 1) الباركود
`باركود مطبوع → student-qr.html?code=EDU-8532 → أول مرة: ترحيب + باسورد + تغييره → «ادخل داشبوردي» → welcomeAckAt على المستند → مش هتظهر تاني على أي جهاز → بعدها: حضور تلقائي + كارت المنصات`

### 2) الدخول الموحّد (بدون سيرفر)
`EduFlow تكتب ssoHandoffs/{48hex} صلاحية 90 ثانية → تفتح books.app/sso?h=… → كتابي تقرا وتعلّم used وتعمل الحساب → checkout متملي → زر رجوع يكتب handoff عكسي → eduflow/sso.html?h=…&next=…`

### 3) الإلغاء والتأجيل
`حصص اليوم → إلغاء/تأجيل → ov.cancelSessions (async) → cycles.stampDate → مربع أحمر + required+1 → الحدث بيظهر «اتلغت/اتأجلت لـ…» في الرئيسية والغرفة → زر «رجوع» يشيل المربع ويرجّع النصاب`

### 4) الاعتراضات
`الطالب: «أنا دفعت» (لما المطالبة تبدأ) / «حضرت فعلياً» (آخر حصة بس) / «غلطة؟ بلّغ» → disputes pending + إشعار للتيم → الأسست من صفحة الاعتراضات: قبول = يعدّل الحضور ويعتمد ويخضّر المربع / يسجّل الدفعة / يفتح تعديل المجموعة · رفض = بسبب → إشعار للطالب`

### 5) التسوية
`التقويم المالي (يوم 15) → تسوية: اختار سنتر + نافذة → جرد (مسجلين بالأسماء · غير مسجلين بالعدد) → حق السنتر من المحصّل → المطلوب = حق الأستاذ + دين مرحّل → سجّل المستلم → الباقي دين يترحّل`

## ح — أسماء التصديرات الحرجة (ممنوع كسرها)
```
cycles-cards: groupCardHTML(g,sid,{mode,ym}) · mountGroupCards(el,sid,opts) · bindGroupCards(el,sid,{onChanged,ym})
             squaresHTML(g,sid) · monthMapHTML(g,sid,ym) · warnInfo(g) · reportGroupModal(gid,sid,onDone)
             paidDisputeModal(gid,sid,onDone) · attendanceDisputeModal(gid,sid,date,onDone) · teamName(g)
student-home: mountStudentHome(el,{user,studentId,sid,onChanged})
student-shell: mountStudentShell(el,{user}) · leaderGroupsOf(sid)
parent-home: mountParentHome(el,{user})
portal-content: mountAttendanceView · mountGradesView · mountPaymentsView · mountPostsView · mountAccountSettings
settings-page: mountSettingsPage(el,{user})
common-page: bootPage({roles}) · safeMount(name,fn,el,...args) · bindRefresh(events,fn,ms) · makeRefresh · openSearch · initBell · applyReadOnly
cycles: stampDate(gid,date,state,reason,note) · unstampDate(gid,date) · markSessionByDate · openRangeOf(g)
        groupSessions(gid,k) · squaresView(gid,k) · pendingSessionDates(g) · sessionEnded(g,date)
        setSquareState(gid,k,index,{state,date,reason,note}) · removeSquareAt(gid,k,i) · addUndatedSquare
        carryDec(gid,fromKey) · setCycleSettings(gid,k,{warnAt}) · getMeta/setMeta · approveSessionNoAtt · logAct
schedule-overrides: cancelSessions(date,gids,reason,details) [async] · uncancelSessions [async] · dayStatus(date,gid)
        dayRoster(groups,date) · plannedTime(g,date) · timeFor(g,date) · addExtraSession · weekdayOf
payments: dueMonths(sid,g) · recordPayment · recordUnregistered · registeredCollectedIn(gid,from,to)
        unregisteredCollectedIn · feeOf(g) · effFee(s,g) · centerShareAmt(g,amount) · lateStudents
attendance: studentAllStats(sid) · studentMonthStats(sid) · studentStreak(sid) · attendanceFor(gid,date)
        saveManualAttendance · approveAttendance · markCheckIn · sessionWindow · doorOpen · windowState · listPending
disputes: createAttendanceDispute · createPaymentDispute · createGroupDispute · acceptDispute · rejectDispute · listDisputes
sso: eco/saveEco · makeHandoff(student,target) · openHandoff · consumeHandoff(code) · acceptIncoming · status · RECEIVER_SNIPPET
platform-links: mountPlatformLinks(el,{student}) · platformsReady() · platformActionsHTML(s) · bindPlatformActions(root)
inventory: ALL · ENTRY · DELETED · isText · count
```

## ط — الأخطاء الشائعة وحلولها فوراً
| الخطأ | السبب | الحل |
|---|---|---|
| `404 /core/auth.js` | ملف في `js/boot/` بيستورد `../../core/` | صحّح لـ `../core/` |
| `does not provide an export named X` | ملفين مش متزامنين | ابعت الملفين في نفس الرد أو dynamic import + fallback |
| الطالب مش شايف مجموعاته | `mountGroupCards(el,{sid})` توقيع قديم | `bindGroupCards(el,sid,{onChanged})` + `groupCardHTML` في innerHTML |
| `undefined` في نص | رقم مش محسوب | `num(v,0)` على كل رقم |
| الصفحة فاضية + watchdog | استيراد مكسور أو استثناء في mount | `safeMount` + `window._pageReady=true` بدري |
| المربع الأحمر مش ظاهر | `cancelSessions` مش منتظرة | `await ov.cancelSessions(...)` + `cycles.stampDate` |
| الفوكس بيضيع في البحث | rerender كامل مع كل حرف | `bindFilterBar` بيفلتر DOM مباشرة |
| إنذار كاذب «ملف ميت» | dynamic import بمتغير `import(sec.mod)` | فحص أي نص مسار نسبي + شبكة أمان بالاسم |
| `js/icon.svg` 404 | `'../icon.svg'` من `js/boot/` | `'../../icon.svg'` + fallback في health-check |

## ي — حالة المشروع
**✅ مكتمل:** كل الأدوار واللوحات · الترحيل (انتهى واتحذفت أدواته) · الدفتر والمربعات والتسوية · التقويم المالي والمطالبة التلقائية · التسوية مع السناتر والديون · حساب السناتر · المركز المالي · الامتحانات كاملة · الحضور والجيوفنس والباركود · السبورات والواتساب · الأتمتة والتقارير · المزامنة والعمل بدون نت · البوابة والدخول الموحّد · اعتراضات الطالب ومعالجتها · إحصائيات الطلاب · جاهزية النشر · الأمان والنظام والنسخ · تنظيف الملفات (189 ملف صفر ميت).

**⏳ الفاضل:**
1. **ربط كتابي الفعلي** — مستني رد شات كتابي (البرومبت اتبعت).
2. **Firebase Auth + قفل Rules** — بعد النشر (القواعد حالياً عامة).
3. **`js/icon.svg` broken** — بدّل `'../icon.svg'` بـ `'../../icon.svg'` في `public-pages.js` و`report.js` و`ticket.js`.
4. **صفحة المدفوعات المطوّرة** — آخر طلب معلّق.
5. **توحيد CSS البوابات** (4 ملفات) — اختياري.

## ك — سجل القرارات
D-161 updateGroup بيدمج · D-162/163 الجدول self-contained · D-164 إعادة كتابة الفاشلة · D-165 غرفة المتابعة · D-166 diagnose مش بيستورد boot · D-167 sync + SW v7 · D-169 الترحيل + student-qr · D-170 التصدير والأرشيف · D-171 معالج الإعداد · D-172 تسوية بعد الوقت + اعتماد مزدوج + طوارئ + إلغاء مبكر + الإشعار بيتشال بعد القراءة · D-173 enroll-fix + علامات جوه الصفحة + ترحيب كامل + المتوقع=الإجمالي · D-174 حساب السناتر + التسوية للأدمن · D-176 CSS كامل + tooltip fixed + الجدول بدون تمرير + sync غير حاجب · D-177 التقويم المالي · D-178 الأمان والنظام · D-179 حالة الحصص + مربع الإلغاء + بحث لحظي · D-180 إصلاح عاصفة إعادة الرسم · D-181 ربط الإلغاء بالدفتر · D-182 فكّ ارتباط assistant · D-183 طبقة الإلغاء مضمونة + لوحة الأدمن · D-184 إحصائيات الطلاب · D-185 الأدمن اطلاع فقط · D-186 SSO + إنذار التكرار · D-187 إنشاء المجموعة الناقصة + دمج المكررين · D-188 تشغيل SSO في الواجهات · D-189 استقبال + باركود · D-190 go.html · D-191 فكّ ارتباط البوابة + برومبت كتابي · D-192 فاحص الملفات · D-193 تصحيح الفاحص · D-194 إنقاذ 40 ملف من الحذف · D-195 inventory مصدر واحد · D-196 جاهزية النشر + fallback الأصول · D-197 كارت بوضعين + اعتراضات · D-198 تصدير reportGroupModal · D-199 student-home مستقل · D-200 shell + boot/student · D-201 إعدادات 6 تبويبات + الليدر للمعيّن + parent.html · **D-202 مسارات common-page مضبوطة + inventory 189 + الخريطة الكاملة**
## ❄️ سجل التجميد (الفصل التاني)
| الداشبورد | الملفات المجمّدة | تاريخ التجميد | ملاحظة |
|---|---|---|---|
| (مثال) الطالب | student-shell · student-home · portal-content · settings | YYYY-MM-DD | اتأكدت كل الأقسام |
قاعدة: ملف مجمّد = ممنوع تعديله إلا لإصلاح باج مُبلّغ بسكرين شوت + رسالة كونسول.