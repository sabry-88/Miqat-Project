# مخزون العناصر القابلة للإخفاء — مساحات ميقات

هذا مستند مراجعة، مش تنفيذ. القاعدة اللي بنى عليه: كل حاجة ظاهرة للمستخدم افتراضيًا، والأدمن يقدر يخفي صفحة كاملة أو عنصر جوه صفحة، وإخفاء عنصر بيسيب باقي الصفحة ظاهر، وأي حاجة مخفية مبتظهرش خالص (لا مقفولة ولا معطّلة).

العناصر اللي تحت متجمّعة من الصفحات نفسها وهي شغالة على قاعدة بيانات حقيقية، وكل عنصر معاه المسار والـid أو الـselector اللي بيتنفذ بيه، عشان التنفيذ بعد كده ميحستش. ما فيش أي تغيير في قاعدة البيانات ولا آلية إخفاء في النسخة دي.

## الخلاصة بالأرقام

| المساحة | صفحات | عناصر تنقّل | كروت | أزرار/روابط إجراء | جداول | فلاتر | نماذج |
| --- | --- | --- | --- | --- | --- | --- | --- |
| الإدارة (`admin`) | 81 | 9 | 23 | 211 | 38 | 95 | 11 |
| الحسابات (`accounts`) | 11 | 11 | 57 | 99 | 19 | 61 | 4 |
| المبيعات (`sales`) | 5 | 5 | 26 | 77 | 2 | 59 | 2 |
| الشركات (`company`) | 6 | 7 | 40 | 120 | 4 | 25 | 4 |
| الشركات (بوابة الشركة الجديدة) (`newcompany`) | 1 | 0 | 0 | 5 | 0 | 0 | 0 |
| العملاء (`customer`) | 4 | 4 | 25 | 52 | 1 | 4 | 3 |
| **الإجمالي** | **108** | **36** | **171** | **564** | **64** | **244** | **24** |

طريقة القراءة: «كارت» = عنصر بحاوية ليه id ومحتواه قابل للإخفاء كوحدة. «زرار/رابط إجراء» = أي عنصر بيعمل فعل (زر أو رابط بشكل زر) وله id أو data-*، ومش بنحسب أزرار الهيكل المتكررة (القائمة، اللغة، الثيم، الخروج) لأنها بتتكرر في كل صفحة.

## الإدارة

عناصر التنقّل في الشريط الجانبي: مركز تحكم ميقات (`admin-control-center.html`) • لوحة الحسابات (`admin-accounts-dashboard.html`) • إدارة المبيعات (`admin-sales-dashboard.html`) • الشركات والبرامج (`admin-companies-dashboard.html`) • جميع المستخدمين (`admin-users-dashboard.html`) • أرباحي (`admin-profits-dashboard.html`) • سجلات الدفع والنسخ الاحتياطي (`admin-transactions.html`) • إنشاء حساب (`admin-create-account.html`) • الطلبات اليومية (`admin-daily-requests.html`)

### `/admin-accounts-dashboard.html` — لوحة الحسابات — قيادة العمليات والموظفين

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#sec-workforce` | مراقبة فريق الحسابات والالتزام بالورديةبيان… |
| كارت | `#sec-analytics` | استوديو التحليلات المالية والتشغيليةبيانات … |
| كارت | `#sec-queues` | مركز العمليات والموافقات والتسوياتبيانات تج… |
| كارت | `#sec-stream` | النشاط التشغيلي المباشر وسجل التدقيقبيانات … |
| زرار | `#adm-acc-mode-ops` | مراقبة تشغيلية |
| زرار | `#adm-acc-mode-exec` | ملخص تنفيذي |
| زرار | `#adm-acc-new-task-btn` | + إسناد مهمة |
| زرار | `#adm-acc-stream-toggle` | إيقاف البث |
| زرار | `#adm-acc-export-btn` | تصدير CSV |
| زرار | `#adm-acc-reset-btn` | استعادة الافتراضي |
| زرار | `#adm-acc-filters-toggle` | إخفاء الفلاتر |
| زرار | `#adm-acc-clear-filters` | مسح الفلاتر |
| زرار | `#adm-acc-search-clear` | × |
| زرار | `#adm-acc-an-compare-btn` | المقارنة الزمنية: مفعّلة |
| زرار | `#tab-approvals` | الموافقات والمراجعة |
| زرار | `#tab-all_ops` | جميع العمليات |
| زرار | `#tab-refunds` | الاستردادات والتعديلات |
| زرار | `#tab-settlements` | تسويات الشركات |
| جدول | `#adm-acc-tab-panel` | 8 صف وقت الجمع |
| فلتر | `#adm-acc-search` | adm-acc-search |
| فلتر | `#adm-acc-filter-range` | الفترة الزمنية |
| فلتر | `#adm-acc-filter-type` | نوع العملية |
| فلتر | `#adm-acc-filter-status` | الحالة المالية |
| فلتر | `#adm-acc-filter-emp` | موظف الحسابات |
| فلتر | `#adm-acc-filter-comp` | الشركة السياحية |
| فلتر | `#adm-acc-filter-priority` | الأولوية ومخاطر SLA |
| فلتر | `#adm-acc-act-type` | الإجراء المطلوب |
| نموذج | `#adm-acc-act-form` | الإجراء المطلوب اعتماد نهائي إعادة للمر… |
| نموذج | `#adm-acc-new-form` | عنوان المهمة نوع العملية حجز عقد استردا… |

### `/admin-accounts-details.html` — تأكيد سداد حجز عمرة اقتصادية (طيران)بيانات تجريبية

مفيش عناصر مستقلة مسجّلة في الصفحة دي (الصفحة عرض بس).

### `/admin-ai-assistant.html` — مساعد العمليات الذكي

| النوع | الـselector | الوصف |
| --- | --- | --- |
| نموذج | `#ai-chat-form` | اكتب سؤالك التشغيلي إرسال |

### `/admin-companies-applications.html` — طلبات الانضمام والتأهيل والمراجعة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-cmp-nav-toggle` | طي الروابط الفرعية |
| زرار | `#app-flt-reset` | إعادة تعيين |
| زرار | `#adm-cmp-drawer-close` | إغلاق |
| فلتر | `#app-search` | app-search |
| فلتر | `#app-stage-flt` | مرحلة المراجعة |
| فلتر | `#app-risk-flt` | مستوى المخاطر |
| فلتر | `#app-overdue-flt` | حالة التأخير |

### `/admin-companies-branches-docs.html` — الفروع وجهات الاتصال ومستودع المستندات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-cmp-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-doc-submit` | رفع المستند |
| زرار | `#adm-cmp-drawer-close` | إغلاق |
| جدول | `#cmp-page-root` | 3 صف وقت الجمع |
| فلتر | `#adm-doc-scope` | adm-doc-scope |
| فلتر | `#adm-doc-kind` | adm-doc-kind |
| نموذج | `#adm-doc-upload-form` | مستند مَن مستندات ميقات شركة الدرة للسي… |

### `/admin-companies-contracts.html` — سجل العقود والاتفاقيات المالية وقواعد العمولات

بيقرا/بيكتب من: `/api/admin/companies/agreement-history`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-cmp-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-cmp-drawer-close` | إغلاق |
| جدول | `#cmp-page-root` | 1 صف وقت الجمع |
| جدول | `#adm-live-feed` | 1 صف وقت الجمع |

### `/admin-companies-dashboard.html` — إدارة الشركات والبرامج — مركز القيادة التنفيذي والتشغيلي

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-cmp-nav-toggle` | طي الروابط الفرعية |
| زرار | `#cmp-builder-btn` | تخصيص اللوحة |
| زرار | `#cmp-reset-btn` | استعادة الافتراضي |
| زرار | `#adm-cmp-drawer-close` | إغلاق |
| فلتر | `#cmp-range-sel` | cmp-range-sel |
| فلتر | `#cmp-layout-sel` | cmp-layout-sel |

### `/admin-companies-governance.html` — الأداء والمخاطر والحوكمة والتقارير والبحث

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-cmp-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-cmp-drawer-close` | إغلاق |
| جدول | `#cmp-page-root` | 1 صف وقت الجمع |

### `/admin-companies-portfolio.html` — دليل الشركات والمحفظة والمقارنة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-cmp-nav-toggle` | طي الروابط الفرعية |
| زرار | `#cmp-open-add-modal` | + إضافة شركة جديدة |
| زرار | `#cmp-add-close` | إغلاق |
| زرار | `#cmp-add-cancel` | إلغاء |
| زرار | `#adm-cmp-drawer-close` | إغلاق |
| جدول | `#cmp-page-root` | 1 صف وقت الجمع |
| فلتر | `#cmp-port-search` | cmp-port-search |
| فلتر | `#cmp-port-status` | cmp-port-status |
| فلتر | `#port-cmp-a` | port-cmp-a |
| فلتر | `#port-cmp-b` | port-cmp-b |
| نموذج | `#cmp-add-form` | اسم الشركة (عربي) *اسم الشركة (إنجليزي)… |

### `/admin-companies-programs.html` — إدارة البرامج والرحلات والسعة التشغيلية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-cmp-nav-toggle` | طي الروابط الفرعية |
| زرار | `#prg-open-add` | + إنشاء برنامج جديد |
| زرار | `#prg-add-close` | إغلاق |
| زرار | `#prg-add-cancel` | إلغاء |
| زرار | `#adm-cmp-drawer-close` | إغلاق |
| جدول | `#cmp-page-root` | 7 صف وقت الجمع |
| فلتر | `#new-prg-cmp` | الشركة |
| نموذج | `#prg-add-form` | اسم البرنامج *الشركةشركة الدرة للسياحةا… |

### `/admin-company-profile.html` — الملف الشامل للشركة — شركة الدرة للسياحة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-cmp-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-cmp-drawer-close` | إغلاق |

### `/admin-control-center.html` — مركز تحكم ميقات

بيقرا/بيكتب من: `/api/admin/control-center` • `/api/admin/workforce`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#adm-notif-card` | التنبيهات من الأحداث الفعليةبيانات حقيقية |
| كارت | `#adm-notif-summary` | بلا عنوان |
| كارت | `#adm-command-header` | مركز تحكم ميقات |
| كارت | `#adm-cmd-datetime` | بلا عنوان |
| كارت | `#adm-customize-bar` | بلا عنوان |
| كارت | `#adm-data-footer` | بلا عنوان |
| كارت | `#adm-live-companies-card` | الشركات المسجلة وعمولة ميقاتبيانات حقيقية |
| زرار | `#adm-notif-toggle` | إظهار / إخفاء |
| زرار | `#adm-notif-readall` | تعليم الكل كمقروء |
| زرار | `#adm-mode-advanced` | المراقبة المتقدمة |
| زرار | `#adm-mode-executive` | العرض التنفيذي |
| زرار | `#adm-open-filters-btn` | الفلاتر المتقدمة |
| زرار | `#adm-customize-btn` | تخصيص اللوحة |
| زرار | `#adm-compare-open-btn` | مقارنة جانبية |
| زرار | `#adm-refresh-all-btn` | تحديث الكل |
| زرار | `#adm-cust-save-btn` | حفظ التعديلات |
| زرار | `#adm-cust-reset-btn` | استعادة الافتراضي |
| زرار | `#adm-cust-cancel-btn` | إلغاء |
| زرار | `#adm-open-kpilib-btn` | مكتبة المؤشرات |
| زرار | `#adm-sim-event-btn` | + محاكاة حدث |
| زرار | `#adm-load-more-act` | عرض المزيد من الأحداث |
| جدول | `#adm-sla-wrap` | 7 صف وقت الجمع |
| فلتر | `#adm-global-search` | بحث شامل في المنظومة |
| فلتر | `#adm-data-mode` | adm-data-mode |
| فلتر | `#adm-saved-views-select` | adm-saved-views-select |
| فلتر | `#adm-focus-select` | adm-focus-select |
| فلتر | `#adm-ev-dept-sel` | adm-ev-dept-sel |
| فلتر | `#adm-ev-actor-sel` | adm-ev-actor-sel |
| نموذج | `#adm-sla-form` | الرد الأول (دقائق عمل) إعادة التوزيع (د… |
| نموذج | `#adm-ai-quick-form` | اسأل مساعد العمليات الذكي اسأل |

### `/admin-create-account.html` — إنشاء حساب — مساحة عمل التأسيس والحوكمة

بيقرا/بيكتب من: `/api/admin/users`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#crt-go-perm` | منشئ الصلاحيات |
| زرار | `#crt-go-ops` | الاعتمادات والدعوات (٢) |
| زرار | `#crt-flt-reset` | مسح جميع الفلاتر |
| زرار | `#crt-view-all-ops` | إدارة الكل |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#crt-page-root` | 8 صف وقت الجمع |
| فلتر | `#crt-f-q` | بحث نصي |
| فلتر | `#crt-f-type` | نوع الحساب |
| فلتر | `#crt-f-status` | الحالة |
| فلتر | `#crt-f-dept` | القسم |
| فلتر | `#crt-f-comp` | الشركة |
| فلتر | `#crt-f-act` | حالة التفعيل |
| فلتر | `#crt-f-sens` | حساسية الصلاحيات |

### `/admin-daily-requests.html` — الطلبات اليومية — مركز الاستحواذ والتوزيع والذكاء التسويقي

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#adm-notif-card` | التنبيهات من الأحداث الفعليةبيانات حقيقية |
| كارت | `#adm-notif-summary` | بلا عنوان |
| زرار | `#adm-notif-toggle` | إظهار / إخفاء |
| زرار | `#adm-notif-readall` | تعليم الكل كمقروء |
| زرار | `#req-flt-rst` | إعادة ضبط |
| جدول | `#adm-dash-wf-live` | 1 صف وقت الجمع |
| فلتر | `#rf-source` | المنصة / المصدر |
| فلتر | `#rf-camp` | الحملة |
| فلتر | `#rf-owner` | موظف المبيعات |

### `/admin-daily-requests.html?view=automation` — مركز الإشعارات والمهام والأتمتة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#adm-notif-card` | التنبيهات من الأحداث الفعليةبيانات حقيقية |
| كارت | `#adm-notif-summary` | بلا عنوان |
| زرار | `#adm-notif-toggle` | إظهار / إخفاء |
| زرار | `#adm-notif-readall` | تعليم الكل كمقروء |

### `/admin-daily-requests.html?view=crm` — لوحة إدارة رحلة العميل CRM (متكامل مع إدارة المبيعات)

| النوع | الـselector | الوصف |
| --- | --- | --- |
| جدول | `#req-page-root` | 5 صف وقت الجمع |

### `/admin-daily-requests.html?view=integrations` — التكاملات والاستيراد التاريخي وسجل التدقيق

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#int-sim-imp` | محاكاة مطابقة ملف تاريخي |
| جدول | `#req-page-root` | 1 صف وقت الجمع |

### `/admin-daily-requests.html?view=leads` — مساحة العملاء المحتملين (٠) بيانات حقيقية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| جدول | `#req-page-root` | 1 صف وقت الجمع |
| فلتر | `#lf-q` | بحث |
| فلتر | `#lf-src` | المصدر |
| فلتر | `#lf-st` | المرحلة |
| فلتر | `#lf-sla` | lf-sla |

### `/admin-daily-requests.html?view=marketing` — التسويق وإدارة الحملات والميزانيات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| جدول | `#adm-mkt-live` | 8 صف وقت الجمع |
| جدول | `#req-page-root` | 3 صف وقت الجمع |

### `/admin-daily-requests.html?view=permissions` — طلبات الصلاحيات بيانات حقيقية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#perm-prev` | السابق (معطّل) |
| زرار | `#perm-next` | التالي (معطّل) |
| جدول | `#req-page-root` | 1 صف وقت الجمع |
| فلتر | `#perm-q` | بحث |
| فلتر | `#perm-source` | المصدر |
| فلتر | `#perm-status` | الحالة |

### `/admin-payments-alerts.html` — مركز التنبيهات والإشعارات المالية

بيقرا/بيكتب من: `/api/admin/payments/notices`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-payments-backup.html` — مركز النسخ الاحتياطي والأرشفة والاستعادة (محاكاة)

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#bkp-run-man` | تنفيذ نسخة يدوية (محاكاة) |
| زرار | `#bkp-run-pre` | نسخة ما قبل التحديث |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| فلتر | `#bkp-scope` | bkp-scope |

### `/admin-payments-bonuses.html` — مكافآت الموظفين (المبيعات والحسابات)

بيقرا/بيكتب من: `/api/admin/payments/bonuses`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-payments-commissions.html` — عمولات المبيعات — قاعدة الشروط الثلاثة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#pay-page-root` | 0 صف وقت الجمع |

### `/admin-payments-companies.html` — السجلات المالية للشركات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| فلتر | `#cmp7-q` | cmp7-q |

### `/admin-payments-company-profile.html` — شركة الدرة للسياحة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-payments-compare.html` — مقارنة الفترات المالية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#p7-cmp-add` | + إضافة فترة |
| زرار | `#p7-cmp-reset` | إعادة تعيين |
| زرار | `#p7-cmp-apply` | تطبيق المقارنة |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#pay-page-root` | 6 صف وقت الجمع |

### `/admin-payments-employee-profile.html` — سارة منصور

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-payments-ledger.html` — الدفتر المالي المركزي وحسابات الخزينة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#pay-page-root` | 0 صف وقت الجمع |
| فلتر | `#led-q` | led-q |
| فلتر | `#led-dir` | led-dir |

### `/admin-payments-reconciliation.html` — المطابقة المالية ومركز النزاعات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-payments-reports.html` — مركز ومنشئ التقارير المالية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#p7-rep-csv` | تصدير CSV (محاكاة) |
| زرار | `#p7-rep-pdf` | طباعة PDF (محاكاة) |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| فلتر | `#p7-rep-type` | p7-rep-type |
| فلتر | `#p7-rep-range` | p7-rep-range |

### `/admin-payments-transaction.html` — بلا عنوان

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-profits-approval.html` — مركز المراجعة والاعتماد المالي (المشرف العام)

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-profits-commissions.html` — إدارة العمولات وأهلية الصرف

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#com-new-rule` | + إصدار قاعدة عمولة جديدة |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#prf-page-root` | 0 صف وقت الجمع |

### `/admin-profits-compare.html` — مقارنة الفترات المالية (باختيار المستخدم)

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| فلتر | `#cmp-slot-0` | الفترة ١ |
| فلتر | `#cmp-slot-1` | الفترة ٢ |
| فلتر | `#cmp-slot-2` | الفترة ٣ |
| فلتر | `#cmp-slot-3` | الفترة ٤ |

### `/admin-profits-compensation.html` — تعويضات ورواتب موظفي الحسابات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#prf-page-root` | 0 صف وقت الجمع |

### `/admin-profits-contracts.html` — العقود والالتزامات المالية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#prf-page-root` | 1 صف وقت الجمع |

### `/admin-profits-dashboard.html` — أرباحي — لوحة القيادة المالية والربحية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#prf-global-filters` | محرك التصفية والتحليل المالي الشاملبيانات ت… |
| كارت | `#prf-dual-charts-card` | اتجاه الأداء الماليبيانات تجريبية |
| كارت | `#prf-chart-area-card` | اتجاه الأداء الماليبيانات تجريبية |
| كارت | `#prf-chart-bar-card` | مقارنة الأداء الماليبيانات تجريبية |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#prf-btn-prefs` | تخصيص اللوحة |
| زرار | `#gf-reset` | إعادة ضبط |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| فلتر | `#gf-period` | gf-period |
| فلتر | `#gf-comp` | gf-comp |
| فلتر | `#gf-prog` | gf-prog |
| فلتر | `#gf-emp` | gf-emp |
| فلتر | `#gf-mth` | gf-mth |
| فلتر | `#ca-metric` | ca-metric |
| فلتر | `#cb-series-focus` | cb-series-focus |

### `/admin-profits-expenses.html` — المصروفات التشغيلية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-profits-governance.html` — الحوكمة وسجل التدقيق المالي

بيقرا/بيكتب من: `/api/admin/profits/approvals` • `/api/admin/profits/audit`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-profits-payouts.html` — صفحة صرف العمولات والمكافآت المستقلة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#prf-page-root` | 0 صف وقت الجمع |

### `/admin-profits-profitability.html` — تحليل الربحية الشامل

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-profits-reconciliation.html` — مركز المطابقة المالية وكشف الفروقات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-profits-record.html` — بلا عنوان

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-profits-refunds.html` — مركز المرتجعات والخسائر المالية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-profits-reports.html` — مركز التقارير والتحليلات المالية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#prf-rep-csv` | تصدير ملف بيانات |
| زرار | `#prf-rep-pdf` | نسخة الطباعة |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| فلتر | `#prf-rep-range` | prf-rep-range |
| فلتر | `#prf-rep-type` | prf-rep-type |

### `/admin-profits-revenue.html` — مركز الإيرادات والتحصيل

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#prf-page-root` | 0 صف وقت الجمع |
| فلتر | `#rev-q` | rev-q |
| فلتر | `#rev-mth` | rev-mth |

### `/admin-profits-settings.html` — الإعدادات المالية وسلامة البيانات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-profits-settlements.html` — تسويات وتحويلات الشركات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-prf-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#prf-page-root` | 0 صف وقت الجمع |

### `/admin-record-details.html` — شركة النور للسياحة الدينية

مفيش عناصر مستقلة مسجّلة في الصفحة دي (الصفحة عرض بس).

### `/admin-requests-ai.html` — مركز ذكاء التسويق الموحد AI (مدير التسويق + مشتري الإعلانات)

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#ai-ans-box` | بلا عنوان |
| زرار | `#ai-ask-btn` | توليد خطة وتوصية مهيكلة |

### `/admin-requests-compare.html` — مقارنة الفترات

مفيش عناصر مستقلة مسجّلة في الصفحة دي (الصفحة عرض بس).

### `/admin-requests-distribution.html` — مركز توزيع العملاء ومراقبة مهلة ساعتين عمل SLA

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-assign-save` | حفظ القاعدة |
| زرار | `#adm-shift-window-save` | حفظ |
| زرار | `#adm-shift-exc-grant` | اعتماد |
| جدول | `#adm-sla-wrap` | 7 صف وقت الجمع |
| جدول | `#adm-assign-wrap` | 1 صف وقت الجمع |
| جدول | `#req-page-root` | 5 صف وقت الجمع |
| جدول | `#adm-workforce-live-req` | 1 صف وقت الجمع |
| فلتر | `#adm-shift-exc-emp` | adm-shift-exc-emp |
| نموذج | `#adm-sla-form` | الرد الأول (دقائق عمل) إعادة التوزيع (د… |
| نموذج | `#adm-assign-form` | توزيع الطلب الجديد بالقاعدة السعة اليوم… |

### `/admin-requests-profile.html` — بلا عنوان

مفيش عناصر مستقلة مسجّلة في الصفحة دي (الصفحة عرض بس).

### `/admin-requests-reports.html` — تقارير الاستحواذ وSLA والأداء التسويقي

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#rep-csv` | تصدير CSV |
| زرار | `#rep-print` | طباعة / PDF |
| جدول | `#req-page-root` | 0 صف وقت الجمع |
| فلتر | `#rep-kind` | نوع التقرير: |

### `/admin-sales-analytics.html` — تحليلات أداء المبيعات والمقارنات والتصنيفات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| جدول | `#sls-page-root` | 3 صف وقت الجمع |
| فلتر | `#cmp-emp-a` | cmp-emp-a |
| فلتر | `#cmp-emp-b` | cmp-emp-b |
| فلتر | `#rank-metric-sel` | rank-metric-sel |

### `/admin-sales-command.html` — مركز قيادة المبيعات والتدخلات الإدارية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| فلتر | `#cmd-sev-filter` | cmd-sev-filter |

### `/admin-sales-compensation.html` — الأهداف والعمولات والتقييمات والحوافز

| النوع | الـselector | الوصف |
| --- | --- | --- |
| جدول | `#sls-page-root` | 1 صف وقت الجمع |

### `/admin-sales-customers.html` — العملاء المسندون والمتابعات والمكالمات وتنبيهات ١٢ ساعة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| جدول | `#cust-tab-body` | 18 صف وقت الجمع |
| فلتر | `#cust-emp-filter` | cust-emp-filter |
| فلتر | `#cust-reassign-sel` | cust-reassign-sel |

### `/admin-sales-dashboard.html` — لوحة إدارة المبيعات — القيادة التنفيذية والتشغيلية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#sls-toggle-cust` | تخصيص اللوحة |
| زرار | `#sls-reset-demo` | استعادة الافتراضي |
| زرار | `#sls-dash-clear` | إعادة تعيين الفلاتر |
| جدول | `#sls-page-root` | 1 صف وقت الجمع |
| فلتر | `#sls-layout-sel` | العرض المحفوظ: |
| فلتر | `#sls-dash-search` | sls-dash-search |
| فلتر | `#sls-dash-team` | الفريق |
| فلتر | `#sls-dash-sort` | الترتيب حسب |

### `/admin-sales-employee-360.html` — ملف الموظف ٣٦٠ — أحمد صبري

مفيش عناصر مستقلة مسجّلة في الصفحة دي (الصفحة عرض بس).

### `/admin-sales-employees.html` — إدارة موظفي المبيعات والفرق والصلاحيات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#emp-toggle-view` | عرض البطاقات |
| جدول | `#emp-mgmt-body` | 1 صف وقت الجمع |
| فلتر | `#emp-dir-search` | emp-dir-search |
| فلتر | `#new-emp-team` | new-emp-team |
| نموذج | `#emp-create-form` | إنشاء حساب موظف مبيعات مستقلبدون قسم مس… |

### `/admin-sales-governance.html` — الحوكمة وسجل التدقيق وجودة البيانات والإعدادات

مفيش عناصر مستقلة مسجّلة في الصفحة دي (الصفحة عرض بس).

### `/admin-sales-onboarding.html` — إضافة موظف مبيعات — معالج التأهيل والتفعيل

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#wiz-prev` | السابق (معطّل) |
| زرار | `#wiz-next` | الخطوة التالية |

### `/admin-sales-workflows.html` — دورة حياة الموظف والعمليات الجماعية والطلبات

بيقرا/بيكتب من: `/api/admin/sales/working-hours`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| جدول | `#adm-live-feed` | 7 صف وقت الجمع |

### `/admin-system-health.html` — تشخيص صحة النظام والأمان (محاكاة)

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#sh-overview-card` | تشخيص صحة النظام والأمان (محاكاة) |
| كارت | `#sh-issues-card` | المشكلات النشطة مرتبة حسب الخطورةبيانات تجر… |
| كارت | `#sh-ip-policy-card` | ضوابط حظر IP والقائمة البيضاء (واجهة محاكاة… |
| زرار | `#sh-open-ip-btn` | محاكاة حظر IP (بتأكيد) |
| فلتر | `#sh-ip-duration` | sh-ip-duration |

### `/admin-transactions.html` — سجلات الدفع والنسخ الاحتياطي — لوحة التحليلات المالية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-pay-nav-toggle` | طي الروابط الفرعية |
| زرار | `#p7-pers-btn` | تخصيص اللوحة |
| زرار | `#p7-adv-toggle` | كافة الفلاتر (١٥) |
| زرار | `#p7-save-flt` | حفظ التصفية |
| زرار | `#p7-f-rst` | إعادة ضبط |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#pay-page-root` | 0 صف وقت الجمع |
| فلتر | `#gf7-period` | gf7-period |
| فلتر | `#gf7-comp` | gf7-comp |
| فلتر | `#gf7-mth` | gf7-mth |
| فلتر | `#p7-cost-sort` | p7-cost-sort |

### `/admin-user-profile.html` — الملف الشامل: أحمد صبري

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#prf-status-btn` | تغيير حالة الحساب |
| زرار | `#prf-close-btn` | إغلاق وحفظ السجلات |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-users-admins.html` — حسابات الإدارة والحماية من تصعيد الصلاحيات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-users-audit.html` — مركز النشاط وسجلات التدقيق

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#aud-exp` | تصدير سجل التدقيق |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-users-companies-reps.html` — الشركات والممثلون والتفويضات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-users-customers.html` — مساحة العملاء وهويات الحجز

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-users-dashboard.html` — جميع المستخدمين — إدارة الهويات والحسابات والحوكمة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#usr-btn-customize` | تخصيص اللوحة |
| زرار | `#usr-btn-refresh` | تحديث |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| فلتر | `#usr-act-filter` | usr-act-filter |

### `/admin-users-directory.html` — الدليل الموحد للمستخدمين والحسابات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#dir-export` | تصدير بيانات الجدول |
| زرار | `#dir-cols-btn` | الأعمدة |
| زرار | `#dir-reset-flt` | إعادة ضبط |
| زرار | `#dir-prev` | السابق (معطّل) |
| زرار | `#dir-next` | التالي (معطّل) |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| جدول | `#usr-page-root` | 6 صف وقت الجمع |
| فلتر | `#dir-q` | dir-q |
| فلتر | `#dir-cat` | dir-cat |
| فلتر | `#dir-status` | dir-status |
| فلتر | `#dir-risk` | dir-risk |

### `/admin-users-employees.html` — مساحة الموظفين والهيكل التنظيمي

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-users-identity.html` — إدارة الهويات وكشف الازدواجية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-users-import-tasks.html` — مركز الاستيراد الجماعي ومهام الإدارة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#imp-run` | فحص وتنفيذ الاستيراد التجريبي |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-users-reports.html` — مركز التقارير والتحليلات ومنشئ التقارير

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#rep-csv` | توليد وتصدير التقرير |
| زرار | `#rep-print` | نسخة الطباعة |
| زرار | `#adm-usr-drawer-close` | إغلاق |
| فلتر | `#rep-src` | rep-src |
| فلتر | `#rep-cat` | rep-cat |

### `/admin-users-requests.html` — مركز الطلبات والاعتمادات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-users-roles.html` — مركز الأدوار والصلاحيات وفصل المهام

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#rol-change-btn` | تعديل صلاحية / معاينة الأثر |
| زرار | `#adm-usr-drawer-close` | إغلاق |

### `/admin-users-security.html` — مركز الأمن والجلسات والوصول الطارئ

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#adm-usr-nav-toggle` | طي الروابط الفرعية |
| زرار | `#sec-bg-btn` | تفعيل الوصول الطارئ |
| زرار | `#adm-usr-drawer-close` | إغلاق |

## الحسابات

عناصر التنقّل في الشريط الجانبي: لوحة التحكم المالية (`accounts-dashboard.html`) • دليل العملاء والمعتمرين (`accounts-customers.html`) • ملف العميل (`accounts-customer-details.html`) • سجل الحجوزات الموحد (`accounts-bookings.html`) • تعديلات البرامج والرحلات (`accounts-trip-changes.html`) • سجل الإلغاءات والتسويات (`accounts-cancellations.html`) • التحصيلات وإيداعات النقدية (`accounts-collections.html`) • إدارة طلبات الاسترداد (`accounts-refunds.html`) • التقارير اليومية والنسخ الاحت… (`accounts-reports-backup.html`) • الإشعارات وقائمة المهام (`accounts-notifications.html`) • الملف الشخصي وإعدادات الحساب (`accounts-profile.html`)

### `/accounts-bookings.html` — سجل الحجوزات الموحد

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#acc-employee-card` | بلا عنوان |
| كارت | `#card-total-bookings` | بلا عنوان |
| كارت | `#card-approved-collected` | بلا عنوان |
| كارت | `#card-remaining-balances` | بلا عنوان |
| زرار | `#btn-review-collections` | مراجعة الآن |
| زرار | `#btn-review-refunds` | معاينة الطلبات |
| زرار | `#acc-btn-advanced-toggle` | تصفية متقدمة |
| زرار | `#adv-btn-apply` | تطبيق التصفية |
| زرار | `#adv-btn-clear` | إعادة ضبط التصفية |
| زرار | `#acc-btn-clear-chips` | إعادة ضبط التصفية |
| زرار | `#modal-btn-stay` | البقاء في مساحة الحسابات |
| زرار | `#modal-btn-save` | حفظ وتأكيد تسجيل الخروج |
| جدول | `#acc-bookings-table` | 0 صف وقت الجمع |
| فلتر | `#acc-bookings-search` | acc-bookings-search |
| فلتر | `#adv-filter-company` | شركة السياحة الشريكة |
| فلتر | `#adv-filter-program-type` | نوع البرنامج |
| فلتر | `#adv-filter-booking-status` | حالة الحجز |
| فلتر | `#adv-filter-payment-status` | حالة السداد |
| فلتر | `#adv-filter-season` | موسم الرحلة |

### `/accounts-cancellations.html` — سجل الإلغاءات والتسوية المالية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#acc-employee-card` | بلا عنوان |
| زرار | `#can-btn-quick-export` | تصدير السجل كاملاً (Excel) |
| زرار | `#can-tab-current` | الإلغاءات الحالية ٠ |
| زرار | `#can-tab-archive` | الحجوزات الملغاة السابقة (الأرشيف) ٠ |
| زرار | `#can-tab-all` | جميع طلبات الإلغاء ٠ |
| زرار | `#can-tab-reports` | مركز التقارير والجدولة الآلية تجريبي |
| زرار | `#can-btn-advanced-toggle` | تصفية متقدمة |
| زرار | `#can-btn-clear-filters` | إعادة ضبط التصفية |
| زرار | `#can-btn-export-filtered` | تصدير النتائج الحالية (Excel) |
| زرار | `#can-btn-generate-manual-report` | إنشاء وتنزيل تقرير Excel فوري |
| زرار | `#can-email-modal-close` | إغلاق |
| زرار | `#can-email-modal-dismiss` | إلغاء |
| زرار | `#acc-logout-cancel-btn` | إلغاء |
| زرار | `#acc-logout-confirm-btn` | تسجيل الخروج |
| جدول | `#can-table` | 0 صف وقت الجمع |
| جدول | `#can-reports-view` | 0 صف وقت الجمع |
| جدول | `#can-email-preview-modal` | 5 صف وقت الجمع |
| فلتر | `#can-filter-source` | مصدر الطلب: |
| فلتر | `#can-filter-cancellation-status` | حالة الإلغاء: |
| فلتر | `#can-filter-refund-status` | حالة الاسترداد: |
| فلتر | `#can-report-param-section` | can-report-param-section |

### `/accounts-collections.html` — التحصيلات والإيداعات النقدية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#acc-employee-card` | بلا عنوان |
| كارت | `#kpi-card-approved` | بلا عنوان |
| كارت | `#kpi-card-review` | بلا عنوان |
| كارت | `#kpi-card-company-pending` | بلا عنوان |
| كارت | `#kpi-card-admin-pending` | بلا عنوان |
| كارت | `#kpi-card-transfer-pending` | بلا عنوان |
| كارت | `#kpi-card-completed` | بلا عنوان |
| زرار | `#col-btn-quick-export` | تصدير التحصيلات (Excel) |
| زرار | `#tab-btn-collections` | سجل التحصيلات الإلكترونية ٠ |
| زرار | `#tab-btn-settlements` | تسويات شركات السياحة ٠ |
| زرار | `#tab-btn-cash-deposits` | الإيداعات النقدية (قريباً) قريباً |
| زرار | `#tab-btn-reconciliation` | مركز المطابقة والتقارير |
| زرار | `#col-btn-reset-filters` | إعادة ضبط |
| زرار | `#set-btn-export` | تصدير التسويات (Excel) |
| زرار | `#rep-btn-export` | تصدير تقرير المطابقة (Excel) |
| زرار | `#acc-logout-cancel-btn` | إلغاء |
| زرار | `#acc-logout-confirm-btn` | تسجيل الخروج |
| جدول | `#collections-table` | 1 صف وقت الجمع |
| جدول | `#settlements-table` | 1 صف وقت الجمع |
| جدول | `#reconciliation-table` | 1 صف وقت الجمع |
| فلتر | `#col-select-status` | حالة التحصيل: |
| فلتر | `#col-select-method` | طريقة الدفع: |
| فلتر | `#set-select-status` | حالة التسوية: |
| فلتر | `#set-select-conf` | تأكيد الشركة: |
| فلتر | `#rep-select-status` | حالة المطابقة |

### `/accounts-customer-details.html` — ملف العميل

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#acc-employee-card` | بلا عنوان |
| كارت | `#cust-hero-section` | أحمد محمود الشريف |
| كارت | `#sec-bookings` | سجل الحجوزات والبرامج المعتمدة |
| كارت | `#heading-sec-bookings` | بلا عنوان |
| كارت | `#sec-payments` | المدفوعات والحركات المالية المسجلة |
| كارت | `#heading-sec-payments` | بلا عنوان |
| كارت | `#sec-receipts` | إيصالات السداد وحالة التدقيق المالي |
| كارت | `#heading-sec-receipts` | بلا عنوان |
| كارت | `#sec-refunds` | طلبات وسجل مبالغ الاسترداد |
| كارت | `#heading-sec-refunds` | بلا عنوان |
| كارت | `#sec-changes` | طلبات تعديل البرامج والرحلات |
| كارت | `#heading-sec-changes` | بلا عنوان |
| زرار | `#btn-reset-profile-filters` | إعادة الضبط |
| زرار | `#modal-btn-stay` | البقاء في مساحة الحسابات |
| زرار | `#modal-btn-save` | حفظ وتأكيد تسجيل الخروج |
| زرار | `#modal-receipt-close` | إغلاق نافذة الإيصال |
| جدول | `#table-bookings` | 0 صف وقت الجمع |
| جدول | `#table-payments` | 0 صف وقت الجمع |
| جدول | `#table-receipts` | 0 صف وقت الجمع |
| جدول | `#table-refunds` | 0 صف وقت الجمع |
| جدول | `#table-changes` | 0 صف وقت الجمع |
| فلتر | `#filter-record-type` | نوع السجل / النشاط |
| فلتر | `#filter-status` | حالة السجل |
| فلتر | `#filter-date-range` | الفترة الزمنية |

### `/accounts-customers.html` — دليل العملاء والمعتمرين

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#acc-employee-card` | بلا عنوان |
| زرار | `#cust-search-clear` | مسح نص البحث |
| زرار | `#cust-btn-export` | تصدير السجلات المحددة |
| زرار | `#cust-btn-reset` | إعادة ضبط الفلاتر |
| زرار | `#cust-btn-empty-reset` | مسح البحث والفلاتر |
| زرار | `#cust-pg-prev` | الصفحة السابقة (معطّل) |
| زرار | `#cust-pg-next` | الصفحة التالية (معطّل) |
| زرار | `#modal-btn-stay` | البقاء في مساحة الحسابات |
| زرار | `#modal-btn-save` | حفظ وتأكيد تسجيل الخروج |
| جدول | `#acc-customers-table` | 1 صف وقت الجمع |
| فلتر | `#filter-cust-governorate` | المحافظة |
| فلتر | `#filter-cust-program` | البرنامج المختار |
| فلتر | `#filter-cust-bkg-status` | حالة الحجز |
| فلتر | `#filter-cust-contract-status` | حالة العقد |
| فلتر | `#filter-cust-payment-status` | الموقف المالي / التحصيل |
| فلتر | `#filter-cust-refund-status` | حالة الاسترداد |

### `/accounts-dashboard.html` — لوحة تحكم العمليات المالية والحسابات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#acc-employee-card` | بلا عنوان |
| كارت | `#portal-notif-card` | التنبيهات |
| كارت | `#portal-notif-summary` | بلا عنوان |
| كارت | `#card-donut-chart` | توزيع قنوات وطرق التحصيل المالي |
| كارت | `#card-activity-graph` | نشاط العمليات والتحصيلات اليومية والمطابقة … |
| كارت | `#acc-verify-section` | الدفعات المبلّغ عنها بانتظار التحقق |
| زرار | `#portal-notif-readall` | تعليم الكل كمقروء |
| زرار | `#acc-datepicker-trigger` | اختر يوماً من التقويم... |
| زرار | `#acc-cal-prev` | الشهر السابق |
| زرار | `#acc-cal-next` | الشهر التالي |
| زرار | `#acc-cal-today-btn` | اليوم |
| زرار | `#acc-cal-clear-btn` | مسح التحديد |
| زرار | `#btn-apply-filters` | تطبيق التصفية |
| زرار | `#btn-clear-filters` | إعادة الضبط |
| زرار | `#modal-btn-stay` | البقاء في مساحة الحسابات |
| زرار | `#modal-btn-save` | حفظ وتأكيد تسجيل الخروج |
| زرار | `#rcpt-modal-close-icon` | إغلاق نافذة الإيصال |
| زرار | `#rcpt-modal-close-btn` | إغلاق المعاينة |
| جدول | `#acc-verify-section` | 1 صف وقت الجمع |
| جدول | `#main-content` | 1 صف وقت الجمع |
| فلتر | `#filter-payment-method` | طريقة الدفع والتحصيل |
| فلتر | `#filter-verification-status` | حالة التدقيق المالي |
| فلتر | `#filter-booking-status` | حالة الحجز |
| فلتر | `#filter-refund-status` | حالة الاسترداد |
| فلتر | `#filter-employee` | الموظف المسؤول |
| نموذج | `#acc-filter-form` | تحديد تاريخ محدد (يوم) اختر يوماً من ال… |

### `/accounts-notifications.html` — الإشعارات وقائمة المهام

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#acc-employee-card` | بلا عنوان |
| كارت | `#portal-notif-card` | التنبيهات |
| كارت | `#portal-notif-summary` | بلا عنوان |
| كارت | `#ntf-notifications-empty` | لا توجد إشعارات مطابقة |
| كارت | `#ntf-tasks-empty` | لا توجد مهام مطابقة |
| كارت | `#ntf-activity-empty` | بلا عنوان |
| زرار | `#portal-notif-readall` | تعليم الكل كمقروء |
| زرار | `#ntf-btn-mark-all-read` | تحديد الكل كمقروء |
| زرار | `#ntf-btn-simulate` | محاكاة إشعار وارد |
| زرار | `#ntf-search-clear` | مسح البحث |
| زرار | `#ntf-tab-overview` | نظرة عامة |
| زرار | `#ntf-tab-notifications` | الإشعارات 5 |
| زرار | `#ntf-tab-tasks` | قائمة المهام لا توجد مهام |
| زرار | `#ntf-tab-activity` | تحديثات النشاط |
| زرار | `#ntf-reset-order-btn` | إعادة الترتيب الافتراضي |
| رابط إجراء | `#ntf-btn-new-task` | مهمة جديدة → `accounts-task-form.html` |
| رابط إجراء | `#ntf-btn-preferences` | تفضيلات الإشعارات → `accounts-notification-preferences.html` |
| فلتر | `#ntf-global-search` | ntf-global-search |
| فلتر | `#ntf-filter-status` | الحالة |
| فلتر | `#ntf-filter-type` | النوع |
| فلتر | `#ntf-filter-priority` | الأولوية |
| فلتر | `#tsk-filter-status` | الحالة |
| فلتر | `#tsk-filter-priority` | الأولوية |
| فلتر | `#tsk-filter-due` | الموعد |
| فلتر | `#tsk-sort-select` | الترتيب |

### `/accounts-profile.html` — الملف الشخصي وإعدادات الحساب

بيقرا/بيكتب من: `/api/accounts/profile` • `/api/accounts/profile/contact` • `/api/accounts/profile/sessions/terminate-others`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#acc-employee-card` | بلا عنوان |
| كارت | `#prf-card-profile-heading` | بلا عنوان |
| كارت | `#prf-card-security-heading` | بلا عنوان |
| كارت | `#prf-card-prefs-heading` | بلا عنوان |
| كارت | `#prf-card-sessions-heading` | بلا عنوان |
| كارت | `#prf-card-activity-heading` | بلا عنوان |
| كارت | `#prf-card-perms-heading` | بلا عنوان |
| كارت | `#prf-card-perm-req-heading` | بلا عنوان |
| كارت | `#prf-card-admin-heading` | بلا عنوان |
| زرار | `#prf-btn-cancel` | إلغاء |
| زرار | `#prf-btn-save` | حفظ التغييرات |
| زرار | `#prf-btn-save-prefs` | حفظ التفضيلات |
| زرار | `#prf-btn-end-others` | إنهاء الجلسات الأخرى (معطّل) |
| زرار | `#prf-dialog-confirm-btn` | تأكيد الإنهاء |
| رابط إجراء | `#prf-btn-request-perm` | طلب تعديل صلاحية → `accounts-permission-request.html` |
| فلتر | `#prf-pref-font` | حجم الخط |
| فلتر | `#prf-pref-density` | كثافة المحتوى |
| فلتر | `#prf-pref-table` | عرض الجداول |
| فلتر | `#prf-pref-items` | عدد العناصر في الصفحة |
| فلتر | `#prf-pref-date` | تنسيق التاريخ |
| فلتر | `#prf-pref-num` | تنسيق الأرقام |
| نموذج | `#prf-contact-form` | الاسم الكامل أحمد صبري - إدارة الحسابات… |
| نموذج | `#prf-prefs-form` | حجم الخط صغير متوسط (افتراضي) كبير كثاف… |

### `/accounts-refunds.html` — إدارة طلبات الاسترداد

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#acc-employee-card` | بلا عنوان |
| زرار | `#ref-btn-export-all` | تصدير سجل الاستردادات (Excel) |
| زرار | `#ref-btn-toggle-advanced` | تصفية متقدمة |
| زرار | `#ref-btn-reset-filters` | إعادة الضبط |
| زرار | `#ref-prev-page` | السابق (معطّل) |
| زرار | `#ref-next-page` | التالي (معطّل) |
| زرار | `#acc-logout-cancel-btn` | إلغاء |
| زرار | `#acc-logout-confirm-btn` | تسجيل الخروج |
| جدول | `#refunds-table` | 1 صف وقت الجمع |
| فلتر | `#ref-filter-status` | حالة الطلب: |
| فلتر | `#ref-filter-source` | مصدر الطلب: |
| فلتر | `#ref-filter-date` | الفترة الزمنية: |
| فلتر | `#ref-filter-type` | نوع الاسترداد: |
| فلتر | `#ref-filter-company` | شركة السياحة الشريكة: |

### `/accounts-reports-backup.html` — التقارير اليومية والنسخ الاحتياطي

بيقرا/بيكتب من: `/api/accounts/portal/reports/runs/`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#acc-employee-card` | بلا عنوان |
| كارت | `#rep-auto-schedule-banner` | النسخ الاحتياطي: اللي اتسجل فعلاً |
| كارت | `#rep-failed-alert-banner` | تنبيه تشغيلي: توجد عملية نسخ احتياطي فاشلة … |
| كارت | `#rep-st-alert-banner` | بلا عنوان |
| كارت | `#rep-st-cat-breakdown-grid` | بلا عنوان |
| كارت | `#rep-st-period-breakdown-grid` | بلا عنوان |
| زرار | `#rep-btn-inventory-report` | تقرير جرد النسخ (إكسل) |
| زرار | `#tab-btn-reports` | مركز التقارير المالية والتشغيلية |
| زرار | `#tab-btn-backup` | النسخ الاحتياطي والأرشيف |
| زرار | `#tab-btn-storage` | المساحة التخزينية وسجل السعة |
| زرار | `#rep-btn-reset-filters` | إعادة ضبط الفلاتر |
| زرار | `#rep-btn-generate` | توليد ومعاينة التقرير |
| زرار | `#rep-history-reset-btn` | إعادة ضبط |
| زرار | `#rep-btn-retry-failed-banner` | إعادة المحاولة (Retry) |
| زرار | `#rep-btn-reset-bk-filters` | إعادة ضبط فلاتر الأرشيف |
| زرار | `#rep-bk-btn-prev` | السابق (معطّل) |
| زرار | `#rep-bk-btn-next` | التالي (معطّل) |
| زرار | `#acc-logout-cancel-btn` | إلغاء |
| زرار | `#acc-logout-confirm-btn` | تسجيل الخروج |
| رابط إجراء | `#rep-btn-quick-backup` | بدء نسخ احتياطي يدوي → `accounts-manual-backup.html` |
| رابط إجراء | `#rep-btn-manual-backup` | بدء نسخ احتياطي يدوي → `accounts-manual-backup.html` |
| جدول | `#rep-reports-table` | 1 صف وقت الجمع |
| جدول | `#rep-backup-table` | 1 صف وقت الجمع |
| جدول | `#rep-restore-table` | 0 صف وقت الجمع |
| فلتر | `#rep-filter-category` | تصنيف التقرير |
| فلتر | `#rep-filter-company` | شركة السياحة المتعاقدة |
| فلتر | `#rep-history-scope-select` | rep-history-scope-select |
| فلتر | `#rep-history-status-select` | rep-history-status-select |
| فلتر | `#rep-bk-filter-type` | نوع النسخ |
| فلتر | `#rep-bk-filter-status` | الحالة التشغيلية |
| فلتر | `#rep-bk-filter-initiator` | المنفذ / المحرك |
| فلتر | `#rep-bk-filter-scope` | نطاق النسخة |
| نموذج | `#rep-generator-form` | نطاق التقرير تقارير ميقات الداخلية (مال… |

### `/accounts-trip-changes.html` — تعديلات البرامج والرحلات - دليل شركات السياحة

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#acc-employee-card` | بلا عنوان |
| زرار | `#btn-presence-available` | متصل ومتاح |
| زرار | `#btn-presence-busy` | مشغول |
| زرار | `#btn-presence-offline` | غير متصل |
| زرار | `#modal-btn-stay` | البقاء في مساحة الحسابات |
| زرار | `#modal-btn-save` | حفظ وتأكيد تسجيل الخروج |
| فلتر | `#companies-search-input` | companies-search-input |

## المبيعات

عناصر التنقّل في الشريط الجانبي: لوحة التحكم (`sales-dashboard.html`) • العملاء (`sales-customers.html`) • المتابعات (`sales-followups.html`) • الشركات والبرامج (`sales-companies.html`) • ملفي الشخصي (`sales-profile.html`)

### `/sales-companies.html` — الشركات والبرامج المتاحة

بيقرا/بيكتب من: `/api/sales/companies` • `/api/sales/programs/favorites/toggle` • `/api/sales/programs/pin/toggle` • `/api/sales/programs/recent` • `/api/sales/programs/smart-search`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#comp-page-subtitle` | بلا عنوان |
| كارت | `#sls-compare-tray` | بلا عنوان |
| زرار | `#sls-btn-start-work` | بدء العمل |
| زرار | `#sls-btn-resume-work` | استئناف العمل |
| زرار | `#sls-btn-start-break` | بدء استراحة (١٥ د) |
| زرار | `#sls-btn-end-break` | إنهاء الاستراحة |
| زرار | `#sls-btn-go-offline` | توقف مؤقت (Offline) |
| زرار | `#sls-btn-emergency-stop` | إيقاف طارئ |
| زرار | `#sls-compare-clear-btn` | مسح المقارنة |
| زرار | `#tab-btn-companies` | دليل الشركات |
| زرار | `#tab-btn-programs` | البرامج والبحث الذكي |
| زرار | `#tab-btn-favorites` | مفضلتي ٠ |
| زرار | `#tab-btn-recent` | شوهد أو رُشح مؤخراً |
| زرار | `[data-action]` | تثبيت الشركة |
| زرار | `#toggle-smart-search-btn` | البحث الذكي والتوصيات |
| زرار | `#smart-reset-btn` | إعادة ضبط |
| رابط إجراء | `#comp-header-compare-link` | مقارنة البرامج ٠/4 → `sales-program-compare.html` |
| رابط إجراء | `#sls-compare-go-btn` | فتح صفحة المقارنة → `sales-program-compare.html` |
| فلتر | `#sls-shift-select` | sls-shift-select |
| فلتر | `#dir-company-search` | بحث في دليل الشركات |
| فلتر | `#comp-search` | بحث في البرامج |
| فلتر | `#comp-category` | الفئة |
| فلتر | `#comp-filter-company` | الشركة |
| فلتر | `#comp-sort` | الترتيب |
| فلتر | `#ss-type` | نوع الرحلة |
| فلتر | `#ss-dep-period` | وقت إقلاع الطيران |
| نموذج | `#smart-search-form` | محرك البحث الذكي وترشيح البرامج للعميل … |

### `/sales-customers.html` — إدارة العملاء والطلبات

بيقرا/بيكتب من: `/api/sales/customers` • `/api/sales/customers/bulk`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#cust-global-summary` | بلا عنوان |
| كارت | `#cust-loading` | بلا عنوان |
| كارت | `#cust-empty` | بلا عنوان |
| كارت | `#cust-table-wrap` | بلا عنوان |
| كارت | `#cust-pagination` | بلا عنوان |
| زرار | `#sls-btn-start-work` | بدء العمل |
| زرار | `#sls-btn-resume-work` | استئناف العمل |
| زرار | `#sls-btn-start-break` | بدء استراحة (١٥ د) |
| زرار | `#sls-btn-end-break` | إنهاء الاستراحة |
| زرار | `#sls-btn-go-offline` | توقف مؤقت (Offline) |
| زرار | `#sls-btn-emergency-stop` | إيقاف طارئ |
| زرار | `#cust-toggle-adv` | فلاتر متقدمة |
| زرار | `#cust-clear-all` | مسح الكل |
| زرار | `#view-btn-cards` | بطاقات |
| زرار | `#view-btn-table` | جدول |
| زرار | `#cust-apply-adv` | تطبيق الفلاتر |
| زرار | `#cust-bulk-apply` | تطبيق الفلاتر (معطّل) |
| زرار | `#cust-empty-reset` | مسح الكل |
| زرار | `#cust-prev-page` | السابق (معطّل) |
| فلتر | `#sls-shift-select` | sls-shift-select |
| فلتر | `#cust-search` | cust-search |
| فلتر | `#cust-group-sel` | cust-group-sel |
| فلتر | `#cust-sort` | cust-sort |
| فلتر | `#cust-flt-followup` | cust-flt-followup |
| فلتر | `#cust-flt-contact` | cust-flt-contact |
| فلتر | `#cust-flt-call-outcome` | cust-flt-call-outcome |
| فلتر | `#cust-flt-gov` | cust-flt-gov |

### `/sales-dashboard.html` — مرحباً بك في مساحة المبيعات، أحمد صبري

بيقرا/بيكتب من: `/api/sales/dashboard` • `/api/sales/followups/` • `/api/sales/fun-corner/submit` • `/api/sales/notifications/`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#sls-empty-banner` | بلا عنوان |
| كارت | `#sls-fun-corner` | ركن الترفيه والتفاعل اليومي |
| زرار | `#sls-btn-start-work` | بدء العمل |
| زرار | `#sls-btn-resume-work` | استئناف العمل |
| زرار | `#sls-btn-start-break` | بدء استراحة (١٥ د) |
| زرار | `#sls-btn-end-break` | إنهاء الاستراحة |
| زرار | `#sls-btn-go-offline` | توقف مؤقت (Offline) |
| زرار | `#sls-btn-emergency-stop` | إيقاف طارئ |
| زرار | `#sls-toggle-adv-filters` | فلاتر متقدمة |
| زرار | `#sls-clear-filters` | مسح الكل |
| زرار | `#sls-apply-custom` | تطبيق |
| زرار | `#sls-apply-adv-filters` | تطبيق الفلاتر |
| زرار | `#sls-clear-adv-filters` | مسح الكل |
| زرار | `#sls-copy-script-btn` | نسخ سكربت المكالمة |
| زرار | `#sls-empty-reset-btn` | مسح الكل |
| زرار | `#sls-rem-close` | × |
| جدول | `#sls-top-programs-table` | 6 صف وقت الجمع |
| جدول | `#sls-interactions-table` | 6 صف وقت الجمع |
| فلتر | `#sls-shift-select` | sls-shift-select |
| فلتر | `#sls-dash-search-input` | sls-dash-search-input |
| فلتر | `#sls-period-select` | sls-period-select |
| فلتر | `#sls-flt-company` | sls-flt-company |
| فلتر | `#sls-flt-program` | sls-flt-program |
| فلتر | `#sls-ms-stages-search` | sls-ms-stages-search |
| فلتر | `#sls-flt-contact` | sls-flt-contact |
| فلتر | `#sls-flt-followup` | sls-flt-followup |
| نموذج | `#sls-dash-search-form` | بحث |

### `/sales-followups.html` — مركز المتابعات والمواعيد

بيقرا/بيكتب من: `/api/sales/followups` • `/api/sales/followups/` • `/api/sales/followups/bulk` • `/api/sales/saved-filters`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#fup-header-date` | بلا عنوان |
| كارت | `#fup-today-focus` | تركيز اليوم |
| كارت | `#fup-suggested-next` | بلا عنوان |
| كارت | `#fup-status-groups-section` | توزيع حالات المتابعة |
| كارت | `#fup-calendar-section` | التقويم |
| كارت | `#fup-table-section` | بلا عنوان |
| كارت | `#fup-pagination-bar` | بلا عنوان |
| زرار | `#sls-btn-start-work` | بدء العمل |
| زرار | `#sls-btn-resume-work` | استئناف العمل |
| زرار | `#sls-btn-start-break` | بدء استراحة (١٥ د) |
| زرار | `#sls-btn-end-break` | إنهاء الاستراحة |
| زرار | `#sls-btn-go-offline` | توقف مؤقت (Offline) |
| زرار | `#sls-btn-emergency-stop` | إيقاف طارئ |
| زرار | `#fup-jump-calendar` | التقويم |
| زرار | `#fup-save-filter-btn` | حفظ الفلتر |
| زرار | `#fup-toggle-adv` | فلاتر متقدمة |
| زرار | `#fup-clear-all` | مسح الكل |
| زرار | `#fup-view-cards` | بطاقات |
| زرار | `#fup-view-table` | جدول |
| زرار | `#fup-view-calendar` | التقويم |
| زرار | `#fup-apply-adv` | تطبيق الفلاتر |
| فلتر | `#sls-shift-select` | sls-shift-select |
| فلتر | `#fup-search` | fup-search |
| فلتر | `#fup-sort` | fup-sort |
| فلتر | `#fup-saved-select` | fup-saved-select |
| فلتر | `#fup-flt-status` | fup-flt-status |
| فلتر | `#fup-flt-priority` | fup-flt-priority |
| فلتر | `#fup-flt-overdue-bucket` | fup-flt-overdue-bucket |
| فلتر | `#fup-flt-company` | fup-flt-company |

### `/sales-profile.html` — أحمد صبري

بيقرا/بيكتب من: `/api/sales/profile` • `/api/sales/profile/celebrate` • `/api/sales/profile/contact` • `/api/sales/profile/sessions/terminate-others`

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#prof-hero-card` | أحمد صبري |
| كارت | `#prof-celebration-banner` | بلا عنوان |
| كارت | `#prof-personal-card` | البيانات الشخصية |
| كارت | `#prof-work-card` | بيانات العمل |
| كارت | `#prof-achievements-card` | إنجازاتي المستحقة |
| كارت | `#prof-growth-card` | النمو والتطور المهني |
| كارت | `#prof-journey-card` | رحلتي المهنية في ميقات |
| كارت | `#prof-security-card` | الحساب والأمان |
| كارت | `#prof-permissions-card` | صلاحياتي |
| كارت | `#prof-activity-card` | سجل نشاط الحساب |
| زرار | `#sls-btn-start-work` | بدء العمل |
| زرار | `#sls-btn-resume-work` | استئناف العمل |
| زرار | `#sls-btn-start-break` | بدء استراحة (١٥ د) |
| زرار | `#sls-btn-end-break` | إنهاء الاستراحة |
| زرار | `#sls-btn-go-offline` | توقف مؤقت (Offline) |
| زرار | `#sls-btn-emergency-stop` | إيقاف طارئ |
| زرار | `#prof-ack-celebrate` | تأكيد واستمرار |
| زرار | `#ptab-overview` | أبرز الإنجازات والملخص |
| زرار | `#ptab-info` | البيانات الشخصية والعمل |
| زرار | `#ptab-growth` | الإنجازات والنمو المهني |
| زرار | `#ptab-journey` | رحلتي في ميقات |
| زرار | `#ptab-security` | الأمان والصلاحيات والنشاط |
| زرار | `#prof-edit-contact-btn` | تعديل الهاتف / واتساب |
| زرار | `#prof-term-btn` | إنهاء الجلسات الأخرى |
| فلتر | `#sls-shift-select` | sls-shift-select |

## الشركات

عناصر التنقّل في الشريط الجانبي: لوحة التحكم (`company-dashboard.html`) • الحجوزات (`company-bookings.html`) • تفاصيل الحجز (`company-booking-details.html`) • الملخص المالي (`company-financial-overview.html`) • البرامج والرحلات (`company-programs.html`) • الإشعارات ٥ (`company-notifications.html`) • بيانات الشركة (`#company-profile`)

### `/company-booking-details.html` — تفاصيل الحجز --

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#mobileCompanyCard` | بلا عنوان |
| كارت | `#cardCustomerInfo` | بيانات العميل |
| كارت | `#titleCustomerInfo` | بلا عنوان |
| كارت | `#cardProgramInfo` | تفاصيل البرنامج والرحلة |
| كارت | `#titleProgramInfo` | بلا عنوان |
| كارت | `#cardFinancialInfo` | البيانات المالية وحالة السداد |
| كارت | `#titleFinancialInfo` | بلا عنوان |
| كارت | `#cardPaymentHistory` | سجل المدفوعات والعمليات المالية |
| كارت | `#titlePaymentHistory` | بلا عنوان |
| كارت | `#cardAuthorizedActions` | الإجراءات المعتمدة للشركة |
| كارت | `#titleAuthorizedActions` | بلا عنوان |
| كارت | `#cardActivityTimeline` | سجل العمليات والنشاط الزمني |
| زرار | `#langToggleBtn` | EN |
| زرار | `#themeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#headerLogoutBtn` | تسجيل الخروج |
| زرار | `#mobileMenuToggle` | فتح قائمة الشركة |
| زرار | `#mobileNavClose` | إغلاق القائمة |
| زرار | `#mobileLangToggleBtn` | EN |
| زرار | `#mobileThemeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#mobileLogoutBtn` | تسجيل الخروج |
| زرار | `#btnActionConfirm` | تأكيد واعتماد الحجز |
| زرار | `#btnActionReportPayment` | تسجيل استلام دفعة نقدية |
| زرار | `#btnActionRequestChange` | اقتراح تعديل البرنامج |
| زرار | `#btnActionReject` | رفض الحجز |
| زرار | `#btnCloseConfirmModal` | إغلاق النافذة |
| زرار | `#btnCancelConfirm` | إلغاء وتراجع |
| جدول | `#paymentsTable` | 0 صف وقت الجمع |
| فلتر | `#reportPaymentMethod` | طريقة الاستلام: |
| فلتر | `#rejectBookingReason` | سبب الرفض الإلزامي: |
| فلتر | `#changeReplacementProgramSelect` | البرنامج المقترح كبديل: |

### `/company-bookings.html` — إدارة الحجوزات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#mobileCompanyCard` | بلا عنوان |
| كارت | `#cardSummaryTotal` | بلا عنوان |
| كارت | `#summaryTotalCount` | بلا عنوان |
| كارت | `#cardSummaryNew` | بلا عنوان |
| كارت | `#summaryNewCount` | بلا عنوان |
| كارت | `#cardSummaryConfirmed` | بلا عنوان |
| كارت | `#summaryConfirmedCount` | بلا عنوان |
| كارت | `#cardSummaryPending` | بلا عنوان |
| كارت | `#summaryPendingCount` | بلا عنوان |
| زرار | `#langToggleBtn` | EN |
| زرار | `#themeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#headerLogoutBtn` | تسجيل الخروج |
| زرار | `#mobileMenuToggle` | فتح قائمة الشركة |
| زرار | `#mobileNavClose` | إغلاق القائمة |
| زرار | `#mobileLangToggleBtn` | EN |
| زرار | `#mobileThemeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#mobileLogoutBtn` | تسجيل الخروج |
| زرار | `#btnClearSearch` | مسح البحث |
| زرار | `#btnResetAllFilters` | إعادة ضبط الفلاتر |
| زرار | `#btnViewTable` | جدول |
| زرار | `#btnViewCards` | بطاقات |
| زرار | `#btnEmptyStateReset` | إعادة ضبط معايير البحث |
| زرار | `#btnCloseFutureModal` | إغلاق النافذة |
| جدول | `#bookingsMainTable` | 0 صف وقت الجمع |
| فلتر | `#filterProgramSelect` | البرنامج |
| فلتر | `#filterBookingStatusSelect` | حالة الحجز |
| فلتر | `#filterPaymentStatusSelect` | حالة السداد |
| نموذج | `#bookingsFilterForm` | بحث سريع البرنامج كافة البرامج عمرة اقت… |

### `/company-dashboard.html` — لوحة التحكم التشغيلية — AL DORRA TRAVEL

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#mobileCompanyCard` | بلا عنوان |
| زرار | `#langToggleBtn` | EN |
| زرار | `#themeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#headerLogoutBtn` | تسجيل الخروج |
| زرار | `#mobileMenuToggle` | فتح قائمة الشركة |
| زرار | `#mobileNavClose` | إغلاق القائمة |
| زرار | `#mobileLangToggleBtn` | EN |
| زرار | `#mobileThemeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#mobileLogoutBtn` | تسجيل الخروج |
| زرار | `#resetDateFilterBtn` | إعادة ضبط |
| زرار | `#btnToggleBookingsFilter` | تصفية النتائج |
| زرار | `#btnCloseBookingsFilter` | إغلاق لوحة التصفية |
| زرار | `#btnApplyBookingsFilter` | تطبيق التصفية |
| زرار | `#btnResetBookingsFilter` | إعادة ضبط التصفية |
| زرار | `#btnCancelBookingsFilter` | إلغاء |
| جدول | `#recentBookingsTable` | 1 صف وقت الجمع |
| فلتر | `#filterProgram` | البرنامج |
| فلتر | `#filterBookingStatus` | الحالة |
| نموذج | `#bookingsFilterForm` | رقم المرجع اسم العميل البرنامج كافة الب… |

### `/company-financial-overview.html` — الملخص المالي والتحصيلات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#mobileCompanyCard` | بلا عنوان |
| كارت | `#kpiTotalBookingValue` | بلا عنوان |
| كارت | `#kpiPlatformCollected` | بلا عنوان |
| كارت | `#kpiCompanyReported` | بلا عنوان |
| كارت | `#kpiRemainingOutstanding` | بلا عنوان |
| كارت | `#finLedgerHeading` | بلا عنوان |
| زرار | `#langToggleBtn` | EN |
| زرار | `#themeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#headerLogoutBtn` | تسجيل الخروج |
| زرار | `#mobileMenuToggle` | فتح قائمة الشركة |
| زرار | `#mobileNavClose` | إغلاق القائمة |
| زرار | `#mobileLangToggleBtn` | EN |
| زرار | `#mobileThemeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#mobileLogoutBtn` | تسجيل الخروج |
| زرار | `#resetFinDateFilterBtn` | إعادة ضبط |
| زرار | `#finApplyFiltersBtn` | تطبيق الفلتر |
| زرار | `#finResetFiltersBtn` | إعادة تعيين |
| زرار | `#finExportBtn` | تصدير كشف الحساب |
| زرار | `#finEmptyResetBtn` | إعادة تعيين |
| زرار | `#btnCloseCollectionModal` | إغلاق النافذة |
| رابط إجراء | `#btnModalViewBooking` | عرض تفاصيل الحجز الكاملة → `#` |
| جدول | `#finLedgerTable` | 0 صف وقت الجمع |
| فلتر | `#finProgramSelect` | البرنامج |
| فلتر | `#finSourceSelect` | جهة التحصيل |
| فلتر | `#finMethodSelect` | طريقة الدفع |
| فلتر | `#finVerificationSelect` | حالة الاعتماد |

### `/company-notifications.html` — مركز الإشعارات والتنبيهات التشغيلية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#mobileCompanyCard` | بلا عنوان |
| كارت | `#kpiTotalNotificationsCard` | بلا عنوان |
| كارت | `#kpiUnreadNotificationsCard` | بلا عنوان |
| كارت | `#kpiReadNotificationsCard` | بلا عنوان |
| كارت | `#kpiTodayNotificationsCard` | بلا عنوان |
| زرار | `#langToggleBtn` | EN |
| زرار | `#themeToggleBtn` | تبديل وضع العرض |
| زرار | `#headerLogoutBtn` | تسجيل الخروج |
| زرار | `#mobileMenuToggle` | فتح قائمة الشركة |
| زرار | `#mobileNavClose` | إغلاق القائمة |
| زرار | `#mobileLangToggleBtn` | EN |
| زرار | `#mobileThemeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#mobileLogoutBtn` | تسجيل الخروج |
| زرار | `#btnMarkAllRead` | تحديد الكل كمقروء |
| زرار | `#btnPeriodAll` | كافة الإشعارات |
| زرار | `#btnPeriodToday` | إشعارات اليوم |
| زرار | `#btnPeriodWeek` | آخر 7 أيام |
| زرار | `#btnPeriodMonth` | آخر 30 يوماً |
| زرار | `#btnResetNotifFilters` | إعادة ضبط التصفية |
| فلتر | `#filterNotifType` | نوع الإشعار |
| فلتر | `#filterNotifStatus` | حالة القراءة |
| فلتر | `#filterNotifSearch` | البحث في محتوى الإشعارات |

### `/company-programs.html` — البرامج والرحلات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#mobileCompanyCard` | بلا عنوان |
| كارت | `#cardKpiTotalPrograms` | بلا عنوان |
| كارت | `#cardKpiActivePublished` | بلا عنوان |
| كارت | `#cardKpiUpcomingTrips` | بلا عنوان |
| كارت | `#cardKpiAvailableCapacity` | بلا عنوان |
| كارت | `#cardKpiDraftUnpublished` | بلا عنوان |
| زرار | `#langToggleBtn` | EN |
| زرار | `#themeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#headerLogoutBtn` | تسجيل الخروج |
| زرار | `#mobileMenuToggle` | فتح قائمة الشركة |
| زرار | `#mobileNavClose` | إغلاق القائمة |
| زرار | `#mobileLangToggleBtn` | EN |
| زرار | `#mobileThemeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#mobileLogoutBtn` | تسجيل الخروج |
| زرار | `#btnAddProgram` | إضافة برنامج جديد |
| زرار | `#btnClearProgSearch` | إفراغ البحث |
| زرار | `#btnResetFilters` | إعادة ضبط التصفية |
| زرار | `#btnApplyFilters` | تطبيق التصفية |
| زرار | `#btnResetEmptyState` | إعادة ضبط معايير البحث |
| زرار | `#programModalCloseBtn` | إغلاق النافذة |
| فلتر | `#filterCategorySelect` | تصنيف البرنامج |
| فلتر | `#filterTypeSelect` | نوع الإشعار |
| فلتر | `#filterStatusSelect` | حالة القراءة |
| فلتر | `#filterAvailabilitySelect` | حالة الإتاحة |
| فلتر | `#formCategory` | التصنيف الرئيسي هذا الحقل إجباري |
| فلتر | `#formType` | نوع الباقة هذا الحقل إجباري |
| فلتر | `#formStatus` | حالة النشر والعرض |
| فلتر | `#formFlightType` | طبيعة رحلة الطيران |
| نموذج | `#programForm` | 1 1. هوية البرنامج والبيانات الأساسية ا… |
| نموذج | `#quickPriceForm` | تاريخ المغادرة / السفر هذا الحقل إجباري… |

## الشركات (بوابة الشركة الجديدة)

### `/new-company-overview.html` — مرحباً بكم في شبكة شركاء ميقات

| النوع | الـselector | الوصف |
| --- | --- | --- |
| زرار | `#hubLangToggle` | EN |
| زرار | `#hubThemeToggle` | تبديل وضع العرض |
| زرار | `#hubAccountBtn` | ش شركة تجريبية جديدة (قيد المراجعة) طلب… |
| زرار | `#hubMenuToggle` | فتح قائمة التنقل |
| زرار | `#hubDrawerCloseBtn` | إغلاق القائمة |

## العملاء

عناصر التنقّل في الشريط الجانبي: الرحلات (`programs.html`) • المدفوعات (`checkout.html`) • سجل المدفوعات (`transactions.html`) • حسابي (`my-account.html`)

### `/checkout.html` — اختر البرنامج الذي ترغب في السداد له

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#mobileClientCard` | بلا عنوان |
| كارت | `#catalogNoFilterMatchState` | لا توجد برامج مطابقة لهذا الفلتر |
| كارت | `#prepProgramEligibilityBadge` | بلا عنوان |
| كارت | `#planOptionDepositCard` | بلا عنوان |
| كارت | `#planOptionFullCard` | بلا عنوان |
| كارت | `#planOptionInstallmentsCard` | بلا عنوان |
| كارت | `#programSummaryCard` | ملخص البرنامج المختار |
| كارت | `#programSummaryTitle` | بلا عنوان |
| كارت | `#checkoutFormCard` | تأكيد تفاصيل الدفع التجريبي |
| كارت | `#paymentExecutionTitle` | بلا عنوان |
| زرار | `#langToggleBtn` | EN |
| زرار | `#themeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#headerLogoutBtn` | تسجيل الخروج |
| زرار | `#mobileMenuToggle` | فتح القائمة الرئيسية |
| زرار | `#mobileNavClose` | إغلاق القائمة |
| زرار | `#mobileLangToggleBtn` | EN |
| زرار | `#mobileThemeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#mobileLogoutBtn` | تسجيل الخروج |
| زرار | `#btnResetProgramsFilter` | عرض كافة البرامج |
| زرار | `#btnReturnToCatalog` | العودة لاختيار برنامج آخر |
| زرار | `#btnProceedToCheckout` | متابعة إلى تأكيد الدفع ← |
| زرار | `#btnReturnToPrep` | العودة لتعديل تفاصيل الحجز وخيار السداد |
| زرار | `#btnUnverifiedChangeProgram` | استعراض رحلات الحج والعمرة |
| زرار | `#submitPaymentBtn` | تأكيد وتنفيذ الدفع التجريبي |
| رابط إجراء | `#checkoutErrorActionBtn` | تسجيل الدخول → `login.html?redirect=checkout.html` |
| فلتر | `#prepTravelersSelect` | عدد الأفراد المسافرين: |
| فلتر | `#planInstallmentsSelect` | planInstallmentsSelect |
| فلتر | `#prepGatewayMethod` | prepGatewayMethod |
| نموذج | `#checkoutForm` | سيناريو التجربة المطلوب اختباره: محاكاة… |

### `/my-account.html` — الملف الشخصي والحساب

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#mobileClientCard` | بلا عنوان |
| كارت | `#accountUnauthCard` | تسجيل الدخول مطلوب |
| كارت | `#cardIdentityTitle` | بلا عنوان |
| كارت | `#cardContactTitle` | بلا عنوان |
| كارت | `#clientBookingsCard` | حجوزاتي وجدول السداد |
| كارت | `#cardBookingsTitle` | بلا عنوان |
| كارت | `#clientNotificationsCard` | التنبيهات |
| كارت | `#cardNotifTitle` | بلا عنوان |
| زرار | `#langToggleBtn` | EN |
| زرار | `#themeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#headerLogoutBtn` | تسجيل الخروج |
| زرار | `#mobileMenuToggle` | فتح القائمة الرئيسية |
| زرار | `#mobileNavClose` | إغلاق القائمة |
| زرار | `#mobileLangToggleBtn` | EN |
| زرار | `#mobileThemeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#mobileLogoutBtn` | تسجيل الخروج |
| زرار | `#accountAlertClose` | إغلاق التنبيه |
| زرار | `#accountSaveBtn` | حفظ التعديلات |
| زرار | `#accountCancelBtn` | إلغاء واسترجاع البيانات |
| زرار | `#clientNotifReadAll` | تعليم الكل كمقروء |
| نموذج | `#accountContactForm` | رقم الموبايل / واتساب يقبل أرقام الموبا… |

### `/programs.html` — اخْتَرْ رِحْلَتَكَ المُبَارَكَةَ بِطُمَأْنِينَةٍ وَوُضُوحٍ

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#mobileClientCard` | بلا عنوان |
| زرار | `#langToggleBtn` | EN |
| زرار | `#themeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#headerLogoutBtn` | تسجيل الخروج |
| زرار | `#mobileMenuToggle` | فتح القائمة الرئيسية |
| زرار | `#mobileNavClose` | إغلاق القائمة |
| زرار | `#mobileLangToggleBtn` | EN |
| زرار | `#mobileThemeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#mobileLogoutBtn` | تسجيل الخروج |
| زرار | `#clearSearchBtn` | مسح البحث |
| زرار | `[data-action]` | اطلب التفاصيل |
| زرار | `#resetFiltersBtn` | إعادة تعيين الفلاتر |
| زرار | `#requestModalCloseBtn` | إغلاق النافذة |
| زرار | `#requestSubmitBtn` | تأكيد وإرسال الطلب |
| زرار | `#successCloseBtn` | إغلاق النافذة |
| رابط إجراء | `#openWhatsAppBtn` | فتح محادثة واتساب الآن → `#` |
| فلتر | `#reqCustomerGovernorate` | المحافظة هذا الحقل إجباري |
| نموذج | `#requestDetailsForm` | الاسم بالكامل هذا الحقل إجباري رقم المو… |

### `/transactions.html` — سجل المعاملات والمدفوعات التجريبية

| النوع | الـselector | الوصف |
| --- | --- | --- |
| كارت | `#mobileClientCard` | بلا عنوان |
| كارت | `#transactionsLoadingState` | بلا عنوان |
| كارت | `#transactionsEmptyState` | لا توجد مدفوعات حتى الآن |
| كارت | `#transactionsErrorState` | تعذر تحميل سجل المدفوعات. يُرجى المحاولة مر… |
| كارت | `#transactionsUnauthState` | سجل المدفوعات يتطلب تسجيل الدخول |
| كارت | `#transactionsNoFilterMatchState` | لا توجد معاملات مطابقة لهذا الفلتر |
| زرار | `#langToggleBtn` | EN |
| زرار | `#themeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#headerLogoutBtn` | تسجيل الخروج |
| زرار | `#mobileMenuToggle` | فتح القائمة الرئيسية |
| زرار | `#mobileNavClose` | إغلاق القائمة |
| زرار | `#mobileLangToggleBtn` | EN |
| زرار | `#mobileThemeToggleBtn` | تفعيل الوضع الداكن |
| زرار | `#mobileLogoutBtn` | تسجيل الخروج |
| زرار | `#transactionsRetryBtn` | إعادة المحاولة |
| زرار | `#btnResetFilter` | عرض كافة المعاملات |
| جدول | `#transactionsTableArea` | 0 صف وقت الجمع |

## ملاحظات لازم تتقرا قبل ما القائمة تتعتمد

1. **إخفاء زرار القرار بيسدّ المسار.** في `admin-daily-requests.html?view=permissions` الزرارين `[data-perm-approve]` و`[data-perm-reject]` هما الطريق الوحيد لقرار طلب صلاحية، و`[data-perm-revoke]` هو الطريق الوحيد لسحب منح. إخفاء أي واحد منهم لازم يقابله قرار: هل الطلب يتقفل، ولا يفضل مفتوح لحد ما حد تاني يشوفه؟
2. **إخفاء عنصر وبياناته لازم يمشوا مع بعض.** لو أخفيت جدول أو كارت، مسار الـAPI اللي بيغذّيه بيفضل شغال ومفتوح لأي حد يعرف العنوان. القائمة دي بتسمّي مسار كل صفحة عشان القفل يتحط على المسار كمان، مش على العنصر بس.
3. **إخفاء عنصر مش إخفاء صلاحية.** المستخدم اللي عنده الصلاحية لكن العنصر مخفي عنه مش هيقدر يعمل الفعل من الشاشة، لكن لو الفعل ليه مسار، لسه ينفع يتعمل من بره الشاشة. القرار محتاج يحدد: الإخفاء ده عرض ولا منع.
4. **الفلاتر والأزرار اللي بيعتمد عليها غيرها.** فلتر المصدر في طابور الصلاحيات (`#perm-source`) وفلتر الحالة (`#perm-status`) بيعيدوا تحميل نفس القائمة؛ إخفاؤهم مش بيكسر حاجة، لكن إخفاء البحث (`#perm-q`) بيمنع الوصول لصف معيّن في قائمة طويلة.
5. **صفحات بتتبني من غير تنقّل مباشر.** صفحات كتير في الإدارة (زي تفاصيل شركة أو موظف) مالهاش مدخل في الشريط الجانبي، وبتتفتح من كارت أو صف في صفحة تانية. إخفاء الصفحة من غير إخفاء المدخل بيسيب رابط بيودّي لمكان مقفول.
6. **بوابة الشركة الجديدة فيها صفحة واحدة بس** (`new-company-overview.html`)، واتجمعت حي بجولة على الصفحة نفسها لأن مالهاش شريط تنقّل. لو الشركة الجديدة المفروض تشوف نفس صفحات بوابة الشركة القديمة، دي فجوة في الواجهة نفسها مش في المخزون.

## إيه اللي اتجمع حي وإيه اللي من المصدر

- كل الصفحات اللي تحت اتجمعت حي من المتصفح على قاعدة بيانات جديدة: الإدارة (٧٥)، الحسابات (١١)، المبيعات (٥)، الشركات (٦)، الشركة الجديدة (١)، العملاء (٤).
- الحسابات اللي اتفتحت بيها: مدير النظام، موظف حسابات (01156379993)، موظف مبيعات (01156379994)، شركة (01156379990)، شركة جديدة (01156379991)، عميل (01156379992) — كلها من بيانات المشروع نفسها.

## ملحق: عناصر إجراء الصفوف المربوطة في الكود

الصفوف والأزرار اللي بتظهر جوه الجداول مش موجودة وقت الجمع على قاعدة فاضية، فدي مستخرجة من الكود نفسه — نفس الـselector اللي بيتنفذ بيه:

| الـselector | الصفحة/الملف | إيه اللي بيتخفي |
| --- | --- | --- |
| `[data-ac-do]` | admin-control-center.js | — |
| `[data-ac-filter]` | admin-control-center.js | — |
| `[data-acc-drill]` | admin-payments-dashboard.js | — |
| `[data-ach-filter]` | sales-profile.js | — |
| `[data-ach-id]` | sales-profile.js | — |
| `[data-act-filter]` | sales-profile.js | — |
| `[data-action]` | accounts-live-verification.js, sales-companies.js | إجراء صف (زر عام) |
| `[data-ai-exec]` | admin-requests-ai-reports.js | — |
| `[data-ai-flt]` | admin-requests-ai-reports.js | — |
| `[data-ai-rb]` | admin-requests-ai-reports.js | — |
| `[data-ai-rej]` | admin-requests-ai-reports.js | — |
| `[data-an-filter-comp]` | admin-accounts-dashboard.js | — |
| `[data-an-filter-emp]` | admin-accounts-dashboard.js | — |
| `[data-an-filter-status]` | admin-accounts-dashboard.js | — |
| `[data-an-filter-type]` | admin-accounts-dashboard.js | — |
| `[data-an-tab]` | admin-accounts-dashboard.js | — |
| `[data-ana-range]` | admin-control-center.js | — |
| `[data-ana-tab]` | admin-control-center.js | — |
| `[data-app-dec]` | admin-companies-modules.js | — |
| `[data-app-prg]` | admin-companies-modules.js | — |
| `[data-apply-sf]` | admin-payments-dashboard.js | — |
| `[data-approve-agr]` | admin-companies-modules.js | — |
| `[data-apr-ok]` | admin-create-ops.js | — |
| `[data-apr-rej]` | admin-create-ops.js | — |
| `[data-asg-btn]` | admin-requests-ops.js | — |
| `[data-bonus-btn]` | admin-requests-ops.js | — |
| `[data-booking-url]` | company-portal.js | — |
| `[data-ca-mode]` | admin-payments-dashboard.js | — |
| `[data-ca-tf]` | admin-profits-dashboard.js | — |
| `[data-cal]` | sales-followups.js | — |
| `[data-cal-clr]` | admin-create-shell.js, admin-requests-shell.js | — |
| `[data-cal-d]` | admin-create-shell.js, admin-requests-shell.js | — |
| `[data-cal-date]` | sales-followups.js | — |
| `[data-cal-nav]` | admin-create-shell.js, admin-requests-shell.js | — |
| `[data-cal-time]` | admin-create-shell.js | — |
| `[data-cal-today]` | admin-create-shell.js, admin-requests-shell.js | — |
| `[data-card-href]` | sales-followups.js | — |
| `[data-card-sel]` | admin-requests-leads.js | — |
| `[data-case-act]` | admin-sales-modules.js | — |
| `[data-case-reassign]` | admin-sales-modules.js | — |
| `[data-cat-filter]` | programs.js | — |
| `[data-chart-nav]` | admin-users-dashboard.js | — |
| `[data-clear-key]` | sales-customers.js | — |
| `[data-close-admin-modal]` | payments.js | — |
| `[data-close-booking]` | admin-bookings-closing.js | — |
| `[data-close-future-modal]` | payments.js, programs.js | — |
| `[data-close-modal]` | script.js | — |
| `[data-close-request-modal]` | programs.js | — |
| `[data-clr-chip]` | admin-payments-dashboard.js | — |
| `[data-cmp-from]` | admin-payments-ops.js | — |
| `[data-cmp-metric]` | admin-payments-ops.js | — |
| `[data-cmp-rm]` | admin-payments-ops.js | — |
| `[data-cmp-to]` | admin-payments-ops.js | — |
| `[data-cmp-type]` | admin-payments-ops.js | — |
| `[data-cmp-widget]` | admin-companies-dashboard.js | — |
| `[data-com-stage]` | admin-sales-modules.js | — |
| `[data-company-doc-dl]` | company-documents.js | — |
| `[data-company-section]` | company-portal.js | — |
| `[data-complete-fu]` | admin-sales-modules.js | — |
| `[data-complete-fup]` | sales-dashboard.js, sales-followups.js | — |
| `[data-cond]` | admin-create-wizards.js | — |
| `[data-contract-sign]` | client-portal.js | — |
| `[data-contract-slot]` | client-portal.js | — |
| `[data-crm-go-leads]` | admin-requests-leads.js | — |
| `[data-crt-dtype]` | admin-create-dashboard.js | — |
| `[data-crt-inspect]` | admin-create-dashboard.js | — |
| `[data-crt-kpi]` | admin-create-dashboard.js | — |
| `[data-crt-launch]` | admin-create-dashboard.js | — |
| `[data-crt-nav]` | admin-create-shell.js | — |
| `[data-crt-resume]` | admin-create-dashboard.js | — |
| `[data-crt-sort]` | admin-create-dashboard.js | — |
| `[data-ctab]` | admin-payments-entities.js | — |
| `[data-ctr-scan]` | admin-profits-ops.js | — |
| `[data-ctr-send]` | admin-profits-ops.js | — |
| `[data-ctr-tab]` | admin-companies-modules.js | — |
| `[data-ctr-version-add]` | admin-profits-ops.js | — |
| `[data-ctr-versions]` | admin-profits-ops.js | — |
| `[data-cust-tab]` | admin-sales-modules.js | — |
| `[data-cv]` | admin-payments-entities.js | — |
| `[data-del-notif]` | sales-dashboard.js | — |
| `[data-del-script]` | sales-program-details.js | — |
| `[data-delete-notif]` | accounts-notifications.js | — |
| `[data-det-act]` | admin-accounts-details.js | — |
| `[data-dismiss-modal]` | accounts-cancellation-details.js | — |
| `[data-doc-approve]` | admin-companies-modules.js | — |
| `[data-doc-dl]` | admin-companies-modules.js | — |
| `[data-done-task]` | admin-companies-modules.js | — |
| `[data-donut-method]` | admin-profits-dashboard.js | — |
| `[data-drf-del]` | admin-create-ops.js | — |
| `[data-drf-res]` | admin-create-ops.js | — |
| `[data-dup]` | admin-users-modules.js | — |
| `[data-e360-tab]` | admin-sales-modules.js | — |
| `[data-emp-drill]` | admin-profits-dashboard.js | — |
| `[data-emp-notify]` | admin-control-center.js | — |
| `[data-emp-tab]` | admin-sales-modules.js | — |
| `[data-end-session]` | accounts-live-staff-settings.js, accounts-profile.js | إنهاء جلسة (معطّل حاليًا) |
| `[data-error-key]` | auth.js | — |
| `[data-ev-filter]` | admin-control-center.js | — |
| `[data-exc-revoke]` | admin-requests-ops.js | — |
| `[data-exp-app]` | admin-profits-ops.js | — |
| `[data-flt-load]` | admin-control-center.js | — |
| `[data-flt-vmode]` | admin-control-center.js | — |
| `[data-fun-type]` | sales-dashboard.js | — |
| `[data-fup-done]` | admin-requests-ops.js | — |
| `[data-future-item]` | payments.js, programs.js | — |
| `[data-geo]` | sales-dashboard.js | — |
| `[data-geo-region]` | admin-control-center.js | — |
| `[data-gf]` | admin-payments-dashboard.js | — |
| `[data-gov-tab]` | admin-companies-modules.js | — |
| `[data-group-filter]` | sales-followups.js | — |
| `[data-group-sec]` | sales-followups.js | — |
| `[data-hl-period]` | sales-profile.js | — |
| `[data-href]` | sales-dashboard.js | — |
| `[data-i18n]` | accounts-workspace.js, admin-workspace.js, auth.js | — |
| `[data-i18n-aria]` | accounts-workspace.js, admin-workspace.js, sales-workspace.js | — |
| `[data-i18n-attr]` | auth.js, company-portal.js, partner-hub.js | — |
| `[data-i18n-placeholder]` | accounts-workspace.js, admin-workspace.js, payments.js | — |
| `[data-i18n-title]` | accounts-workspace.js | — |
| `[data-inspect-trip]` | admin-companies-dashboard.js | — |
| `[data-inst-alert]` | admin-requests-ops.js | — |
| `[data-inv-act]` | admin-create-ops.js | — |
| `[data-inv-copy]` | admin-create-ops.js | — |
| `[data-jump-tab]` | accounts-notifications.js | — |
| `[data-kb-next]` | admin-requests-leads.js | — |
| `[data-kpi-filter]` | admin-accounts-dashboard.js, company-portal.js, sales-followups.js | — |
| `[data-kpi-href]` | admin-users-dashboard.js | — |
| `[data-kpi-idx]` | admin-payments-dashboard.js, admin-profits-dashboard.js | — |
| `[data-kpilib-id]` | admin-control-center.js | — |
| `[data-lc-stage]` | admin-control-center.js | — |
| `[data-live-feed]` | admin-live-feed.js | — |
| `[data-live-writeoff]` | admin-profits-gov.js | — |
| `[data-load-script]` | sales-program-details.js | — |
| `[data-lock-emp]` | admin-sales-modules.js | — |
| `[data-lv]` | admin-requests-leads.js | — |
| `[data-mark-read]` | accounts-notifications.js | — |
| `[data-mark-unread]` | accounts-notifications.js | — |
| `[data-move-task]` | accounts-notifications.js | — |
| `[data-notif-read]` | admin-notifications.js, client-portal.js | — |
| `[data-open-action]` | admin-accounts-dashboard.js | — |
| `[data-open-cust]` | sales-customers.js | — |
| `[data-open-notif]` | accounts-notifications.js | — |
| `[data-p7-href]` | admin-payments-dashboard.js | — |
| `[data-pay-app]` | admin-profits-commissions.js | — |
| `[data-pd-tab]` | sales-program-details.js | — |
| `[data-period]` | admin-users-dashboard.js | — |
| `[data-perm-act]` | admin-create-permissions.js | — |
| `[data-perm-approve]` | admin-requests-permissions.js | اعتماد طلب صلاحية |
| `[data-perm-emp]` | admin-sales-modules.js | — |
| `[data-perm-fld]` | admin-create-permissions.js | — |
| `[data-perm-mod]` | admin-create-permissions.js | — |
| `[data-perm-page]` | admin-create-permissions.js | — |
| `[data-perm-reject]` | admin-requests-permissions.js | رفض طلب صلاحية |
| `[data-perm-revoke]` | admin-requests-permissions.js | سحب صلاحية ممنوحة |
| `[data-pick-cancel]` | sales-customers.js | — |
| `[data-pick-group]` | sales-customers.js | — |
| `[data-port-view]` | admin-companies-modules.js | — |
| `[data-portal-notif-read]` | portal-notifications.js | — |
| `[data-preview-cust]` | sales-customers.js | — |
| `[data-preview-fup]` | sales-followups.js | — |
| `[data-prf-href]` | admin-profits-dashboard.js | — |
| `[data-prg-tab]` | admin-companies-modules.js | — |
| `[data-prof-tab]` | admin-companies-modules.js | — |
| `[data-ptab]` | sales-profile.js | — |
| `[data-qf]` | admin-control-center.js | — |
| `[data-quick-prio]` | sales-followups.js | — |
| `[data-quick-status]` | admin-users-modules.js | — |
| `[data-rank-metric]` | admin-control-center.js | — |
| `[data-read-notif]` | sales-dashboard.js | — |
| `[data-rec-btn]` | admin-requests-ops.js | — |
| `[data-ref]` | admin-profits-ops.js | — |
| `[data-remove-chip]` | admin-accounts-dashboard.js, sales-dashboard.js, sales-followups.js | — |
| `[data-remove-compare]` | sales-companies.js | — |
| `[data-rep-idx]` | admin-create-wizards.js | — |
| `[data-req]` | admin-users-gov-modules.js | — |
| `[data-req-dec]` | admin-sales-modules.js | — |
| `[data-req-kpi]` | admin-requests-dashboard.js | — |
| `[data-req-tab]` | admin-requests-shell.js | — |
| `[data-res-dsp]` | admin-payments-ops.js | — |
| `[data-res-trip]` | admin-companies-modules.js | — |
| `[data-resolve-anomaly]` | admin-accounts-dashboard.js | — |
| `[data-rev-cat]` | admin-payments-dashboard.js | — |
| `[data-rev-del]` | admin-users-modules.js | — |
| `[data-rev-ses]` | admin-users-gov-modules.js | — |
| `[data-rm-qfilter]` | admin-control-center.js | — |
| `[data-rm-rule]` | admin-control-center.js | — |
| `[data-rst-bkp]` | admin-payments-ops.js | — |
| `[data-save]` | admin-live-companies.js | — |
| `[data-save-tgt]` | admin-sales-modules.js | — |
| `[data-sel-cust]` | sales-customers.js | — |
| `[data-sel-fup]` | sales-followups.js | — |
| `[data-sel-per]` | admin-payments-dashboard.js | — |
| `[data-series-toggle]` | admin-control-center.js | — |
| `[data-ses-rev]` | admin-create-ops.js | — |
| `[data-set-app]` | admin-profits-ops.js | — |
| `[data-set-status]` | accounts-task-details.js | — |
| `[data-snooze]` | sales-followups.js | — |
| `[data-sort]` | admin-users-modules.js | — |
| `[data-status-box]` | admin-sales-dashboard.js | — |
| `[data-status-filter]` | company-portal.js | — |
| `[data-summary-filter]` | company-portal.js | — |
| `[data-switch-tab]` | script.js | — |
| `[data-tab]` | admin-accounts-dashboard.js | تبويب |
| `[data-target-val]` | admin-control-center.js | — |
| `[data-task-complete]` | accounts-notifications.js | — |
| `[data-task-id]` | accounts-notifications.js | — |
| `[data-task-status]` | accounts-notifications.js | — |
| `[data-tip]` | admin-users-dashboard.js, sales-dashboard.js | — |
| `[data-tip-body]` | admin-accounts-dashboard.js, admin-companies-dashboard.js, admin-payments-dashboard.js | — |
| `[data-tip-title]` | admin-accounts-dashboard.js, admin-companies-dashboard.js, admin-create-shell.js | — |
| `[data-toast-dismiss]` | accounts-notifications.js | — |
| `[data-toast-open]` | accounts-notifications.js | — |
| `[data-toast-read]` | accounts-notifications.js | — |
| `[data-tog-al]` | admin-payments-ops.js | — |
| `[data-toggle-widget]` | admin-sales-dashboard.js | — |
| `[data-trip-filter]` | programs.js | — |
| `[data-upd-dec]` | admin-companies-modules.js | — |
| `[data-view-id]` | admin-users-modules.js | — |
| `[data-view-tl]` | admin-sales-modules.js | — |
| `[data-vmode]` | admin-users-modules.js | — |
| `[data-w-collapse]` | admin-control-center.js | — |
| `[data-w-hide]` | admin-control-center.js | — |
| `[data-w-move]` | admin-control-center.js | — |
| `[data-w-pin]` | admin-control-center.js | — |
| `[data-w-refresh]` | admin-control-center.js | — |
| `[data-w-show]` | admin-control-center.js | — |
| `[data-w-size]` | admin-control-center.js | — |
| `[data-wiz-f]` | admin-create-wizards.js | — |
| `[data-wiz-jump]` | admin-create-wizards.js, admin-sales-modules.js | — |
| `[data-wiz-step]` | admin-create-wizards.js | — |
| `[data-writeoff]` | admin-profits-gov.js | — |

أي عنصر في الملحق ده بيفتح أو بيقفل مسار عمل: إخفاؤه بيمنع الفعل من الشاشة، ولازم يتقابل مع قرار هل الإخفاء عرض ولا منع (البند ٣ فوق).
