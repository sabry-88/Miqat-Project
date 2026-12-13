/* ==========================================================================
   Miqat Admin Workspace — Page 9: Daily Requests Connected Data & SLA Engine
   Integrates with AdminSalesData (Page 2), AdminUsersData (Page 5),
   AdminProfitsData (Page 6) & AdminPaymentsData (Page 7).
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'miqat_adm_req_state_v1';

  var SOURCES = [
    { id: 'meta_lead_ads', ar: 'إعلانات ميتا (Lead Ads)', en: 'Meta Lead Ads', paid: true },
    { id: 'facebook', ar: 'فيسبوك', en: 'Facebook', paid: true },
    { id: 'instagram', ar: 'إنستغرام', en: 'Instagram', paid: true },
    { id: 'google_ads', ar: 'إعلانات جوجل', en: 'Google Ads', paid: true },
    { id: 'tiktok', ar: 'تيك توك', en: 'TikTok', paid: true },
    { id: 'snapchat', ar: 'سناب شات', en: 'Snapchat', paid: true },
    { id: 'youtube', ar: 'يوتيوب', en: 'YouTube', paid: true },
    { id: 'linkedin', ar: 'لينكدإن', en: 'LinkedIn', paid: true },
    { id: 'miqat_web_form', ar: 'نموذج موقع ميقات (مباشر)', en: 'Miqat Website Form (Direct)', paid: false },
    { id: 'miqat_direct', ar: 'زيارة منصة ميقات المباشرة', en: 'Miqat Direct Platform', paid: false },
    { id: 'whatsapp', ar: 'واتساب', en: 'WhatsApp', paid: false },
    { id: 'phone_call', ar: 'مكالمة هاتفية', en: 'Phone Call', paid: false },
    { id: 'referral', ar: 'إحالة عميل', en: 'Customer Referral', paid: false },
    { id: 'partner', ar: 'شريك / شركة', en: 'Partner / Company', paid: false },
    { id: 'offline_qr', ar: 'حملة ميدانية / QR', en: 'Offline / QR Code', paid: true },
    { id: 'historical_import', ar: 'استيراد تاريخي', en: 'Historical Import', paid: false }
  ];

  var PIPELINE_STAGES = [
    { id: 'new_lead', ar: 'طلب جديد', en: 'New Lead' },
    { id: 'assigned', ar: 'تم التوزيع', en: 'Assigned' },
    { id: 'contact_attempted', ar: 'محاولة تواصل', en: 'Contact Attempted' },
    { id: 'contacted', ar: 'تم التواصل', en: 'Contacted' },
    { id: 'interested', ar: 'مهتم', en: 'Interested' },
    { id: 'qualified', ar: 'مؤهل', en: 'Qualified' },
    { id: 'opportunity', ar: 'فرصة بيعية', en: 'Opportunity' },
    { id: 'follow_up', ar: 'متابعة', en: 'Follow-up' },
    { id: 'booking_in_progress', ar: 'جاري الحجز', en: 'Booking in Progress' },
    { id: 'booked', ar: 'محجوز', en: 'Booked' },
    { id: 'completed', ar: 'حجز مكتمل', en: 'Completed' },
    { id: 'lost', ar: 'مفقود', en: 'Lost' },
    { id: 're_engagement', ar: 'إعادة استهداف', en: 'Re-engagement' }
  ];

  var DEFAULT_STATE = {
    slaConfig: {
      slaHours: 2,
      acceptanceWindowMin: 15,
      workStart: '09:00',
      workEnd: '18:00',
      workDays: ['sun', 'mon', 'tue', 'wed', 'thu'],
      timezone: 'Africa/Cairo',
      autoAssignEnabled: false // Q4: Manual assignment initially; auto-assignment ready for later activation
    },
    autoRules: [
      { id: 'AR-1', name_ar: 'توزيع VIP على فريق النخبة', name_en: 'Route VIP Leads to Elite Team', criterion: 'program', enabled: false },
      { id: 'AR-2', name_ar: 'توزيع حسب السعة وتكافؤ الحمل', name_en: 'Capacity & Fairness Round-Robin', criterion: 'capacity', enabled: false }
    ],
    workforce: [
      { id: 'SLS-1', name_ar: 'أحمد صبري', name_en: 'Ahmed Sabry', team_ar: 'فريق الحج والعائلات', team_en: 'Hajj & Family', status: 'available', accepting: true, capacity: 15, active: 7, overdue: 0, contactedRate: 94, convRate: 28, langs: ['ar', 'en'], programs: ['الحج الاقتصادي', 'الحج السياحي'], lastHeartbeat: '2026-12-02 21:40' },
      { id: 'SLS-2', name_ar: 'سارة منصور', name_en: 'Sara Mansour', team_ar: 'فريق النخبة VIP', team_en: 'VIP Elite', status: 'available', accepting: true, capacity: 12, active: 6, overdue: 0, contactedRate: 97, convRate: 34, langs: ['ar', 'en', 'fr'], programs: ['عمرة VIP', 'حج VIP'], lastHeartbeat: '2026-12-02 21:44' },
      { id: 'SLS-3', name_ar: 'نورهان طارق', name_en: 'Nourhan Tarek', team_ar: 'فريق المبيعات الرقمية', team_en: 'Digital Sales', status: 'busy', accepting: true, capacity: 14, active: 11, overdue: 2, contactedRate: 81, convRate: 21, langs: ['ar', 'en'], programs: ['عمرة اقتصادية', 'عمرة مميزة'], lastHeartbeat: '2026-12-02 21:15' },
      { id: 'SLS-4', name_ar: 'كريم عبدالمجيد', name_en: 'Karim Abdelmageed', team_ar: 'فريق المبيعات الرقمية', team_en: 'Digital Sales', status: 'away', accepting: false, capacity: 10, active: 4, overdue: 1, contactedRate: 76, convRate: 18, langs: ['ar'], programs: ['عمرة رمضان'], lastHeartbeat: '2026-12-02 19:20' },
      { id: 'SLS-5', name_ar: 'مروان الشافعي', name_en: 'Marwan El-Shafei', team_ar: 'فريق الحج والعائلات', team_en: 'Hajj & Family', status: 'offline', accepting: false, capacity: 12, active: 3, overdue: 0, contactedRate: 88, convRate: 24, langs: ['ar'], programs: ['الحج السياحي'], lastHeartbeat: '2026-12-02 17:55' }
    ],
    leads: [
      {
        id: 'REQ-9001', name_ar: 'طارق العتيبي', name_en: 'Tariq Al-Otaibi', phone: '01033334001', whatsapp: '01033334001', email: 'tariq.cus@example.com',
        source: 'meta_lead_ads', campaign_id: 'CMP-MKT-01', adset_ar: 'جمهور القاهرة والجيزة ٣٥+', adset_en: 'Cairo & Giza 35+', creative_ar: 'فيديو عمرة رمضان المميزة', creative_en: 'Ramadan Umrah Video',
        program_ar: 'عمرة رمضان المميزة', program_en: 'Ramadan Premium Umrah', travel_date: '2027-03-01', group_size: 4, budget: 240000,
        status: 'opportunity', quality: 'hot', score: 92, owner_id: 'SLS-2', assigned_at: '2026-12-02 11:00', acceptance_state: 'accepted',
        sla_working_mins: 35, sla_overdue: false, last_activity_ar: 'مكالمة مسجلة وإرسال عرض سعر', last_activity_en: 'Logged call & sent quotation',
        next_followup: '2026-12-03 12:00', potential_value: 240000, verified_financial_outcome: 0, booking_status: 'pending',
        returning_customer: true, ai_owner_rec_ar: 'توصية AI: الإبقاء مع سارة منصور (سجل VIP سابق بنسبة إغلاق ٣٤٪)', ai_owner_rec_en: 'AI Rec: Keep with Sara Mansour (prior VIP history, 34% close rate)',
        touchpoints: ['Instagram Story', 'Meta Lead Ads', 'WhatsApp'], duplicate_of: null, consent_whatsapp: true,
        timeline: [
          { ts: '2026-12-02 11:00', type: 'assigned', ar: 'تم إسناد الطلب إلى سارة منصور', en: 'Assigned to Sara Mansour' },
          { ts: '2026-12-02 11:35', type: 'qualifying_call', ar: 'إجراء مكالمة تأهيل وتوثيق الميزانية (٢٤٠ ألف)', en: 'Qualifying call logged, budget confirmed (240k)' }
        ]
      },
      {
        id: 'REQ-9002', name_ar: 'فاطمة الزهراء حسن', name_en: 'Fatima Hassan', phone: '01033334002', whatsapp: '01033334002', email: 'fatima.cus@example.com',
        source: 'miqat_web_form', campaign_id: 'DIRECT-WEB', adset_ar: 'طلب مباشر من موقع ميقات', adset_en: 'Direct Miqat Website Form', creative_ar: 'نموذج باقات العمرة', creative_en: 'Umrah Packages Form',
        program_ar: 'عمرة اقتصادية', program_en: 'Umrah Economy', travel_date: '2027-01-18', group_size: 2, budget: 78000,
        status: 'completed', quality: 'hot', score: 96, owner_id: 'SLS-1', assigned_at: '2026-11-28 10:15', acceptance_state: 'accepted',
        sla_working_mins: 22, sla_overdue: false, last_activity_ar: 'اكتمال الحجز وتحويل المستحق للشركة', last_activity_en: 'Booking completed & company settled',
        next_followup: '2027-01-10 10:00', potential_value: 78000, verified_financial_outcome: 9360, booking_status: 'completed',
        returning_customer: false, ai_owner_rec_ar: 'حجز مكتمل — مؤهل لمتابعة ما بعد السفر', ai_owner_rec_en: 'Completed booking — eligible for post-trip follow-up',
        touchpoints: ['Organic Search', 'Miqat Website Form (Direct)'], duplicate_of: null, consent_whatsapp: true,
        timeline: [
          { ts: '2026-11-28 10:15', type: 'assigned', ar: 'إسناد إلى أحمد صبري', en: 'Assigned to Ahmed Sabry' },
          { ts: '2026-11-28 10:37', type: 'qualifying_msg', ar: 'رسالة واتساب وتأكيد البرنامج', en: 'WhatsApp message & program confirmed' }
        ]
      },
      {
        id: 'REQ-9003', name_ar: 'محمود عبدالرحيم', name_en: 'Mahmoud Abdelrahim', phone: '01122334455', whatsapp: '01122334455', email: 'mahmoud.r@example.com',
        source: 'google_ads', campaign_id: 'CMP-MKT-02', adset_ar: 'بحث: أسعار الحج السياحي ٢٠٢٧', adset_en: 'Search: Tourist Hajj Prices 2027', creative_ar: 'إعلان نصي الحج السياحي', creative_en: 'Tourist Hajj Search Ad',
        program_ar: 'الحج السياحي', program_en: 'Tourist Hajj', travel_date: '2027-05-20', group_size: 2, budget: 480000,
        status: 'assigned', quality: 'hot', score: 89, owner_id: 'SLS-3', assigned_at: '2026-12-02 14:00', acceptance_state: 'pending',
        sla_working_mins: 155, sla_overdue: true, last_activity_ar: 'تجاوز مهلة ساعتين عمل بدون إجراء مؤهل', last_activity_en: 'Exceeded 2-working-hour SLA without qualifying action',
        next_followup: '2026-12-02 16:00', potential_value: 480000, verified_financial_outcome: 0, booking_status: 'none',
        returning_customer: false, ai_owner_rec_ar: 'توصية AI: استرداد فوري وإسناد إلى أحمد صبري (متخصص الحج السياحي)', ai_owner_rec_en: 'AI Rec: Reclaim & reassign to Ahmed Sabry (Tourist Hajj specialist)',
        touchpoints: ['Google Ads'], duplicate_of: null, consent_whatsapp: true,
        timeline: [
          { ts: '2026-12-02 14:00', type: 'assigned', ar: 'إسناد إلى نورهان طارق', en: 'Assigned to Nourhan Tarek' },
          { ts: '2026-12-02 16:01', type: 'sla_overdue', ar: 'تنبيه SLA: تجاوز ساعتين عمل بدون تواصل فعلي', en: 'SLA Alert: 2 working hours elapsed with no qualifying action' }
        ]
      },
      {
        id: 'REQ-9004', name_ar: 'هبة الله مصطفى', name_en: 'Hebatullah Mostafa', phone: '01099881122', whatsapp: '01099881122', email: 'heba.m@example.com',
        source: 'tiktok', campaign_id: 'CMP-MKT-03', adset_ar: 'عائلات الدلتا والإسكندرية', adset_en: 'Delta & Alexandria Families', creative_ar: 'ريلز عمرة شعبان', creative_en: 'Shaban Umrah Reels',
        program_ar: 'عمرة مميزة', program_en: 'Premium Umrah', travel_date: '2027-02-10', group_size: 3, budget: 135000,
        status: 'new_lead', quality: 'warm', score: 74, owner_id: null, assigned_at: '', acceptance_state: 'unassigned',
        sla_working_mins: 0, sla_overdue: false, last_activity_ar: 'بانتظار التوزيع اليدوي', last_activity_en: 'Awaiting manual assignment',
        next_followup: '2026-12-03 10:00', potential_value: 135000, verified_financial_outcome: 0, booking_status: 'none',
        returning_customer: false, ai_owner_rec_ar: 'توصية AI: إسناد إلى نورهان طارق أو أحمد صبري', ai_owner_rec_en: 'AI Rec: Assign to Nourhan Tarek or Ahmed Sabry',
        touchpoints: ['TikTok'], duplicate_of: 'REQ-9007', consent_whatsapp: true,
        timeline: [{ ts: '2026-12-02 20:45', type: 'created', ar: 'وصول طلب جديد من تيك توك', en: 'New lead arrived from TikTok' }]
      },
      {
        id: 'REQ-9005', name_ar: 'عبدالله السالم', name_en: 'Abdullah Al-Salem', phone: '01234567890', whatsapp: '01234567890', email: 'a.salem@example.com',
        source: 'whatsapp', campaign_id: 'DIRECT-WA', adset_ar: 'تواصل مباشر واتساب', adset_en: 'Direct WhatsApp', creative_ar: 'محادثة واتساب', creative_en: 'WhatsApp Chat',
        program_ar: 'عمرة VIP', program_en: 'VIP Umrah', travel_date: '2027-03-15', group_size: 2, budget: 310000,
        status: 'new_lead', quality: 'hot', score: 91, owner_id: null, assigned_at: '', acceptance_state: 'unassigned',
        sla_working_mins: 0, sla_overdue: false, last_activity_ar: 'طلب غير موزع — أولوية قصوى', last_activity_en: 'Unassigned hot lead — high priority',
        next_followup: '2026-12-02 22:00', potential_value: 310000, verified_financial_outcome: 0, booking_status: 'none',
        returning_customer: true, ai_owner_rec_ar: 'توصية AI: عميل عائد VIP — إسناد فوري لسارة منصور', ai_owner_rec_en: 'AI Rec: Returning VIP — assign immediately to Sara Mansour',
        touchpoints: ['Miqat Direct Platform', 'WhatsApp'], duplicate_of: null, consent_whatsapp: true,
        timeline: [{ ts: '2026-12-02 21:10', type: 'created', ar: 'استفسار مباشر عبر واتساب', en: 'Direct WhatsApp inquiry received' }]
      },
      {
        id: 'REQ-9006', name_ar: 'سمير عبدالغني', name_en: 'Samir Abdelghani', phone: '01555667788', whatsapp: '01555667788', email: 'samir.g@example.com',
        source: 'google_ads', campaign_id: 'CMP-MKT-02', adset_ar: 'بحث: حج القرعة والسياحي', adset_en: 'Search: Hajj Lottery & Tourist', creative_ar: 'إعلان حج VIP', creative_en: 'VIP Hajj Ad',
        program_ar: 'حج VIP', program_en: 'VIP Hajj', travel_date: '2027-05-22', group_size: 1, budget: 390000,
        status: 'booked', quality: 'hot', score: 94, owner_id: 'SLS-2', assigned_at: '2026-11-30 11:00', acceptance_state: 'accepted',
        sla_working_mins: 18, sla_overdue: false, last_activity_ar: 'تأكيد الحجز وبانتظار إتمام تحويل الشركة', last_activity_en: 'Booked; awaiting company transfer completion',
        next_followup: '2026-12-05 14:00', potential_value: 390000, verified_financial_outcome: 0, booking_status: 'booked_pending_settlement',
        returning_customer: false, ai_owner_rec_ar: 'بانتظار استيفاء شرط التحويل الثالث للعمولة', ai_owner_rec_en: 'Awaiting 3rd company-transfer condition for commission',
        touchpoints: ['Google Ads', 'Phone Call'], duplicate_of: null, consent_whatsapp: true,
        timeline: [{ ts: '2026-11-30 11:18', type: 'booked', ar: 'تم توقيع الحجز المبدئي', en: 'Initial booking signed' }]
      },
      {
        id: 'REQ-9007', name_ar: 'هبة مصطفى (مكرر محتمل)', name_en: 'Heba Mostafa (Possible Dup)', phone: '01099881122', whatsapp: '01099881122', email: '',
        source: 'instagram', campaign_id: 'CMP-MKT-01', adset_ar: 'جمهور الإسكندرية', adset_en: 'Alexandria Audience', creative_ar: 'كاروسيل العمرة', creative_en: 'Umrah Carousel',
        program_ar: 'عمرة مميزة', program_en: 'Premium Umrah', travel_date: '2027-02-10', group_size: 3, budget: 135000,
        status: 'qualified', quality: 'warm', score: 78, owner_id: 'SLS-3', assigned_at: '2026-12-02 12:30', acceptance_state: 'accepted',
        sla_working_mins: 45, sla_overdue: false, last_activity_ar: 'تطابق رقم الهاتف مع REQ-9004 (يتطلب دمج مُتحكم)', last_activity_en: 'Phone match with REQ-9004 (controlled merge needed)',
        next_followup: '2026-12-04 11:00', potential_value: 135000, verified_financial_outcome: 0, booking_status: 'none',
        returning_customer: false, ai_owner_rec_ar: 'دمج مقترح مع REQ-9004 مع الحفاظ على سجل المصادر المتعددة', ai_owner_rec_en: 'Suggest controlled merge with REQ-9004 preserving multi-touch history',
        touchpoints: ['Instagram'], duplicate_of: 'REQ-9004', consent_whatsapp: true,
        timeline: [{ ts: '2026-12-02 12:30', type: 'assigned', ar: 'إسناد إلى نورهان طارق', en: 'Assigned to Nourhan Tarek' }]
      },
      {
        id: 'REQ-9008', name_ar: 'ياسر الدسوقي', name_en: 'Yasser El-Desouky', phone: '01044112233', whatsapp: '01044112233', email: 'yasser.d@example.com',
        source: 'referral', campaign_id: 'REFERRAL', adset_ar: 'إحالة عميل سابق', adset_en: 'Past Customer Referral', creative_ar: 'توصية مباشرة', creative_en: 'Direct Referral',
        program_ar: 'حج القرعة / السياحي', program_en: 'Hajj Lottery / Tourist', travel_date: '2027-05-18', group_size: 2, budget: 340000,
        status: 'lost', quality: 'cold', score: 42, owner_id: 'SLS-4', assigned_at: '2026-11-25 13:00', acceptance_state: 'accepted',
        sla_working_mins: 130, sla_overdue: true, last_activity_ar: 'تأخر الرد — سبب الخسارة: التوقيت والسعر', last_activity_en: 'Delayed follow-up — Loss reason: Timing & Price',
        next_followup: '2027-01-05 12:00', potential_value: 340000, verified_financial_outcome: 0, booking_status: 'lost',
        returning_customer: false, ai_owner_rec_ar: 'مرشح لحملة إعادة الاستهداف في يناير', ai_owner_rec_en: 'Candidate for January re-engagement campaign',
        touchpoints: ['Customer Referral'], duplicate_of: null, consent_whatsapp: true,
        timeline: [{ ts: '2026-11-29 16:00', type: 'lost', ar: 'إغلاق كفرصة مفقودة (السعر والتأخر)', en: 'Closed as Lost (price & response delay)' }]
      }
    ],
    campaigns: [
      {
        id: 'CMP-MKT-01', name_ar: 'حملة عمرة رمضان والشعبانية ٢٠٢٧', name_en: 'Ramadan & Shaban Umrah 2027', platform: 'Meta (FB + IG)', objective_ar: 'توليد عملاء مؤهلين', objective_en: 'Qualified Leads',
        status: 'active', start: '2026-11-01', end: '2027-02-28',
        budget: { proposed: 120000, approved: 100000, allocated: 95000, spent: 64000 },
        leads: 142, qualified: 68, bookings: 18, completedBookings: 11, attributedRevenue: 980000, verifiedRevenue: 510000, roas: 7.9,
        adSets: [{ id: 'AS-1', name_ar: 'القاهرة والجيزة ٣٥+', name_en: 'Cairo & Giza 35+', spend: 38000, cpl: 410 }],
        ads: [{ id: 'AD-1', name_ar: 'فيديو باقات رمضان المميزة', name_en: 'Ramadan Premium Video', ctr: '2.4%', quality: 'high' }]
      },
      {
        id: 'CMP-MKT-02', name_ar: 'حملة بحث جوجل — الحج السياحي وVIP', name_en: 'Google Search — Tourist & VIP Hajj', platform: 'Google Ads', objective_ar: 'حجوزات عالية القيمة', objective_en: 'High-Value Bookings',
        status: 'active', start: '2026-11-10', end: '2027-04-30',
        budget: { proposed: 150000, approved: 140000, allocated: 140000, spent: 82000 },
        leads: 84, qualified: 51, bookings: 14, completedBookings: 9, attributedRevenue: 1450000, verifiedRevenue: 740000, roas: 9.0,
        adSets: [{ id: 'AS-2', name_ar: 'كلمات الحج السياحي المباشرة', name_en: 'Direct Tourist Hajj Keywords', spend: 54000, cpl: 890 }],
        ads: [{ id: 'AD-2', name_ar: 'إعلان نصي برامج الحج المعتمدة', name_en: 'Licensed Hajj Search Ad', ctr: '4.1%', quality: 'high' }]
      },
      {
        id: 'CMP-MKT-03', name_ar: 'فيديوهات تيك توك — العمرة الاقتصادية', name_en: 'TikTok Reels — Economy Umrah', platform: 'TikTok', objective_ar: 'الوعي والتحويل السريع', objective_en: 'Awareness & Fast Leads',
        status: 'attention_needed', start: '2026-11-15', end: '2027-01-31',
        budget: { proposed: 60000, approved: 50000, allocated: 50000, spent: 43000 },
        leads: 195, qualified: 29, bookings: 3, completedBookings: 1, attributedRevenue: 185000, verifiedRevenue: 45000, roas: 1.05,
        adSets: [{ id: 'AS-3', name_ar: 'الدلتا والإسكندرية ٢٥–٤٥', name_en: 'Delta & Alex 25-45', spend: 43000, cpl: 220 }],
        ads: [{ id: 'AD-3', name_ar: 'فيديو السعر الاقتصادي', name_en: 'Economy Price Hook', ctr: '1.1%', quality: 'low' }]
      }
    ],
    aiActions: [
      {
        id: 'AIA-1', priority: 'high', kind: 'reallocate_budget', status: 'pending_approval',
        title_ar: 'تحويل ٢٥,٠٠٠ ج.م من تيك توك (عمرة اقتصادية) إلى بحث جوجل (الحج السياحي)', title_en: 'Shift 25,000 EGP from TikTok Economy to Google Hajj Search',
        fact_ar: 'تكلفة الحجز المكتمل في تيك توك ٤٣,٠٠٠ ج.م (جودة تأهيل ١٥٪)، مقابل ٩,١١١ ج.م في بحث جوجل (تأهيل ٦١٪).',
        fact_en: 'TikTok cost per completed booking is 43,000 EGP (15% qual) vs 9,111 EGP on Google Search (61% qual).',
        forecast_ar: 'توقع زيادة +٤ حجوزات مكتملة خلال ٣٠ يوماً (ثقة: ٧٨٪ • افتراض: ثبات موسمية الطلب).',
        forecast_en: 'Forecast +4 completed bookings over 30 days (Confidence: 78% • Assumption: steady seasonal demand).',
        risk_ar: 'مخاطرة متوسطة: انخفاض حجم الطلبات الخام من تيك توك مقابل جودة وعائد أعلى.',
        risk_en: 'Medium risk: Lower raw lead volume from TikTok traded for higher booking profitability.',
        beforeVal: 'TikTok: 50k | Google: 140k', afterVal: 'TikTok: 25k | Google: 165k', spendDelta: 25000, requiresApproval: true
      },
      {
        id: 'AIA-2', priority: 'medium', kind: 'sla_reclaim', status: 'approved_ready',
        title_ar: 'توصية استرداد الطلب REQ-9003 المتجاوز لساعتين عمل وإسناده لأحمد صبري', title_en: 'Recommend Reclaiming Overdue REQ-9003 & Reassigning to Ahmed Sabry',
        fact_ar: 'مر ١٥٥ دقيقة عمل بدون أي إجراء تأهيلي مسجل، والقيمة المحتملة ٤٨٠,٠٠٠ ج.م.',
        fact_en: '155 working minutes elapsed without qualifying action; potential value 480,000 EGP.',
        forecast_ar: 'رفع احتمال إنقاذ الفرصة من ١٨٪ إلى ٤٢٪ (تقديري بناءً على سرعة استجابة أحمد صبري).',
        forecast_en: 'Estimated save probability lift from 18% to 42% (based on Ahmed Sabry SLA speed).',
        risk_ar: 'منخفضة: متوافق تماماً مع سياسة SLA المعتمدة.',
        risk_en: 'Low: Fully compliant with approved 2-hour SLA policy.',
        beforeVal: 'Owner: SLS-3 (Overdue)', afterVal: 'Owner: SLS-1 (Ahmed Sabry)', spendDelta: 0, requiresApproval: false
      }
    ],
    notifications: [
      { id: 'NTF-1', priority: 'high', read: false, lead_id: 'REQ-9003', ar: 'تجاوز SLA ساعتين عمل: طلب الحج السياحي (محمود عبدالرحيم)', en: '2-Hour Working SLA Overdue: Tourist Hajj Lead (Mahmoud Abdelrahim)', ts: '2026-12-02 16:01' },
      { id: 'NTF-2', priority: 'high', read: false, lead_id: 'REQ-9005', ar: 'طلب ساخن غير موزع من واتساب (عبدالله السالم — ٣١٠ ألف)', en: 'Unassigned Hot WhatsApp Lead (Abdullah Al-Salem — 310k)', ts: '2026-12-02 21:10' },
      { id: 'NTF-3', priority: 'medium', read: false, lead_id: null, ar: 'تنبيه AI: انخفاض جودة عملاء حملة تيك توك (١٥٪ تأهيل فقط)', en: 'AI Alert: TikTok campaign lead quality dropped (15% qualified)', ts: '2026-12-02 18:30' }
    ],
    tasks: [
      { id: 'TSK-1', lead_id: 'REQ-9001', owner_ar: 'سارة منصور', owner_en: 'Sara Mansour', title_ar: 'متابعة تأكيد حجز عائلة طارق العتيبي', title_en: 'Follow up Tariq Al-Otaibi family booking confirmation', due: '2026-12-03 12:00', status: 'pending' },
      { id: 'TSK-2', lead_id: 'REQ-9003', owner_ar: 'مشرف المبيعات', owner_en: 'Sales Admin', title_ar: 'استرداد وإعادة توزيع طلب محمود عبدالرحيم', title_en: 'Reclaim & reassign Mahmoud Abdelrahim lead', due: '2026-12-02 22:30', status: 'overdue' }
    ],
    integrations: [
      { id: 'INT-META', name_ar: 'ميتا (فيسبوك وإنستغرام Lead Ads)', name_en: 'Meta (FB & IG Lead Ads)', state: 'requires_auth', detail_ar: 'محاكاة: يتطلب ربط رمز OAuth وصلاحية leads_retrieval من الخادم', detail_en: 'Simulated: Requires server-side OAuth token & leads_retrieval permission' },
      { id: 'INT-GADS', name_ar: 'إعلانات جوجل (Google Ads)', name_en: 'Google Ads', state: 'requires_auth', detail_ar: 'محاكاة: بانتظار بيانات اعتماد Google Ads API', detail_en: 'Simulated: Awaiting Google Ads API credentials' },
      { id: 'INT-WA', name_ar: 'واتساب للأعمال (WhatsApp Business)', name_en: 'WhatsApp Business API', state: 'config_incomplete', detail_ar: 'مفعّل للمحاكاة مع الالتزام بموافقة العميل وسياسات المنصة', detail_en: 'Simulated mode active; enforces customer consent & platform policy' },
      { id: 'INT-WEB', name_ar: 'نماذج منصة ميقات المباشرة', name_en: 'Miqat Direct Web Forms', state: 'connected_local', detail_ar: 'متصل محلياً في النموذج التجريبي (تمييز تلقائي عن الإعلانات المدفوعة)', detail_en: 'Connected locally in prototype (auto-distinguished from paid ads)' }
    ],
    audit: [
      { id: 'AUD-901', ts: '2026-12-02 16:01', actor_ar: 'محرك SLA (ساعات العمل)', actor_en: 'SLA Engine (Working Hours)', target: 'REQ-9003', action_ar: 'تسجيل تأخر ساعتين عمل (١٥٥ دقيقة)', action_en: 'Flagged 2-working-hour SLA breach (155 mins)', prev: 'within_sla', next: 'overdue', reason_ar: 'عدم وجود إجراء مؤهل مسجل', reason_en: 'No qualifying action logged' }
    ],
    trend: [
      { ar: 'الأسبوع ١', en: 'Wk 1', leads: 64, qualified: 28, bookings: 7 },
      { ar: 'الأسبوع ٢', en: 'Wk 2', leads: 78, qualified: 35, bookings: 9 },
      { ar: 'الأسبوع ٣', en: 'Wk 3', leads: 92, qualified: 44, bookings: 12 },
      { ar: 'الأسبوع ٤', en: 'Wk 4', leads: 108, qualified: 52, bookings: 15 }
    ]
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULT_STATE);
      return Object.assign(clone(DEFAULT_STATE), JSON.parse(raw));
    } catch (e) {
      return clone(DEFAULT_STATE);
    }
  }

  function save(st) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st)); } catch (e) {}
    return st;
  }

  function getSourceLabel(id, en) {
    var s = SOURCES.find(function (x) { return x.id === id; });
    return s ? (en ? s.en : s.ar) : id;
  }

  // The database uses its own status names for a request. They map onto the
  // pipeline labels so a status change never prints a raw column value.
  var DB_STAGE_ALIAS = { new: 'new_lead', cancelled: null };
  var DB_STAGE_EXTRA = { cancelled: { ar: 'ملغى', en: 'Cancelled' } };

  function getStageLabel(id, en) {
    if (!id) return '—';
    var key = Object.prototype.hasOwnProperty.call(DB_STAGE_ALIAS, id) ? DB_STAGE_ALIAS[id] : id;
    if (key) {
      var s = PIPELINE_STAGES.find(function (x) { return x.id === key; });
      if (s) return en ? s.en : s.ar;
    }
    var extra = DB_STAGE_EXTRA[id];
    if (extra) return en ? extra.en : extra.ar;
    return id;
  }

  function filterLeads(filters) {
    var st = load();
    if (!filters) return st.leads;
    var q = (filters.q || '').trim().toLowerCase();
    return st.leads.filter(function (l) {
      if (q && (l.name_ar + ' ' + l.name_en + ' ' + l.phone + ' ' + l.email + ' ' + l.id + ' ' + l.program_ar + ' ' + l.program_en).toLowerCase().indexOf(q) < 0) return false;
      if (filters.source && filters.source !== 'all' && l.source !== filters.source) return false;
      if (filters.campaign && filters.campaign !== 'all' && l.campaign_id !== filters.campaign) return false;
      if (filters.owner && filters.owner !== 'all') {
        if (filters.owner === 'unassigned' && l.owner_id) return false;
        else if (filters.owner !== 'unassigned' && l.owner_id !== filters.owner) return false;
      }
      if (filters.status && filters.status !== 'all' && l.status !== filters.status) return false;
      if (filters.quality && filters.quality !== 'all' && l.quality !== filters.quality) return false;
      if (filters.sla === 'overdue' && !l.sla_overdue) return false;
      if (filters.program && filters.program !== 'all' && l.program_ar.indexOf(filters.program) < 0 && l.program_en.indexOf(filters.program) < 0) return false;
      var lDate = (l.assigned_at || (l.timeline && l.timeline[0] && l.timeline[0].ts) || '2026-12-02').slice(0, 10);
      if (filters.dateFrom && lDate < filters.dateFrom) return false;
      if (filters.dateTo && lDate > filters.dateTo) return false;
      return true;
    });
  }

  function assignLead(leadId, ownerId, reason, isReclaim) {
    var st = load();
    var lead = st.leads.find(function (l) { return l.id === leadId; });
    var emp = st.workforce.find(function (e) { return e.id === ownerId; });
    if (!lead || !emp) return false;
    var prevOwner = lead.owner_id || 'unassigned';
    lead.owner_id = ownerId;
    lead.assigned_at = new Date().toISOString().slice(0, 16).replace('T', ' ');
    lead.acceptance_state = 'pending_window';
    lead.sla_working_mins = 0;
    lead.sla_overdue = false;
    if (lead.status === 'new_lead') lead.status = 'assigned';
    emp.active = (emp.active || 0) + 1;

    var msgAr = (isReclaim ? 'استرداد وإعادة إسناد إلى ' : 'إسناد يدوي إلى ') + emp.name_ar + (reason ? ' — السبب: ' + reason : '');
    var msgEn = (isReclaim ? 'Reclaimed & reassigned to ' : 'Manually assigned to ') + emp.name_en + (reason ? ' — Reason: ' + reason : '');
    lead.last_activity_ar = msgAr;
    lead.last_activity_en = msgEn;
    lead.timeline.unshift({ ts: lead.assigned_at, type: isReclaim ? 'reclaimed' : 'assigned', ar: msgAr, en: msgEn });

    st.audit.unshift({
      id: 'AUD-' + Date.now().toString().slice(-4),
      ts: lead.assigned_at,
      actor_ar: 'مدير المبيعات / الإدارة',
      actor_en: 'Sales Admin / Management',
      target: lead.id,
      action_ar: msgAr,
      action_en: msgEn,
      prev: prevOwner,
      next: ownerId,
      reason_ar: reason || 'توزيع يدوي تشغيلي',
      reason_en: reason || 'Operational manual assignment'
    });
    save(st);
    return true;
  }

  function movePipelineStage(leadId, nextStage) {
    var st = load();
    var lead = st.leads.find(function (l) { return l.id === leadId; });
    if (!lead) return;
    var prev = lead.status;
    lead.status = nextStage;
    var ts = new Date().toISOString().slice(0, 16).replace('T', ' ');
    lead.timeline.unshift({
      ts: ts,
      type: 'stage_change',
      ar: 'تحديث المرحلة: ' + getStageLabel(prev, false) + ' ← ' + getStageLabel(nextStage, false),
      en: 'Stage updated: ' + getStageLabel(prev, true) + ' → ' + getStageLabel(nextStage, true)
    });
    st.audit.unshift({
      id: 'AUD-' + Date.now().toString().slice(-4),
      ts: ts,
      actor_ar: 'مدير العمليات',
      actor_en: 'Operations Admin',
      target: lead.id,
      action_ar: 'نقل مرحلة العميل',
      action_en: 'Pipeline stage transition',
      prev: prev,
      next: nextStage,
      reason_ar: 'تقدم رحلة العميل',
      reason_en: 'Customer journey progression'
    });
    save(st);
  }

  function mergeDuplicateLead(primaryId, dupId) {
    var st = load();
    var pri = st.leads.find(function (l) { return l.id === primaryId; });
    var dup = st.leads.find(function (l) { return l.id === dupId; });
    if (!pri || !dup) return false;
    dup.touchpoints.forEach(function (tp) { if (pri.touchpoints.indexOf(tp) < 0) pri.touchpoints.push(tp); });
    pri.duplicate_of = null;
    var ts = new Date().toISOString().slice(0, 16).replace('T', ' ');
    pri.timeline.unshift({
      ts: ts,
      type: 'merged',
      ar: 'دمج مُتحكم للسجل المكرر ' + dupId + ' مع الاحتفاظ بنقاط اللمس',
      en: 'Controlled merge of duplicate ' + dupId + ' preserving touchpoints'
    });
    st.leads = st.leads.filter(function (l) { return l.id !== dupId; });
    st.audit.unshift({
      id: 'AUD-' + Date.now().toString().slice(-4),
      ts: ts,
      actor_ar: 'مشرف المبيعات',
      actor_en: 'Sales Admin',
      target: primaryId,
      action_ar: 'دمج سجل مكرر (' + dupId + ')',
      action_en: 'Merged duplicate lead (' + dupId + ')',
      prev: dupId,
      next: primaryId,
      reason_ar: 'تطابق الهاتف وتوحيد رحلة العميل',
      reason_en: 'Phone match & unified customer journey'
    });
    save(st);
    return true;
  }

  function executeAiAction(actionId, decision) {
    var st = load();
    var act = st.aiActions.find(function (a) { return a.id === actionId; });
    if (!act) return;
    var prev = act.status;
    act.status = decision; // 'executed' | 'rolled_back' | 'rejected'
    var ts = new Date().toISOString().slice(0, 16).replace('T', ' ');
    if (decision === 'executed' && act.kind === 'reallocate_budget') {
      var c2 = st.campaigns.find(function (c) { return c.id === 'CMP-MKT-02'; });
      var c3 = st.campaigns.find(function (c) { return c.id === 'CMP-MKT-03'; });
      if (c2 && c3) { c2.budget.allocated += 25000; c3.budget.allocated = Math.max(25000, c3.budget.allocated - 25000); }
    } else if (decision === 'rolled_back' && act.kind === 'reallocate_budget') {
      var r2 = st.campaigns.find(function (c) { return c.id === 'CMP-MKT-02'; });
      var r3 = st.campaigns.find(function (c) { return c.id === 'CMP-MKT-03'; });
      if (r2 && r3) { r2.budget.allocated -= 25000; r3.budget.allocated += 25000; }
    }
    st.audit.unshift({
      id: 'AUD-' + Date.now().toString().slice(-4),
      ts: ts,
      actor_ar: 'الذكاء التسويقي الموحد (بموافقة)',
      actor_en: 'Unified AI Marketing (Approved)',
      target: act.id,
      action_ar: act.title_ar,
      action_en: act.title_en,
      prev: prev,
      next: decision,
      reason_ar: 'تنفيذ مقيد بحدود الصلاحيات والميزانية',
      reason_en: 'Bounded execution within permission & budget limits'
    });
    save(st);
  }

  // The request pipeline as the database holds it. Leads come from `leads`,
  // requests from `requests`; anything the tables do not carry is left at its
  // empty value so the page can label it instead of inventing it.
  var STAGE_FROM_STATUS = {
    new: 'new_lead', assigned: 'assigned', contacted: 'contacted', qualified: 'qualified',
    opportunity: 'opportunity', booked: 'booked', completed: 'completed',
    lost: 'lost', cancelled: 'lost', spam: 'lost'
  };

  function txt(v, fallback) { return (v === null || v === undefined || v === '') ? (fallback || '—') : v; }

  // A count inside an Arabic sentence uses the same digits as the rest of the
  // product, so "20 hours" is written the way every other number on the page is.
  function num(n) {
    try { if (window.AdminWorkspace && window.AdminWorkspace.formatNumber) return window.AdminWorkspace.formatNumber(n); } catch (_) {}
    return String(n);
  }

  // The request file's timeline: the creation line plus every status change the
  // database recorded, newest facts in order. Never a fabricated history.
  function timelineFor(req, createdAtFallback) {
    var base = [{ ts: (req && req.created_at) || createdAtFallback, type: 'created', ar: 'تم إنشاء الطلب في قاعدة البيانات', en: 'Request created in the database' }];
    var rows = (req && req.status_history) || [];
    var statusLines = rows.map(function (h) {
      return {
        ts: h.created_at,
        type: h.to_status,
        ar: 'تغيّرت الحالة من ' + getStageLabel(h.from_status, false) + ' إلى ' + getStageLabel(h.to_status, false) + (h.actor_name ? ' — ' + h.actor_name : ''),
        en: 'Status changed from ' + getStageLabel(h.from_status, true) + ' to ' + getStageLabel(h.to_status, true) + (h.actor_name ? ' — ' + h.actor_name : '')
      };
    });

    // Every holder the request passed through, from lead_assignments. The hours
    // and the contact check are the ones the transfer recorded; when the record
    // carries no hours the line says so instead of printing a zero.
    var assignments = (req && req.assignment_history) || [];
    var assignLines = [];
    assignments.forEach(function (a) {
      var who = a.holder_name || a.holder_code || null;
      if (a.assigned_at) {
        assignLines.push({
          ts: a.assigned_at,
          type: 'assigned',
          ar: who ? ('أُسند الطلب إلى ' + who + (a.reason ? ' — ' + a.reason : '')) : 'أُسند الطلب إلى موظف غير مسجل الاسم',
          en: who ? ('Assigned to ' + who + (a.reason ? ' — ' + a.reason : '')) : 'Assigned to an employee with no recorded name'
        });
      }
      if (a.unassigned_at) {
        var hours = (a.hours_held_minutes === null || a.hours_held_minutes === undefined)
          ? null : Math.round(Number(a.hours_held_minutes) / 60);
        var contact = a.contact_check === 'found'
          ? 'آخر تواصل مسجل على الطلب'
          : (a.contact_check === 'none' ? 'لم يُسجل تواصل مؤهل على الطلب' : 'لم يُجرَ تحقق التواصل');
        var contactEn = a.contact_check === 'found'
          ? 'A qualifying contact was recorded'
          : (a.contact_check === 'none' ? 'No qualifying contact was recorded' : 'The contact check did not run');
        assignLines.push({
          ts: a.unassigned_at,
          type: 'reassigned',
          ar: (who ? ('انتقل الطلب من ' + who) : 'انتقل الطلب من موظف غير مسجل الاسم') +
              (hours === null ? ' — مدة الحمل غير مسجلة' : ' بعد ' + num(hours) + ' ساعة') + ' — ' + contact,
          en: (who ? ('Moved from ' + who) : 'Moved from an employee with no recorded name') +
              (hours === null ? ' — hours held not recorded' : ' after ' + hours + ' hours') + ' — ' + contactEn
        });
      }
    });

    var all = statusLines.concat(assignLines).sort(function (a, b) {
      return String(a.ts || '').localeCompare(String(b.ts || ''));
    });
    return base.concat(all);
  }

  function leadFromApi(l, req) {
    // The request workflow is the pipeline of record: a request moved to
    // "contacted" must not still read as "new lead" on the same page whose KPI
    // strip counts it as contacted. Fall back to the lead row when no request
    // is attached to it.
    var stageSource = (req && req.status) ? req.status : l.status;
    return {
      id: l.id,
      request_id: req ? req.id : null,
      request_reference: req ? req.reference : null,
      name_ar: txt(l.full_name),
      name_en: txt(l.full_name),
      phone: txt(l.phone),
      whatsapp: txt(l.phone),
      email: txt(l.email),
      source: l.channel_code || 'miqat_direct',
      channel_ar: txt(l.channel_ar),
      channel_en: txt(l.channel_en),
      campaign_id: txt(l.campaign_name, '—'),
      status: STAGE_FROM_STATUS[String(stageSource || '').toLowerCase()] || 'new_lead',
      db_status: txt(stageSource),
      owner_id: (req && req.owner_name) ? req.owner_name : null,
      assigned_at: req ? req.created_at : l.created_at,
      created_at: l.created_at,
      program_ar: txt(req && req.program_ar),
      program_en: txt(req && req.program_en),
      travelers_count: req ? Number(req.travelers_count || 0) : 0,
      // Fields the database does not carry. They stay null so every page shows a
      // dash, never a fabricated zero and never the string "undefined".
      quality: null,
      score: null,
      potential_value: null,
      verified_financial_outcome: null,
      sla_working_mins: null,
      last_activity_ar: null,
      last_activity_en: null,
      ai_owner_rec_ar: null,
      ai_owner_rec_en: null,
      budget: null,
      travel_date: null,
      group_size: req ? Number(req.travelers_count || 0) : 0,
      adset_ar: null,
      adset_en: null,
      consent_whatsapp: null,
      returning_customer: null,
      booking_status: null,
      acceptance_state: null,
      next_followup: null,
      duplicate_of: null,
      sla_due_at: req ? req.sla_due_at : null,
      sla_overdue: Boolean(req && (req.sla_overdue_count > 0 || (req.sla_due_at && new Date(req.sla_due_at).getTime() < Date.now() && req.sla_status !== 'completed'))),
      notes: txt(l.notes, ''),
      touchpoints: [],
      timeline: timelineFor(req, l.created_at)
    };
  }

  function leadFromRequest(r) {
    return {
      id: r.lead_id || r.reference || r.id,
      request_id: r.id,
      request_reference: r.reference,
      name_ar: txt(r.person_name),
      name_en: txt(r.person_name),
      phone: txt(r.person_phone),
      whatsapp: txt(r.person_phone),
      email: txt(r.person_email),
      source: 'miqat_web_form',
      channel_ar: 'نموذج موقع ميقات',
      channel_en: 'Miqat website form',
      campaign_id: '—',
      status: STAGE_FROM_STATUS[String(r.status || '').toLowerCase()] || 'new_lead',
      db_status: txt(r.status),
      owner_id: r.owner_name || null,
      assigned_at: r.created_at,
      created_at: r.created_at,
      program_ar: txt(r.program_ar),
      program_en: txt(r.program_en),
      travelers_count: Number(r.travelers_count || 0),
      quality: null,
      score: null,
      potential_value: null,
      verified_financial_outcome: null,
      sla_working_mins: null,
      last_activity_ar: null,
      last_activity_en: null,
      ai_owner_rec_ar: null,
      ai_owner_rec_en: null,
      budget: null,
      travel_date: null,
      group_size: Number(r.travelers_count || 0),
      adset_ar: null,
      adset_en: null,
      consent_whatsapp: null,
      returning_customer: null,
      booking_status: null,
      acceptance_state: null,
      next_followup: null,
      duplicate_of: null,
      sla_due_at: r.sla_due_at,
      sla_overdue: Boolean(r.sla_overdue_count > 0 || (r.sla_due_at && new Date(r.sla_due_at).getTime() < Date.now() && r.sla_status !== 'completed')),
      notes: txt(r.notes, ''),
      touchpoints: [],
      timeline: timelineFor(r, r.created_at)
    };
  }

  async function syncFromBackend() {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return false;
    try {
      var data = await window.AdminWorkspace.apiFetch('/api/admin/requests/overview', { method: 'GET' });
      if (!data || !data.success) return false;
      var st = load();
      var byLead = {};
      (data.requests || []).forEach(function (r) { if (r.lead_id) byLead[r.lead_id] = r; });
      var leads = (data.leads || []).map(function (l) { return leadFromApi(l, byLead[l.id] || null); });
      var seen = {};
      leads.forEach(function (l) { if (l.request_id) seen[l.request_id] = true; });
      (data.requests || []).forEach(function (r) { if (!seen[r.id]) leads.push(leadFromRequest(r)); });

      st.leads = leads;
      st.requests = data.requests || [];
      st.channels = data.byChannel || [];
      st.leadStatusCounts = data.byLeadStatus || {};
      st.requestStatusCounts = data.byStatus || {};
      st.totals = data.totals || {};
      st.live = { leads: true, requests: true };
      save(st);
      if (window.AdminWorkspace.refresh) window.AdminWorkspace.refresh();
      return true;
    } catch (err) {
      console.warn('[AdminRequestsData] syncFromBackend fallback:', err && err.message);
      return false;
    }
  }

  window.AdminRequestsData = {
    SOURCES: SOURCES,
    PIPELINE_STAGES: PIPELINE_STAGES,
    syncFromBackend: syncFromBackend,
    getState: load,
    saveState: save,
    getSourceLabel: getSourceLabel,
    getStageLabel: getStageLabel,
    filterLeads: filterLeads,
    assignLead: assignLead,
    movePipelineStage: movePipelineStage,
    mergeDuplicateLead: mergeDuplicateLead,
    executeAiAction: executeAiAction
  };
  // Read the database as soon as the page is ready; the shell redraws on refresh.
  function bootSync() { try { syncFromBackend(); } catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootSync);
  else bootSync();
})();
