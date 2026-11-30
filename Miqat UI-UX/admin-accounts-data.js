/* ==========================================================================
   Miqat Admin Workspace — Page 2: Accounts Dashboard Data & State Engine
   NOTE: Prototype/simulated operational & financial data persisted locally.
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'miqat_adm_accounts_state_v1';

  var EMPLOYEES = [
    {
      id: 'ACC-EMP-01',
      name_ar: 'يوسف عبد الرحمن',
      name_en: 'Youssef Abdelrahman',
      role_ar: 'أخصائي أول حسابات ومراجعات',
      role_en: 'Senior Accounts & Review Specialist',
      desk_mode_ar: 'وحدة المراجعة الفردية + المكتب المشترك',
      desk_mode_en: 'Individual Audit + Shared Desk',
      status: 'online',
      shift_window: '09:00 – 17:00',
      worked_min: 342,
      break_min: 18,
      active_tasks: 4,
      completed_today: 28,
      approved_count: 24,
      returned_count: 3,
      rejected_count: 1,
      avg_exec_min: 14,
      sla_compliance_pct: 95.4,
      error_rate_pct: 1.8,
      last_activity_iso: '2026-11-30T11:42:00.000Z',
      current_task_ar: 'مراجعة تسوية شركة المناسك للسياحة الدينية',
      current_task_en: 'Reviewing Al-Manasek Religious Tourism settlement',
      shift_timeline: [
        { time: '09:00', label_ar: 'بداية الوردية وتسجيل الدخول', label_en: 'Shift started & signed in', status: 'navy' },
        { time: '10:15', label_ar: 'اعتماد ٩ إيصالات سداد حجوزات عمرة رجب', label_en: 'Approved 9 Rajab Umrah payment receipts', status: 'navy' },
        { time: '11:05', label_ar: 'استراحة مجدولة (١٨ دقيقة)', label_en: 'Scheduled break (18 min)', status: 'amber' },
        { time: '11:42', label_ar: 'فحص طلب استرداد #OP-2044', label_en: 'Inspecting refund request #OP-2044', status: 'blue' }
      ]
    },
    {
      id: 'ACC-EMP-02',
      name_ar: 'مريم حسن الشاذلي',
      name_en: 'Mariam Hassan El-Shazly',
      role_ar: 'محاسبة تسويات واستردادات',
      role_en: 'Settlements & Refunds Accountant',
      desk_mode_ar: 'مكتب الاستردادات والتسويات',
      desk_mode_en: 'Refunds & Settlements Desk',
      status: 'online',
      shift_window: '09:00 – 17:00',
      worked_min: 325,
      break_min: 15,
      active_tasks: 5,
      completed_today: 23,
      approved_count: 19,
      returned_count: 3,
      rejected_count: 1,
      avg_exec_min: 17,
      sla_compliance_pct: 91.2,
      error_rate_pct: 2.4,
      last_activity_iso: '2026-11-30T11:36:00.000Z',
      current_task_ar: 'مطابقة دفعة أقساط باقة فيرمونت ٥ نجوم',
      current_task_en: 'Reconciling Fairmont 5-Star installment batch',
      shift_timeline: [
        { time: '09:00', label_ar: 'بداية الوردية', label_en: 'Shift started', status: 'navy' },
        { time: '09:48', label_ar: 'إغلاق تسوية شركة زمزم العالمية', label_en: 'Closed Zamzam International settlement', status: 'navy' },
        { time: '11:20', label_ar: 'إرجاع مستند ناقص لعقد #MQ-CTR-2026-019', label_en: 'Returned missing doc for #MQ-CTR-2026-019', status: 'amber' }
      ]
    },
    {
      id: 'ACC-EMP-03',
      name_ar: 'كريم مصطفى نصار',
      name_en: 'Karim Mostafa Nassar',
      role_ar: 'مراجع عقود ومدفوعات',
      role_en: 'Contracts & Payments Reviewer',
      desk_mode_ar: 'المكتب المشترك للحسابات',
      desk_mode_en: 'Shared Accounts Desk',
      status: 'on_break',
      shift_window: '09:00 – 17:00',
      worked_min: 270,
      break_min: 32,
      active_tasks: 3,
      completed_today: 16,
      approved_count: 13,
      returned_count: 2,
      rejected_count: 1,
      avg_exec_min: 22,
      sla_compliance_pct: 84.0,
      error_rate_pct: 4.1,
      last_activity_iso: '2026-11-30T11:10:00.000Z',
      current_task_ar: 'في استراحة — لديه ٣ مهام قيد الانتظار',
      current_task_en: 'On break — 3 pending queue items',
      shift_timeline: [
        { time: '09:05', label_ar: 'تسجيل الدخول', label_en: 'Signed in', status: 'navy' },
        { time: '10:40', label_ar: 'تأكيد تحصيل بنكي لحجز #BK-2026-1047', label_en: 'Verified bank transfer for #BK-2026-1047', status: 'navy' },
        { time: '11:10', label_ar: 'بدء استراحة', label_en: 'Break started', status: 'amber' }
      ]
    },
    {
      id: 'ACC-EMP-04',
      name_ar: 'ندى سامي فؤاد',
      name_en: 'Nada Samy Fouad',
      role_ar: 'أخصائية مراجعة تعديلات الرحلات',
      role_en: 'Trip Modification & Billing Specialist',
      desk_mode_ar: 'الوردية المسائية (١٢:٠٠ – ٢٠:٠٠)',
      desk_mode_en: 'Evening Shift (12:00 – 20:00)',
      status: 'offline',
      shift_window: '12:00 – 20:00',
      worked_min: 0,
      break_min: 0,
      active_tasks: 2,
      completed_today: 0,
      approved_count: 0,
      returned_count: 0,
      rejected_count: 0,
      avg_exec_min: 16,
      sla_compliance_pct: 93.0,
      error_rate_pct: 1.5,
      last_activity_iso: '2026-11-29T19:55:00.000Z',
      current_task_ar: 'لم تبدأ الوردية المسائية بعد',
      current_task_en: 'Evening shift not started yet',
      shift_timeline: [
        { time: '12:00', label_ar: 'موعد بدء الوردية المجدول', label_en: 'Scheduled shift start', status: 'slate' }
      ]
    }
  ];

  var COMPANIES = [
    {
      id: 'COMP-01',
      name_ar: 'شركة المناسك للسياحة الدينية',
      name_en: 'Al-Manasek Religious Tourism',
      license_no: 'TR-EG-4410',
      commission_pct: 11.5,
      gross_volume: 1480000,
      net_payable: 1309800,
      pending_payout: 245000,
      settled_amount: 1064800,
      active_bookings: 38,
      delayed_items: 1,
      status: 'pending_settlement',
      last_settlement_date: '2026-11-25'
    },
    {
      id: 'COMP-02',
      name_ar: 'زمزم الدولية للعمرة والحج',
      name_en: 'Zamzam International Umrah & Hajj',
      license_no: 'TR-EG-3892',
      commission_pct: 10.0,
      gross_volume: 2150000,
      net_payable: 1935000,
      pending_payout: 112000,
      settled_amount: 1823000,
      active_bookings: 52,
      delayed_items: 0,
      status: 'settled',
      last_settlement_date: '2026-11-29'
    },
    {
      id: 'COMP-03',
      name_ar: 'الروضة الشريفة للسياحة',
      name_en: 'Al-Rawdah Al-Sharifa Tours',
      license_no: 'TR-EG-5120',
      commission_pct: 12.0,
      gross_volume: 890000,
      net_payable: 783200,
      pending_payout: 184000,
      settled_amount: 599200,
      active_bookings: 21,
      delayed_items: 2,
      status: 'compliance_hold',
      last_settlement_date: '2026-11-18'
    },
    {
      id: 'COMP-04',
      name_ar: 'الصفا والمروة للخدمات السياحية',
      name_en: 'Al-Safa & Marwa Travel Services',
      license_no: 'TR-EG-6034',
      commission_pct: 10.5,
      gross_volume: 1120000,
      net_payable: 1002400,
      pending_payout: 96000,
      settled_amount: 906400,
      active_bookings: 29,
      delayed_items: 0,
      status: 'pending_settlement',
      last_settlement_date: '2026-11-27'
    }
  ];

  var CUSTOMERS = [
    {
      id: 'CUST-1001',
      name_ar: 'أحمد محمود الشريف',
      name_en: 'Ahmed Mahmoud El-Sherif',
      phone: '01012345671',
      governorate_ar: 'الجيزة',
      governorate_en: 'Giza',
      total_spent: 76000,
      paid_amount: 76000,
      remaining: 0,
      payment_status: 'paid_full',
      risk_flag: 'normal',
      linked_ops: ['OP-2041']
    },
    {
      id: 'CUST-1002',
      name_ar: 'عمر عبد العزيز الشريف',
      name_en: 'Omar Abdelaziz El-Sherif',
      phone: '01285536230',
      governorate_ar: 'القاهرة',
      governorate_en: 'Cairo',
      total_spent: 124000,
      paid_amount: 124000,
      remaining: 0,
      payment_status: 'paid_full',
      risk_flag: 'normal',
      linked_ops: ['OP-2042', 'OP-2048']
    },
    {
      id: 'CUST-1003',
      name_ar: 'سارة خالد المنصوري',
      name_en: 'Sarah Khaled El-Mansoury',
      phone: '01225077617',
      governorate_ar: 'الإسكندرية',
      governorate_en: 'Alexandria',
      total_spent: 66000,
      paid_amount: 22000,
      remaining: 44000,
      payment_status: 'partial_overdue',
      risk_flag: 'overdue_installment',
      linked_ops: ['OP-2043', 'OP-2044']
    },
    {
      id: 'CUST-1004',
      name_ar: 'طارق إبراهيم الدسوقي',
      name_en: 'Tarek Ibrahim El-Desouky',
      phone: '01144982210',
      governorate_ar: 'المنصورة',
      governorate_en: 'Mansoura',
      total_spent: 94000,
      paid_amount: 47000,
      remaining: 47000,
      payment_status: 'partial',
      risk_flag: 'normal',
      linked_ops: ['OP-2045', 'OP-2047']
    },
    {
      id: 'CUST-1005',
      name_ar: 'نادية فؤاد العطار',
      name_en: 'Nadia Fouad El-Attar',
      phone: '01099814432',
      governorate_ar: 'طنطا',
      governorate_en: 'Tanta',
      total_spent: 152000,
      paid_amount: 152000,
      remaining: 0,
      payment_status: 'refund_pending',
      risk_flag: 'high_value_refund',
      linked_ops: ['OP-2046', 'OP-2049']
    }
  ];

  var DEFAULT_OPERATIONS = [
    {
      id: 'OP-2041',
      type: 'booking',
      ref: 'BK-2026-1045',
      title_ar: 'تأكيد سداد حجز عمرة اقتصادية (طيران)',
      title_en: 'Verify Umrah Economy Saver Payment',
      customer_id: 'CUST-1001',
      company_id: 'COMP-02',
      employee_id: 'ACC-EMP-01',
      amount: 76000,
      status: 'approved',
      priority: 'normal',
      sla_minutes_left: 110,
      timeframe: 'today',
      created_at: '2026-11-30T09:15:00.000Z',
      updated_at: '2026-11-30T09:32:00.000Z',
      notes_ar: 'تمت مطابقة الحوالة البنكية وإصدار سند القبض.',
      notes_en: 'Bank transfer matched and receipt issued.',
      checklist: [
        { label_ar: 'مطابقة مرجع التحويل البنكي', label_en: 'Bank reference matched', done: true },
        { label_ar: 'تأكيد مقعد الطيران مع الشركة', label_en: 'Flight seat confirmed with partner', done: true },
        { label_ar: 'إصدار الفاتورة الضريبية', label_en: 'Tax invoice issued', done: true }
      ]
    },
    {
      id: 'OP-2042',
      type: 'contract',
      ref: 'MQ-CTR-2026-012',
      title_ar: 'اعتماد عقد عمرة ٥ نجوم (فيرمونت)',
      title_en: 'Approve 5-Star Fairmont Umrah Contract',
      customer_id: 'CUST-1002',
      company_id: 'COMP-01',
      employee_id: 'ACC-EMP-02',
      amount: 124000,
      status: 'pending',
      priority: 'due_soon',
      sla_minutes_left: 24,
      timeframe: 'today',
      created_at: '2026-11-30T10:12:00.000Z',
      updated_at: '2026-11-30T11:05:00.000Z',
      notes_ar: 'بانتظار اعتماد الإدارة للخصم الترويجي المضاف (٥٪).',
      notes_en: 'Awaiting Admin approval for applied 5% promotional discount.',
      checklist: [
        { label_ar: 'توقيع العميل الإلكتروني', label_en: 'Customer e-signature verified', done: true },
        { label_ar: 'التحقق من الدفعة الأولى', label_en: 'Initial deposit verified', done: true },
        { label_ar: 'مراجعة استثناء الخصم الإداري', label_en: 'Admin discount exception review', done: false }
      ]
    },
    {
      id: 'OP-2043',
      type: 'payment',
      ref: 'PAY-2026-8831',
      title_ar: 'تحصيل قسط متأخر — عمرة شوال',
      title_en: 'Overdue Installment Collection — Shawwal Umrah',
      customer_id: 'CUST-1003',
      company_id: 'COMP-03',
      employee_id: 'ACC-EMP-03',
      amount: 44000,
      status: 'overdue',
      priority: 'sla_breach',
      sla_minutes_left: -42,
      timeframe: 'today',
      created_at: '2026-11-29T13:20:00.000Z',
      updated_at: '2026-11-30T10:50:00.000Z',
      notes_ar: 'تجاوز موعد الاستحقاق بـ ٤٨ ساعة. تم إرسال تذكير آلي.',
      notes_en: '48h past due date. Automated payment reminder dispatched.',
      checklist: [
        { label_ar: 'إرسال إشعار استحقاق للعميل', label_en: 'Due notice sent to customer', done: true },
        { label_ar: 'تأكيد استلام الدفعة المتبقية', label_en: 'Confirm remaining payment receipt', done: false }
      ]
    },
    {
      id: 'OP-2044',
      type: 'refund',
      ref: 'REF-2026-309',
      title_ar: 'طلب استرداد جزئي — تعديل عدد المعتمرين',
      title_en: 'Partial Refund Request — Pilgrim Count Reduction',
      customer_id: 'CUST-1003',
      company_id: 'COMP-03',
      employee_id: 'ACC-EMP-01',
      amount: 14500,
      status: 'in_review',
      priority: 'due_soon',
      sla_minutes_left: 35,
      timeframe: 'today',
      created_at: '2026-11-30T09:50:00.000Z',
      updated_at: '2026-11-30T11:30:00.000Z',
      notes_ar: 'مراجعة رسوم الإلغاء مع شركة الروضة الشريفة.',
      notes_en: 'Verifying cancellation fee with Al-Rawdah Tours.',
      checklist: [
        { label_ar: 'مستند موافقة الشركة الشريكة', label_en: 'Partner company fee confirmation', done: true },
        { label_ar: 'احتساب صافي الاسترداد بعد الرسوم', label_en: 'Net refund calculation after fees', done: false }
      ]
    },
    {
      id: 'OP-2045',
      type: 'trip_change',
      ref: 'CHG-2026-118',
      title_ar: 'طلب ترقية غرفة فندقية بمكة المكرمة',
      title_en: 'Makkah Hotel Room Upgrade Request',
      customer_id: 'CUST-1004',
      company_id: 'COMP-04',
      employee_id: 'ACC-EMP-02',
      amount: 18500,
      status: 'pending',
      priority: 'normal',
      sla_minutes_left: 95,
      timeframe: 'today',
      created_at: '2026-11-30T10:40:00.000Z',
      updated_at: '2026-11-30T11:15:00.000Z',
      notes_ar: 'فرق السعر ١٨,٥٠٠ ج.م جاهز لإصدار رابط الدفع.',
      notes_en: 'Price difference 18,500 EGP ready for payment link issuance.',
      checklist: [
        { label_ar: 'تأكيد الإتاحة الفندقية', label_en: 'Hotel room availability confirmed', done: true },
        { label_ar: 'اعتماد ملحق تعديل السعر', label_en: 'Approve price addendum', done: false }
      ]
    },
    {
      id: 'OP-2046',
      type: 'refund',
      ref: 'REF-2026-312',
      title_ar: 'استرداد كامل مرتفع القيمة — إلغاء قبل السفر',
      title_en: 'High-Value Full Refund — Pre-Departure Cancellation',
      customer_id: 'CUST-1005',
      company_id: 'COMP-01',
      employee_id: 'ACC-EMP-02',
      amount: 152000,
      status: 'escalated',
      priority: 'sla_breach',
      sla_minutes_left: -15,
      timeframe: 'today',
      created_at: '2026-11-29T16:10:00.000Z',
      updated_at: '2026-11-30T11:25:00.000Z',
      notes_ar: 'يتطلب توقيع المالك لاعتماد الاسترداد فوق ١٠٠,٠٠٠ ج.م.',
      notes_en: 'Requires Owner sign-off for refund exceeding 100,000 EGP.',
      checklist: [
        { label_ar: 'التحقق من سبب الإلغاء الطبي الموثق', label_en: 'Medical cancellation proof verified', done: true },
        { label_ar: 'موافقة المالك / الإدارة العليا', label_en: 'Executive Admin sign-off', done: false }
      ]
    },
    {
      id: 'OP-2047',
      type: 'contract',
      ref: 'MQ-CTR-2026-019',
      title_ar: 'مراجعة عقد باقة رجب العائلية',
      title_en: 'Rajab Family Package Contract Review',
      customer_id: 'CUST-1004',
      company_id: 'COMP-04',
      employee_id: 'ACC-EMP-02',
      amount: 94000,
      status: 'returned',
      priority: 'normal',
      sla_minutes_left: 68,
      timeframe: '7d',
      created_at: '2026-11-28T14:00:00.000Z',
      updated_at: '2026-11-30T11:20:00.000Z',
      notes_ar: 'تمت إعادة العقد للمبيعات لاستكمال صورة جواز السفر المحدثة.',
      notes_en: 'Returned to Sales for updated passport copy attachment.',
      checklist: [
        { label_ar: 'مراجعة بيانات المسافرين', label_en: 'Traveler details checked', done: true },
        { label_ar: 'استيفاء مرفق الجواز المحدث', label_en: 'Updated passport attachment', done: false }
      ]
    },
    {
      id: 'OP-2048',
      type: 'settlement',
      ref: 'STL-2026-074',
      title_ar: 'تسوية مستحقات شركة المناسك — الدفعة الأسبوعية',
      title_en: 'Al-Manasek Weekly Partner Settlement',
      customer_id: 'CUST-1002',
      company_id: 'COMP-01',
      employee_id: 'ACC-EMP-01',
      amount: 245000,
      status: 'pending',
      priority: 'due_soon',
      sla_minutes_left: 40,
      timeframe: '7d',
      created_at: '2026-11-28T11:00:00.000Z',
      updated_at: '2026-11-30T11:40:00.000Z',
      notes_ar: 'مطابقة ٣٨ حجزاً مكتملاً وصافي العمولة ١١.٥٪.',
      notes_en: 'Reconciled 38 completed bookings at 11.5% net commission.',
      checklist: [
        { label_ar: 'تطابق كشف الحساب البنكي', label_en: 'Bank ledger reconciled', done: true },
        { label_ar: 'إذن الصرف النهائي من الإدارة', label_en: 'Final payout authorization', done: false }
      ]
    },
    {
      id: 'OP-2049',
      type: 'payment',
      ref: 'PAY-2026-8804',
      title_ar: 'تنبيه فرق تسوية بوابة الدفع الإلكتروني',
      title_en: 'Payment Gateway Reconciliation Discrepancy',
      customer_id: 'CUST-1005',
      company_id: 'COMP-02',
      employee_id: 'ACC-EMP-03',
      amount: 6400,
      status: 'escalated',
      priority: 'sla_breach',
      sla_minutes_left: -10,
      timeframe: '30d',
      created_at: '2026-11-24T15:30:00.000Z',
      updated_at: '2026-11-30T10:15:00.000Z',
      notes_ar: 'تكرار قيد عمولة بوابة بمبلغ ٦,٤٠٠ ج.م قيد الفحص.',
      notes_en: 'Duplicate gateway fee entry (6,400 EGP) under investigation.',
      checklist: [
        { label_ar: 'تصدير سجل البوابة الخام', label_en: 'Raw gateway log exported', done: true },
        { label_ar: 'عكس القيد المكرر بعد الاعتماد', label_en: 'Reverse duplicate entry after approval', done: false }
      ]
    },
    {
      id: 'OP-2050',
      type: 'booking',
      ref: 'BK-2026-1039',
      title_ar: 'إغلاق مالي لحجز عمرة المولد النبوي',
      title_en: 'Financial Close — Mawlid Umrah Booking',
      customer_id: 'CUST-1001',
      company_id: 'COMP-02',
      employee_id: 'ACC-EMP-01',
      amount: 88000,
      status: 'approved',
      priority: 'normal',
      sla_minutes_left: 200,
      timeframe: '90d',
      created_at: '2026-10-18T10:00:00.000Z',
      updated_at: '2026-10-19T14:20:00.000Z',
      notes_ar: 'مغلق ومطابق بالكامل بدون أي فروقات.',
      notes_en: 'Fully closed and reconciled with zero variance.',
      checklist: [
        { label_ar: 'اكتمال التحصيل', label_en: 'Collection completed', done: true },
        { label_ar: 'تسوية الشركة الشريكة', label_en: 'Partner company settled', done: true }
      ]
    }
  ];

  var DEFAULT_ANOMALIES = [
    {
      id: 'ANM-01',
      severity: 'amber',
      title_ar: 'طلب استرداد مرتفع القيمة يتجاوز سقف التفويض التلقائي',
      title_en: 'High-value refund exceeds auto-authorization cap',
      detail_ar: 'العملية REF-2026-312 بقيمة ١٥٢,٠٠٠ ج.م تتطلب اعتماد الإدارة العليا.',
      detail_en: 'Operation REF-2026-312 (152,000 EGP) requires Executive Admin approval.',
      op_id: 'OP-2046',
      resolved: false
    },
    {
      id: 'ANM-02',
      severity: 'amber',
      title_ar: 'تجاوز SLA في تحصيل قسط متأخر (#PAY-2026-8831)',
      title_en: 'SLA breach on overdue installment (#PAY-2026-8831)',
      detail_ar: 'تأخر التحصيل ٤٢ دقيقة عن نافذة المتابعة المحددة (٤٤,٠٠٠ ج.م).',
      detail_en: 'Collection exceeded SLA window by 42 min (44,000 EGP).',
      op_id: 'OP-2043',
      resolved: false
    },
    {
      id: 'ANM-03',
      severity: 'blue',
      title_ar: 'احتمال تكرار قيد رسوم بوابة الدفع (#PAY-2026-8804)',
      title_en: 'Possible duplicate gateway fee entry (#PAY-2026-8804)',
      detail_ar: 'فرق مطابقة بقيمة ٦,٤٠٠ ج.م في دفعة تسوية بوابة السداد.',
      detail_en: '6,400 EGP variance detected in gateway settlement batch.',
      op_id: 'OP-2049',
      resolved: false
    }
  ];

  var DEFAULT_ACTIVITIES = [
    {
      id: 'ACT-901',
      time_iso: '2026-11-30T11:42:00.000Z',
      actor_ar: 'يوسف عبد الرحمن',
      actor_en: 'Youssef Abdelrahman',
      action_ar: 'رفع تسوية شركة المناسك (#STL-2026-074) للاعتماد الإداري',
      action_en: 'Submitted Al-Manasek settlement (#STL-2026-074) for Admin approval',
      op_id: 'OP-2048',
      tone: 'blue'
    },
    {
      id: 'ACT-902',
      time_iso: '2026-11-30T11:25:00.000Z',
      actor_ar: 'مريم حسن الشاذلي',
      actor_en: 'Mariam Hassan El-Shazly',
      action_ar: 'تصعيد طلب الاسترداد #REF-2026-312 لموافقة المالك',
      action_en: 'Escalated refund request #REF-2026-312 for Owner approval',
      op_id: 'OP-2046',
      tone: 'amber'
    },
    {
      id: 'ACT-903',
      time_iso: '2026-11-30T11:20:00.000Z',
      actor_ar: 'مريم حسن الشاذلي',
      actor_en: 'Mariam Hassan El-Shazly',
      action_ar: 'إعادة العقد #MQ-CTR-2026-019 لاستكمال صورة الجواز',
      action_en: 'Returned contract #MQ-CTR-2026-019 for updated passport image',
      op_id: 'OP-2047',
      tone: 'amber'
    },
    {
      id: 'ACT-904',
      time_iso: '2026-11-30T09:32:00.000Z',
      actor_ar: 'يوسف عبد الرحمن',
      actor_en: 'Youssef Abdelrahman',
      action_ar: 'اعتماد سداد حجز #BK-2026-1045 (٧٦,٠٠٠ ج.م)',
      action_en: 'Approved payment for booking #BK-2026-1045 (76,000 EGP)',
      op_id: 'OP-2041',
      tone: 'navy'
    }
  ];

  var TREND_SERIES = {
    today: [
      { label_ar: '٠٩:٠٠', label_en: '09:00', ops: 12, sla: 96 },
      { label_ar: '١٠:٠٠', label_en: '10:00', ops: 19, sla: 93 },
      { label_ar: '١١:٠٠', label_en: '11:00', ops: 24, sla: 91 },
      { label_ar: '١٢:٠٠', label_en: '12:00', ops: 18, sla: 94 },
      { label_ar: '١٣:٠٠', label_en: '13:00', ops: 22, sla: 92 }
    ],
    '7d': [
      { label_ar: 'السبت', label_en: 'Sat', ops: 64, sla: 91 },
      { label_ar: 'الأحد', label_en: 'Sun', ops: 78, sla: 93 },
      { label_ar: 'الإثنين', label_en: 'Mon', ops: 85, sla: 90 },
      { label_ar: 'الثلاثاء', label_en: 'Tue', ops: 92, sla: 94 },
      { label_ar: 'الأربعاء', label_en: 'Wed', ops: 81, sla: 92 },
      { label_ar: 'الخميس', label_en: 'Thu', ops: 96, sla: 95 }
    ],
    '30d': [
      { label_ar: 'الأسبوع ١', label_en: 'Wk 1', ops: 310, sla: 89 },
      { label_ar: 'الأسبوع ٢', label_en: 'Wk 2', ops: 348, sla: 91 },
      { label_ar: 'الأسبوع ٣', label_en: 'Wk 3', ops: 392, sla: 93 },
      { label_ar: 'الأسبوع ٤', label_en: 'Wk 4', ops: 418, sla: 94 }
    ],
    '90d': [
      { label_ar: 'سبتمبر', label_en: 'Sep', ops: 1180, sla: 88 },
      { label_ar: 'أكتوبر', label_en: 'Oct', ops: 1340, sla: 91 },
      { label_ar: 'نوفمبر', label_en: 'Nov', ops: 1468, sla: 93 }
    ],
    all: [
      { label_ar: 'الربع ١', label_en: 'Q1', ops: 2890, sla: 87 },
      { label_ar: 'الربع ٢', label_en: 'Q2', ops: 3420, sla: 90 },
      { label_ar: 'الربع ٣', label_en: 'Q3', ops: 3988, sla: 93 }
    ]
  };

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.operations)) {
          return parsed;
        }
      }
    } catch (_) {}
    return {
      operations: deepClone(DEFAULT_OPERATIONS),
      anomalies: deepClone(DEFAULT_ANOMALIES),
      activities: deepClone(DEFAULT_ACTIVITIES),
      auditLog: []
    };
  }

  var state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function resetState() {
    state = {
      operations: deepClone(DEFAULT_OPERATIONS),
      anomalies: deepClone(DEFAULT_ANOMALIES),
      activities: deepClone(DEFAULT_ACTIVITIES),
      auditLog: []
    };
    saveState();
    return state;
  }

  function getEmployee(id) {
    return EMPLOYEES.find(function (e) { return e.id === id; }) || null;
  }

  function getCustomer(id) {
    return CUSTOMERS.find(function (c) { return c.id === id; }) || null;
  }

  function getCompany(id) {
    return COMPANIES.find(function (c) { return c.id === id; }) || null;
  }

  function getOperation(id) {
    return state.operations.find(function (o) { return o.id === id; }) || null;
  }

  function performOperationAction(opId, action, payload) {
    var op = getOperation(opId);
    if (!op) return null;
    var nowIso = new Date().toISOString();
    var note = (payload && payload.note) ? String(payload.note).trim() : '';

    if (action === 'approve') {
      op.status = 'approved';
      op.priority = 'normal';
      op.sla_minutes_left = Math.max(op.sla_minutes_left, 60);
      if (Array.isArray(op.checklist)) {
        op.checklist.forEach(function (c) { c.done = true; });
      }
      if (note) {
        op.notes_ar = note;
        op.notes_en = note;
      }
    } else if (action === 'return') {
      op.status = 'returned';
      if (note) {
        op.notes_ar = note;
        op.notes_en = note;
      }
    } else if (action === 'escalate') {
      op.status = 'escalated';
      op.priority = 'sla_breach';
      if (note) {
        op.notes_ar = note;
        op.notes_en = note;
      }
    } else if (action === 'reassign' && payload && payload.employeeId) {
      op.employee_id = payload.employeeId;
    }

    op.updated_at = nowIso;

    var emp = getEmployee(op.employee_id);
    var actionLabels = {
      approve: { ar: 'اعتماد العملية ' + op.ref, en: 'Approved operation ' + op.ref, tone: 'navy' },
      return: { ar: 'إعادة العملية ' + op.ref + ' للمراجعة', en: 'Returned operation ' + op.ref + ' for revision', tone: 'amber' },
      escalate: { ar: 'تصعيد العملية ' + op.ref + ' للإدارة العليا', en: 'Escalated operation ' + op.ref + ' to Executive Admin', tone: 'amber' },
      reassign: {
        ar: 'إعادة إسناد ' + op.ref + ' إلى ' + (emp ? emp.name_ar : op.employee_id),
        en: 'Reassigned ' + op.ref + ' to ' + (emp ? emp.name_en : op.employee_id),
        tone: 'blue'
      }
    };
    var meta = actionLabels[action] || { ar: 'تحديث ' + op.ref, en: 'Updated ' + op.ref, tone: 'blue' };

    state.activities.unshift({
      id: 'ACT-' + Date.now(),
      time_iso: nowIso,
      actor_ar: 'مدير النظام (أنت)',
      actor_en: 'System Admin (You)',
      action_ar: meta.ar + (note ? ' — ' + note : ''),
      action_en: meta.en + (note ? ' — ' + note : ''),
      op_id: op.id,
      tone: meta.tone
    });

    state.auditLog.unshift({
      id: 'AUD-' + Date.now(),
      time_iso: nowIso,
      op_id: op.id,
      ref: op.ref,
      action: action,
      note: note
    });

    if (action === 'approve') {
      state.anomalies.forEach(function (a) {
        if (a.op_id === op.id) a.resolved = true;
      });
    }

    saveState();
    return op;
  }

  function createOperationTask(input) {
    var nowIso = new Date().toISOString();
    var nextNum = 2051 + state.operations.length;
    var id = 'OP-' + nextNum;
    var prefixMap = {
      booking: 'BK-2026-',
      contract: 'MQ-CTR-2026-',
      refund: 'REF-2026-',
      trip_change: 'CHG-2026-',
      payment: 'PAY-2026-',
      settlement: 'STL-2026-'
    };
    var prefix = prefixMap[input.type] || 'OP-2026-';
    var newOp = {
      id: id,
      type: input.type || 'booking',
      ref: prefix + (100 + state.operations.length),
      title_ar: input.title || 'مهمة حسابات جديدة',
      title_en: input.title || 'New Accounts Task',
      customer_id: input.customerId || 'CUST-1001',
      company_id: input.companyId || 'COMP-01',
      employee_id: input.employeeId || 'ACC-EMP-01',
      amount: Number(input.amount) || 0,
      status: 'pending',
      priority: input.priority || 'normal',
      sla_minutes_left: input.priority === 'due_soon' ? 30 : 120,
      timeframe: 'today',
      created_at: nowIso,
      updated_at: nowIso,
      notes_ar: input.note || 'مهمة مضافة من لوحة الحسابات الإدارية.',
      notes_en: input.note || 'Task created from Admin Accounts Dashboard.',
      checklist: [
        { label_ar: 'مراجعة المستندات المرفقة', label_en: 'Review attached documents', done: false },
        { label_ar: 'اعتماد القيد المالي', label_en: 'Approve financial entry', done: false }
      ]
    };
    state.operations.unshift(newOp);
    state.activities.unshift({
      id: 'ACT-' + Date.now(),
      time_iso: nowIso,
      actor_ar: 'مدير النظام (أنت)',
      actor_en: 'System Admin (You)',
      action_ar: 'إنشاء مهمة جديدة ' + newOp.ref,
      action_en: 'Created new task ' + newOp.ref,
      op_id: newOp.id,
      tone: 'blue'
    });
    saveState();
    return newOp;
  }

  function resolveAnomaly(anomalyId) {
    var item = state.anomalies.find(function (a) { return a.id === anomalyId; });
    if (!item) return null;
    item.resolved = true;
    state.activities.unshift({
      id: 'ACT-' + Date.now(),
      time_iso: new Date().toISOString(),
      actor_ar: 'مدير النظام (أنت)',
      actor_en: 'System Admin (You)',
      action_ar: 'معالجة التنبيه التشغيلي: ' + item.title_ar,
      action_en: 'Resolved operational alert: ' + item.title_en,
      op_id: item.op_id,
      tone: 'navy'
    });
    saveState();
    return item;
  }

  function simulateLiveTick() {
    var emp = EMPLOYEES[Math.floor(Math.random() * 2)];
    var nowIso = new Date().toISOString();
    state.activities.unshift({
      id: 'ACT-' + Date.now(),
      time_iso: nowIso,
      actor_ar: emp.name_ar,
      actor_en: emp.name_en,
      action_ar: 'تحديث تلقائي: التحقق من مطابقة الدفعة الجارية (محاكاة)',
      action_en: 'Auto-sync: Verified active batch reconciliation (Simulated)',
      op_id: 'OP-2042',
      tone: 'slate'
    });
    if (state.activities.length > 24) state.activities.length = 24;
    saveState();
    return state.activities[0];
  }

  window.AdminAccountsData = {
    getEmployees: function () { return EMPLOYEES; },
    getCompanies: function () { return COMPANIES; },
    getCustomers: function () { return CUSTOMERS; },
    getOperations: function () { return state.operations; },
    getAnomalies: function () { return state.anomalies; },
    getActivities: function () { return state.activities; },
    getAuditLog: function () { return state.auditLog; },
    getTrendSeries: function (range) { return TREND_SERIES[range] || TREND_SERIES.today; },
    getEmployee: getEmployee,
    getCustomer: getCustomer,
    getCompany: getCompany,
    getOperation: getOperation,
    performOperationAction: performOperationAction,
    createOperationTask: createOperationTask,
    resolveAnomaly: resolveAnomaly,
    simulateLiveTick: simulateLiveTick,
    resetState: resetState
  };
})();
