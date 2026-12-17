# جولة على كل الصفحات — ١٤٧ صفحة

## الطريقة

`tools/sweep-pages.js` بيفتح كل صفحة `.html` في الواجهة زي ما الشخص بيفتحها: بيدخل بحساب الدور اللي بيوصلها (مدير، حسابات، مبيعات، شركة، عميل، أو زائر للصفحات العامة)، على قاعدة البيانات اللي فيها حياة (`server/seed-life.js`)، ويستنى ٢٫٦ ثانية، وبيسجّل لكل صفحة:

- أخطاء الجافاسكريبت (`pageerror` و`console error`).
- كل نداء `/api/` رجع ٤٠٠ أو أكتر.
- كل نداء `/api/` نجح، وكام صف كان جواه.
- نص الصفحة: طوله، عدد صفوف الجداول، هل فيه جملة حالة فاضية، وهل فيه `NaN` أو `undefined` أو `Infinity`، وعدد العلامات المالية.

الترتيب تحت حسب الأثر: صفحات العميل والموظف الأول، بعدها الفلوس، بعدها بقية الإدارة.

## الخلاصة

| الحاجة | العدد |
| --- | --- |
| صفحات اتفحصت | ١٤٧ |
| صفحات فيها نداء فاشل (٤٠٠+) | ٧ |
| صفحات بتطبع `undefined` على الشاشة | ٥ |
| صفحات نصها أقل من ٣٢٠ حرف | ٦ |
| صفحات من غير أي نداء API | ٦ |
| صفحات مرشحة إنها بتعرض حالة فاضية على بيانات موجودة | ٢٨ |

## ١. نداءات فاشلة — روابط ثابتة لسجلات مش موجودة

أربع صفحات تفاصيل بتفتح على معرّف مكتوب في الكود لما اللينك ييجي من غير `?id=`، والمعرّف ده مش موجود في القاعدة، فالصفحة بتعمل نداء بيرجع ٤٠٤ وبتعرض سجل مش حقيقي. نفس عيب صفحة التسوية اللي اتصلح قبل كده.

| الصفحة | النداء الفاشل | اللي محتاجه |
| --- | --- | --- |
| `accounts-cancellation-details.html` | ``/api/accounts/portal/cancellations/CAN-2026-001 404`` | شيل المعرّف الثابت، واعرض «مفيش سجل محدد» زي صفحة التسوية. الصفحة محتاجة `?id=` من صف في السجل. |
| `accounts-collection-details.html` | ``/api/accounts/portal/collections/COL-2026-0501 404`` | شيل المعرّف الثابت، واعرض «مفيش سجل محدد» زي صفحة التسوية. الصفحة محتاجة `?id=` من صف في السجل. |
| `accounts-trip-change-details.html` | ``/api/accounts/portal/change-requests/MOD-2026-101 404`` | شيل المعرّف الثابت، واعرض «مفيش سجل محدد» زي صفحة التسوية. الصفحة محتاجة `?id=` من صف في السجل. |
| `company-booking-details.html` | ``/api/company/bookings/bkg_1000 404`` | شيل المعرّف الثابت، واعرض «مفيش سجل محدد» زي صفحة التسوية. الصفحة محتاجة `?id=` من صف في السجل. |

وثلاث صفحات عامة كانت بتسأل `/api/ui/visibility` من غير توكن، والمسار بيرد ٤٠١ على أي حد من غير توكن:

| الصفحة | النداء | اللي اتعمل |
| --- | --- | --- |
| `index.html` · `programs.html` · `new-company-overview.html` | `GET /api/ui/visibility 401` | **اتصلح في نفس الجولة**: `ui-visibility.js` بقى مبيبعش النداء لو مفيش توكن، فالصفحة العامة بترسم زي ما هي مكتوبة من غير نداء فاشل في الكونسول. |

## ٢. `undefined` مطبوع على الشاشة

خمس صفحات بتقرا حقول مش موجودة في الرد اللي واصلها، فبتطبع `undefined` في نص عربي:

| الصفحة | اللي ظاهر على الشاشة | اللي محتاجه |
| --- | --- | --- |
| `accounts-dashboard.html` | «أولوية معيارية undefined» و«الطرف المعني: undefined» و«القيمة: ج.م» | الصفحة بتقرا `source_name_ar` و`amount` من عنصر مش بيجيبهم. لازم يتقرا الحقل الصح من `/api/accounts/overview`، ولو مش موجود يتكتب «غير مسجّل» بدل ما يتطبع `undefined`. |
| `company-financial-overview.html` | «معتمد من ميقات undefined» بعد كل صف | الحقل اللي بعد الحالة مش موجود في صف الحركة (`company-portal.js` سطر ٣٨٣٧). يتشال أو يتقرا من الرد. |
| `admin-profits-commissions.html` | «أحمد صبري undefined • undefined» | حقلين في صف العمولة مش موجودين (`miqat_commission_received_at` و`company_transfer_completed_at` مش راجعين للصفحة). |
| `admin-profits-record.html` | «شركة الدرة للسياحة • undefined» | `offer_ar` مش في رد عقد الحجز. |
| `admin-system-health.html` | «صحة النظام والتشخيصundefined» و«مرتبة حسب الخطورةundefined» | متغير نصي بيتجمع وهو `undefined`؛ يتشال أو يتكتب بنص ثابت. |

## ٣. صفحات قصيرة (أقل من ٣٢٠ حرف)

| الصفحة | عدد الحروف | ملاحظة |
| --- | --- | --- |
| `company-booking-details.html` | 287 | تحتاج نظرة بالعين: الصفحة بتفتح على سجل مش موجود أو على نص ثابت قصير. |
| `payment-result.html` | 214 | تحتاج نظرة بالعين: الصفحة بتفتح على سجل مش موجود أو على نص ثابت قصير. |
| `sales-complaints.html` | 267 | تحتاج نظرة بالعين: الصفحة بتفتح على سجل مش موجود أو على نص ثابت قصير. |
| `sales-customer-cancel.html` | 221 | تحتاج نظرة بالعين: الصفحة بتفتح على سجل مش موجود أو على نص ثابت قصير. |
| `sales-customer-edit.html` | 242 | تحتاج نظرة بالعين: الصفحة بتفتح على سجل مش موجود أو على نص ثابت قصير. |
| `sales-request.html` | 223 | تحتاج نظرة بالعين: الصفحة بتفتح على سجل مش موجود أو على نص ثابت قصير. |

`sales-complaints.html` و`sales-request.html` و`sales-customer-edit.html` و`sales-customer-cancel.html` الأربعة فيهم نداء واحد بس (`/api/auth/me`)، فالنص القصير غالباً هيكل صفحة بيتملى بالجافاسكريبت بعد وقت أطول من اللي الجولة استنته، أو صفحة مالهاش بيانات. محتاجة ضغطة بالعين.

## ٤. صفحات من غير أي نداء API

| الصفحة | الحالة |
| --- | --- |
| `forgot-password.html` | صفحة عامة أو نموذج تسجيل. مفيش نداء API لأنها بتستخدم فورم عادي. مقبولة زي ما هي. |
| `index.html` | صفحة عامة أو نموذج تسجيل. مفيش نداء API لأنها بتستخدم فورم عادي. مقبولة زي ما هي. |
| `login.html` | صفحة عامة أو نموذج تسجيل. مفيش نداء API لأنها بتستخدم فورم عادي. مقبولة زي ما هي. |
| `register-choice.html` | صفحة عامة أو نموذج تسجيل. مفيش نداء API لأنها بتستخدم فورم عادي. مقبولة زي ما هي. |
| `register-company.html` | صفحة عامة أو نموذج تسجيل. مفيش نداء API لأنها بتستخدم فورم عادي. مقبولة زي ما هي. |
| `register.html` | صفحة عامة أو نموذج تسجيل. مفيش نداء API لأنها بتستخدم فورم عادي. مقبولة زي ما هي. |

## ٥. مرشحة: حالة فاضية على بيانات موجودة

الصفحات دي نداء بياناتها رجع صفوف، وفي نفس الوقت مفيش صفوف جداول على الشاشة وفيها جملة حالة فاضية. مش كلها عيب: كتير منها بيرسم كروت مش جداول. دي قايمة للمراجعة بالعين، مش حكم:

- `accounts-notification-preferences.html` — الرد فيه 2 صف (`/api/accounts/notifications`)، والصفحة مفيهاش صفوف جداول.
- `accounts-profile.html` — الرد فيه 5 صف (`/api/accounts/profile`, `/api/accounts/portal/permissions`)، والصفحة مفيهاش صفوف جداول.
- `accounts-trip-changes-company.html` — الرد فيه 1 صف (`/api/accounts/portal/trip-changes`)، والصفحة مفيهاش صفوف جداول.
- `accounts-trip-changes.html` — الرد فيه 1 صف (`/api/accounts/portal/trip-changes`)، والصفحة مفيهاش صفوف جداول.
- `my-account.html` — الرد فيه 5 صف (`/api/account`)، والصفحة مفيهاش صفوف جداول.
- `sales-call-log.html` — الرد فيه 18 صف (`/api/sales/dashboard`)، والصفحة مفيهاش صفوف جداول.
- `sales-company-sync.html` — الرد فيه 6 صف (`/api/sales/companies`, `/api/sales/companies/sync-history`)، والصفحة مفيهاش صفوف جداول.
- `admin-payments-backup.html` — الرد فيه 11 صف (`/api/admin/payments/overview`)، والصفحة مفيهاش صفوف جداول.
- `admin-payments-employee-profile.html` — الرد فيه 11 صف (`/api/admin/payments/overview`)، والصفحة مفيهاش صفوف جداول.
- `admin-payments-reconciliation.html` — الرد فيه 11 صف (`/api/admin/payments/overview`, `/api/admin/reconciliation/cases`)، والصفحة مفيهاش صفوف جداول.
- `admin-profits-compensation.html` — الرد فيه 11 صف (`/api/admin/profits/overview`)، والصفحة مفيهاش صفوف جداول.
- `admin-profits-dashboard.html` — الرد فيه 11 صف (`/api/admin/profits/overview`)، والصفحة مفيهاش صفوف جداول.
- `admin-profits-governance.html` — الرد فيه 11 صف (`/api/admin/profits/audit`, `/api/admin/profits/approvals`)، والصفحة مفيهاش صفوف جداول.
- `admin-accounts-dashboard.html` — الرد فيه 7 صف (`/api/accounts/overview`, `/api/admin/audit-logs`)، والصفحة مفيهاش صفوف جداول.
- `admin-accounts-details.html` — الرد فيه 7 صف (`/api/accounts/team`, `/api/accounts/overview`)، والصفحة مفيهاش صفوف جداول.
- `admin-companies-dashboard.html` — الرد فيه 7 صف (`/api/admin/companies/overview`, `/api/admin/companies/dashboard`)، والصفحة مفيهاش صفوف جداول.
- `admin-employee-panel.html` — الرد فيه 1 صف (`/api/admin/sales/employees`)، والصفحة مفيهاش صفوف جداول.
- `admin-requests-ai.html` — الرد فيه 18 صف (`/api/admin/sales/overview`, `/api/admin/requests/overview`)، والصفحة مفيهاش صفوف جداول.
- `admin-sales-command.html` — الرد فيه 18 صف (`/api/admin/sales/overview`, `/api/admin/sales-command/cases`)، والصفحة مفيهاش صفوف جداول.
- `admin-sales-governance.html` — الرد فيه 18 صف (`/api/admin/sales/overview`, `/api/admin/companies/documents`)، والصفحة مفيهاش صفوف جداول.
- `admin-system-health.html` — الرد فيه 18 صف (`/api/admin/control-center`)، والصفحة مفيهاش صفوف جداول.
- `admin-user-profile.html` — الرد فيه 9 صف (`/api/admin/users`)، والصفحة مفيهاش صفوف جداول.
- `admin-users-companies-reps.html` — الرد فيه 9 صف (`/api/admin/users`)، والصفحة مفيهاش صفوف جداول.
- `admin-users-employees.html` — الرد فيه 9 صف (`/api/admin/users`)، والصفحة مفيهاش صفوف جداول.
- `admin-users-identity.html` — الرد فيه 9 صف (`/api/admin/users`)، والصفحة مفيهاش صفوف جداول.
- `admin-users-import-tasks.html` — الرد فيه 9 صف (`/api/admin/users`, `/api/admin/admin-tasks`)، والصفحة مفيهاش صفوف جداول.
- `admin-users-requests.html` — الرد فيه 9 صف (`/api/admin/users`)، والصفحة مفيهاش صفوف جداول.
- `admin-users-roles.html` — الرد فيه 9 صف (`/api/admin/users`)، والصفحة مفيهاش صفوف جداول.

## ٥-أ. الـ٢٨ مرشحة، واحدة واحدة

`tools/press-empty-states.js` فتح الـ٢٨ (وتلاتة زيادة للتأكد) بالدور اللي بيوصل كل واحدة، على قاعدة فيها حياة، وسجّل لكل صفحة: كل نداء `/api/` وحالته وعدد الصفوف اللي رجعها، وهل جملة الحالة الفاضية **مرسومة** فعلاً على الشاشة (مش موجودة في الـHTML وبس)، وعدد صفوف الجداول والكروت، وأي خطأ. الضغط والقراءة بس: السكربت مابيكتبش حاجة في القاعدة.

النتيجة: **٢٦ حالة فاضية صادقة، ٢ عيب حقيقي، و٠ صفحة اتبنت غلط**. الصفحات التلاتة اللي اتأكدت زيادة (`accounts-manual-backup` و`accounts-report-details` و`accounts-report-export`) بقت بتقرا من الأدابتر الحقيقي ومفيهاش جملة حالة فاضية مرسومة على بيانات موجودة.

| الصفحة | اللي رجع من الخادم | الحكم |
| --- | --- | --- |
| `accounts-notification-preferences` | `/preferences` بدون صفوف | صادقة: «لا توجد تفضيلات محفوظة… ما تراه هو القيم الافتراضية» |
| `accounts-profile` | بروفايل + جلسة + صلاحيات | صادقة: سطران بيقولوا إن التحقق بخطوتين وبيانات الاتصال مش مخزّنين |
| `accounts-trip-changes-company` | `companies:1` بس | صادقة: مفيش جدول لطلبات تعديل أصلاً (مفيش `trip_change_requests`) |
| `accounts-trip-changes` | `companies:1` | صادقة: نفس السبب، والعدادات أصفار حقيقية |
| `my-account` | `bookings:4`, `complaints:1` | صادقة: ١٢ صف جدول مرسوم، وجملة «لا توجد تنبيهات» على صفر إشعارات |
| `sales-call-log` | `/requests` بدون صفوف | صادقة: «لا توجد طلبات لهذا العميل» |
| `sales-company-sync` | `companies:4`, `sync-history items:4` | صادقة في اللي بتقوله: الصفحة نفسها مكتوب عليها نموذج بلا اعتماد API؛ صفوف السجل الأربعة مش مرسومة كجدول ولسه محتاجة نظرة |
| `admin-payments-backup` | `/admin/backups` بدون صفوف | صادقة |
| `admin-payments-employee-profile` | مفيش صفوف عمولات للموظف | صادقة (الاستحقاق في الـseed على حجز، مش على الموظف ده) |
| `admin-payments-reconciliation` | `cases:1` | **صادقة، والسجل مرسوم**: الشركة والفرق `1,251` ج.م و`rc-…` والسبب وزرين. جملة «مفيش نزاع» بتاعة قسم نزاعات المرتجعات، و`refund_disputes` فعلاً صفر |
| `admin-profits-compensation` | `users` فيه موظف حسابات، `accountsEmployees:2` | **عيب**: نفس الشاشة بتقول «لا يوجد موظفو حسابات مسجلون، فلا رقم رواتب يُذكر» و«عدد موظفي الحسابات الحالي ٤» |
| `admin-profits-dashboard` | `revenues:7` | صادقة في الكروت اللي فيها أرقام؛ «لا يوجد موظفو حسابات» هو نفس العيب اللي فوق |
| `admin-profits-governance` | `/profits/audit` بيرجع أعمدة بس | صادقة وصريحة: «الصفوف تظهر أول ما يكتب حدث فعلي صفاً» |
| `admin-accounts-dashboard` | `payments:7`, `requests:5`, `team:3` | صادقة: الأرقام حقيقية والجمل الفاضية بتاعة أقسام صفرية |
| `admin-accounts-details` | `team:3` | صادقة: الصفحة اتفتحت بلا معرّف فبتقول «هذا السجل غير موجود» |
| `admin-companies-dashboard` | `applications:1` بحالة `submitted` | **عيب**: الكارت بيقول «طلبات الانضمام المعلقة ١» و«قرارات بانتظار الإدارة ٠» في نفس الشاشة، لأن الكارت التاني بيدوّر على حالة `pending` مش `submitted` |
| `admin-employee-panel` | `panel` بدون صفوف | صادقة |
| `admin-requests-ai` | `requests:5`, `customers:18` | صادقة: بتشرح إن مفيش نموذج موسمي ولا مزوّد مربوط |
| `admin-sales-command` | `company_cases` صفر | صادقة |
| `admin-sales-governance` | `documents:1` | صادقة: بتقول إن مفيش عمود تاريخ انتهاء |
| `admin-system-health` | `control-center` بأرقام | صادقة: بتقول إن مفيش جدول حظر |
| `admin-user-profile` | `users:6`, `auditLogs:2` | صادقة: «لا توجد سجلات حديثة لهذا الحساب» |
| `admin-users-companies-reps` | `delegations` بدون صفوف | صادقة |
| `admin-users-employees` | `departments` بدون صفوف | صادقة |
| `admin-users-identity` | `users:6` | صادقة: «مفيش شخصين بيتشاركوا نفس الهاتف» |
| `admin-users-import-tasks` | `admin-tasks:2` | صادقة: بتقول إن منتقي الملفات مش موجود في الإصدار ده |
| `admin-users-requests` | `permission-requests` صفر | صادقة |
| `admin-users-roles` | `sod-rules` صفر | صادقة |

العيبين مسجلين ومش متصلحين في الجولة دي (الضغط والقراءة بس). اللي بيتبني منهم في الجولة اللي بعدها: كارت «قرارات بانتظار الإدارة» يقرا الحالة اللي الطلبات بتتكتب بيها فعلاً، وكارت موظفي الحسابات يقرا من نفس المصدر اللي بيقرا منه رقم «عدد موظفي الحسابات الحالي».

## ٦. اللي اتصلح في نفس الجولة

- `ui-visibility.js`: مبقاش يبعت `/api/ui/visibility` من غير توكن، فالصفحات العامة (`index.html`، `programs.html`، `new-company-overview.html`) مبقى فيها نداء ٤٠١ في الكونسول.
- `register-company.html`: أيقونة العين كان مسار الـSVG بتاعها ناقص مقطع، والكونسول كان بيطلع خطأ `Expected number` في كل تحميل. اتصلح.
- `accounts-settlement-details.html`: في الجولة اللي قبلها (مش في الجولة دي) — الأرقام بقت من صف التسوية.
- **١٢ صفحة في بوابة الحسابات**: كل الحوارات (`.acc-modal-backdrop`) كانت بتترسم في تدفق الصفحة عند آخرها، لأن الكلاس ده مكانش له أي قاعدة CSS. يعني اللي بيدوس زر بيفتح حوار مكانش بيشوف حاجة — الحوار كان بيفتح على `1065` بكسل والصفحة واقفة عند `0`. اتضاف كلاس `fixed` ومتمركز في `accounts-pages.css`، والضغط أثبته على صفحة الاسترداد.

## ٧. تشغيل الجولة تاني

```bash
SWEEP_FROM=0 SWEEP_TO=30 node tools/sweep-pages.js     # ثلاثين صفحة كل مرة
```

بيحتاج `puppeteer-core` وChrome زي باقي الهارنيسز في `tools/`، وبيكتب سطر JSON لكل صفحة في الملف اللي في `SWEEP_OUT`.

## ٨. اللي لسه محتاج شغل، مرتب بالأثر

1. **روابط التفاصيل الثابتة** (٤ صفحات): العميل والموظف بيوصلوها من صف، ولو اللينك جاي من غير معرّف بيشوفو سجل مخترع. الإصلاح واحد ومتكرر: شيل المعرّف الثابت واعرض «مفيش سجل محدد».
2. **`undefined` على خمس صفحات**: حقلين في صفحة الحسابات، وواحد في ملف الشركة، واتنين في الأرباح، وواحد في صحة النظام. كل واحدة محتاجة قراءة الرد الفعلي وربط الحقل الصح أو كتابة «غير مسجّل».
3. **الصفحات القصيرة الأربعة في المبيعات**: محتاجة ضغطة بالعين قبل أي حكم.
4. **قايمة الحالات الفاضية (٢٨)**: كل واحدة محتاجة نظرة، واللي تطلع بتعرض حالة فاضية على بيانات موجودة تتحول لبند في `docs/open-questions.md`.
