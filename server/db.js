/**
 * MIQAT PLATFORM - DATA LAYER (compatibility layer)
 *
 * Every function below keeps the name and the return shape that server.js and
 * the pages already use. Inside, it talks to the v2 tables through
 * server/repos/*. No route handler contains SQL; no page sees a table.
 *
 * Money crosses this boundary in PIASTRES (integers). The UI divides by 100.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const database = require('./database');
const identity = require('./repos/identityRepo');
const companiesRepo = require('./repos/companiesRepo');
const catalog = require('./repos/catalogRepo');
const bookingsRepo = require('./repos/bookingsRepo');
const contractsRepo = require('./repos/contractsRepo');
const gatewayFees = require('./gatewayFees');
const money = require('./repos/moneyRepo');
const commissions = require('./repos/commissionRepo');
const crm = require('./repos/crmRepo');
const ops = require('./repos/opsRepo');
const liveFeed = require('./repos/liveFeedRepo');
const { createSalesRepository, seedProgramChangelog } = require('./salesCrmRepo');

const db = database.db;
const nowIso = database.nowIso;

// The gateway fee rates live in app_settings so they can be changed without a
// deploy. Write the defaults once on a database that predates them.
try { gatewayFees.seedDefaultRates(); } catch (err) { /* settings table not ready */ }

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------
const { OPEN_APPLICATION_STATUSES } = require('./applicationStatuses');
function normalizePhone(raw) {
  if (!raw) return '';
  const arabicNumerals = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  let cleaned = String(raw).trim();
  for (let i = 0; i < 10; i++) cleaned = cleaned.replace(new RegExp(arabicNumerals[i], 'g'), String(i));
  cleaned = cleaned.replace(/[^0-9+]/g, '');
  if (cleaned.startsWith('+20')) cleaned = '0' + cleaned.substring(3);
  else if (cleaned.startsWith('0020') && cleaned.length === 14) cleaned = '0' + cleaned.substring(4);
  else if (cleaned.startsWith('20') && cleaned.length === 12) cleaned = '0' + cleaned.substring(2);
  return cleaned;
}

const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64, SCRYPT_OPTIONS).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, storedHash) {
  if (!password || !salt || !storedHash) return false;
  const computed = crypto.scryptSync(String(password), salt, 64, SCRYPT_OPTIONS).toString('hex');
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(String(storedHash), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function validatePasswordPolicy(password) {
  const value = String(password || '');
  if (value.length < 9) return { valid: false, error: 'PASSWORD_TOO_SHORT' };
  if (!/[a-zA-Z]/.test(value)) return { valid: false, error: 'PASSWORD_MISSING_LETTER' };
  if (!/[0-9]/.test(value)) return { valid: false, error: 'PASSWORD_MISSING_NUMBER' };
  if (!/[^a-zA-Z0-9\s]/.test(value)) return { valid: false, error: 'PASSWORD_MISSING_SPECIAL' };
  return { valid: true };
}

function formatEgp(piastres) {
  if (piastres === null || piastres === undefined) return '';
  const pounds = Math.round(piastres / 100);
  return String(pounds).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function mapApplicationStatus(status) {
  if (!status) return null;
  // A licence review is its own state, not an ordinary pending review: it waits on
  // the Super Admin and must not read as something that could still resolve itself.
  if (status === 'license_review') return 'license_review';
  if (['submitted', 'under_review', 'needs_information', 'resubmitted'].includes(status)) return 'pending_review';
  return status;
}

function mapRequestStatusOut(status) {
  if (status === 'new') return 'Pending Assignment';
  return status;
}

function mapRequestStatusIn(status) {
  if (!status) return undefined;
  if (status === 'Pending Assignment') return 'new';
  const allowed = ['new', 'assigned', 'contacted', 'qualified', 'opportunity', 'booking_in_progress',
                   'booked', 'completed', 'lost', 'cancelled'];
  return allowed.includes(status) ? status : 'assigned';
}

// ---------------------------------------------------------------------------
// shapes handed back to the pages (legacy field names, piastres kept separate)
// ---------------------------------------------------------------------------
function shapeUser(row) {
  if (!row) return null;
  const person = row.person_id ? identity.getPerson(row.person_id) : null;
  const company = companiesRepo.getCompanyOfUser(row.id);
  const application = person ? companiesRepo.getLatestApplicationForPerson(person.id) : null;
  const agreement = company ? companiesRepo.getCompanyAgreement(company.id) : null;
  const staff = companiesRepo.getStaffProfile(row.id);
  const role = identity.getRole(row.role);
  return {
    id: row.id,
    person_id: row.person_id,
    name: row.name || (person ? person.full_name : ''),
    name_en: row.name_en || null,
    phone: row.phone,
    email: row.email || (person ? person.email : null),
    governorate: row.governorate || (person ? person.governorate : null),
    role: row.role,
    status: row.status,
    // The explicit creation grant: 1 only when the Super Admin set it on this
    // account. The tier itself needs no flag, so the screen reads both.
    can_create_accounts: Number(row.can_create_accounts || 0) === 1,
    permissions: role ? role.permissions : [],
    company_id: company ? company.id : null,
    company_name: company ? company.name_ar : null,
    company_name_en: company ? company.name_en : null,
    responsible_person: company ? company.responsible_person : null,
    license_number: company ? company.license_number : null,
    address: company ? company.address : null,
    whatsapp: company ? company.whatsapp : (staff ? staff.whatsapp : null),
    commercial_registry: company ? company.commercial_registry : null,
    partnership_level: company ? company.partnership_level : null,
    contract_status: agreement ? agreement.status : (row.role === 'new_company' ? 'pending' : null),
    contract_ref: agreement ? (agreement.contract_number || agreement.id) : null,
    contract_start: agreement ? agreement.effective_from : null,
    contract_end: agreement ? agreement.effective_to : null,
    contract_signed_at: agreement ? agreement.signed_at : null,
    application_status: application ? mapApplicationStatus(application.status) : null,
    application_submitted_at: application ? application.submitted_at : null,
    application_notes: application ? application.notes : null,
    employee_code: staff ? staff.employee_code : null,
    department_ar: staff ? staff.department_ar : null,
    department_en: staff ? staff.department_en : null,
    role_title_ar: staff ? staff.role_title_ar : null,
    role_title_en: staff ? staff.role_title_en : null,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    // internal only: server.js verifies the password with these two.
    // buildSafeUserPayload() strips them before anything leaves the server.
    password_salt: row.password_salt,
    password_hash: row.password_hash
  };
}

function shapeProgram(row) {
  const details = row.details || {};
  const pricing = catalog.getCurrentPricing(row.id);
  const offer = pricing ? pricing.offer : null;
  const trip = pricing ? pricing.trip : null;
  const pricePiastres = offer ? offer.price_per_person_piastres : null;
  return {
    id: row.id,
    category: details.legacy_category || row.category,
    trip_type: row.category,
    title_ar: row.title_ar,
    title_en: row.title_en,
    season_ar: details.season_ar || '',
    season_en: details.season_en || '',
    duration_ar: details.duration_ar || (row.duration_days ? row.duration_days + ' يوم' : ''),
    duration_en: details.duration_en || (row.duration_days ? row.duration_days + ' days' : ''),
    hotel_tier_ar: details.hotel_tier_ar || row.hotel_tier || '',
    hotel_tier_en: details.hotel_tier_en || row.hotel_tier || '',
    proximity_ar: details.proximity_ar || '',
    proximity_en: details.proximity_en || '',
    transport_ar: details.transport_ar || row.transport || '',
    transport_en: details.transport_en || row.transport || '',
    price_indicative_ar: details.price_indicative_ar || formatEgp(pricePiastres),
    price_indicative_en: details.price_indicative_en || formatEgp(pricePiastres),
    price_verified: pricePiastres !== null ? 1 : 0,
    price_piastres: pricePiastres,
    image_url: row.image_url || '',
    badge_ar: row.badge_ar || null,
    badge_en: row.badge_en || null,
    description_ar: row.description_ar || '',
    description_en: row.description_en || '',
    features_json: row.includes_json,
    features: row.includes || [],
    sort_order: row.sort_order,
    company_id: row.company_id,
    trip_id: trip ? trip.id : null,
    offer_id: offer ? offer.id : null,
    status: row.status
  };
}

function shapeRequest(row) {
  if (!row) return null;
  const person = identity.getPerson(row.person_id);
  const program = row.program_id ? catalog.getProgram(row.program_id) : null;
  const assignee = crm.getAssignee(row.id);
  const owner = person ? identity.getByPersonId(person.id) : null;
  const audit = identity.listAuditForEntity('request', row.id).map(a => ({
    timestamp: a.created_at,
    action: a.action,
    actor: a.actor_role || 'System',
    details: a.reason || ''
  }));
  return {
    id: row.reference || row.id,
    request_id: row.id,
    reference: row.reference,
    customer_id: owner ? owner.id : null,
    customer_name: person ? person.full_name : '',
    customer_phone: person ? person.phone : '',
    customer_email: person ? person.email : null,
    customer_governorate: person ? person.governorate : null,
    program_id: row.program_id,
    program_name: program ? program.title_ar : null,
    program_category: program ? (program.details.legacy_category || program.category) : null,
    status: mapRequestStatusOut(row.status),
    assigned_employee: assignee ? assignee.employee_name : null,
    notes: row.notes,
    whatsapp_status: row.whatsapp_status,
    whatsapp_recipient: row.whatsapp_recipient,
    created_at: row.created_at,
    updated_at: row.updated_at,
    audit_log: audit
  };
}

// ---------------------------------------------------------------------------
// seeding (idempotent, runs at every boot)
// ---------------------------------------------------------------------------
const SEED_PRICES_PIASTRES = {
  umrah_economy: 3300000,
  umrah_premium: 6200000,
  umrah_vip: 9500000,
  umrah_ramadan: 4800000,
  hajj_tourist: 12000000,
  hajj_vip: 25000000,
  hajj_lottery: 9000000
};

function seedSkip(label, envName) {
  console.warn('[seed] ' + label + ' skipped: ' + envName + ' missing in .env');
}

function seedCompanies() {
  if (companiesRepo.getCompany('comp_aldorra_01')) return;
  companiesRepo.createCompany({
    id: 'comp_aldorra_01',
    nameAr: 'شركة الدرة للسياحة',
    nameEn: 'AL DORRA TRAVEL',
    licenseNumber: '47852',
    commercialRegistry: 'CR-104928',
    responsiblePerson: 'محمد سعيد',
    phone: '01156379990',
    email: 'aldorra@gmail.com',
    whatsapp: '01156379990',
    governorate: 'الجيزة',
    address: 'شارع الهرم، الجيزة، مصر',
    status: 'active',
    defaultDepositPercent: 30,
    partnershipLevel: 'platinum'
  });
  markDemoRows('companies', 'comp_aldorra_01');
  const agreement = companiesRepo.createAgreement({
    id: 'agr_aldorra_company',
    companyId: 'comp_aldorra_01',
    scope: 'company',
    title: 'اتفاق الشركة - الدرة للسياحة',
    contractNumber: 'MQ-CTR-2025-084',
    status: 'active',
    effectiveFrom: '2025-01-01',
    effectiveTo: '2026-12-31',
    signedAt: '2024-12-20'
  });
  markDemoRows('agreements', agreement.id);
  const rule = companiesRepo.addCommissionRule({
    agreementId: agreement.id,
    rateBp: 500,
    effectiveFrom: '2025-01-01',
    effectiveTo: '2026-12-31'
  });
  if (rule && rule.id) markDemoRows('agreement_commission_rules', rule.id);
  markDemoRowsWhere('agreement_history', 'agreement_id = ?', agreement.id);
}

function seedPrograms() {
  if (catalog.listPrograms().length > 0) return;
  const catalogPath = path.join(__dirname, 'seed-catalog.json');
  if (!fs.existsSync(catalogPath)) return;
  const rows = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  for (const item of rows) {
    const price = SEED_PRICES_PIASTRES[item.id] || 0;
    const program = catalog.createProgram({
      id: item.id,
      companyId: 'comp_aldorra_01',
      category: item.trip_type,
      tier: item.id.includes('vip') ? 'vip' : (item.id.includes('premium') ? 'premium' : 'economy'),
      titleAr: item.title_ar,
      titleEn: item.title_en,
      descriptionAr: item.description_ar,
      descriptionEn: item.description_en,
      hotelTier: item.hotel_tier_en,
      transport: item.transport_en,
      includes: JSON.parse(item.features_json || '[]'),
      imageUrl: item.image_url,
      badgeAr: item.badge_ar,
      badgeEn: item.badge_en,
      sortOrder: item.sort_order,
      status: 'active',
      details: {
        legacy_category: item.category,
        season_ar: item.season_ar,
        season_en: item.season_en,
        duration_ar: item.duration_ar,
        duration_en: item.duration_en,
        hotel_tier_ar: item.hotel_tier_ar,
        hotel_tier_en: item.hotel_tier_en,
        proximity_ar: item.proximity_ar,
        proximity_en: item.proximity_en,
        transport_ar: item.transport_ar,
        transport_en: item.transport_en,
        price_indicative_ar: item.price_indicative_ar,
        price_indicative_en: item.price_indicative_en,
        price_verified: item.price_verified
      }
    });
    const departure = new Date();
    departure.setDate(departure.getDate() + 60);
    const back = new Date(departure);
    back.setDate(back.getDate() + 14);
    markDemoRows('programs', program.id);
    const trip = catalog.createTrip({
      programId: program.id,
      code: program.id.toUpperCase() + '-2027',
      departureDate: departure.toISOString().slice(0, 10),
      returnDate: back.toISOString().slice(0, 10),
      capacity: 40,
      status: 'open'
    });
    markDemoRows('trips', trip.id);
    const offer = catalog.createOffer({
      tripId: trip.id,
      pricePerPersonPiastres: price,
      validFrom: '2025-01-01',
      status: 'active'
    });
    if (offer && offer.id) markDemoRows('offers', offer.id);
  }
}

/**
 * The administrator, from .env. A fresh install used to have five accounts and
 * no administrator at all, because the only way to make one was the bootstrap
 * CLI; copying .env.example and starting the server has to be enough.
 */
function seedAdminAccount() {
  const phone = process.env.MIQAT_ADMIN_PHONE || '01156379995';
  const password = process.env.MIQAT_ADMIN_PASSWORD;
  if (!password) { seedSkip('administrator account ' + phone, 'MIQAT_ADMIN_PASSWORD'); return; }
  const cleanPhone = normalizePhone(phone);
  const existing = identity.findByPhone(cleanPhone);
  if (existing) {
    if (existing.role === 'admin' || existing.role === 'super_admin') return;
    console.warn('[seed] administrator ' + cleanPhone + ' skipped: that phone belongs to a ' + existing.role + ' account');
    return;
  }
  const adminUser = provisionAdminUser({
    phone: cleanPhone,
    password,
    name: process.env.MIQAT_ADMIN_NAME || 'مدير النظام المعتمد',
    email: process.env.MIQAT_ADMIN_EMAIL || 'admin@miqat.test',
    role: 'super_admin'
  });
  // The administrator is the operator who installed this, not demo content: the
  // account is built from MIQAT_ADMIN_PASSWORD. Neither its user row nor its
  // person row is flagged. The five test-account seeds below stay flagged.
  console.log('[seed] administrator account ' + cleanPhone);
}

function seedTestCustomer() {
  const phone = '01156379992';
  if (identity.findByPhone(phone)) return;
  const password = process.env.TEST_CUSTOMER_PASSWORD;
  if (!password) { seedSkip('customer account 01156379992', 'TEST_CUSTOMER_PASSWORD'); return; }
  const person = identity.ensurePerson({
    fullName: 'أحمد محمود الشريف (حساب العميل التجريبي)',
    phone,
    email: 'ahmed.customer@miqat.test',
    governorate: 'cairo'
  });
  const { salt, hash } = hashPassword(password);
  markDemoRows('persons', person.id);
  identity.createUser({
    id: 'usr_cust_01156379992', personId: person.id,
    name: 'أحمد محمود الشريف (حساب العميل التجريبي)', phone,
    email: 'ahmed.customer@miqat.test', governorate: 'cairo', role: 'customer', salt, hash
  });
  markDemoRows('users', 'usr_cust_01156379992');
}

function seedTestCompany() {
  const phone = '01156379990';
  if (identity.findByPhone(phone)) return;
  const password = process.env.TEST_COMPANY_PASSWORD;
  if (!password) { seedSkip('company account 01156379990', 'TEST_COMPANY_PASSWORD'); return; }
  const person = identity.ensurePerson({
    fullName: 'شركة الدرة للسياحة', phone, email: 'aldorra@gmail.com', governorate: 'الجيزة'
  });
  const { salt, hash } = hashPassword(password);
  markDemoRows('persons', person.id);
  const user = identity.createUser({
    id: 'usr_comp_01156379990', personId: person.id,
    name: 'شركة الدرة للسياحة', nameEn: 'AL DORRA TRAVEL', phone,
    email: 'aldorra@gmail.com', governorate: 'الجيزة', role: 'company', salt, hash
  });
  markDemoRows('users', user.id);
  companiesRepo.linkUserToCompany('comp_aldorra_01', user.id, 'owner', 1);
  markDemoRowsWhere('company_users', 'user_id = ?', user.id);
}

function seedNewCompanyTestAccount() {
  const phone = '01156379991';
  if (identity.findByPhone(phone)) return;
  const password = process.env.TEST_NEW_COMPANY_PASSWORD;
  if (!password) { seedSkip('new company account 01156379991', 'TEST_NEW_COMPANY_PASSWORD'); return; }
  const person = identity.ensurePerson({
    fullName: 'شركة تجريبية جديدة (قيد المراجعة)', phone,
    email: 'newpartner.test@miqat.test', governorate: 'cairo'
  });
  const { salt, hash } = hashPassword(password);
  markDemoRows('persons', person.id);
  const user = identity.createUser({
    id: 'usr_newcomp_01156379991', personId: person.id,
    name: 'شركة تجريبية جديدة (قيد المراجعة)', nameEn: 'New Test Travel Agency', phone,
    email: 'newpartner.test@miqat.test', governorate: 'cairo', role: 'new_company', salt, hash,
    status: 'pending_review', createdAt: '2026-11-01T10:00:00.000Z'
  });
  markDemoRows('users', user.id);
  const application = companiesRepo.createApplication({
    applicantPersonId: person.id,
    proposedNameAr: 'شركة تجريبية جديدة',
    proposedNameEn: 'New Test Travel Agency',
    responsiblePerson: 'مقدم الطلب (حساب تجريبي)',
    phone,
    email: 'newpartner.test@miqat.test',
    status: 'submitted',
    notes: 'طلب شراكة جديد قيد المراجعة الإدارية والتحقق من المستندات',
    submittedAt: '2026-11-01T10:00:00.000Z'
  });
  if (application && application.id) markDemoRows('company_applications', application.id);
  return user;
}

function seedAccountsEmployeeTestAccount() {
  const phone = '01156379993';
  if (identity.findByPhone(phone)) return;
  const password = process.env.TEST_ACCOUNTS_EMPLOYEE_PASSWORD;
  if (!password) { seedSkip('accounts account 01156379993', 'TEST_ACCOUNTS_EMPLOYEE_PASSWORD'); return; }
  const person = identity.ensurePerson({
    fullName: 'أحمد صبري - إدارة الحسابات المالية', phone,
    email: 'ahmed-employee-Financial-accounts', governorate: 'cairo'
  });
  const { salt, hash } = hashPassword(password);
  markDemoRows('persons', person.id);
  const user = identity.createUser({
    id: 'usr_acc_01156379993', personId: person.id,
    name: 'أحمد صبري - إدارة الحسابات المالية', nameEn: 'Ahmed Sabry - Financial Accounts', phone,
    email: 'ahmed-employee-Financial-accounts', governorate: 'cairo', role: 'accounts_employee', salt, hash
  });
  markDemoRows('users', user.id);
  companiesRepo.upsertStaffProfile({
    userId: user.id,
    employeeCode: 'ACC-2026-001',
    departmentAr: 'إدارة الحسابات المالية والتسويات',
    departmentEn: 'Financial Accounts & Settlements',
    roleTitleAr: 'مسؤول الحسابات المالية',
    roleTitleEn: 'Financial Accounts Officer',
    whatsapp: phone
  });
  markDemoRowsWhere('staff_profiles', 'user_id = ?', user.id);
}

function seedSalesEmployeeFromEnv() {
  if (!process.env.MIQAT_SALES_PASSWORD) { seedSkip('sales account 01156379994', 'MIQAT_SALES_PASSWORD'); return; }
  const phone = normalizePhone(process.env.MIQAT_SALES_PHONE || '01156379994');
  if (identity.findByPhone(phone)) return;
  try {
    const res = salesRepo.provisionSalesEmployee({
      email: process.env.MIQAT_SALES_EMAIL || 'sales@miqat.test',
      phone,
      password: process.env.MIQAT_SALES_PASSWORD,
      nameAr: process.env.MIQAT_SALES_NAME_AR || 'أحمد صبري',
      nameEn: process.env.MIQAT_SALES_NAME_EN || 'Ahmed Sabry'
    });
    // The sales repo creates the login; give it a person too, so every user row
    // has a person row behind it, exactly like the accounts and admin wizards.
    if (res && res.user) {
      const personId = ensureProfileForUser(identity.getById(res.user.id));
      markDemoRows('users', res.user.id);
      if (personId) markDemoRows('persons', personId);
      // The employee's presence row is a seeded row too: the provisioning creates
      // it so availability can be recorded at all, and the demo seed owns it.
      markDemoRowsWhere('staff_profiles', 'user_id = ?', res.user.id);
      const empRow = db.prepare('SELECT id FROM sales_employees WHERE user_id = ?').get(res.user.id);
      const empId = (res.employee && res.employee.id) || (empRow && empRow.id);
      markDemoRows('sales_employees', empId);
      // The demo block is planted here, by the seed that creates the demo
      // employee, not by the repo: creating or reading a sales employee must not
      // invent customers behind the operator's back.
      if (empId) {
        try { salesRepo.seedDemoDataFor(empId); } catch (err) { console.warn('[seed] sales demo block:', err.message); }
      }
    }
  } catch (err) {
    console.warn('[seed] sales employee:', err.message);
  }
}

// ---------------------------------------------------------------------------
// users, sessions, roles, audit
// ---------------------------------------------------------------------------
function ensureProfileForUser(user) {
  if (!user || !user.id) return null;
  const row = identity.getById(user.id);
  if (!row) return null;
  if (row.person_id) return row.person_id;
  const person = identity.ensurePerson({
    fullName: row.name, phone: row.phone, email: row.email, governorate: row.governorate
  });
  identity.updateUser(row.id, { person_id: person.id });
  return person.id;
}

function getUserByPhoneOrEmail(identifier) {
  if (!identifier) return null;
  const clean = String(identifier).trim();
  const normalized = normalizePhone(clean);
  let row = identity.findByPhone(clean) || identity.findByPhone(normalized);
  if (!row && clean.includes('@')) row = identity.findByPhoneOrEmail(clean);
  return row ? shapeUser(row) : null;
}

function getUserById(id) {
  if (!id) return null;
  let row = identity.getById(id);
  if (!row && id === 'comp_aldorra_01') row = identity.findByPhone('01156379990');
  return row ? shapeUser(row) : null;
}

function getRoleRecord(roleId) {
  return identity.getRole(roleId);
}

function checkPhoneOrEmailExists(phone, email, excludeUserId) {
  if (phone) {
    const cleanPhone = normalizePhone(phone);
    if (identity.phoneExists(cleanPhone, excludeUserId)) return { conflict: 'phone' };
  }
  if (email && String(email).trim()) {
    if (identity.emailExists(String(email).trim(), excludeUserId)) return { conflict: 'email' };
  }
  return null;
}

function updateUserProfile(userId, { phone, email } = {}) {
  const user = getUserById(userId);
  if (!user) throw new Error('USER_NOT_FOUND');
  const newPhone = phone !== undefined ? normalizePhone(phone) : user.phone;
  const newEmail = email !== undefined ? (email && String(email).trim() ? String(email).trim() : null) : user.email;
  identity.updateUser(user.id, { phone: newPhone, email: newEmail });
  if (user.person_id) identity.updatePerson(user.person_id, { phone: newPhone, email: newEmail });
  return getUserById(user.id);
}

function updateCompanyProfile(userId, { responsible_person, phone, whatsapp, email, governorate, address } = {}) {
  const user = getUserById(userId);
  if (!user) throw new Error('COMPANY_NOT_FOUND');
  const company = companiesRepo.getCompanyOfUser(user.id);
  if (!company) throw new Error('COMPANY_NOT_FOUND');
  const patch = {};
  if (responsible_person !== undefined) patch.responsible_person = String(responsible_person).trim();
  if (phone !== undefined) patch.phone = normalizePhone(phone);
  if (whatsapp !== undefined) patch.whatsapp = whatsapp ? normalizePhone(whatsapp) : null;
  if (email !== undefined) patch.email = email && String(email).trim() ? String(email).trim().toLowerCase() : null;
  if (governorate !== undefined) patch.governorate = String(governorate).trim();
  if (address !== undefined) patch.address = String(address).trim();
  companiesRepo.updateCompany(company.id, patch);
  return getUserById(user.id);
}

function createUser({ name, phone, email, governorate, password, role = 'customer' }) {
  const cleanPhone = normalizePhone(phone);
  const person = identity.ensurePerson({ fullName: name, phone: cleanPhone, email, governorate });
  const { salt, hash } = hashPassword(password);
  const row = identity.createUser({
    personId: person.id, name: String(name).trim(), phone: cleanPhone,
    email: email ? String(email).trim() : null, governorate: governorate || null, role, salt, hash
  });
  return getUserById(row.id);
}

function createSession(userId, meta = {}) {
  const token = 'mqt_sess_' + crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + 1000 * 60 * 60 * 24 * 30;
  identity.createSession(userId, {
    token, expiresAt, ipAddress: meta.ipAddress || null, userAgent: meta.userAgent || null
  });
  return { token, expiresAt };
}

function getUserBySessionToken(token) {
  if (!token) return null;
  const session = identity.getSession(token);
  if (!session) return null;
  if (session.expires_at < Date.now()) {
    identity.deleteSession(token);
    return null;
  }
  const user = getUserById(session.user_id);
  if (!user) return null;
  const status = String(user.status || 'active').toLowerCase();
  if (['suspended', 'disabled', 'blocked', 'rejected'].includes(status)) return null;
  identity.touchSession(token);
  return user;
}

function deleteSession(token) {
  identity.deleteSession(token);
}

function recordAuditLog({ actorUserId = null, actorRole = null, targetUserId = null, action,
                          status = 'success', ipAddress = null, userAgent = null, details = null }) {
  if (!action) return null;
  return identity.recordAudit({
    actorUserId, actorRole, action,
    entityType: 'account', entityId: targetUserId,
    reason: details ? (typeof details === 'string' ? details : JSON.stringify(details)) : null,
    ipAddress, userAgent
  });
}

function getUserSessions(userId, currentToken = null) {
  return identity.listSessions(userId)
    .filter(s => !s.expires_at || s.expires_at > Date.now())
    .map((s, idx) => ({
      id: 'SES-' + (idx + 1),
      isCurrent: Boolean(currentToken && s.token === currentToken),
      // Nothing is invented here: a row with no address or agent reports null and
      // the page says «غير معروف» rather than naming a browser that never was.
      ipAddress: s.ip_address || null,
      userAgent: s.user_agent || null,
      lastSeenAt: s.last_seen_at || s.created_at,
      createdAt: s.created_at
    }));
}

function terminateOtherUserSessions(userId, currentToken) {
  const changes = identity.deleteOtherSessions(userId, currentToken);
  return { terminatedCount: typeof changes === 'number' ? changes : 0 };
}

function changeUserPassword(userId, currentPassword, newPassword, keepSessionToken = null) {
  const row = identity.getById(userId);
  if (!row) throw new Error('USER_NOT_FOUND');
  if (currentPassword !== undefined && currentPassword !== null) {
    if (!verifyPassword(currentPassword, row.password_salt, row.password_hash)) {
      throw new Error('INVALID_CURRENT_PASSWORD');
    }
  }
  const policy = validatePasswordPolicy(newPassword);
  if (!policy.valid) throw new Error(policy.error);
  const { salt, hash } = hashPassword(newPassword);
  identity.updateUser(userId, { password_salt: salt, password_hash: hash, must_change_password: 0 });
  identity.deleteOtherSessions(userId, keepSessionToken);
  return true;
}

function createPasswordResetRequest(identifier) {
  const user = getUserByPhoneOrEmail(identifier);
  if (!user) return { found: false };
  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = Date.now() + 15 * 60 * 1000;
  identity.createPasswordReset({ userId: user.id, tokenHash, channel: 'internal', expiresAt });
  recordAuditLog({ actorUserId: user.id, actorRole: user.role, targetUserId: user.id, action: 'PASSWORD_RESET_REQUESTED' });
  return { found: true, userId: user.id, expiresAt, token: rawToken };
}

function resetPasswordWithToken(rawToken, newPassword) {
  const tokenHash = crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
  const reset = identity.getPasswordResetByHash(tokenHash);
  if (!reset || reset.used_at || reset.expires_at < Date.now()) throw new Error('RESET_TOKEN_INVALID_OR_EXPIRED');
  const policy = validatePasswordPolicy(newPassword);
  if (!policy.valid) throw new Error(policy.error);
  const { salt, hash } = hashPassword(newPassword);
  identity.updateUser(reset.user_id, { password_salt: salt, password_hash: hash });
  identity.consumePasswordReset(reset.id);
  identity.deleteUserSessions(reset.user_id);
  recordAuditLog({ actorUserId: reset.user_id, actorRole: 'user', targetUserId: reset.user_id,
                   action: 'PASSWORD_RESET_COMPLETED' });
  return true;
}

function provisionAdminUser({ phone, password, name = 'مدير النظام المعتمد', email = 'admin@miqat.test', resetPassword = false, role = 'admin' }) {
  // The owner account the seed installs holds the top tier, so the tier exists in
  // a fresh database. Any other administrator is created as a regular admin.
  if (!phone || !password) throw new Error('ADMIN_PROVISION_MISSING_CREDENTIALS');
  const cleanPhone = normalizePhone(phone);
  const existing = identity.findByPhone(cleanPhone);
  if (existing) {
    if (resetPassword) {
      const { salt, hash } = hashPassword(password);
      identity.updateUser(existing.id, { role, status: 'active', password_salt: salt, password_hash: hash });
      identity.deleteUserSessions(existing.id);
    } else if (existing.role !== 'admin' && existing.role !== 'super_admin') {
      throw new Error('PHONE_CONFLICT_NON_ADMIN:' + existing.id);
    }
    return getUserById(existing.id);
  }
  const person = identity.ensurePerson({ fullName: name, phone: cleanPhone, email, governorate: 'cairo' });
  const { salt, hash } = hashPassword(password);
  const row = identity.createUser({
    personId: person.id, name, nameEn: 'System Administrator', phone: cleanPhone,
    email, governorate: 'cairo', role, salt, hash
  });
  recordAuditLog({ actorUserId: row.id, actorRole: 'system', targetUserId: row.id, action: 'ADMIN_PROVISIONED', details: { phone: cleanPhone } });
  return getUserById(row.id);
}

// ---------------------------------------------------------------------------
// money conversion: the ONLY place EGP and piastres meet
// ---------------------------------------------------------------------------
const PIASTRES_PER_EGP = 100;
function toPiastres(egp) { return Math.round((Number(egp) || 0) * PIASTRES_PER_EGP); }
function toEgp(piastres) { return Math.round((Number(piastres) || 0) / PIASTRES_PER_EGP); }

// ---------------------------------------------------------------------------
// catalog (programs)
// ---------------------------------------------------------------------------
function getAllPrograms({ category, tripType } = {}) {
  let rows = catalog.listPrograms({ status: 'active' }).map(shapeProgram);
  if (category && category !== 'all') rows = rows.filter(r => r.category === category || r.trip_type === category);
  if (tripType && tripType !== 'all') rows = rows.filter(r => r.trip_type === tripType || r.category === tripType);
  return rows.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
}

function getProgramById(id) {
  if (!id) return null;
  const row = catalog.getProgram(id);
  return row ? shapeProgram(row) : null;
}

// ---------------------------------------------------------------------------
// requests
// ---------------------------------------------------------------------------
function personForCustomer({ customerId, customerName, customerPhone, customerEmail, customerGovernorate }) {
  if (customerId) {
    const user = identity.getById(customerId);
    if (user && user.person_id) return identity.getPerson(user.person_id);
  }
  if (!customerPhone) throw new Error('CUSTOMER_PHONE_REQUIRED');
  return identity.ensurePerson({
    fullName: (customerName || 'عميل جديد').trim(),
    phone: normalizePhone(customerPhone),
    email: customerEmail || null,
    governorate: customerGovernorate || null
  });
}

function createRequest({ customerId, customerName, customerPhone, customerEmail, customerGovernorate, programId, notes, dueAt = null }) {
  const program = getProgramById(programId);
  if (!program) throw new Error('Program not found with ID: ' + programId);

  const person = personForCustomer({ customerId, customerName, customerPhone, customerEmail, customerGovernorate });
  const lead = crm.ensureLead({
    personId: person.id, fullName: customerName, phone: person.phone, email: customerEmail || null, channelId: 'chn_direct'
  });
  const request = crm.createRequest({
    personId: person.id, leadId: lead ? lead.id : null, programId: program.id,
    notes: notes ? String(notes).trim() : null, status: 'new',
    // A date the admin typed wins; an empty field lets the two-day default fill it.
    dueAt: dueAt || null
  });
  crm.updateRequest(request.id, { whatsappStatus: 'ready_to_send', whatsappRecipient: require('./whatsapp').WHATSAPP_RECEIVER_PHONE_INTL || null });
  identity.recordAudit({
    actorRole: customerName || person.full_name, action: 'REQUEST_CREATED', entityType: 'request', entityId: request.id,
    reason: 'Customer submitted program details inquiry via Miqat JourneyHub'
  });
  return getRequestById(request.id);
}

// One company row, for the control center's drill-down. NULL when the id is not
// a company in the database, so the page can say that instead of showing a
// different company's numbers.
function getCompanyById(id) {
  if (!id) return null;
  const row = db.prepare(`SELECT id, name_ar, name_en, license_number, license_expires_on,
                                 commercial_registry, responsible_person, phone, email, whatsapp,
                                 governorate, address, status, partnership_level,
                                 default_deposit_percent, max_installments, created_at, updated_at
                            FROM companies WHERE id = ?`).get(String(id));
  if (!row) return null;
  return {
    ...row,
    active_programs: db.prepare("SELECT COUNT(*) AS c FROM programs WHERE company_id = ? AND status = 'active'").get(row.id).c,
    bookings: db.prepare('SELECT COUNT(*) AS c FROM bookings WHERE company_id = ?').get(row.id).c
  };
}

// Customers per governorate, counted from the person rows. The drill-down's geo
// tile shows this instead of a prototype list.
function getCustomersByGovernorate() {
  return db.prepare(`SELECT COALESCE(NULLIF(TRIM(governorate), ''), 'غير محدد') AS governorate,
                            COUNT(*) AS customers
                       FROM persons GROUP BY 1 ORDER BY customers DESC, governorate`).all();
}

function getRequestById(id) {
  if (!id) return null;
  return shapeRequest(crm.getRequest(id));
}

function getAllRequests({ status, programId, limit = 50, offset = 0 } = {}) {
  const canonical = status && status !== 'all' ? mapRequestStatusIn(status) : null;
  const rows = crm.listRequests({ status: canonical, programId: programId || null, limit, offset });
  return rows.map(shapeRequest);
}

function findUserByName(name) {
  if (!name) return null;
  const needle = String(name).trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE lower(name) = ? OR lower(IFNULL(name_en, \'\')) = ? LIMIT 1')
    .get(needle, needle);
  return row || null;
}

function updateRequestStatus(id, { status, assignedEmployee, notes, actor = 'System' }) {
  const before = getRequestById(id);
  if (!before) return null;
  const canonical = status ? mapRequestStatusIn(status) : undefined;
  crm.updateRequest(before.request_id, { status: canonical, notes: notes || undefined }, { note: notes || null });
  if (assignedEmployee) {
    const employee = findUserByName(assignedEmployee);
    if (employee) {
      crm.assignRequest({ requestId: before.request_id, employeeUserId: employee.id, reason: 'assigned from requests dashboard' });
    }
  }
  identity.recordAudit({
    actorRole: actor, action: 'STATUS_UPDATED', entityType: 'request', entityId: before.request_id,
    reason: 'Status changed from ' + before.status + ' to ' + (status || before.status) +
            '. Assigned: ' + (assignedEmployee || before.assigned_employee || '')
  });
  return getRequestById(before.request_id);
}

function recordWhatsAppDispatched(id, { mode = 'prefilled_link_opened' } = {}) {
  const req = getRequestById(id);
  if (!req) return null;
  crm.updateRequest(req.request_id, { whatsappStatus: 'link_opened' });
  identity.recordAudit({
    actorRole: 'Customer', action: 'WHATSAPP_DISPATCHED', entityType: 'request', entityId: req.request_id,
    reason: 'Customer opened the WhatsApp conversation with the configured receiver (' + mode + ')'
  });
  return getRequestById(req.request_id);
}

// ---------------------------------------------------------------------------
// payments and refunds
// ---------------------------------------------------------------------------
function legacyMethodIn(method) {
  const map = { mock_card: 'card', card: 'card', instapay: 'instapay', vodafone_cash: 'vodafone_cash',
                bank_transfer: 'bank_transfer', cash: 'cash', wallet: 'wallet' };
  return map[String(method || 'mock_card')] || 'card';
}

function legacyPaymentStatusIn(status) {
  const map = { Pending: 'pending', Paid: 'paid', Failed: 'failed', Cancelled: 'cancelled', Refunded: 'refunded' };
  return map[status] || String(status || 'pending').toLowerCase();
}
function legacyPaymentStatusOut(status) {
  const map = { pending: 'Pending', paid: 'Paid', failed: 'Failed', cancelled: 'Cancelled', refunded: 'Refunded',
                partially_refunded: 'Refunded', expired: 'Cancelled' };
  return map[status] || 'Pending';
}

function shapeRefund(row, payment) {
  if (!row) return null;
  const admin = row.approved_by_user_id ? identity.getById(row.approved_by_user_id) : null;
  return {
    id: row.id,
    payment_reference: payment ? payment.reference : null,
    amount: toEgp(row.amount_piastres),
    amount_piastres: row.amount_piastres,
    currency: row.currency,
    reason: row.reason,
    refund_type: row.refund_type,
    status: row.status,
    admin_id: row.approved_by_user_id,
    admin_name: admin ? admin.name : null,
    created_at: row.created_at,
    executed_at: row.executed_at,
    audit_log: []
  };
}

function paymentAudit(paymentId) {
  return identity.listAuditForEntity('payment', paymentId).map(a => ({
    timestamp: a.created_at, action: a.action, actor: a.actor_role || 'System', details: a.reason || ''
  }));
}

function shapePayment(row) {
  if (!row) return null;
  const booking = row.booking_id ? bookingsRepo.getBooking(row.booking_id) : null;
  const person = row.payer_person_id ? identity.getPerson(row.payer_person_id) : null;
  const program = booking ? catalog.getProgram(booking.program_id) : null;
  const plan = booking ? bookingsRepo.getPlan(booking.id) : null;
  const owner = person ? identity.getByPersonId(person.id) : null;
  const refunds = money.getRefundByPayment(row.id);
  const refundRow = refunds.length ? refunds[refunds.length - 1] : null;
  const isDeposit = plan ? plan.plan_type !== 'full' : false;
  return {
    id: row.id,
    reference: row.reference,
    customer_id: owner ? owner.id : null,
    customer_name: person ? person.full_name : '',
    customer_phone: person ? person.phone : '',
    customer_email: person ? person.email : null,
    request_id: booking ? booking.request_id : null,
    program_id: booking ? booking.program_id : null,
    program_title_ar: program ? program.title_ar : null,
    program_title_en: program ? program.title_en : null,
    travelers_count: booking ? booking.travelers_count : 1,
    currency: row.currency,
    unit_price: booking ? toEgp(booking.offer_price_piastres) : 0,
    package_total: booking ? toEgp(booking.booking_value_piastres) : 0,
    payment_option: isDeposit ? 'deposit_30' : 'full',
    remaining_amount: plan ? toEgp(plan.balance_piastres) : 0,
    total_amount: toEgp(row.amount_piastres),
    status: legacyPaymentStatusOut(row.status),
    simulated_method: row.method === 'card' ? 'mock_card' : row.method,
    idempotency_key: row.idempotency_key,
    gateway_fee: toEgp(row.gateway_fee_piastres),
    gateway_fee_piastres: row.gateway_fee_piastres,
    fee_charged_to: row.fee_charged_to || 'customer',
    verification_status: row.verification_status || 'pending_review',
    verification_notes: row.verification_notes,
    failure_reason: row.failure_reason,
    paid_at: row.paid_at,
    external_reference: row.external_reference,
    created_at: row.created_at,
    updated_at: row.updated_at,
    amount_piastres: row.amount_piastres,
    unit_price_piastres: booking ? booking.offer_price_piastres : 0,
    package_total_piastres: booking ? booking.booking_value_piastres : 0,
    remaining_amount_piastres: plan ? plan.balance_piastres : 0,
    booking_id: row.booking_id,
    booking_reference: booking ? booking.reference : null,
    audit_log: paymentAudit(row.id),
    refund: refundRow ? shapeRefund(refundRow, row) : null
  };
}

function findBookingForRequest(personId, requestId) {
  if (!requestId) return null;
  const rows = bookingsRepo.listBookings({ personId, limit: 50 });
  return rows.find(b => b.request_id === requestId && b.status !== 'cancelled') || null;
}

function planTypeFor(paymentOption, installmentsCount = null) {
  const raw = String(paymentOption || 'full').toLowerCase().trim();
  if (raw === 'deposit_installments' || raw === 'installments') return 'deposit_installments';
  if (raw === 'deposit_30' || raw === 'deposit' || raw === 'deposit_balance') return 'deposit_balance';
  return 'full';
}

function createPaymentRecord({
  id, reference, customerId, customerName, customerPhone, customerEmail, requestId, programId,
  programTitleAr, programTitleEn, travelersCount = 1, currency = 'EGP', unitPrice, packageTotal = null,
  paymentOption = 'full', remainingAmount = 0, totalAmount, status = 'Pending',
  simulatedMethod = 'mock_card', idempotencyKey = null,
  tripId = null, offerId = null, installmentsCount = null, method = null, scheduleId = null
}) {
  const person = personForCustomer({ customerId, customerName, customerPhone, customerEmail });
  let booking = findBookingForRequest(person.id, requestId);
  const planType = planTypeFor(paymentOption, installmentsCount);
  if (!booking) {
    const assignee = requestId ? crm.getAssignee(requestId) : null;
    booking = bookingsRepo.createBooking({
      personId: person.id,
      programId,
      tripId: tripId || null,
      offerId: offerId || null,
      requestId: requestId || null,
      travelersCount,
      planType,
      installmentsCount: planType === 'deposit_installments' ? Math.max(1, Number(installmentsCount) || 1) : 0,
      salesUserId: assignee ? assignee.employee_user_id : null,
      currency
    });
  }
  const plan = bookingsRepo.getPlan(booking.id);
  const schedule = plan ? bookingsRepo.listSchedule(plan.id) : [];
  // The row this payment settles: an explicit one, else the first row still owed.
  const target = scheduleId
    ? schedule.find((row) => row.id === scheduleId)
    : (schedule.find((row) => Number(row.paid_piastres || 0) < row.amount_piastres) || schedule[0]);
  const payMethod = method && gatewayFees.isMethod(method) ? String(method) : legacyMethodIn(simulatedMethod);
  const amountPiastres = totalAmount != null ? toPiastres(totalAmount) : (target ? target.amount_piastres : 0);
  // The gateway fee is the customer's, on top of the amount, as its own line.
  const fee = gatewayFees.assertChargeable(gatewayFees.feeFor(payMethod, amountPiastres));
  const payment = money.createPayment({
    id: id || null,
    reference,
    bookingId: booking.id,
    scheduleId: target ? target.id : null,
    payerPersonId: person.id,
    method: payMethod,
    amountPiastres,
    gatewayFeePiastres: fee.fee_piastres,
    currency,
    status: legacyPaymentStatusIn(status),
    idempotencyKey: idempotencyKey || null
  });
  if (target) {
    try { money.allocate({ paymentId: payment.id, scheduleId: target.id, amountPiastres: payment.amount_piastres }); }
    catch (err) { console.warn('[payment] allocate:', err.message); }
  }
  const label = planType === 'deposit_installments' ? 'Deposit + Installments'
    : (planType === 'deposit_balance' ? 'Deposit + Balance' : 'Full Payment');
  identity.recordAudit({
    actorRole: customerName || person.full_name,
    action: 'PAYMENT_INITIATED',
    entityType: 'payment',
    entityId: payment.id,
    reason: 'Simulated payment initiated for ' + travelersCount + ' traveler(s) - Plan: ' + label +
            ' - Paid now: ' + toEgp(amountPiastres) + ' ' + currency +
            ' + gateway fee ' + toEgp(fee.fee_piastres) + ' ' + currency + ' (paid by the customer)' +
            ' (Package: ' + (packageTotal != null ? packageTotal : toEgp(amountPiastres)) + ' ' + currency + ')'
  });
  return getPaymentByReference(reference);
}

function getPaymentByReference(reference) {
  if (!reference) return null;
  return shapePayment(money.getPaymentByReference(reference));
}

function getPaymentByIdempotencyKey(key) {
  if (!key) return null;
  return shapePayment(money.getPaymentByIdempotencyKey(key));
}

function getPaymentsByCustomerId(customerId, { status, limit = 50, offset = 0 } = {}) {
  if (!customerId) return [];
  const user = identity.getById(customerId);
  if (!user || !user.person_id) return [];
  const rows = money.listPayments({
    personId: user.person_id,
    status: status && status !== 'all' ? legacyPaymentStatusIn(status) : null,
    limit, offset
  });
  return rows.map(shapePayment);
}

function getAllPaymentsAdmin({ search, status, limit = 50, offset = 0 } = {}) {
  const rows = money.listPayments({
    status: status && status !== 'all' ? legacyPaymentStatusIn(status) : null,
    search: search && String(search).trim() ? String(search).trim() : null,
    limit, offset
  });
  return rows.map(shapePayment);
}

function updatePaymentStatus(reference, { status, failureReason = null, paidAt = null, actor = 'System', details = '' }) {
  const payment = money.getPaymentByReference(reference);
  if (!payment) return null;
  const next = legacyPaymentStatusIn(status);
  money.updatePayment(payment.id, { status: next, failure_reason: failureReason, paid_at: paidAt });
  identity.recordAudit({
    actorRole: actor, action: 'STATUS_' + String(status).toUpperCase(), entityType: 'payment', entityId: payment.id,
    reason: details || ('Payment status changed from ' + legacyPaymentStatusOut(payment.status) + ' to ' + status)
  });
  if (next === 'paid' && payment.booking_id) {
    try { bookingsRepo.updateBookingStatus(payment.booking_id, 'confirmed', { reason: 'payment received' }); }
    catch (err) { console.warn('[payment] booking status:', err.message); }
  }
  return getPaymentByReference(reference);
}

function executeRefundAtomic({ paymentReference, reason, adminId, adminName }) {
  const cleanReason = (reason || '').trim();
  if (!cleanReason || cleanReason.length < 5 || cleanReason.length > 500) throw new Error('REFUND_REASON_INVALID');
  const payment = money.getPaymentByReference(paymentReference);
  if (!payment) throw new Error('PAYMENT_NOT_FOUND');
  if (payment.status !== 'paid') throw new Error('PAYMENT_NOT_ELIGIBLE_FOR_REFUND');
  if (money.getRefundByPayment(payment.id).length) throw new Error('PAYMENT_ALREADY_REFUNDED');

  const refund = money.createRefund({
    reference: 'MQT-REF-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
    bookingId: payment.booking_id,
    paymentId: payment.id,
    amountPiastres: payment.amount_piastres,
    reason: cleanReason,
    refundType: 'full',
    requestedByUserId: adminId
  });
  money.decideRefund(refund.id, { approved: true, approvedByUserId: adminId, note: cleanReason });
  // The gateway path is the transfer: the refund leaves through the mock payment
  // service, so the transfer is recorded first, marked as the simulation it is,
  // and only then is the refund executed. A refund nobody transferred cannot
  // claim to have been.
  money.recordRefundTransfer(refund.id, { reference: 'SIM-' + refund.reference });
  money.markRefundPaid(refund.id);
  identity.recordAudit({
    actorRole: adminName, action: 'PAYMENT_REFUNDED', entityType: 'payment', entityId: payment.id,
    reason: 'Refund of ' + toEgp(payment.amount_piastres) + ' ' + payment.currency + ' processed by Admin ' + adminName +
            ' (' + adminId + '). Reason: ' + cleanReason
  });
  return getPaymentByReference(paymentReference);
}

function getRefundByPaymentReference(paymentReference) {
  if (!paymentReference) return null;
  const payment = money.getPaymentByReference(paymentReference);
  if (!payment) return null;
  const refunds = money.getRefundByPayment(payment.id);
  if (!refunds.length) return null;
  return shapeRefund(refunds[refunds.length - 1], payment);
}

// ---------------------------------------------------------------------------
// company notifications
// ---------------------------------------------------------------------------
const DEMO_TODAY = '2026-10-29';

function shapeCompanyNotification(r) {
  return Object.assign({}, r, {
    amount: r.amount_piastres != null ? toEgp(r.amount_piastres) : null,
    unread: Boolean(r.unread),
    admin_notice: r.admin_notice_json ? JSON.parse(r.admin_notice_json) : null
  });
}

function seedCompanyNotifications(companyId = 'comp_aldorra_01') {
  try {
    if (ops.listCompanyNotifications(companyId, { limit: 1 }).length) return;
    const file = path.join(__dirname, 'seed-notifications.json');
    if (!fs.existsSync(file)) return;
    for (const n of JSON.parse(fs.readFileSync(file, 'utf8'))) {
      const created = ops.notifyCompany({
        companyId: n.company_id || companyId,
        type: n.type,
        titleAr: n.title_ar,
        titleEn: n.title_en,
        messageAr: n.message_ar,
        messageEn: n.message_en,
        bookingReference: n.booking_reference,
        customerNameAr: n.customer_name_ar,
        customerNameEn: n.customer_name_en,
        programTitleAr: n.program_title_ar,
        programTitleEn: n.program_title_en,
        amountPiastres: n.amount != null ? toPiastres(n.amount) : null,
        adminNotice: n.admin_notice_json ? JSON.parse(n.admin_notice_json) : null,
        actionUrl: n.action_url,
        id: n.id,
        unread: n.unread,
        createdAt: n.created_at
      });
      if (created && created.id) markDemoRows('company_notifications', created.id);
    }
  } catch (err) {
    console.error('seedCompanyNotifications:', err.message);
  }
}

function getCompanyNotificationsFromDb(companyId = 'comp_aldorra_01', filters = {}) {
  try {
    seedCompanyNotifications(companyId);
    let rows = ops.listCompanyNotifications(companyId, { limit: 500 }).map(shapeCompanyNotification);
    if (filters.period) {
      const from = filters.period === 'today' ? DEMO_TODAY
        : filters.period === 'week' ? new Date(new Date(DEMO_TODAY).getTime() - 7 * 86400000).toISOString().slice(0, 10)
        : new Date(new Date(DEMO_TODAY).getTime() - 30 * 86400000).toISOString().slice(0, 10);
      rows = rows.filter(r => String(r.created_at).slice(0, 10) >= from);
    }
    if (filters.dateFrom) rows = rows.filter(r => String(r.created_at).slice(0, 10) >= filters.dateFrom);
    if (filters.dateTo) rows = rows.filter(r => String(r.created_at).slice(0, 10) <= filters.dateTo);
    if (filters.type && filters.type !== 'all') {
      const types = Array.isArray(filters.type) ? filters.type : [filters.type];
      rows = rows.filter(r => types.includes(r.type));
    }
    if (filters.status === 'unread') rows = rows.filter(r => r.unread);
    if (filters.status === 'read') rows = rows.filter(r => !r.unread);
    if (filters.bookingRef) {
      rows = rows.filter(r => String(r.booking_reference || '').includes(filters.bookingRef) ||
                              String(r.booking_id || '').includes(filters.bookingRef));
    }
    if (filters.search) {
      const s = String(filters.search);
      rows = rows.filter(r => ['title_ar', 'title_en', 'message_ar', 'message_en', 'customer_name_ar',
                               'customer_name_en', 'booking_reference', 'program_title_ar']
        .some(k => String(r[k] || '').includes(s)));
    }
    return rows;
  } catch (err) {
    console.error('getCompanyNotificationsFromDb error:', err.message);
    return [];
  }
}

function getCompanyNotificationsSummaryFromDb(companyId = 'comp_aldorra_01') {
  try {
    seedCompanyNotifications(companyId);
    const rows = ops.listCompanyNotifications(companyId, { limit: 1000 });
    return {
      total: rows.length,
      unread: rows.filter(r => r.unread).length,
      read: rows.filter(r => !r.unread).length,
      today: rows.filter(r => String(r.created_at).slice(0, 10) === DEMO_TODAY).length
    };
  } catch (err) {
    console.error('getCompanyNotificationsSummaryFromDb error:', err.message);
    return { total: 0, unread: 0, read: 0, today: 0 };
  }
}

function markCompanyNotificationReadInDb(notificationId, isUnread = false) {
  try {
    const row = ops.markNotificationRead(notificationId, !isUnread);
    return row ? shapeCompanyNotification(row) : null;
  } catch (err) {
    console.error('markCompanyNotificationReadInDb error:', err.message);
    return null;
  }
}

function markAllCompanyNotificationsReadInDb(companyId = 'comp_aldorra_01') {
  try {
    ops.markAllCompanyNotificationsRead(companyId);
    return true;
  } catch (err) {
    console.error('markAllCompanyNotificationsReadInDb error:', err.message);
    return false;
  }
}

function createCompanyNotificationInDb(notification) {
  return ops.notifyCompany({
    companyId: notification.company_id || 'comp_aldorra_01',
    type: notification.type || 'system',
    titleAr: notification.title_ar,
    titleEn: notification.title_en,
    messageAr: notification.message_ar,
    messageEn: notification.message_en,
    bookingReference: notification.booking_reference,
    customerNameAr: notification.customer_name_ar,
    customerNameEn: notification.customer_name_en,
    programTitleAr: notification.program_title_ar,
    programTitleEn: notification.program_title_en,
    amountPiastres: notification.amount_piastres != null ? notification.amount_piastres
      : (notification.amount != null ? toPiastres(notification.amount) : null),
    adminNotice: notification.admin_notice || null,
    actionUrl: notification.action_url || null,
    id: notification.id || null,
    unread: notification.unread != null ? notification.unread : 1,
    createdAt: notification.created_at || null
  });
}

// ---------------------------------------------------------------------------
// company accounts and their contract
// ---------------------------------------------------------------------------
const DEFAULT_COMMISSION_BP = 500;

function createCompanyWithContract({
  nameAr, nameEn = null, licenseNumber = null, commercialRegistry = null, responsiblePerson = null,
  phone = null, email = null, whatsapp = null, governorate = null, address = null,
  depositPercent = 30, commissionBp = DEFAULT_COMMISSION_BP, partnershipLevel = 'silver', status = 'active'
}) {
  const company = companiesRepo.createCompany({
    nameAr, nameEn, licenseNumber, commercialRegistry, responsiblePerson, phone, email, whatsapp,
    governorate, address, status, defaultDepositPercent: depositPercent, partnershipLevel
  });
  const year = new Date().getFullYear();
  // A new company's agreement starts as a draft and carries no signature: the
  // company was registered, not signed for. It becomes active only when someone
  // with the approval authority activates an agreement that was actually signed.
  // The company's portal access does not depend on this row (Dec 15 rule).
  const agreement = companiesRepo.createAgreement({
    companyId: company.id,
    scope: 'company',
    title: 'اتفاق الشركة - ' + nameAr,
    contractNumber: 'MQ-CTR-' + year + '-' + String(Math.floor(100 + Math.random() * 900)),
    status: 'draft',
    effectiveFrom: nowIso().slice(0, 10),
    signedAt: null
  });
  companiesRepo.addCommissionRule({
    agreementId: agreement.id, rateBp: commissionBp, effectiveFrom: agreement.effective_from
  });
  return { company, agreement };
}

function staffProfileCode(existing) {
  if (existing && existing.employee_code) return existing.employee_code;
  return companiesRepo.nextEmployeeCode('EMP');
}

function staffShape(userId) {
  const staff = companiesRepo.getStaffProfile(userId);
  if (!staff) return null;
  const user = identity.getById(userId);
  return {
    id: staff.id,
    user_id: staff.user_id,
    employee_code: staff.employee_code,
    name_ar: user ? user.name : null,
    name_en: user ? user.name_en : null,
    phone: user ? user.phone : null,
    whatsapp: staff.whatsapp,
    department: staff.department_ar,
    department_ar: staff.department_ar,
    department_en: staff.department_en,
    role_title: staff.role_title_ar,
    role_title_ar: staff.role_title_ar,
    role_title_en: staff.role_title_en,
    status: staff.status,
    created_at: staff.created_at,
    updated_at: staff.updated_at
  };
}

function getAccountsProfileData(user, currentToken = null) {
  const fresh = getUserById(user.id);
  if (!fresh) throw new Error('USER_NOT_FOUND');
  const roleRec = getRoleRecord(fresh.role);
  const activity = identity.listAuditForEntity('account', fresh.id).slice(0, 25).map(a => ({
    id: a.id, action: a.action, created_at: a.created_at, actor_role: a.actor_role,
    details: a.reason ? { text: a.reason } : null
  }));
  const sessions = getUserSessions(fresh.id, currentToken);
  const current = sessions.find((s) => s.isCurrent) || null;
  const prefsRow = companiesRepo.getStaffProfile(fresh.id) || null;
  const notificationPrefs = parseJsonText(prefsRow && prefsRow.notification_prefs);
  const displayPrefs = parseJsonText(prefsRow && prefsRow.display_prefs);
  const alertsStored = prefsRow && prefsRow.security_alerts !== null && prefsRow.security_alerts !== undefined
    ? Boolean(prefsRow.security_alerts) : null;
  return {
    user: fresh,
    employee: staffShape(fresh.id),
    permissions: roleRec ? roleRec.permissions : [],
    sessions,
    activity,
    // What the security card can answer from rows: the real last login, the real
    // session this request came from, and the alert switch the employee saved.
    // Two-factor is not a stored capability anywhere in the schema, so it is
    // reported as unavailable rather than as a setting that can be switched.
    security: {
      last_login_at: fresh.last_login_at || null,
      current_session: current ? {
        user_agent: current.userAgent || null,
        ip_address: current.ipAddress || null,
        created_at: current.createdAt || null,
        last_seen_at: current.lastSeenAt || null
      } : null,
      two_factor: { available: false, stored: false },
      alerts: { enabled: alertsStored, recorded: alertsStored !== null }
    },
    preferences: {
      notifications: notificationPrefs || null,
      display: displayPrefs || null,
      recorded: { notifications: Boolean(notificationPrefs), display: Boolean(displayPrefs) }
    }
  };
}

function parseJsonText(text) {
  if (!text) return null;
  try { return JSON.parse(text); } catch (err) { return null; }
}

/**
 * The employee's own new-login alert switch, saved on staff_profiles beside the
 * other notification settings so it follows the account, not the browser.
 */
function saveSecurityAlertPref(userId, enabled) {
  const user = getUserById(userId);
  if (!user) throw new Error('USER_NOT_FOUND');
  if (typeof enabled !== 'boolean') throw new Error('ALERT_FLAG_REQUIRED');
  const existing = companiesRepo.getStaffProfile(userId) || null;
  if (!existing) throw new Error('STAFF_PROFILE_MISSING');
  db.prepare('UPDATE staff_profiles SET security_alerts = ?, updated_at = ? WHERE user_id = ?')
    .run(enabled ? 1 : 0, nowIso(), userId);
  recordAuditLog({ actorUserId: userId, actorRole: user.role, targetUserId: userId,
    action: enabled ? 'ACCOUNTS_LOGIN_ALERT_ENABLED' : 'ACCOUNTS_LOGIN_ALERT_DISABLED' });
  return getAccountsProfileData(getUserById(userId));
}

function updateAccountsContact(userId, { phone, whatsapp } = {}) {
  const user = getUserById(userId);
  if (!user) throw new Error('USER_NOT_FOUND');
  const cleanPhone = phone !== undefined ? normalizePhone(phone) : user.phone;
  if (cleanPhone !== user.phone && checkPhoneOrEmailExists(cleanPhone, null, userId)) throw new Error('PHONE_EXISTS');
  const cleanWa = whatsapp !== undefined ? (whatsapp ? normalizePhone(whatsapp) : null) : user.whatsapp;
  identity.updateUser(userId, { phone: cleanPhone });
  if (user.person_id) identity.updatePerson(user.person_id, { phone: cleanPhone });
  if (cleanWa !== undefined) {
    const existingStaff = companiesRepo.getStaffProfile(userId);
    companiesRepo.upsertStaffProfile({
      userId, whatsapp: cleanWa,
      employeeCode: staffProfileCode(existingStaff),
      departmentAr: existingStaff ? existingStaff.department_ar : null,
      departmentEn: existingStaff ? existingStaff.department_en : null,
      roleTitleAr: existingStaff ? existingStaff.role_title_ar : null,
      roleTitleEn: existingStaff ? existingStaff.role_title_en : null
    });
  }
  recordAuditLog({ actorUserId: userId, actorRole: user.role, targetUserId: userId, action: 'ACCOUNTS_CONTACT_UPDATED' });
  return getAccountsProfileData(getUserById(userId));
}

function getAccountsPayments({ status, verificationStatus, search, limit = 100, offset = 0 } = {}) {
  let rows = money.listPayments({
    status: status && status !== 'all' ? legacyPaymentStatusIn(status) : null, limit: 500
  }).map(shapePayment);
  if (verificationStatus && verificationStatus !== 'all') {
    rows = rows.filter(p => (p.verification_status || 'pending_review') === verificationStatus);
  }
  if (search && String(search).trim()) {
    const q = String(search).trim();
    rows = rows.filter(p => [p.reference, p.customer_name, p.customer_phone, p.program_title_ar, p.program_title_en]
      .some(v => String(v || '').includes(q)));
  }
  return rows.slice(offset, offset + limit);
}

function verifyPaymentRecord(reference, accountsUser, { verificationStatus = 'verified', notes = '' } = {}) {
  const payment = money.getPaymentByReference(reference);
  if (!payment) throw new Error('PAYMENT_NOT_FOUND');
  if (!['verified', 'pending_review', 'flagged'].includes(verificationStatus)) {
    throw new Error('INVALID_VERIFICATION_STATUS');
  }
  money.updatePayment(payment.id, {
    verification_status: verificationStatus,
    verified_by_user_id: accountsUser.id,
    verified_at: nowIso(),
    verification_notes: notes || null
  });
  identity.recordAudit({
    actorRole: accountsUser.name,
    action: 'ACCOUNTS_VERIFICATION_' + verificationStatus.toUpperCase(),
    entityType: 'payment',
    entityId: payment.id,
    reason: notes ? (verificationStatus + ': ' + notes) : ('Accounts verification marked as ' + verificationStatus)
  });
  recordAuditLog({
    actorUserId: accountsUser.id, actorRole: accountsUser.role, targetUserId: null,
    action: 'PAYMENT_VERIFIED_BY_ACCOUNTS', details: { reference, verificationStatus }
  });
  return getPaymentByReference(reference);
}

function getAccountsOverview(user) {
  const payments = getAccountsPayments({ limit: 100 });
  const refunds = money.listRefunds({ limit: 50 }).map(r => {
    const payment = money.getPaymentById(r.payment_id);
    return shapeRefund(r, payment);
  });
  const requests = getAllRequests({ limit: 50 });
  const companyRows = companiesRepo.listCompanies().map(c => ({
    id: c.id, name: c.name_ar, company_name: c.name_ar, company_name_en: c.name_en,
    phone: c.phone, governorate: c.governorate, status: c.status,
    contract_status: (companiesRepo.getCompanyAgreement(c.id) || {}).status || null,
    application_status: 'approved'
  }));
  const paid = payments.filter(p => p.status === 'Paid').reduce((s, p) => s + (Number(p.total_amount) || 0), 0);
  const refunded = refunds.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  return {
    employee: staffShape(user.id),
    summary: {
      totalPaymentsCount: payments.length,
      paidAmountEgp: paid,
      paidAmountPiastres: toPiastres(paid),
      refundsCount: refunds.length,
      refundedAmountEgp: refunded,
      refundedAmountPiastres: toPiastres(refunded),
      verifiedCount: payments.filter(p => p.verification_status === 'verified').length,
      pendingRequestsCount: requests.filter(r => r.status === 'Pending Assignment').length,
      companiesCount: companyRows.length,
      // The dashboard tiles read these three counts from the tables that own
      // them, so a tile never shows a figure the database cannot produce.
      slaOverdueCount: db.prepare("SELECT COUNT(*) AS c FROM request_sla WHERE status IN ('running','paused') AND due_at < strftime('%Y-%m-%dT%H:%M:%fZ','now')").get().c,
      settlementsPendingCount: db.prepare("SELECT COUNT(*) AS c FROM company_settlements WHERE status IN ('pending','pending_approval')").get().c,
      settlementsPendingPiastres: db.prepare("SELECT COALESCE(SUM(amount_piastres),0) AS c FROM company_settlements WHERE status IN ('pending','pending_approval')").get().c,
      openReconciliationCount: db.prepare("SELECT COUNT(*) AS c FROM reconciliation_cases WHERE status IN ('open','pending')").get().c,
      // The analytics studio reads these: the deposit money actually collected
      // against the schedule, and a six-month series of the payments table.
      depositsPiastres: db.prepare("SELECT COALESCE(SUM(paid_piastres),0) AS c FROM payment_schedule WHERE kind = 'deposit'").get().c,
      settlementsAllPiastres: db.prepare("SELECT COALESCE(SUM(amount_piastres),0) AS c FROM company_settlements").get().c,
      paymentsSeries: db.prepare(`
        SELECT strftime('%Y-%m', COALESCE(paid_at, created_at)) AS month,
               COUNT(*) AS payments_count,
               COALESCE(SUM(amount_piastres),0) AS paid_piastres
          FROM payments
         WHERE status = 'paid'
         GROUP BY month
         ORDER BY month DESC
         LIMIT 6
      `).all().reverse(),
      refundsSeries: db.prepare(`
        SELECT strftime('%Y-%m', COALESCE(executed_at, created_at)) AS month,
               COALESCE(SUM(amount_piastres),0) AS refunded_piastres
          FROM refunds
         GROUP BY month
         ORDER BY month DESC
         LIMIT 6
      `).all().reverse()
    },
    payments, refunds, requests, companies: companyRows
  };
}


// ---------------------------------------------------------------------------
// Accounts team and the operations queue
//
// Everything here is counted from staff_shift_windows, staff_task_timings and
// accounts_operations. A number the tables cannot produce is null, not zero and
// not an estimate, so the card can say "not recorded" instead of showing a
// figure that looks measured.
// ---------------------------------------------------------------------------
function getAccountsTeam() {
  const staff = db.prepare(`
    SELECT u.id, u.name AS name_ar, u.name_en, u.role,
           sp.employee_code, sp.status AS staff_status,
           (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS live_sessions,
           (SELECT group_concat(w.start_time || '–' || w.end_time, ', ')
              FROM staff_shift_windows w
             WHERE w.user_id = u.id AND w.weekday = CAST(strftime('%w', 'now') AS INTEGER)) AS today_shift,
           (SELECT COUNT(*) FROM staff_shift_windows w WHERE w.user_id = u.id) AS shift_rows,
           (SELECT COUNT(*) FROM staff_task_timings t
             WHERE t.user_id = u.id AND t.finished_at IS NOT NULL
               AND date(t.finished_at) = date('now')) AS completed_today,
           (SELECT COUNT(*) FROM staff_task_timings t WHERE t.user_id = u.id AND t.finished_at IS NOT NULL) AS timings_total,
           (SELECT CAST(AVG(t.duration_seconds) / 60 AS INTEGER) FROM staff_task_timings t
             WHERE t.user_id = u.id AND t.finished_at IS NOT NULL AND t.duration_seconds IS NOT NULL) AS avg_exec_min,
           (SELECT COUNT(*) FROM staff_task_timings t
             WHERE t.user_id = u.id AND t.finished_at IS NOT NULL AND t.sla_due_at IS NOT NULL) AS sla_rows,
           (SELECT COUNT(*) FROM staff_task_timings t
             WHERE t.user_id = u.id AND t.finished_at IS NOT NULL AND t.sla_due_at IS NOT NULL
               AND t.finished_at <= t.sla_due_at) AS sla_within,
           (SELECT COUNT(*) FROM staff_task_timings t
             WHERE t.user_id = u.id AND t.finished_at IS NOT NULL AND t.outcome = 'error') AS error_rows,
           (SELECT COUNT(*) FROM accounts_operations o
             WHERE o.assigned_user_id = u.id AND o.status IN ('pending','in_progress')) AS active_tasks
      FROM users u
      LEFT JOIN staff_profiles sp ON sp.user_id = u.id
     WHERE u.role IN ('accounts_employee','accountant','admin','super_admin','sales_employee','sales_agent')
     ORDER BY u.name
  `).all(Date.now());

  return staff.map(r => ({
    id: r.id,
    name_ar: r.name_ar,
    name_en: r.name_en || r.name_ar,
    role: r.role,
    employee_code: r.employee_code || null,
    // Online means a session that has not expired, not a flag someone set.
    online: Number(r.live_sessions) > 0,
    live_sessions: Number(r.live_sessions),
    shift_window: r.today_shift || null,
    shift_rows: Number(r.shift_rows),
    completed_today: Number(r.completed_today),
    timings_total: Number(r.timings_total),
    avg_exec_min: r.avg_exec_min === null ? null : Number(r.avg_exec_min),
    sla_compliance_pct: Number(r.sla_rows) > 0 ? Math.round((Number(r.sla_within) / Number(r.sla_rows)) * 100) : null,
    error_rate_pct: Number(r.timings_total) > 0 ? Math.round((Number(r.error_rows) / Number(r.timings_total)) * 100) : null,
    active_tasks: Number(r.active_tasks)
  }));
}

function getAccountsOperations({ status = null, limit = 100 } = {}) {
  const rows = status
    ? db.prepare(`SELECT * FROM accounts_operations WHERE status = ? ORDER BY created_at DESC LIMIT ?`).all(status, limit)
    : db.prepare(`SELECT * FROM accounts_operations ORDER BY created_at DESC LIMIT ?`).all(limit);
  return rows.map(r => {
    const company = r.company_id
      ? db.prepare('SELECT name_ar, name_en FROM companies WHERE id = ?').get(r.company_id)
      : null;
    return {
      id: r.id, reference: r.reference, kind: r.kind,
      title_ar: r.title_ar, title_en: r.title_en || r.title_ar,
      customer_name: r.customer_name || null,
      company_name_ar: company ? company.name_ar : null,
      company_name_en: company ? company.name_en : null,
      amount_piastres: Number(r.amount_piastres) || 0,
      status: r.status,
      assigned_user_id: r.assigned_user_id || null,
      sla_due_at: r.sla_due_at || null,
      created_at: r.created_at
    };
  });
}

function createAccountsOperation(payload = {}, adminUser = null) {
  const id = 'op_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
  const count = db.prepare('SELECT COUNT(*) AS c FROM accounts_operations').get().c + 1;
  const reference = 'OPS-' + String(count).padStart(5, '0');
  const kind = ['collection', 'refund', 'settlement', 'reconciliation', 'adjustment', 'booking', 'contract', 'trip_change', 'payment'].includes(payload.kind) ? payload.kind : 'adjustment';
  db.prepare(`INSERT INTO accounts_operations
    (id, reference, kind, title_ar, title_en, customer_name, company_id, amount_piastres, status, assigned_user_id, sla_due_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
    id, reference, kind,
    String(payload.title_ar || 'عملية جديدة').trim(),
    payload.title_en ? String(payload.title_en).trim() : null,
    payload.customer_name ? String(payload.customer_name).trim() : null,
    payload.company_id || null,
    Number(payload.amount_piastres) || 0,
    ['pending', 'in_progress', 'approved', 'rejected', 'completed'].includes(payload.status) ? payload.status : 'pending',
    payload.assigned_user_id || null,
    payload.sla_due_at || null
  );
  if (adminUser && adminUser.id) {
    recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role || 'admin', targetUserId: null, action: 'ACCOUNTS_OPERATION_CREATED', reason: reference });
  }
  return getAccountsOperations({ limit: 1 })[0];
}

// ---------------------------------------------------------------------------
// Moving an operations-queue item
//
// The employee presses start and finish on the queue row. Each press is one
// status transition plus one staff_task_timings row carrying operation_id: the
// row opens when the item enters in_progress and closes with the measured
// duration when it leaves. An item that never started has no timing row, so a
// page shows nothing for it rather than a zero.
// ---------------------------------------------------------------------------
const OPERATION_STATUSES = ['pending', 'in_progress', 'approved', 'rejected', 'completed'];

function setAccountsOperationStatus(id, status, { actorUserId = null, note = null } = {}) {
  const clean = String(status || '').trim();
  if (!OPERATION_STATUSES.includes(clean)) {
    const err = new Error('STATUS_INVALID');
    err.code = 'STATUS_INVALID';
    throw err;
  }
  const before = db.prepare('SELECT * FROM accounts_operations WHERE id = ?').get(id);
  if (!before) {
    const err = new Error('OPERATION_NOT_FOUND');
    err.code = 'OPERATION_NOT_FOUND';
    throw err;
  }
  if (before.status === clean) return getAccountsOperations({ limit: 500 }).find((o) => o.id === id) || before;

  const at = nowIso();
  db.prepare('UPDATE accounts_operations SET status = ?, updated_at = ? WHERE id = ?').run(clean, at, id);

  if (clean === 'in_progress') {
    const open = db.prepare("SELECT id FROM staff_task_timings WHERE operation_id = ? AND finished_at IS NULL").get(id);
    if (!open && actorUserId) {
      db.prepare(`INSERT INTO staff_task_timings
        (id, user_id, operation_id, operation_kind, started_at, finished_at, duration_seconds, sla_due_at, outcome, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
        'stt_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'),
        before.assigned_user_id || actorUserId, id, before.kind || 'operation',
        at, null, null, before.sla_due_at || null, null, at
      );
    }
  } else if (before.status === 'in_progress') {
    const open = db.prepare("SELECT * FROM staff_task_timings WHERE operation_id = ? AND finished_at IS NULL ORDER BY started_at DESC LIMIT 1").get(id);
    if (open) {
      const seconds = Math.max(0, Math.round((Date.parse(at) - Date.parse(open.started_at)) / 1000));
      const outcome = clean === 'rejected' ? 'rejected' : (clean === 'approved' || clean === 'completed' ? 'completed' : null);
      db.prepare('UPDATE staff_task_timings SET finished_at = ?, duration_seconds = ?, outcome = ?, sla_due_at = ? WHERE id = ?')
        .run(at, seconds, outcome, open.sla_due_at || before.sla_due_at || null, open.id);
    }
  }

  if (actorUserId) {
    recordAuditLog({
      actorUserId,
      actorRole: null,
      targetUserId: null,
      action: 'ACCOUNTS_OPERATION_STATUS',
      reason: before.reference + ' ' + before.status + ' -> ' + clean + (note ? ' (' + String(note).slice(0, 200) + ')' : '')
    });
  }
  return getAccountsOperations({ limit: 500 }).find((o) => o.id === id) || null;
}


// ---------------------------------------------------------------------------
// Presence samples. The employee's screen posts one row per sample window with
// the signals it saw; nothing is inferred from the gaps between business rows.
// ---------------------------------------------------------------------------
function countOrZero(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.round(n), 100000);
}

function recordActivitySample(user, payload = {}) {
  const interval = Number(payload.interval_ms);
  if (!Number.isFinite(interval) || interval < 1000 || interval > 600000) {
    const err = new Error('INTERVAL_OUT_OF_RANGE');
    err.code = 'INTERVAL_OUT_OF_RANGE';
    throw err;
  }
  const row = {
    id: 'acs_' + crypto.randomBytes(8).toString('hex'),
    user_id: user.id,
    session_id: payload.session_id ? String(payload.session_id).slice(0, 64) : null,
    sampled_at: payload.sampled_at && !Number.isNaN(Date.parse(payload.sampled_at)) ? new Date(payload.sampled_at).toISOString() : nowIso(),
    interval_ms: Math.round(interval),
    pointer_moves: countOrZero(payload.pointer_moves),
    key_presses: countOrZero(payload.key_presses),
    scroll_events: countOrZero(payload.scroll_events),
    clicks: countOrZero(payload.clicks),
    navigations: countOrZero(payload.navigations),
    visible: payload.visible === false || payload.visible === 0 ? 0 : 1
  };
  db.prepare(`INSERT INTO activity_samples
    (id, user_id, session_id, sampled_at, interval_ms, pointer_moves, key_presses, scroll_events, clicks, navigations, visible)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
    row.id, row.user_id, row.session_id, row.sampled_at, row.interval_ms,
    row.pointer_moves, row.key_presses, row.scroll_events, row.clicks, row.navigations, row.visible
  );
  return row;
}

// What one person's samples add up to. measured_ms is the sum of the windows the
// screen reported it was visible for, and it stays 0 when there is no row: the
// response never carries an idle duration, because idle time is not measured.
function getActivitySummary(user, { sessionId = null, sinceMinutes = 60 } = {}) {
  const since = new Date(Date.now() - Math.max(1, Math.min(Number(sinceMinutes) || 60, 10080)) * 60000).toISOString();
  const rows = sessionId
    ? db.prepare('SELECT * FROM activity_samples WHERE user_id = ? AND session_id = ? AND sampled_at >= ? ORDER BY sampled_at ASC').all(user.id, String(sessionId), since)
    : db.prepare('SELECT * FROM activity_samples WHERE user_id = ? AND sampled_at >= ? ORDER BY sampled_at ASC').all(user.id, since);
  const sum = (key) => rows.reduce((n, r) => n + Number(r[key] || 0), 0);
  const signals = {
    pointer_moves: sum('pointer_moves'),
    key_presses: sum('key_presses'),
    scroll_events: sum('scroll_events'),
    clicks: sum('clicks'),
    navigations: sum('navigations')
  };
  const totalSignals = Object.keys(signals).reduce((n, k) => n + signals[k], 0);
  return {
    samples: rows.length,
    measured_ms: rows.filter((r) => Number(r.visible) === 1).reduce((n, r) => n + Number(r.interval_ms || 0), 0),
    signals,
    total_signals: totalSignals,
    first_sample_at: rows.length ? rows[0].sampled_at : null,
    last_sample_at: rows.length ? rows[rows.length - 1].sampled_at : null,
    // The page reads this instead of inventing an idle figure.
    state: rows.length === 0 ? 'no_signals_recorded' : (totalSignals === 0 ? 'sampled_no_signals' : 'measured'),
    since_minutes: Math.max(1, Math.min(Number(sinceMinutes) || 60, 10080))
  };
}

// ---------------------------------------------------------------------------
// Access review campaigns and the break-glass log
// ---------------------------------------------------------------------------
function getBreakGlassLog({ limit = 50 } = {}) {
  return db.prepare(`
    SELECT b.id, b.actor_user_id, a.name AS actor_name, b.target_user_id, t.name AS target_name,
           b.reason, b.granted_at, b.expires_at, b.revoked_at, b.status
      FROM break_glass_log b
      LEFT JOIN users a ON a.id = b.actor_user_id
      LEFT JOIN users t ON t.id = b.target_user_id
     ORDER BY b.granted_at DESC
     LIMIT ?
  `).all(limit).map(r => ({
    id: r.id, actor_user_id: r.actor_user_id, actor_name: r.actor_name,
    target_user_id: r.target_user_id, target_name: r.target_name,
    reason: r.reason, granted_at: r.granted_at, expires_at: r.expires_at,
    revoked_at: r.revoked_at, status: r.status
  }));
}

function createBreakGlass({ targetUserId = null, reason, minutes = 30 } = {}, adminUser = null) {
  const text = String(reason || '').trim();
  if (!text) { const e = new Error('REASON_REQUIRED'); e.code = 'REASON_REQUIRED'; throw e; }
  const id = 'bg_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
  const mins = Math.max(5, Math.min(240, Number(minutes) || 30));
  const expires = new Date(Date.now() + mins * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO break_glass_log (id, actor_user_id, target_user_id, reason, expires_at, status)
              VALUES (?,?,?,?,?, 'active')`)
    .run(id, adminUser ? adminUser.id : null, targetUserId || null, text, expires);
  if (adminUser && adminUser.id) {
    recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role || 'admin', targetUserId: targetUserId || null, action: 'BREAK_GLASS_GRANTED', reason: text });
  }
  return getBreakGlassLog({ limit: 1 })[0];
}

function getAccessReviewCampaigns() {
  const rows = db.prepare(`
    SELECT c.id, c.title_ar, c.title_en, c.status, c.due_at, c.created_at,
           u.name AS owner_name,
           (SELECT COUNT(*) FROM access_review_items i WHERE i.campaign_id = c.id) AS item_count,
           (SELECT COUNT(*) FROM access_review_items i WHERE i.campaign_id = c.id AND i.decision IN ('keep','revoke')) AS decided_count
      FROM access_review_campaigns c
      LEFT JOIN users u ON u.id = c.owner_user_id
     ORDER BY c.created_at DESC
  `).all();
  return rows.map(r => ({
    id: r.id, title_ar: r.title_ar, title_en: r.title_en || r.title_ar,
    status: r.status, due_at: r.due_at, owner_name: r.owner_name,
    item_count: Number(r.item_count), decided_count: Number(r.decided_count),
    progress_pct: Number(r.item_count) > 0 ? Math.round((Number(r.decided_count) / Number(r.item_count)) * 100) : null
  }));
}

function createAccessReviewCampaign({ titleAr, titleEn = null, dueAt = null } = {}, adminUser = null) {
  const title = String(titleAr || '').trim();
  if (!title) { const e = new Error('TITLE_REQUIRED'); e.code = 'TITLE_REQUIRED'; throw e; }
  const id = 'arc_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
  db.prepare(`INSERT INTO access_review_campaigns (id, title_ar, title_en, owner_user_id, due_at)
              VALUES (?,?,?,?,?)`).run(id, title, titleEn ? String(titleEn).trim() : null, adminUser ? adminUser.id : null, dueAt || null);
  if (adminUser && adminUser.id) {
    recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role || 'admin', targetUserId: null, action: 'ACCESS_REVIEW_CAMPAIGN_CREATED', reason: title });
  }
  return getAccessReviewCampaigns()[0];
}


// Latest evaluation score per user, and the development plans on record.
function getEmployeeEvaluations({ userId = null, limit = 200 } = {}) {
  const rows = userId
    ? db.prepare(`SELECT * FROM employee_evaluations WHERE user_id = ? ORDER BY period_end DESC LIMIT ?`).all(userId, limit)
    : db.prepare(`SELECT * FROM employee_evaluations ORDER BY period_end DESC LIMIT ?`).all(limit);
  return rows.map(r => ({
    id: r.id, user_id: r.user_id, period_start: r.period_start, period_end: r.period_end,
    score_pct: Number(r.score_pct), notes: r.notes, created_at: r.created_at
  }));
}

function getEmployeeScores() {
  const rows = db.prepare(`
    SELECT e.user_id, e.score_pct, e.period_end
      FROM employee_evaluations e
      JOIN (SELECT user_id, MAX(period_end) AS last_end FROM employee_evaluations GROUP BY user_id) m
        ON m.user_id = e.user_id AND m.last_end = e.period_end
  `).all();
  const out = {};
  rows.forEach(r => { out[r.user_id] = { score_pct: Number(r.score_pct), period_end: r.period_end }; });
  return out;
}

function getDevelopmentPlans({ userId = null, limit = 200 } = {}) {
  const rows = userId
    ? db.prepare(`SELECT * FROM employee_development_plans WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`).all(userId, limit)
    : db.prepare(`SELECT * FROM employee_development_plans ORDER BY created_at DESC LIMIT ?`).all(limit);
  return rows.map(r => ({
    id: r.id, user_id: r.user_id, title_ar: r.title_ar, title_en: r.title_en || r.title_ar,
    status: r.status, target_date: r.target_date, created_at: r.created_at
  }));
}


// The latest quality score recorded for each company. A company with no row has
// no score, and the page says so instead of printing a number.
function getCompanyQualityScores() {
  const rows = db.prepare(`
    SELECT q.company_id, q.score_pct, q.measured_at
      FROM company_quality_scores q
      JOIN (SELECT company_id, MAX(measured_at) AS last_at FROM company_quality_scores GROUP BY company_id) m
        ON m.company_id = q.company_id AND m.last_at = q.measured_at
  `).all();
  const out = {};
  rows.forEach(r => { out[r.company_id] = { score_pct: Number(r.score_pct), measured_at: r.measured_at }; });
  return out;
}


// The attention queue on the users dashboard: permission requests waiting for a
// decision, tasks still open, security incidents still open, and delegations
// that expire within seven days. Every row names the table it came from.
function getAttentionQueue() {
  const out = [];
  db.prepare(`SELECT id, user_id, permission_key, created_at FROM permission_requests WHERE status = 'open' ORDER BY created_at DESC LIMIT 25`)
    .all().forEach(r => out.push({
      id: r.id, kind: 'permission_request', priority: 'medium',
      title_ar: 'طلب صلاحية بانتظار قرار', title_en: 'Permission request awaiting a decision',
      meta: (r.permission_key || '') + ' • ' + (r.user_id || ''), created_at: r.created_at, href: 'admin-users-requests.html'
    }));
  db.prepare(`SELECT id, title, status, priority, created_at FROM tasks WHERE status NOT IN ('completed','cancelled') ORDER BY created_at DESC LIMIT 25`)
    .all().forEach(r => out.push({
      id: r.id, kind: 'task', priority: r.priority || 'low',
      title_ar: r.title || 'مهمة مفتوحة', title_en: r.title || 'Open task',
      meta: r.status || '', created_at: r.created_at, href: 'admin-users-import-tasks.html'
    }));
  db.prepare(`SELECT id, title_ar, title_en, severity, created_at FROM security_incidents WHERE status != 'closed' ORDER BY created_at DESC LIMIT 25`)
    .all().forEach(r => out.push({
      id: r.id, kind: 'security_incident', priority: r.severity,
      title_ar: r.title_ar, title_en: r.title_en || r.title_ar,
      meta: r.severity, created_at: r.created_at, href: 'admin-users-security.html'
    }));
  db.prepare(`SELECT id, scope, expires_at FROM permission_delegations
               WHERE status = 'active' AND expires_at IS NOT NULL
                 AND expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','+7 days')
               ORDER BY expires_at ASC LIMIT 25`)
    .all().forEach(r => out.push({
      id: r.id, kind: 'delegation', priority: 'medium',
      title_ar: 'تفويض قريب الانتهاء', title_en: 'Delegation expiring soon',
      meta: (r.scope || '') + (r.expires_at ? ' • ' + r.expires_at : ''), created_at: r.expires_at, href: 'admin-users-companies-reps.html'
    }));
  return out;
}


/**
 * Revoke one active delegation. Only an active one is revocable, and the audit row
 * keeps the delegation, the delegate and the reason.
 */
function revokeDelegation(delegationId, { actorUserId = null, reason = null } = {}) {
  const row = db.prepare('SELECT id, delegate_user_id, status, scope FROM permission_delegations WHERE id = ?').get(delegationId);
  if (!row) return { error: 'DELEGATION_NOT_FOUND' };
  if (row.status !== 'active') return { error: 'DELEGATION_NOT_ACTIVE', status: row.status };
  db.prepare("UPDATE permission_delegations SET status = 'revoked' WHERE id = ?").run(row.id);
  recordAuditLog({
    actorUserId, actorRole: 'admin', targetUserId: row.delegate_user_id,
    action: 'PERMISSION_DELEGATION_REVOKED',
    details: { delegation: row.id, scope: row.scope, previous_status: row.status, reason: reason || null }
  });
  return { id: row.id, status: 'revoked', delegate_user_id: row.delegate_user_id };
}

// Delegations on record, and the open administration tasks.
function getDelegations({ limit = 100 } = {}) {
  return db.prepare(`
    SELECT d.id, d.scope, d.status, d.starts_at, d.expires_at,
           dg.name AS delegator_name, de.name AS delegate_name
      FROM permission_delegations d
      LEFT JOIN users dg ON dg.id = d.delegator_user_id
      LEFT JOIN users de ON de.id = d.delegate_user_id
     ORDER BY d.created_at DESC
     LIMIT ?
  `).all(limit).map(r => ({
    id: r.id, scope: r.scope, status: r.status, starts_at: r.starts_at, expires_at: r.expires_at,
    delegator_name: r.delegator_name, delegate_name: r.delegate_name
  }));
}

function getAdminTasks({ limit = 100 } = {}) {
  return db.prepare(`
    SELECT t.id, t.title, t.status, t.priority, t.due_at, t.created_at, u.name AS assignee_name
      FROM tasks t
      LEFT JOIN users u ON u.id = t.assigned_user_id
     WHERE t.status NOT IN ('completed','cancelled')
     ORDER BY COALESCE(t.due_at, t.created_at) ASC
     LIMIT ?
  `).all(limit).map(r => ({
    id: r.id, title: r.title, status: r.status, priority: r.priority,
    due_at: r.due_at, created_at: r.created_at, assignee_name: r.assignee_name
  }));
}


// Departments, segregation-of-duties rules and saved report definitions.
function getDepartments() {
  // No column on users holds a department yet, so the member count is 0 rather
  // than a number invented from a join that does not exist.
  return db.prepare(`
    SELECT d.id, d.name_ar, d.name_en, d.parent_id, 0 AS member_count
      FROM departments d ORDER BY d.name_ar
  `).all().map(r => ({
    id: r.id, name_ar: r.name_ar, name_en: r.name_en || r.name_ar,
    parent_id: r.parent_id, member_count: Number(r.member_count)
  }));
}

function getSodRules() {
  return db.prepare(`SELECT id, permission_a, permission_b, note_ar, note_en, active FROM sod_rules WHERE active = 1 ORDER BY created_at`).all()
    .map(r => ({ id: r.id, permission_a: r.permission_a, permission_b: r.permission_b, note_ar: r.note_ar, note_en: r.note_en }));
}

function getSavedReports() {
  return db.prepare(`SELECT r.id, r.title_ar, r.title_en, r.dataset, r.filters_json, r.created_at, u.name AS author_name
                       FROM saved_report_definitions r LEFT JOIN users u ON u.id = r.created_by
                      ORDER BY r.created_at DESC LIMIT 100`).all()
    .map(r => ({ id: r.id, title_ar: r.title_ar, title_en: r.title_en || r.title_ar, dataset: r.dataset, filters_json: r.filters_json, created_at: r.created_at, author_name: r.author_name }));
}


// ---------------------------------------------------------------------------
// Security signals
//
// Sabry's definition: the company risk rating is a security rating built from
// three observed signals, not a commercial one. This records the signals; the
// rating table is built on top of them.
// ---------------------------------------------------------------------------
function recordSecuritySignal({ kind, companyId = null, userId = null, path = null, method = null, detail = null, ip = null }) {
  const allowed = ['denied_access', 'injection_db', 'injection_js', 'volume_spike'];
  if (!allowed.includes(kind)) return null;
  const id = 'sig_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
  try {
    db.prepare(`INSERT INTO security_signal_events (id, kind, company_id, user_id, path, method, detail, ip)
                VALUES (?,?,?,?,?,?,?,?)`).run(id, kind, companyId, userId, path, method, detail ? String(detail).slice(0, 500) : null, ip);
  } catch (_) { return null; }
  return id;
}

// Denied access is already logged by the capability guard, so it is read from
// that table rather than recorded a second time.
function countDeniedAccess({ days = 30, companyId = null } = {}) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  if (companyId) {
    return db.prepare(`
      SELECT COUNT(*) AS c FROM activity_events e
        JOIN company_users cu ON cu.user_id = e.actor_user_id
       WHERE e.action = 'capability_refused' AND e.created_at >= ? AND cu.company_id = ?
    `).get(since, companyId).c;
  }
  return db.prepare(`SELECT COUNT(*) AS c FROM activity_events WHERE action = 'capability_refused' AND created_at >= ?`).get(since).c;
}

function getSecuritySignals({ days = 30, companyId = null, limit = 200 } = {}) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const rows = companyId
    ? db.prepare(`SELECT * FROM security_signal_events WHERE created_at >= ? AND company_id = ? ORDER BY created_at DESC LIMIT ?`).all(since, companyId, limit)
    : db.prepare(`SELECT * FROM security_signal_events WHERE created_at >= ? ORDER BY created_at DESC LIMIT ?`).all(since, limit);
  const counts = db.prepare(`SELECT kind, COUNT(*) AS c FROM security_signal_events WHERE created_at >= ? GROUP BY kind`).all(since);
  const byKind = { denied_access: 0, injection_db: 0, injection_js: 0, volume_spike: 0 };
  counts.forEach(r => { byKind[r.kind] = Number(r.c); });
  // Denied access comes from the capability guard's own log, not from a second
  // recording, so the number matches what the audit trail holds.
  byKind.denied_access = countDeniedAccess({ days, companyId });
  const recorded = rows.map(r => ({
    id: r.id, kind: r.kind, company_id: r.company_id, user_id: r.user_id,
    path: r.path, method: r.method, detail: r.detail, ip: r.ip, created_at: r.created_at
  }));
  // The refused rows live in the audit trail, so the recent-events list reads
  // them from there too; otherwise a page with denials counted would show an
  // empty list beside a non-zero number.
  const deniedSql = companyId
    ? `SELECT e.id, e.actor_user_id, e.entity_id, e.description, e.created_at, cu.company_id
         FROM activity_events e JOIN company_users cu ON cu.user_id = e.actor_user_id
        WHERE e.action = 'capability_refused' AND e.created_at >= ? AND cu.company_id = ?
        ORDER BY e.created_at DESC LIMIT ?`
    : `SELECT e.id, e.actor_user_id, e.entity_id, e.description, e.created_at,
              (SELECT cu.company_id FROM company_users cu WHERE cu.user_id = e.actor_user_id LIMIT 1) AS company_id
         FROM activity_events e
        WHERE e.action = 'capability_refused' AND e.created_at >= ?
        ORDER BY e.created_at DESC LIMIT ?`;
  const denied = companyId
    ? db.prepare(deniedSql).all(since, companyId, limit)
    : db.prepare(deniedSql).all(since, limit);
  const deniedEvents = denied.map(r => ({
    id: r.id, kind: 'denied_access', company_id: r.company_id || null, user_id: r.actor_user_id,
    path: r.entity_id, method: null, detail: r.description, ip: null, created_at: r.created_at
  }));
  const events = recorded.concat(deniedEvents)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, limit);
  return { counts: byKind, events };
}


// The two governance counts the users dashboard tiles show, read from their own
// tables: delegations that expire within fourteen days, and access review
// campaigns still open.
function getGovernanceCounts() {
  return {
    expiringDelegations: db.prepare(`
      SELECT COUNT(*) AS c FROM permission_delegations
       WHERE status = 'active' AND expires_at IS NOT NULL
         AND expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','+14 days')
    `).get().c,
    openAccessReviews: db.prepare(`SELECT COUNT(*) AS c FROM access_review_campaigns WHERE status = 'open'`).get().c
  };
}


// The per-company security rating, rebuilt from the recorded signals.
//
// Sabry defined the rating as a security rating, not a commercial one: it comes
// from denied access attempts, suspected injection against the database or
// against JavaScript, and request volume above a threshold in a short window.
// The thresholds below are ours and are written here so the number on the page
// can be explained: any injection attempt is high; three or more signals of any
// kind is high; one or two signals is medium; nothing is low. The window is 30
// days. No financial figure takes part in it.
function recomputeCompanyRiskRatings({ windowDays = 30 } = {}) {
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000).toISOString();
  const companies = db.prepare('SELECT id FROM companies').all();
  const upsert = db.prepare(`
    INSERT INTO company_risk_ratings (company_id, window_days, denied_count, injection_db_count, injection_js_count, volume_count, rating, computed_at)
    VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(company_id) DO UPDATE SET
      window_days = excluded.window_days,
      denied_count = excluded.denied_count,
      injection_db_count = excluded.injection_db_count,
      injection_js_count = excluded.injection_js_count,
      volume_count = excluded.volume_count,
      rating = excluded.rating,
      computed_at = excluded.computed_at
  `);
  const counts = db.prepare(`
    SELECT kind, COUNT(*) AS c FROM security_signal_events
     WHERE company_id = ? AND created_at >= ? GROUP BY kind
  `);
  companies.forEach(c => {
    const rows = counts.all(c.id, since);
    const n = { denied_access: 0, injection_db: 0, injection_js: 0, volume_spike: 0 };
    rows.forEach(r => { n[r.kind] = Number(r.c); });
    n.denied_access = countDeniedAccess({ days: windowDays, companyId: c.id });
    const total = n.denied_access + n.injection_db + n.injection_js + n.volume_spike;
    const rating = (n.injection_db > 0 || n.injection_js > 0 || total >= 3) ? 'high' : (total > 0 ? 'medium' : 'low');
    upsert.run(c.id, windowDays, n.denied_access, n.injection_db, n.injection_js, n.volume_spike, rating, new Date().toISOString());
  });
  return getCompanyRiskRatings();
}

// Everything the companies dashboard shows, read from its own tables. A count
// with no rows behind it comes back as zero, and a quality score that has never
// been measured comes back as null so the card can say it is not recorded.
function getCompaniesDashboard({ months = 6 } = {}) {
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);

  const cap = one(`SELECT COALESCE(SUM(capacity),0) AS total, COALESCE(SUM(seats_reserved),0) AS reserved
                     FROM trips WHERE status IN ('open','upcoming','active')`);
  const total = Number(cap.total || 0);
  const reserved = Number(cap.reserved || 0);

  const latestQuality = `
    SELECT q.company_id, q.score_pct, q.measured_at
      FROM company_quality_scores q
      JOIN (SELECT company_id, MAX(measured_at) AS m FROM company_quality_scores GROUP BY company_id) x
        ON x.company_id = q.company_id AND x.m = q.measured_at`;

  const companies = all(`
    SELECT c.id, c.name_ar, c.name_en, c.status, q.score_pct, q.measured_at
      FROM companies c
      LEFT JOIN (${latestQuality}) q ON q.company_id = c.id
     ORDER BY c.name_ar`);

  const since = new Date(Date.now() - months * 31 * 24 * 60 * 60 * 1000).toISOString();
  const bookingsByMonth = all(`SELECT substr(created_at,1,7) AS ym, COUNT(*) AS n
                                 FROM bookings WHERE created_at >= ? GROUP BY ym`, since);
  const qualityByMonth = all(`SELECT substr(measured_at,1,7) AS ym, ROUND(AVG(score_pct)) AS pct
                                FROM company_quality_scores WHERE measured_at >= ? GROUP BY ym`, since);

  return {
    kpis: {
      companies_total: one('SELECT COUNT(*) AS c FROM companies').c,
      companies_active: one("SELECT COUNT(*) AS c FROM companies WHERE status = 'active'").c,
      companies_suspended: one("SELECT COUNT(*) AS c FROM companies WHERE status = 'suspended'").c,
      // One vocabulary for the writer and the counters: see server/applicationStatuses.js.
      applications_pending: one("SELECT COUNT(*) AS c FROM company_applications WHERE status IN (" + OPEN_APPLICATION_STATUSES.map((x) => "'" + x + "'").join(',') + ")").c,
      contracts_active: one("SELECT COUNT(*) AS c FROM contracts WHERE status IN ('active','near_renewal')").c,
      contracts_near_renewal: one("SELECT COUNT(*) AS c FROM contracts WHERE status = 'near_renewal'").c,
      programs_active: one("SELECT COUNT(*) AS c FROM programs WHERE status = 'active'").c,
      trips_active: one("SELECT COUNT(*) AS c FROM trips WHERE status IN ('open','upcoming','active')").c,
      capacity_total: total,
      capacity_reserved: reserved,
      capacity_pct: total ? Math.round((reserved / total) * 100) : null,
      capacity_seats_left: total ? total - reserved : 0,
      // A pending decision is an approval row waiting, or a company application waiting:
      // the same fact the applications card counts, so the two cards cannot disagree.
      approvals_pending: one("SELECT COUNT(*) AS c FROM approvals WHERE status = 'pending'").c
        + one("SELECT COUNT(*) AS c FROM company_applications WHERE status IN (" + OPEN_APPLICATION_STATUSES.map((x) => "'" + x + "'").join(',') + ")").c,
      cases_open: one("SELECT COUNT(*) AS c FROM company_cases WHERE status IN ('open','in_progress')").c,
      risks_high: one("SELECT COUNT(*) AS c FROM company_risk_ratings WHERE rating = 'high'").c,
      risks_medium: one("SELECT COUNT(*) AS c FROM company_risk_ratings WHERE rating = 'medium'").c,
      quality_measured: one('SELECT COUNT(DISTINCT company_id) AS c FROM company_quality_scores').c
    },
    companies,
    trend: { bookings: bookingsByMonth, quality: qualityByMonth },
    risks: all(`SELECT r.company_id, c.name_ar, c.name_en, r.rating, r.denied_count,
                       r.injection_db_count, r.injection_js_count, r.volume_count, r.computed_at
                  FROM company_risk_ratings r JOIN companies c ON c.id = r.company_id
                 WHERE r.rating IN ('medium','high')
                 ORDER BY CASE r.rating WHEN 'high' THEN 0 ELSE 1 END, r.computed_at DESC`),
    cases: all(`SELECT cc.id, cc.company_id, c.name_ar AS company_name_ar, c.name_en AS company_name_en,
                       cc.kind, cc.severity, cc.status, cc.title_ar, cc.title_en, cc.opened_at
                  FROM company_cases cc JOIN companies c ON c.id = cc.company_id
                 WHERE cc.status IN ('open','in_progress')
                 ORDER BY cc.opened_at DESC LIMIT 20`),
    applications: all(`SELECT ca.id, ca.company_id, ca.proposed_name_ar, ca.proposed_name_en,
                              ca.license_number, ca.status, ca.submitted_at, ca.notes,
                              c.name_ar AS company_name_ar, c.name_en AS company_name_en
                         FROM company_applications ca
                         LEFT JOIN companies c ON c.id = ca.company_id
                        WHERE ca.status IN (${OPEN_APPLICATION_STATUSES.map((x) => "'" + x + "'").join(',')})
                        ORDER BY ca.submitted_at DESC LIMIT 20`),
    contracts: all(`SELECT ct.id, ct.contract_number, ct.status, ct.signed_at, ct.created_at,
                           c.name_ar AS company_name_ar, c.name_en AS company_name_en
                      FROM contracts ct
                      LEFT JOIN bookings b ON b.id = ct.booking_id
                      LEFT JOIN companies c ON c.id = b.company_id
                     ORDER BY ct.created_at DESC LIMIT 20`),
    trips: all(`SELECT t.id, t.code, t.program_id, t.departure_date, t.return_date,
                       t.capacity, t.seats_reserved, t.status,
                       p.title_ar AS program_title_ar, p.title_en AS program_title_en
                  FROM trips t LEFT JOIN programs p ON p.id = t.program_id
                 ORDER BY t.departure_date ASC LIMIT 30`),
    programs: all(`SELECT id, title_ar, title_en, status FROM programs ORDER BY sort_order`),
    agreements: {
      published: one("SELECT COUNT(*) AS c FROM contracts WHERE status IN ('active','signed')").c,
      conflicts_recorded: null
    },
    approvals: all(`SELECT a.id, a.target_type, a.target_id, a.status, a.note, a.created_at
                      FROM approvals a WHERE a.status = 'pending'
                     ORDER BY a.created_at DESC LIMIT 20`),
    activity: all(`SELECT e.id, e.action, e.description, e.created_at, u.name AS actor_name
                     FROM activity_events e LEFT JOIN users u ON u.id = e.actor_user_id
                    ORDER BY e.created_at DESC LIMIT 8`)
  };
}

// The governance page's four read-only lists: the companies with their quality
// score, every case, the approvals, and the activity trail. Nothing here is
// computed: a tab with no rows shows its empty state.
function getCompaniesGovernance({ activityLimit = 100 } = {}) {
  return {
    companies: db.prepare(`
      SELECT c.id, c.name_ar, c.name_en, c.status, q.score_pct, q.measured_at
        FROM companies c
        LEFT JOIN (SELECT qq.company_id, qq.score_pct, qq.measured_at
                     FROM company_quality_scores qq
                     JOIN (SELECT company_id, MAX(measured_at) AS m FROM company_quality_scores GROUP BY company_id) x
                       ON x.company_id = qq.company_id AND x.m = qq.measured_at) q
          ON q.company_id = c.id
       ORDER BY c.name_ar`).all(),
    cases: db.prepare(`
      SELECT cc.id, cc.company_id, cc.kind, cc.severity, cc.status, cc.title_ar, cc.title_en,
             cc.opened_at, cc.closed_at, c.name_ar AS company_name_ar, c.name_en AS company_name_en
        FROM company_cases cc JOIN companies c ON c.id = cc.company_id
       ORDER BY CASE cc.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, cc.opened_at DESC
       LIMIT 100`).all(),
    approvals: db.prepare(`
      SELECT a.id, a.target_type, a.target_id, a.status, a.note, a.created_at, a.decided_at,
             u.name AS requested_by_name
        FROM approvals a LEFT JOIN users u ON u.id = a.requested_by_user_id
       ORDER BY CASE a.status WHEN 'pending' THEN 0 ELSE 1 END, a.created_at DESC LIMIT 100`).all(),
    activity: db.prepare(`
      SELECT e.id, e.action, e.description, e.created_at, e.entity_type, e.entity_id, u.name AS actor_name
        FROM activity_events e LEFT JOIN users u ON u.id = e.actor_user_id
       ORDER BY e.created_at DESC LIMIT ?`).all(activityLimit)
  };
}

// The partner-hub network figures: how much activity the platform actually holds.
// These are the numbers a pending applicant sees on the overview page, so each one
// is a count from its own table and reads zero on an empty install.
function getNetworkStats() {
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);

  const activeCompanies = one("SELECT COUNT(*) AS c FROM companies WHERE status = 'active'").c;
  const withLicense = one(`SELECT COUNT(*) AS c FROM companies
                            WHERE status = 'active'
                              AND COALESCE(TRIM(license_number),'') <> ''`).c;

  // The response-time figure on the overview is the configured internal request
  // SLA, not a number typed into the page. NULL when nobody has set one.
  const slaRow = one("SELECT value FROM app_settings WHERE key = 'internal_request_sla_minutes'");
  const slaMinutes = slaRow && slaRow.value !== '' && Number.isFinite(Number(slaRow.value))
    ? Number(slaRow.value) : null;

  return {
    companies_contracted: activeCompanies,
    companies_with_license: withLicense,
    pilgrims_reached: one('SELECT COUNT(DISTINCT person_id) AS c FROM bookings').c,
    requests_received: one('SELECT COUNT(*) AS c FROM requests').c,
    requests_directed: one('SELECT COUNT(*) AS c FROM requests WHERE program_id IS NOT NULL').c,
    bookings_completed: one("SELECT COUNT(*) AS c FROM bookings WHERE status = 'completed'").c,
    agreements_signed: one('SELECT COUNT(*) AS c FROM agreements WHERE signed_at IS NOT NULL').c,
    active_programs: one("SELECT COUNT(*) AS c FROM programs WHERE status = 'active'").c,
    response_sla_minutes: slaMinutes,
    // Requests per calendar month for the last six months, oldest first. Months
    // with no requests are returned as zero rather than left out, so the chart
    // shows an honest flat line instead of a gap.
    monthly_requests: (function () {
      const out = [];
      const now = new Date();
      for (let i = 5; i >= 0; i -= 1) {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
        const key = d.toISOString().slice(0, 7);
        out.push({
          month: key,
          count: one(`SELECT COUNT(*) AS c FROM requests WHERE substr(created_at, 1, 7) = ?`, key).c
        });
      }
      return out;
    })(),
    // Active companies per governorate, the network's real geography.
    governorates: all(`SELECT COALESCE(NULLIF(TRIM(governorate), ''), 'غير مسجل') AS governorate,
                              COUNT(*) AS companies
                         FROM companies WHERE status = 'active'
                        GROUP BY 1 ORDER BY companies DESC, governorate`),
    partners: all(`SELECT c.id, c.name_ar, c.name_en, c.governorate, c.partnership_level,
                          COALESCE(TRIM(c.license_number),'') AS license_number,
                          (SELECT COUNT(*) FROM programs p
                            WHERE p.company_id = c.id AND p.status = 'active') AS active_programs
                     FROM companies c WHERE c.status = 'active'
                    ORDER BY c.name_ar LIMIT 6`)
  };
}

// The company row an applicant account belongs to, matched on the phone or the
// email the company filed. NULL when the account has no company row yet.
function findCompanyIdForUser(user) {
  if (!user) return null;
  const row = db.prepare(`
    SELECT id FROM companies
     WHERE (phone <> '' AND phone = ?)
        OR (email <> '' AND email = ?)
     ORDER BY created_at LIMIT 1`).get(user.phone || '', user.email || '');
  return row ? row.id : null;
}

// The partnership application an applicant account filed. Documents for a
// company still under review are filed against the application, not the
// company row, which does not exist yet.
function findApplicationIdForUser(user) {
  if (!user) return null;
  const row = db.prepare(`
    SELECT id FROM company_applications
     WHERE (phone <> '' AND phone = ?)
        OR (email <> '' AND email = ?)
     ORDER BY created_at DESC LIMIT 1`).get(user.phone || '', user.email || '');
  return row ? row.id : null;
}

// The documents an applicant has actually uploaded. Matched on the company row
// that belongs to the account, and on the account id itself, because a document
// may be filed either way. No rows means nothing was uploaded, and the page says
// so instead of listing files that do not exist.
function getApplicantDocuments(ownerIds) {
  const ids = (ownerIds || []).filter(Boolean);
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(',');
  return db.prepare(`
    SELECT d.id, d.owner_type, d.owner_id, d.kind, d.file_path, d.mime_type,
           d.byte_size, d.review_status, d.created_at
      FROM documents d
     WHERE d.owner_id IN (${placeholders})
     ORDER BY d.created_at DESC`).all(...ids).map((r) => ({
    ...r,
    filename: r.file_path ? String(r.file_path).split('/').pop() : null
  }));
}

// The control center: platform health, the rule-based insights, the milestones the
// data itself proves, the backup state and the analytics series. Every number is a
// count or a measured value; a part with no rows says so instead of showing a
// placeholder.
function getControlCenter({ months = 6 } = {}) {
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);

  // A real round trip to the database, timed, rather than a made-up latency.
  const t0 = process.hrtime.bigint();
  one('SELECT 1 AS ok');
  const dbMs = Number(process.hrtime.bigint() - t0) / 1e6;

  const since24 = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const overdueRequests = one(`SELECT COUNT(*) AS c FROM requests
                                WHERE status NOT IN ('completed','cancelled','rejected')`).c;
  const openIncidents = all(`SELECT id, title_ar, title_en, severity, status, created_at
                               FROM security_incidents
                              WHERE status NOT IN ('resolved','closed')
                              ORDER BY created_at DESC LIMIT 10`);
  const signals24 = one(`SELECT COUNT(*) AS c FROM security_signal_events WHERE created_at >= ?`, since24).c;
  const denied24 = one(`SELECT COUNT(*) AS c FROM activity_events
                         WHERE action = 'capability_refused' AND created_at >= ?`, since24).c;
  const riskCompanies = one(`SELECT COUNT(*) AS c FROM company_risk_ratings WHERE rating IN ('medium','high')`).c;
  const pendingApprovals = one(`SELECT COUNT(*) AS c FROM approvals WHERE status = 'pending'`).c;
  const openCases = one(`SELECT COUNT(*) AS c FROM company_cases WHERE status IN ('open','in_progress')`).c;
  const unreadNotifications = one(`SELECT COUNT(*) AS c FROM notifications WHERE is_read = 0`).c;

  const insights = [];
  if (overdueRequests) insights.push({ id: 'open_requests', urgency: 'high', count: overdueRequests,
    title_ar: 'طلبات لسه مفتوحة', title_en: 'Requests still open',
    detected_ar: overdueRequests + ' طلب مفتوح في جدول الطلبات',
    detected_en: overdueRequests + ' open requests in the requests table',
    next_step_ar: 'راجع صفحة الطلبات اليومية', next_step_en: 'Review the daily requests page',
    href: 'admin-daily-requests.html' });
  if (signals24) insights.push({ id: 'signals', urgency: 'critical', count: signals24,
    title_ar: 'إشارات أمنية في آخر ٢٤ ساعة', title_en: 'Security signals in the last 24 hours',
    detected_ar: signals24 + ' إشارة مسجلة في security_signal_events',
    detected_en: signals24 + ' signals in security_signal_events',
    next_step_ar: 'افتح تبويب المخاطر في صفحة الحوكمة', next_step_en: 'Open the risk tab in governance',
    href: 'admin-companies-governance.html?tab=risk' });
  if (denied24) insights.push({ id: 'denied', urgency: 'high', count: denied24,
    title_ar: 'محاولات وصول مرفوضة', title_en: 'Denied access attempts',
    detected_ar: denied24 + ' محاولة مرفوضة في آخر ٢٤ ساعة',
    detected_en: denied24 + ' refusals in the last 24 hours',
    next_step_ar: 'راجع سجل التدقيق', next_step_en: 'Review the audit trail',
    href: 'admin-users-security.html' });
  if (riskCompanies) insights.push({ id: 'risk', urgency: 'medium', count: riskCompanies,
    title_ar: 'شركات بتقييم متوسط أو مرتفع', title_en: 'Companies rated medium or high risk',
    detected_ar: riskCompanies + ' شركة في company_risk_ratings',
    detected_en: riskCompanies + ' companies in company_risk_ratings',
    next_step_ar: 'راجع تقييمات المخاطر', next_step_en: 'Review the risk ratings',
    href: 'admin-companies-governance.html?tab=risk' });
  if (pendingApprovals) insights.push({ id: 'approvals', urgency: 'medium', count: pendingApprovals,
    title_ar: 'موافقات معلقة', title_en: 'Pending approvals',
    detected_ar: pendingApprovals + ' موافقة بانتظار قرار',
    detected_en: pendingApprovals + ' approvals awaiting a decision',
    next_step_ar: 'افتح مركز الموافقات', next_step_en: 'Open the approvals center',
    href: 'admin-companies-governance.html?tab=approvals' });
  if (openCases) insights.push({ id: 'cases', urgency: 'medium', count: openCases,
    title_ar: 'حالات مفتوحة على الشركات', title_en: 'Open company cases',
    detected_ar: openCases + ' حالة مفتوحة في company_cases',
    detected_en: openCases + ' open cases in company_cases',
    next_step_ar: 'افتح تبويب الحالات', next_step_en: 'Open the cases tab',
    href: 'admin-companies-governance.html?tab=cases' });

  const backup = one(`SELECT id, reference, status, started_at, finished_at, size_bytes, integrity
                        FROM backup_runs ORDER BY started_at DESC LIMIT 1`);

  const monthsSince = new Date(Date.now() - months * 31 * 24 * 60 * 60 * 1000).toISOString();
  const bookingsByMonth = all(`SELECT substr(created_at,1,7) AS ym, COUNT(*) AS n FROM bookings
                                WHERE created_at >= ? GROUP BY ym ORDER BY ym`, monthsSince);
  const paymentsByMonth = all(`SELECT substr(created_at,1,7) AS ym, COUNT(*) AS n FROM payments
                                WHERE created_at >= ? GROUP BY ym ORDER BY ym`, monthsSince);
  const geo = all(`SELECT COALESCE(NULLIF(TRIM(governorate),''),'غير محدد') AS governorate, COUNT(*) AS n
                     FROM companies GROUP BY governorate ORDER BY n DESC`);

  return {
    health: {
      database_ms: Math.round(dbMs * 100) / 100,
      uptime_seconds: Math.round(process.uptime()),
      signals_24h: signals24,
      denied_24h: denied24,
      unread_notifications: unreadNotifications,
      open_incidents: openIncidents
    },
    insights,
    milestones: all(`SELECT action, description, created_at FROM activity_events
                      ORDER BY created_at ASC LIMIT 6`),
    backup: backup || null,
    analytics: { bookings: bookingsByMonth, payments: paymentsByMonth, geo }
  };
}

// The governance page's global search: one term matched against company names,
// licence numbers, applications, contract numbers and program titles. Only rows
// that exist come back.
function searchCompanies(term, { limit = 25 } = {}) {
  const q = String(term || '').trim();
  if (!q) return [];
  const like = '%' + q + '%';
  const out = [];
  db.prepare(`SELECT id, name_ar, name_en, license_number FROM companies
               WHERE name_ar LIKE ? OR name_en LIKE ? OR license_number LIKE ? LIMIT ?`)
    .all(like, like, like, limit).forEach(r => out.push({
      kind: 'company', id: r.id, title_ar: r.name_ar, title_en: r.name_en || r.name_ar,
      href: 'admin-company-profile.html?id=' + encodeURIComponent(r.id)
    }));
  db.prepare(`SELECT id, proposed_name_ar, proposed_name_en, status FROM company_applications
               WHERE proposed_name_ar LIKE ? OR proposed_name_en LIKE ? OR license_number LIKE ? LIMIT ?`)
    .all(like, like, like, limit).forEach(r => out.push({
      kind: 'application', id: r.id, title_ar: r.proposed_name_ar, title_en: r.proposed_name_en || r.proposed_name_ar,
      href: 'admin-companies-applications.html'
    }));
  db.prepare(`SELECT id, contract_number, status FROM contracts WHERE contract_number LIKE ? LIMIT ?`)
    .all(like, limit).forEach(r => out.push({
      kind: 'contract', id: r.id, title_ar: r.contract_number, title_en: r.contract_number,
      href: 'admin-companies-contracts.html'
    }));
  db.prepare(`SELECT id, title_ar, title_en FROM programs WHERE title_ar LIKE ? OR title_en LIKE ? LIMIT ?`)
    .all(like, like, limit).forEach(r => out.push({
      kind: 'program', id: r.id, title_ar: r.title_ar, title_en: r.title_en || r.title_ar,
      href: 'admin-companies-programs.html'
    }));
  return out.slice(0, limit);
}

// Approving or rejecting a company's request to change a field on its file. The
// request row keeps the decision, and the change is written to the company row
// itself so the file matches what was approved.
function decideCompanyDataUpdateRequest(id, decision, adminUser) {
  const allowed = ['approved', 'rejected'];
  if (!allowed.includes(decision)) throw new Error('INVALID_DECISION');
  const row = db.prepare('SELECT * FROM company_data_update_requests WHERE id = ?').get(id);
  if (!row) throw new Error('REQUEST_NOT_FOUND');
  if (row.status !== 'pending_approval') throw new Error('ALREADY_DECIDED');
  const now = new Date().toISOString();
  db.prepare(`UPDATE company_data_update_requests
                 SET status = ?, decided_by_user_id = ?, decided_at = ?
               WHERE id = ?`).run(decision, adminUser ? adminUser.id : null, now, id);
  if (decision === 'approved' && row.field_name && row.new_value != null) {
    const allowedFields = ['name_ar', 'name_en', 'license_number', 'commercial_registry',
      'responsible_person', 'phone', 'email', 'whatsapp', 'governorate', 'address'];
    if (allowedFields.includes(row.field_name)) {
      db.prepare(`UPDATE companies SET ${row.field_name} = ?, updated_at = ? WHERE id = ?`)
        .run(row.new_value, now, row.company_id);
    }
  }
  // The decision is written into the activity trail the dashboard reads, so an
  // approval shows up in recent activity without a second log.
  try {
    db.prepare(`INSERT INTO activity_events (id, actor_user_id, entity_type, entity_id, action, description, created_at)
                VALUES (?,?,?,?,?,?,?)`).run(
      'act_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'),
      adminUser ? adminUser.id : null, 'company_data_update_request', id,
      decision === 'approved' ? 'company_data_update_approved' : 'company_data_update_rejected',
      (decision === 'approved' ? 'Approved' : 'Rejected') + ' a data update for company ' + row.company_id,
      now);
  } catch (_) {}
  return db.prepare('SELECT * FROM company_data_update_requests WHERE id = ?').get(id);
}

// The branches and documents page: the offices a company runs, the people it is
// reached through, the field updates it has asked for, and the documents the
// table holds. Every list comes back empty when nothing has been entered.
function getCompanyBranchesDocs() {
  return {
    branches: db.prepare(`
      SELECT b.id, b.company_id, b.name_ar, b.name_en, b.manager_ar, b.manager_en,
             b.phone, b.address, b.status, c.name_ar AS company_name_ar, c.name_en AS company_name_en
        FROM company_branches b JOIN companies c ON c.id = b.company_id
       ORDER BY c.name_ar, b.name_ar`).all(),
    contacts: db.prepare(`
      SELECT ct.id, ct.company_id, ct.name_ar, ct.name_en, ct.role_ar, ct.role_en,
             ct.phone, ct.email, ct.is_primary, c.name_ar AS company_name_ar, c.name_en AS company_name_en
        FROM company_contacts ct JOIN companies c ON c.id = ct.company_id
       ORDER BY ct.is_primary DESC, ct.name_ar`).all(),
    update_requests: db.prepare(`
      SELECT u.id, u.company_id, u.field_name, u.field_label_ar, u.field_label_en,
             u.old_value, u.new_value, u.status, u.created_at, u.decided_at,
             c.name_ar AS company_name_ar, c.name_en AS company_name_en
        FROM company_data_update_requests u JOIN companies c ON c.id = u.company_id
       ORDER BY u.created_at DESC LIMIT 100`).all(),
    documents: db.prepare(`
      SELECT d.id, d.owner_type, d.owner_id, d.kind, d.file_path, d.mime_type, d.byte_size,
             d.review_status, d.created_at
        FROM documents d ORDER BY d.created_at DESC LIMIT 200`).all().map((r) => ({
      ...r,
      filename: r.file_path ? String(r.file_path).split('/').pop() : r.id
    }))
  };
}

// Company data completeness, computed from the companies table rather than
// written into the page. A company counts as complete when the five fields the
// file needs are all filled; the page shows the percentage and the counts, and
// says nothing is recorded when there are no companies yet.
function getCompanyDataCompleteness() {
  const row = db.prepare(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN COALESCE(TRIM(license_number),'') <> ''
                     AND COALESCE(TRIM(commercial_registry),'') <> ''
                     AND COALESCE(TRIM(responsible_person),'') <> ''
                     AND COALESCE(TRIM(phone),'') <> ''
                     AND COALESCE(TRIM(email),'') <> ''
                    THEN 1 ELSE 0 END) AS complete
      FROM companies
  `).get();
  const total = Number(row.total || 0);
  const complete = Number(row.complete || 0);
  return {
    total,
    complete,
    pct: total ? Math.round((complete / total) * 100) : null,
    fields: ['license_number', 'commercial_registry', 'responsible_person', 'phone', 'email']
  };
}

function getCompanyRiskRatings() {
  return db.prepare(`
    SELECT r.*, c.name_ar, c.name_en
      FROM company_risk_ratings r JOIN companies c ON c.id = r.company_id
     ORDER BY CASE r.rating WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, c.name_ar
  `).all().map(r => ({
    company_id: r.company_id,
    company_name_ar: r.name_ar,
    company_name_en: r.name_en || r.name_ar,
    window_days: Number(r.window_days),
    denied_count: Number(r.denied_count),
    injection_db_count: Number(r.injection_db_count),
    injection_js_count: Number(r.injection_js_count),
    volume_count: Number(r.volume_count),
    rating: r.rating,
    computed_at: r.computed_at
  }));
}

// ---------------------------------------------------------------------------
// account creation used by the public sign-up pages
// ---------------------------------------------------------------------------
function createCustomerAccount({ name, phone, email = null, governorate = null, password }) {
  const cleanPhone = normalizePhone(phone);
  const cleanEmail = email && String(email).trim() ? String(email).trim().toLowerCase() : null;
  const conflict = checkPhoneOrEmailExists(cleanPhone, cleanEmail);
  if (conflict) {
    const err = new Error(conflict.conflict === 'phone' ? 'PHONE_EXISTS' : 'EMAIL_EXISTS');
    err.code = err.message;
    throw err;
  }
  const person = identity.ensurePerson({ fullName: String(name).trim(), phone: cleanPhone, email: cleanEmail, governorate });
  const { salt, hash } = hashPassword(password);
  const row = identity.createUser({
    id: 'usr_cust_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'),
    personId: person.id, name: String(name).trim(), phone: cleanPhone, email: cleanEmail,
    governorate: governorate || null, role: 'customer', salt, hash
  });
  recordAuditLog({ actorUserId: row.id, actorRole: 'customer', targetUserId: row.id, action: 'CUSTOMER_ACCOUNT_CREATED' });
  return getUserById(row.id);
}

function createNewCompanyAccount({ companyName, responsiblePerson, phone, governorate, licenseNumber = null, email = null, notes = null, password }) {
  const cleanPhone = normalizePhone(phone);
  const cleanEmail = email && String(email).trim() ? String(email).trim().toLowerCase() : null;
  const conflict = checkPhoneOrEmailExists(cleanPhone, cleanEmail);
  if (conflict) {
    const err = new Error(conflict.conflict === 'phone' ? 'PHONE_EXISTS' : 'EMAIL_EXISTS');
    err.code = err.message;
    throw err;
  }
  const person = identity.ensurePerson({
    fullName: String(companyName).trim(), phone: cleanPhone, email: cleanEmail, governorate: governorate || null
  });
  const { salt, hash } = hashPassword(password);
  const row = identity.createUser({
    id: 'usr_newcomp_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'),
    personId: person.id, name: String(companyName).trim(), phone: cleanPhone, email: cleanEmail,
    governorate: governorate || null, role: 'new_company', salt, hash, status: 'pending_review'
  });
  companiesRepo.createApplication({
    applicantPersonId: person.id,
    proposedNameAr: String(companyName).trim(),
    responsiblePerson: String(responsiblePerson).trim(),
    licenseNumber: licenseNumber ? String(licenseNumber).trim() : null,
    phone: cleanPhone,
    email: cleanEmail,
    status: 'submitted',
    notes: notes ? String(notes).trim() : 'طلب انضمام شركة سياحة جديدة قيد المراجعة الإدارية'
  });
  recordAuditLog({ actorUserId: row.id, actorRole: 'new_company', targetUserId: row.id, action: 'COMPANY_APPLICATION_SUBMITTED' });
  return getUserById(row.id);
}

// ---------------------------------------------------------------------------
// admin workspace
// ---------------------------------------------------------------------------
function getAdminUsersOverview() {
  const users = identity.listUsers().map(u => {
    const shaped = shapeUser(u);
    return {
      id: shaped.id, name: shaped.name, name_en: shaped.name_en, phone: shaped.phone, email: shaped.email,
      can_create_accounts: shaped.can_create_accounts === true,
      governorate: shaped.governorate, role: shaped.role, company_name: shaped.company_name,
      company_name_en: shaped.company_name_en, responsible_person: shaped.responsible_person,
      license_number: shaped.license_number, partnership_level: shaped.partnership_level,
      contract_status: shaped.contract_status, status: shaped.status,
      application_status: shaped.application_status, application_submitted_at: shaped.application_submitted_at,
      last_login_at: shaped.last_login_at, created_at: shaped.created_at, updated_at: shaped.updated_at,
      company_id: shaped.company_id,
      active_sessions: identity.countActiveSessions(u.id)
    };
  });
  const roles = identity.listRoles().map(r => ({
    id: r.id, title_ar: r.title_ar, title_en: r.title_en, workspace: r.workspace, permissions: r.permissions
  }));
  const salesEmployees = salesRepo.listEmployees ? salesRepo.listEmployees() : [];
  const accountsEmployees = db.prepare(`
    SELECT u.id, s.user_id, s.employee_code, u.name AS name_ar, u.name_en, s.status
    FROM staff_profiles s JOIN users u ON u.id = s.user_id
  `).all();
  // The sessions that are live right now, from the sessions table. The token
  // itself never leaves the server: the page gets the device, the address and
  // the two timestamps it needs to show a session and to end it.
  const liveSessions = db.prepare(`
    SELECT s.user_id, s.ip_address, s.user_agent, s.created_at, s.expires_at, s.last_seen_at, u.name AS user_name
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.expires_at > ?
    ORDER BY s.created_at DESC
    LIMIT 200
  `).all(Date.now()).map((row, i) => ({
    id: 'SES-' + (i + 1),
    user_id: row.user_id,
    user_name: row.user_name,
    ip: row.ip_address || null,
    device: row.user_agent || null,
    started_at: row.created_at,
    last_seen_at: row.last_seen_at,
    expires_at: row.expires_at
  }));
  return {
    users, roles, salesEmployees, accountsEmployees, sessions: liveSessions,
    auditLogs: getAccountAuditLogs({ limit: 50 })
  };
}

function adminCreateUser(payload, adminUser) {
  // One transaction for the whole account: person, login, role and the
  // role-specific profile row. All of it lands, or none of it does.
  return database.tx(() => adminCreateUserTx(payload || {}, adminUser));
}

function adminCreateUserTx({ name, nameEn = null, phone, email = null, governorate = 'cairo', role = 'customer',
                             password, status = 'active', companyName = null, responsiblePerson = null,
                             licenseNumber = null }, adminUser) {
  const allowedRoles = new Set(['customer', 'company', 'partner_company', 'new_company', 'accounts_employee',
                                'accountant', 'sales_employee', 'sales_agent', 'admin']);
  if (!allowedRoles.has(role)) throw new Error('INVALID_ROLE');
  const cleanPhone = normalizePhone(phone);
  if (!cleanPhone) throw new Error('INVALID_PHONE');
  const cleanEmail = email && String(email).trim() ? String(email).trim().toLowerCase() : null;
  const conflict = checkPhoneOrEmailExists(cleanPhone, cleanEmail);
  if (conflict) throw new Error(conflict.conflict === 'phone' ? 'PHONE_EXISTS' : 'EMAIL_EXISTS');
  const policy = validatePasswordPolicy(password);
  if (!policy.valid) throw new Error(policy.error);

  if (role === 'sales_employee' || role === 'sales_agent') {
    const res = salesRepo.provisionSalesEmployee({
      email: cleanEmail || ('sales_' + cleanPhone + '@miqat.local'),
      phone: cleanPhone, password, nameAr: name, nameEn: nameEn || name
    });
    const salesPerson = identity.ensurePerson({
      fullName: String(name).trim(), phone: cleanPhone, email: cleanEmail, governorate
    });
    identity.updateUser(res.user.id, {
      role, status, person_id: salesPerson.id,
      name: String(name).trim(), nameEn: nameEn ? String(nameEn).trim() : null,
      governorate: governorate || 'cairo'
    });
    // The admin typed this account's first password, so the account must change
    // it: the users table carries the flag and it was never set on create.
    identity.updateUser(res.user.id, { must_change_password: 1 });
    recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: res.user.id,
                     action: 'ADMIN_USER_CREATED', details: { role, phone: cleanPhone, must_change_password: true } });
    return getUserById(res.user.id);
  }

  const person = identity.ensurePerson({ fullName: String(name).trim(), phone: cleanPhone, email: cleanEmail, governorate });
  const { salt, hash } = hashPassword(password);
  const effectiveStatus = role === 'new_company' && status === 'active' ? 'pending_review' : status;
  const row = identity.createUser({
    id: 'usr_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'),
    personId: person.id, name: String(name).trim(), nameEn: nameEn ? String(nameEn).trim() : null,
    phone: cleanPhone, email: cleanEmail, governorate: governorate || 'cairo', role, salt, hash,
    status: effectiveStatus
  });

  // The admin typed this account's first password, so it must be changed on the
  // first sign-in. The column exists and nothing set it on create.
  identity.updateUser(row.id, { must_change_password: 1 });

  if (role === 'company' || role === 'partner_company') {
    const made = createCompanyWithContract({
      nameAr: companyName || String(name).trim(),
      nameEn: nameEn ? String(nameEn).trim() : null,
      licenseNumber: licenseNumber || null,
      responsiblePerson: responsiblePerson || String(name).trim(),
      phone: cleanPhone, email: cleanEmail, whatsapp: cleanPhone, governorate: governorate || 'cairo',
      status: 'active'
    });
    companiesRepo.linkUserToCompany(made.company.id, row.id, 'owner', 1);
  } else if (role === 'new_company') {
    companiesRepo.createApplication({
      applicantPersonId: person.id,
      proposedNameAr: companyName || String(name).trim(),
      responsiblePerson: responsiblePerson || String(name).trim(),
      licenseNumber: licenseNumber || null,
      phone: cleanPhone, email: cleanEmail, status: 'submitted',
      notes: 'تم إنشاء الحساب بواسطة الإدارة'
    });
  } else if (role === 'accounts_employee' || role === 'accountant') {
    companiesRepo.upsertStaffProfile({
      userId: row.id,
      employeeCode: staffProfileCode(null),
      departmentAr: 'إدارة الحسابات المالية والتسويات',
      departmentEn: 'Financial Accounts & Settlements',
      roleTitleAr: role === 'accountant' ? 'محاسب مالي' : 'موظف حسابات',
      roleTitleEn: role === 'accountant' ? 'Accountant' : 'Accounts Employee',
      whatsapp: cleanPhone
    });
  }

  recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId: row.id,
                   action: 'ADMIN_USER_CREATED', details: { role, phone: cleanPhone } });
  return getUserById(row.id);
}

function adminUpdateUserStatus(targetUserId, newStatus, reason = '', adminUser) {
  const allowed = new Set(['active', 'suspended', 'pending_review', 'restricted', 'disabled', 'rejected']);
  if (!allowed.has(newStatus)) throw new Error('INVALID_STATUS');
  if (targetUserId === adminUser.id && newStatus !== 'active') throw new Error('CANNOT_SUSPEND_SELF');
  const target = getUserById(targetUserId);
  if (!target) throw new Error('USER_NOT_FOUND');
  identity.updateUser(targetUserId, { status: newStatus });
  if (['suspended', 'disabled', 'rejected', 'blocked'].includes(newStatus)) identity.deleteUserSessions(targetUserId);
  const staff = companiesRepo.getStaffProfile(targetUserId);
  if (staff) {
    companiesRepo.upsertStaffProfile({
      userId: targetUserId, status: newStatus === 'active' ? 'active' : 'suspended',
      employeeCode: staff.employee_code,
      departmentAr: staff.department_ar, departmentEn: staff.department_en,
      roleTitleAr: staff.role_title_ar, roleTitleEn: staff.role_title_en
    });
  }
  recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId,
                   action: 'ADMIN_USER_STATUS_CHANGED',
                   details: { prevStatus: target.status, newStatus, reason } });
  return getUserById(targetUserId);
}

/**
 * THE CREATION GRANT.
 *
 * Sabry's rule: creating an account is an explicit grant, not a default. The
 * Super Admin sets it on one administrator at a time, and no flag means no
 * creation whatever else that administrator may do. It is a column, not a row in
 * the denial list, because a capability that is allowed unless denied cannot say
 * "you may not create accounts". The Super Admin tier itself needs no flag.
 */
function canCreateAccounts(user) {
  if (!user || !user.id) return false;
  if (user.role === 'super_admin') return true;
  const row = db.prepare('SELECT can_create_accounts FROM users WHERE id = ?').get(user.id);
  return !!row && Number(row.can_create_accounts) === 1;
}

function setAccountCreationPermission(targetUserId, allowed, adminUser) {
  const target = getUserById(targetUserId);
  if (!target) throw new Error('USER_NOT_FOUND');
  if (target.role !== 'admin') throw new Error('CREATION_GRANT_IS_FOR_ADMINISTRATORS');
  if (!adminUser || adminUser.role !== 'super_admin') throw new Error('SUPER_ADMIN_REQUIRED');
  const next = allowed ? 1 : 0;
  db.prepare('UPDATE users SET can_create_accounts = ?, updated_at = ? WHERE id = ?').run(next, nowIso(), targetUserId);
  recordAuditLog({
    actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId,
    action: next ? 'ACCOUNT_CREATION_GRANTED' : 'ACCOUNT_CREATION_REVOKED',
    details: { previous: Number(target.can_create_accounts || 0) === 1 }
  });
  return shapeUser(getUserById(targetUserId));
}

function adminUpdateUserRole(targetUserId, newRole, reason = '', adminUser) {
  const roleRec = getRoleRecord(newRole);
  if (!roleRec) throw new Error('INVALID_ROLE');
  const target = getUserById(targetUserId);
  if (!target) throw new Error('USER_NOT_FOUND');
  // The Super Admin tier is designated by a named migration that promotes one
  // account by id and records it, not from a screen. A route that hands the tier
  // out would make it ordinary, and an administrator could promote themselves
  // through it.
  if (newRole === 'super_admin' && target.role !== 'super_admin') throw new Error('SUPER_ADMIN_ASSIGNMENT_RESTRICTED');
  // Compared against the actor's own role, not the literal 'admin': a Super Admin
  // changing their own role would otherwise demote the only account that can end
  // a session or approve an account.
  if (targetUserId === adminUser.id && newRole !== adminUser.role) throw new Error('CANNOT_DEMOTE_SELF');
  identity.updateUser(targetUserId, { role: newRole });
  recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId,
                   action: 'ADMIN_USER_ROLE_CHANGED', details: { prevRole: target.role, newRole, reason } });
  return getUserById(targetUserId);
}

function adminResetUserPassword(targetUserId, newPassword, adminUser) {
  const target = getUserById(targetUserId);
  if (!target) throw new Error('USER_NOT_FOUND');
  const policy = validatePasswordPolicy(newPassword);
  if (!policy.valid) throw new Error(policy.error);
  const { salt, hash } = hashPassword(newPassword);
  identity.updateUser(targetUserId, { password_salt: salt, password_hash: hash });
  identity.deleteUserSessions(targetUserId);
  recordAuditLog({ actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId, action: 'ADMIN_PASSWORD_RESET' });
  return true;
}

function adminReviewCompanyApplication(targetUserId, decision, notes = '', adminUser) {
  const target = getUserById(targetUserId);
  if (!target) throw new Error('COMPANY_NOT_FOUND');
  if (!['company', 'partner_company', 'new_company'].includes(target.role)) throw new Error('NOT_A_COMPANY_ACCOUNT');
  if (!['approve', 'reject'].includes(decision)) throw new Error('INVALID_REVIEW_DECISION');

  const person = target.person_id ? identity.getPerson(target.person_id) : null;
  const application = person ? companiesRepo.getLatestApplicationForPerson(person.id) : null;

  if (decision === 'approve') {
    const made = createCompanyWithContract({
      nameAr: application ? application.proposed_name_ar : target.name,
      nameEn: application ? application.proposed_name_en : target.name_en,
      licenseNumber: application ? application.license_number : null,
      responsiblePerson: application ? application.responsible_person : target.name,
      phone: target.phone, email: target.email, whatsapp: target.phone,
      governorate: target.governorate, status: 'active'
    });
    companiesRepo.linkUserToCompany(made.company.id, targetUserId, 'owner', 1);
    if (application) {
      companiesRepo.updateApplicationStatus(application.id, 'approved', { notes, reviewedByUserId: adminUser.id });
      companiesRepo.linkApplicationToCompany(application.id, made.company.id);
    }
    identity.updateUser(targetUserId, { role: 'company', status: 'active' });
  } else {
    if (application) {
      companiesRepo.updateApplicationStatus(application.id, 'rejected', { notes, reviewedByUserId: adminUser.id });
    }
    identity.updateUser(targetUserId, { status: 'rejected' });
    identity.deleteUserSessions(targetUserId);
  }
  recordAuditLog({
    actorUserId: adminUser.id, actorRole: adminUser.role, targetUserId,
    action: decision === 'approve' ? 'COMPANY_APPLICATION_APPROVED' : 'COMPANY_APPLICATION_REJECTED',
    details: { notes }
  });
  return getUserById(targetUserId);
}

// The audit rows a screen shows. Internal ids stay out of the payload: a page
// prints a person's name and a labelled action, never a user id, a token or a
// stored action key.
function getAccountAuditLogs({ limit = 50, action = null } = {}) {
  return getAuditCenterLogs({ limit, action }).rows.map(a => ({
    id: a.id,
    actor_name: a.actor_name || null,
    actor_name_en: a.actor_name_en || null,
    actor_role: a.actor_role || null,
    action: a.action,
    created_at: a.created_at,
    reason: a.reason || null
  }));
}

// The reconciliation card: every case in reconciliation_cases with the company
// it belongs to and the administrator who owns it. Closing one writes the row
// and an audit entry in the same transaction.
function getReconciliationCases({ status = null, limit = 100 } = {}) {
  const params = [];
  let where = 'WHERE 1=1';
  if (status && ['open', 'investigating', 'resolved', 'written_off'].includes(status)) { where += ' AND rc.status = ?'; params.push(status); }
  params.push(Math.min(200, Math.max(1, Number(limit) || 100)));
  return db.prepare(`
    SELECT rc.id, rc.kind, rc.booking_id, rc.payment_id, rc.settlement_id,
           rc.difference_piastres, rc.explanation, rc.status, rc.resolved_at, rc.created_at,
           rc.owner_user_id, u.name AS owner_name, u.name_en AS owner_name_en,
           b.company_id, c.name_ar AS company_name_ar, c.name_en AS company_name_en
      FROM reconciliation_cases rc
      LEFT JOIN bookings b ON b.id = rc.booking_id
      LEFT JOIN companies c ON c.id = b.company_id
      LEFT JOIN users u ON u.id = rc.owner_user_id
      ${where}
     ORDER BY CASE rc.status WHEN 'open' THEN 0 WHEN 'investigating' THEN 1 ELSE 2 END, rc.created_at DESC
     LIMIT ?
  `).all(...params);
}

// The owner's rule for the reconciliation ladder, as he stated it: a case starts
// open, open moves to investigating, investigating moves to resolved or written
// off, and both of those are terminal. A later correction is a new audit entry,
// never a status rewrite of the row. Every other move is refused here, in the
// writer, so it is the route that refuses and not only the screen.
//
// open -> investigating was the edge the rule was missing when it was first
// implemented: with no move out of open, and every case created in open, no case
// could ever move. Pressed, refused with 409 and allowed: [] before this line
// existed; see tools/press-reconciliation-rule.js.
const RECONCILIATION_TRANSITIONS = {
  open: ['investigating'],
  investigating: ['resolved', 'written_off'],
  resolved: [],
  written_off: []
};

function setReconciliationStatus({ id, status, actorUserId = null, note = null }) {
  const before = db.prepare('SELECT * FROM reconciliation_cases WHERE id = ?').get(id);
  if (!before) return { error: 'CASE_NOT_FOUND' };
  if (!['open', 'investigating', 'resolved', 'written_off'].includes(status)) return { error: 'INVALID_STATUS' };
  if (before.status === status) return { changed: false };
  const allowed = RECONCILIATION_TRANSITIONS[before.status] || [];
  if (!allowed.includes(status)) {
    return { error: 'TRANSITION_NOT_ALLOWED', from: before.status, to: status, allowed };
  }
  const now = nowIso();
  database.tx(() => {
    db.prepare('UPDATE reconciliation_cases SET status = ?, resolved_at = ? WHERE id = ?')
      .run(status, status === 'resolved' || status === 'written_off' ? now : null, id);
    db.prepare(`
      INSERT INTO audit_log (id, actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, created_at)
      VALUES (?, ?, 'reconciliation_case.status', 'reconciliation_case', ?, ?, ?, ?, ?)
    `).run(database.newId('aud'), actorUserId, id,
      JSON.stringify({ status: before.status }),
      JSON.stringify({ status }),
      note || 'تحديث حالة حالة مطابقة من مركز المطابقة',
      now);
  });
  return { changed: true };
}

// The two pending counts on the create-account dashboard. One is the open
// approval requests in the approvals table; the other is the accounts the users
// table holds in a pending state. Neither is counted from page state.
function getCreateAccountPending() {
  const approvalsPending = db.prepare("SELECT COUNT(*) AS c FROM approvals WHERE status = 'pending'").get().c;
  const usersPending = db.prepare("SELECT COUNT(*) AS c FROM users WHERE status IN ('pending_review','pending_activation')").get().c;
  const usersPendingActivation = db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'pending_activation'").get().c;
  const usersPendingReview = db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'pending_review'").get().c;
  return { approvals_pending: approvalsPending, users_pending: usersPending, users_pending_activation: usersPendingActivation, users_pending_review: usersPendingReview };
}

// The audit centre: every row in audit_log with the name of the administrator
// who made the decision. The table is append-only, so this is a read and
// nothing here writes to it.
function getAuditCenterLogs({ limit = 100, action = null } = {}) {
  const params = [];
  let where = 'WHERE 1=1';
  if (action) { where += ' AND a.action = ?'; params.push(action); }
  const cap = Math.min(500, Math.max(1, Number(limit) || 100));
  params.push(cap);
  const rowsOut = db.prepare(`
    SELECT a.id, a.actor_user_id, a.actor_role, u.name AS actor_name, u.name_en AS actor_name_en,
           a.action, a.entity_type, a.entity_id, a.reason, a.created_at
      FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id
      ${where}
     ORDER BY a.created_at DESC
     LIMIT ?
  `).all(...params);
  const total = db.prepare('SELECT COUNT(*) AS c FROM audit_log').get().c;
  return { rows: rowsOut, total };
}

// ---------------------------------------------------------------------------
// boot: create the tables, seed the rows the pages expect, expose the module
// ---------------------------------------------------------------------------
const salesRepo = createSalesRepository({ db, normalizePhone, hashPassword });

// Marking a row as planted by the installer. Only the seeding functions in this
// file call this; no API route does, so a row a real user creates is never demo
// however old or new it is.
// The same idea for a table whose demo rows are found by a condition rather than
// an id, where the row id is minted inside a repo call.
function markDemoRowsWhere(table, where, value) {
  try {
    const stmt = db.prepare('UPDATE ' + table + ' SET is_demo = 1 WHERE ' + where);
    return (value === null || value === undefined ? stmt.run() : stmt.run(value)).changes || 0;
  } catch (_) { return 0; }
}

function markDemoRows(table, ids) {
  const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
  if (!list.length) return 0;
  try {
    const stmt = db.prepare('UPDATE ' + table + ' SET is_demo = 1 WHERE id = ?');
    let n = 0;
    for (const id of list) n += stmt.run(id).changes || 0;
    return n;
  } catch (_) { return 0; }
}

// The demo rows this file plants at install carry no is_demo flag on every
// table (only the sales tables have one), so the install records the moment it
// seeded them. Anything created at or before that moment is install demo data,
// and the pages badge it as such instead of calling it live.
// One-time upgrade for a database created before the flag existed: if a seed
// moment was recorded and nothing carries the flag yet, flag the rows that were
// there at that moment. After this runs once the timestamp is never consulted
// again; from then on a row is demo only when the seeding code flagged it.
function backfillDemoFlags() {
  const tables = ['companies', 'programs', 'trips', 'offers', 'agreements',
    'agreement_commission_rules', 'users', 'persons', 'notifications', 'sales_employees',
    'staff_profiles', 'employee_requests', 'requests', 'bookings', 'contracts',
    'company_notifications', 'company_applications'];
  try {
    const marker = (db.prepare("SELECT value FROM app_settings WHERE key = 'demo_seeded_at'").get() || {}).value;
    if (!marker) return;
    const already = tables.reduce((n, t) => {
      try { return n + db.prepare('SELECT COUNT(*) AS c FROM ' + t + ' WHERE is_demo = 1').get().c; } catch (_) { return n; }
    }, 0);
    if (already > 0) return;
    let flagged = 0;
    for (const t of tables) {
      try { flagged += db.prepare('UPDATE ' + t + ' SET is_demo = 1 WHERE created_at <= ?').run(marker).changes || 0; } catch (_) {}
    }
    if (flagged) console.log('[seed] is_demo set on ' + flagged + ' rows created before the recorded seed moment');
  } catch (_) {}
}

// The rows the install seeds are demo content, and a database that already holds
// them never runs the seed again. This flags them by the ids and keys the seed
// uses, so an existing install ends up saying the same thing as a new one.
function flagKnownSeedRows() {
  const mark = (table, where, value) => markDemoRowsWhere(table, where, value);
  mark('sales_work_sessions', "id IN ('SWS-D-01','SWS-D-02')", null);
  mark('sales_points_ledger', "id = 'PTS-D-001'", null);
  mark('sales_employee_badges', "id IN ('EB-D-001','EB-D-002')", null);
  mark('agreement_commission_rules', "agreement_id = 'agr_aldorra_company'", null);
  mark('agreement_history', "agreement_id = 'agr_aldorra_company'", null);
  mark('company_users', "company_id = 'comp_aldorra_01'", null);
  mark('staff_profiles', "user_id = 'usr_acc_01156379993'", null);
  try {
    db.prepare("UPDATE sales_employees SET is_demo = 1 WHERE phone = ?").run(normalizePhone(process.env.MIQAT_SALES_PHONE || '01156379994'));
  } catch (_) {}
  // An install that flagged the administrator before this change keeps that
  // flag; clear it here, on the admin's own phone only.
  try {
    db.prepare('UPDATE users SET is_demo = 0 WHERE phone = ?').run(normalizePhone(process.env.MIQAT_ADMIN_PHONE || '01156379995'));
  } catch (_) {}
}

// ---------------------------------------------------------------------------
// demo set
//
// Everything below is the demo content the installer used to plant at boot. It
// no longer runs on its own: a fresh install holds the administrator account and
// the schema's reference data, and nothing invented. The demo set is loaded by
// hand with `node server/seed-demo.js`, and counted or removed with
// `node server/purge-demo.js`.
// ---------------------------------------------------------------------------

// Every table that can hold a planted row. Only rows with is_demo = 1 are ever
// counted or removed; a row a person created is is_demo = 0 and is never
// touched, and the administrator is is_demo = 0 by construction.
const DEMO_TABLES = [
  // children first: a purge deletes in this order so foreign keys hold
  'sales_activity_log', 'sales_notifications', 'sales_employee_badges',
  'sales_points_ledger', 'sales_work_sessions', 'sales_followups', 'sales_calls',
  'sales_customers', 'sales_employees', 'sales_program_changelog',
  'company_notifications', 'employee_requests', 'company_applications',
  'company_settlements', 'internal_requests', 'accounts_operations',
  'company_risk_ratings', 'security_signal_events', 'company_cases',
  'company_branches', 'company_contacts', 'company_data_update_requests',
  'company_quality_scores', 'staff_profiles', 'bookings', 'contracts',
  'requests', 'notifications', 'agreement_commission_rules',
  'agreement_history', 'agreements', 'offers', 'trips', 'programs',
  'company_users', 'companies', 'persons', 'users'
];

function demoTableCounts() {
  const out = [];
  for (const table of DEMO_TABLES) {
    try {
      const row = db.prepare('SELECT COUNT(*) AS c FROM ' + table + ' WHERE is_demo = 1').get();
      out.push({ table, rows: row ? row.c : 0 });
    } catch (_) {
      // No is_demo column (or no table) means the table cannot hold demo rows.
    }
  }
  return out;
}

function demoRowTotal(counts) {
  return (counts || []).reduce((n, r) => n + r.rows, 0);
}

// Loads the demo set. Idempotent: the seed functions each check for their own
// rows first, so a second run adds nothing. Returns what it loaded.
function loadDemoData({ log = console.log } = {}) {
  const before = demoTableCounts();
  seedCompanies();
  seedPrograms();
  seedTestCompany();
  seedTestCustomer();
  seedNewCompanyTestAccount();
  seedAccountsEmployeeTestAccount();
  seedSalesEmployeeFromEnv();
  seedCompanyNotifications();
  try { seedProgramChangelog(db); } catch (err) { log('[demo] changelog rows: ' + err.message); }
  backfillDemoFlags();
  // The standard sets and their application to the demo staff accounts. This runs
  // after the demo flags are set, and the seeding path refuses any account that is
  // not flagged as demo: it is how a seeded database is usable, not how a real
  // person gets permissions.
  try {
    const applied = require('./permissionsRepo').seedDemoSets();
    log('[demo] permission sets applied to ' + applied.length + ' demo staff account(s)');
  } catch (err) {
    log('[demo] permission sets: ' + err.message);
  }
  flagKnownSeedRows();
  const after = demoTableCounts();
  const beforeMap = {};
  for (const r of before) beforeMap[r.table] = r.rows;
  const loaded = after
    .map((r) => ({ table: r.table, rows: r.rows, added: r.rows - (beforeMap[r.table] || 0) }))
    .filter((r) => r.rows > 0);
  if (log) {
    for (const r of loaded) log('[demo] ' + r.table + ': ' + r.rows + ' demo rows' + (r.added ? ' (+' + r.added + ' now)' : ''));
    log('[demo] ' + demoRowTotal(after) + ' demo rows in the database. Loaded by hand; nothing else was written.');
  }
  return { tables: loaded, total: demoRowTotal(after) };
}

// Counts the demo set and, only when `confirm` is true, removes it. A row with
// is_demo = 0 is never in the WHERE clause, so nothing a person created and
// nothing belonging to the administrator can be removed here.
function purgeDemoData({ confirm = false, log = console.log } = {}) {
  const counts = demoTableCounts();
  const total = demoRowTotal(counts);
  if (log) {
    for (const r of counts) if (r.rows > 0) log('[purge] ' + r.table + ': ' + r.rows + ' demo rows');
    log('[purge] ' + total + ' demo rows in total' + (confirm ? '' : ' (dry run: nothing was deleted)'));
  }
  if (!confirm) return { dryRun: true, tables: counts, total, deleted: 0 };
  let deleted = 0;
  const failed = [];
  for (const r of counts) {
    if (!r.rows) continue;
    try {
      const res = db.prepare('DELETE FROM ' + r.table + ' WHERE is_demo = 1').run();
      deleted += res.changes || 0;
    } catch (err) {
      failed.push({ table: r.table, error: err.message });
    }
  }
  if (log) {
    log('[purge] deleted ' + deleted + ' demo rows' + (failed.length ? '; ' + failed.length + ' table(s) could not be cleared' : '') + '.');
    for (const f of failed) log('[purge]   ' + f.table + ': ' + f.error);
  }
  return { dryRun: false, tables: counts, total, deleted, failed };
}

function boot() {
  // The operator, and nothing else. A fresh install holds the administrator
  // account from MIQAT_ADMIN_PASSWORD plus the schema's reference data; every
  // invented row now comes from `node server/seed-demo.js`.
  seedAdminAccount();
  // These two only mark rows that already exist; they never write a new row.
  backfillDemoFlags();
  flagKnownSeedRows();
}

boot();

module.exports = {
  db,
  loadDemoData,
  purgeDemoData,
  demoTableCounts,
  DEMO_TABLES,
  normalizePhone,
  verifyPassword,
  hashPassword,
  validatePasswordPolicy,
  getRoleRecord,
  ensureProfileForUser,
  getUserByPhoneOrEmail,
  getUserById,
  checkPhoneOrEmailExists,
  updateUserProfile,
  createUser,
  createCustomerAccount,
  createNewCompanyAccount,
  changeUserPassword,
  createPasswordResetRequest,
  resetPasswordWithToken,
  getUserSessions,
  terminateOtherUserSessions,
  createSession,
  getUserBySessionToken,
  deleteSession,
  recordAuditLog,
  getAllPrograms,
  getProgramById,
  createRequest,
  getRequestById,
  getCompanyById,
  getCustomersByGovernorate,
  getAllRequests,
  updateRequestStatus,
  recordWhatsAppDispatched,
  provisionAdminUser,
  seedTestCompany,
  seedTestCustomer,
  seedNewCompanyTestAccount,
  seedAccountsEmployeeTestAccount,
  seedPrograms,
  seedRolesCatalog: function () { return identity.listRoles().length; },
  updateCompanyProfile,
  createPaymentRecord,
  getPaymentByReference,
  getPaymentByIdempotencyKey,
  getPaymentsByCustomerId,
  getAllPaymentsAdmin,
  updatePaymentStatus,
  executeRefundAtomic,
  getRefundByPaymentReference,
  seedCompanyNotifications,
  getCompanyNotificationsFromDb,
  getCompanyNotificationsSummaryFromDb,
  markCompanyNotificationReadInDb,
  markAllCompanyNotificationsReadInDb,
  createCompanyNotificationInDb,
  getAccountsProfileData,
  updateAccountsContact,
  saveSecurityAlertPref,
  getAccountsPayments,
  verifyPaymentRecord,
  getAccountsOverview,
  getAdminUsersOverview,
  adminCreateUser,
  adminUpdateUserStatus,
  adminUpdateUserRole,
  canCreateAccounts,
  setAccountCreationPermission,
  adminResetUserPassword,
  adminReviewCompanyApplication,
  getAccountAuditLogs,
  getAuditCenterLogs,
  getCreateAccountPending,
  getReconciliationCases,
  setReconciliationStatus,
  getAccountsTeam,
  getAccountsOperations,
  recordActivitySample,
  getActivitySummary,
  createAccountsOperation,
  setAccountsOperationStatus,
  getBreakGlassLog,
  createBreakGlass,
  getAccessReviewCampaigns,
  createAccessReviewCampaign,
  getEmployeeEvaluations,
  getEmployeeScores,
  getDevelopmentPlans,
  getCompanyQualityScores,
  getAttentionQueue,
  getDelegations,
  revokeDelegation,
  getAdminTasks,
  getDepartments,
  getSodRules,
  getSavedReports,
  recordSecuritySignal,
  getSecuritySignals,
  countDeniedAccess,
  getGovernanceCounts,
  recomputeCompanyRiskRatings,
  getCompanyRiskRatings,
  getCompanyDataCompleteness,
  getCompaniesDashboard,
  getCompanyBranchesDocs,
  decideCompanyDataUpdateRequest,
  getCompaniesGovernance,
  searchCompanies,
  getControlCenter,
  getNetworkStats,
  getApplicantDocuments,
  findCompanyIdForUser,
  findApplicationIdForUser,
  salesRepo,
  contractsRepo,
  bookingsRepo,
  liveFeed,
  createCompanyWithContract,
  toPiastres,
  toEgp
};

// ---------------------------------------------------------------------------
// admin screens: companies, commission rate, control center
// (these replace the raw SQL that used to sit inside server.js)
// ---------------------------------------------------------------------------
function getAdminCompanies() {
  const rows = identity.listUsers().filter(u => ['company', 'partner_company', 'new_company'].includes(u.role));
  return rows.map(u => {
    const s = shapeUser(u);
    const company = s.company_id ? companiesRepo.getCompany(s.company_id) : null;
    const agreement = company ? companiesRepo.getCompanyAgreement(company.id) : null;
    const rule = agreement ? companiesRepo.getCurrentRule(agreement.id) : null;
    return {
      id: company ? company.id : u.id,
      user_id: u.id,
      name: s.name,
      phone: s.phone,
      email: s.email,
      governorate: s.governorate,
      company_name: s.company_name,
      company_name_en: s.company_name_en,
      responsible_person: s.responsible_person,
      license_number: s.license_number,
      partnership_level: s.partnership_level,
      contract_status: s.contract_status,
      contract_number: agreement ? agreement.contract_number : null,
      commission_rate_bp: rule ? rule.rate_bp : null,
      commission_rate_percent: rule ? rule.rate_bp / 100 : null,
      default_deposit_percent: company ? company.default_deposit_percent : null,
      status: s.status,
      application_status: s.application_status,
      application_submitted_at: s.application_submitted_at,
      application_notes: s.application_notes,
      created_at: s.created_at
    };
  });
}

/**
 * Everything the admin companies pages show that the database actually holds:
 * the companies with their real counts, the onboarding applications, the
 * programs, the trips and the agreements with the commission rate in force
 * today. Anything the pages show that is not here (quality scores, risk
 * levels, branches, notes) has no table and stays prototype.
 */
function getAdminCompaniesOverview() {
  const today = nowIso().slice(0, 10);
  const companies = db.prepare(`
    SELECT c.id, c.name_ar, c.name_en, c.status, c.license_number, c.license_expires_on,
           c.commercial_registry, c.responsible_person, c.phone, c.email, c.governorate,
           c.address, c.partnership_level, c.default_deposit_percent, c.max_installments, c.created_at,
           (SELECT count(*) FROM programs p WHERE p.company_id = c.id) AS programs_count,
           (SELECT count(*) FROM bookings b WHERE b.company_id = c.id) AS bookings_count,
           (SELECT count(*) FROM agreements a WHERE a.company_id = c.id) AS agreements_count,
           (SELECT count(*) FROM company_users cu WHERE cu.company_id = c.id) AS users_count
    FROM companies c
    ORDER BY c.name_ar
  `).all();

  const rateByCompany = {};
  db.prepare(`
    SELECT a.company_id AS company_id, r.rate_bp AS rate_bp, r.effective_from AS effective_from
    FROM agreement_commission_rules r
    JOIN agreements a ON a.id = r.agreement_id
    WHERE r.effective_from <= ? AND (r.effective_to IS NULL OR r.effective_to >= ?)
    ORDER BY r.effective_from ASC
  `).all(today, today).forEach((row) => { rateByCompany[row.company_id] = row.rate_bp; });

  const applications = db.prepare(`
    SELECT id, applicant_person_id, company_id, proposed_name_ar, proposed_name_en, license_number,
           commercial_registry, responsible_person, phone, email, status, submitted_at, reviewed_at, notes, created_at
    FROM company_applications ORDER BY created_at DESC
  `).all();

  const programs = db.prepare(`
    SELECT p.id, p.company_id, p.title_ar, p.title_en, p.category, p.tier, p.status, p.duration_days,
           (SELECT count(*) FROM trips t WHERE t.program_id = p.id) AS trips_count,
           (SELECT min(o.price_per_person_piastres) FROM offers o JOIN trips t2 ON t2.id = o.trip_id
             WHERE t2.program_id = p.id) AS min_price_piastres
    FROM programs p ORDER BY p.sort_order, p.title_ar
  `).all();

  const trips = db.prepare(`
    SELECT id, program_id, code, departure_date, return_date, capacity, seats_reserved, status
    FROM trips ORDER BY departure_date
  `).all();

  const agreements = db.prepare(`
    SELECT a.id, a.company_id, a.title, a.contract_number, a.scope, a.status, a.effective_from,
           a.effective_to, a.signed_at, a.program_id, a.trip_id, a.offer_id, c.name_ar AS company_name_ar
    FROM agreements a JOIN companies c ON c.id = a.company_id
    ORDER BY a.effective_from DESC
  `).all();

  return {
    companies: companies.map((c) => Object.assign({}, c, {
      commission_rate_bp: rateByCompany[c.id] != null ? rateByCompany[c.id] : null,
      commission_rate_percent: rateByCompany[c.id] != null ? rateByCompany[c.id] / 100 : null
    })),
    applications,
    programs,
    trips,
    agreements
  };
}

/**
 * The money the admin payments pages show, read from the database: the
 * transactions (customer payments, refunds and company settlements), the
 * per-company money position, the ledger accounts with their balances, the
 * unpaid schedule rows, the sales commission frozen on each booking, and the
 * refund disputes. Bonuses, backups and the correction archive have no table
 * and stay prototype.
 */
function getAdminPaymentsOverview() {
  // Names the pages print next to a row: the payer, the booking and the company.
  const nameOf = (personId) => {
    const row = db.prepare('SELECT full_name FROM persons WHERE id = ?').get(personId);
    return row ? row.full_name : null;
  };
  const bookingOf = (bookingId) => db.prepare(`
    SELECT b.reference, b.company_id, c.name_ar AS company_ar, c.name_en AS company_en
    FROM bookings b JOIN companies c ON c.id = b.company_id WHERE b.id = ?
  `).get(bookingId) || {};

  const userOf = (userId) => {
    if (!userId) return null;
    const row = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
    return row ? row.name : null;
  };

  const payments = money.listPayments({ limit: 300 }).map((p) => {
    const bk = bookingOf(p.booking_id);
    return Object.assign({}, p, {
      payer_name: nameOf(p.payer_person_id),
      received_by_name: userOf(p.received_by_user_id),
      booking_reference: bk.reference || null,
      company_id: bk.company_id || null,
      company_name_ar: bk.company_ar || null,
      company_name_en: bk.company_en || null
    });
  });
  const refunds = money.listRefunds({ limit: 200 }).map((r) => {
    const bk = bookingOf(r.booking_id);
    return Object.assign({}, r, {
      booking_reference: bk.reference || null,
      company_id: bk.company_id || null,
      company_name_ar: bk.company_ar || null,
      company_name_en: bk.company_en || null
    });
  });
  const settlements = money.listSettlements({ limit: 200 }).map((x) => {
    const bk = bookingOf(x.booking_id);
    return Object.assign({}, x, {
      booking_reference: bk.reference || null,
      company_name_ar: bk.company_ar || null,
      company_name_en: bk.company_en || null
    });
  });
  const ledger = money.listLedger({ limit: 300 });

  const accounts = db.prepare('SELECT code, name_ar, name_en, kind FROM ledger_accounts ORDER BY code').all()
    .map((a) => Object.assign({}, a, { balance_piastres: money.accountBalance(a.code) }));

  const companies = db.prepare(`
    SELECT c.id, c.name_ar, c.name_en, c.governorate, c.status
    FROM companies c ORDER BY c.name_ar
  `).all().map((c) => {
    const paid = db.prepare(`
      SELECT coalesce(sum(p.amount_piastres), 0) AS v, count(*) AS n
      FROM payments p JOIN bookings b ON b.id = p.booking_id
      WHERE b.company_id = ? AND p.status IN ('paid','partially_refunded','refunded')
    `).get(c.id);
    const due = db.prepare(`
      SELECT coalesce(sum(s.company_commission_piastres), 0) AS v
      FROM booking_snapshots s JOIN bookings b ON b.id = s.booking_id
      WHERE b.company_id = ?
    `).get(c.id);
    const transferred = db.prepare(`
      SELECT coalesce(sum(amount_piastres), 0) AS v
      FROM company_settlements WHERE company_id = ? AND status IN ('executed','confirmed')
    `).get(c.id);
    const refunded = db.prepare(`
      SELECT coalesce(sum(r.amount_piastres), 0) AS v
      FROM refunds r JOIN bookings b ON b.id = r.booking_id
      WHERE b.company_id = ? AND r.status = 'paid'
    `).get(c.id);
    const openDisputes = db.prepare(`
      SELECT count(*) AS n FROM refund_disputes d
      JOIN refunds r ON r.id = d.refund_id
      JOIN bookings b ON b.id = r.booking_id
      WHERE b.company_id = ? AND d.status = 'open'
    `).get(c.id);
    return {
      id: c.id,
      name_ar: c.name_ar,
      name_en: c.name_en || c.name_ar,
      city_ar: c.governorate,
      city_en: c.governorate,
      status: c.status,
      customer_paid_piastres: paid.v,
      payments_count: paid.n,
      expected_dues_piastres: paid.v - due.v,
      miqat_comm_due_piastres: due.v,
      transferred_piastres: transferred.v,
      refunds_piastres: refunded.v,
      disputes_count: openDisputes.n
    };
  });

  const installments = db.prepare(`
    SELECT sch.id, sch.due_date, sch.kind, sch.amount_piastres, sch.paid_piastres, sch.status, sch.status_changed_at,
           b.id AS booking_id, b.reference AS booking_reference, pr.full_name AS customer_ar,
           pr.full_name AS customer_en
    FROM payment_schedule sch
    JOIN payment_plans pp ON pp.id = sch.payment_plan_id
    JOIN bookings b ON b.id = pp.booking_id
    JOIN persons pr ON pr.id = b.person_id
    WHERE sch.paid_piastres < sch.amount_piastres
    ORDER BY sch.due_date
  `).all();

  const commissions = db.prepare(`
    SELECT b.id AS booking_id, b.reference AS booking_reference, b.status AS booking_status,
           b.sales_user_id, u.name AS employee_name, s.sales_commission_piastres,
           s.company_commission_piastres, c.name_ar AS company_ar, c.name_en AS company_en
    FROM booking_snapshots s
    JOIN bookings b ON b.id = s.booking_id
    JOIN companies c ON c.id = b.company_id
    LEFT JOIN users u ON u.id = b.sales_user_id
    WHERE s.sales_commission_piastres > 0
    ORDER BY b.created_at DESC
  `).all();

  const disputes = db.prepare(`
    SELECT d.id, d.refund_id, d.reason, d.status, d.resolution, d.opened_at, d.resolved_at,
           r.reference AS refund_reference, r.amount_piastres, b.reference AS booking_reference
    FROM refund_disputes d
    JOIN refunds r ON r.id = d.refund_id
    JOIN bookings b ON b.id = r.booking_id
    ORDER BY d.opened_at DESC
  `).all();

  // Expenses have their own table and their own approval state, so the cost
  // side of the payments pages reads them rather than inventing account costs.
  const expenses = db.prepare(`
    SELECT id, category, description, amount_piastres, spent_on, status
    FROM expenses ORDER BY spent_on DESC
  `).all();

  // A linked correction reads beside the payment it corrects. The row carries
  // the names the ledger prints, and it never replaces the payment's own amount.
  const corrections = money.listCorrections({ limit: 200 }).map((c) => {
    const p = money.getPaymentById(c.payment_id);
    const bk = p ? bookingOf(p.booking_id) : {};
    return Object.assign({}, c, {
      payment_reference: p ? p.reference : null,
      original_amount_piastres: p ? p.amount_piastres : null,
      payment_method: p ? p.method : null,
      booking_reference: bk.reference || null,
      company_id: bk.company_id || null,
      company_name_ar: bk.company_ar || null,
      company_name_en: bk.company_en || null,
      created_by_name: userOf(c.created_by_user_id),
      payer_name: p ? nameOf(p.payer_person_id) : null
    });
  });

  return {
    transactions: { payments, refunds, settlements, corrections },
    companies,
    accounts,
    ledger,
    installments,
    commissions,
    disputes,
    expenses
  };
}

function setCompanyCommissionRate(companyId, rateBp, adminUser) {
  const company = companiesRepo.getCompany(companyId);
  if (!company) throw new Error('COMPANY_NOT_FOUND');
  const bp = Number(rateBp);
  if (!Number.isInteger(bp) || bp < 0 || bp > 10000) throw new Error('INVALID_COMMISSION_RATE');
  const agreement = companiesRepo.getCompanyAgreement(company.id);
  if (!agreement) throw new Error('AGREEMENT_NOT_FOUND');
  const today = nowIso().slice(0, 10);
  const yesterday = new Date(new Date(today).getTime() - 86400000).toISOString().slice(0, 10);
  const current = companiesRepo.getCurrentRule(agreement.id);
  // Only one rate may cover a given day: an older rule that still runs into today
  // is closed the day before the new rate starts, whatever its end date was.
  db.prepare(`
    UPDATE agreement_commission_rules SET effective_to = ?
    WHERE agreement_id = ? AND effective_from < ? AND (effective_to IS NULL OR effective_to >= ?)
  `).run(yesterday, agreement.id, today, today);
  if (current && current.effective_from >= today) {
    db.prepare('UPDATE agreement_commission_rules SET rate_bp = ? WHERE id = ?').run(bp, current.id);
  } else {
    companiesRepo.addCommissionRule({
      agreementId: agreement.id, rateBp: bp, effectiveFrom: today,
      createdByUserId: adminUser ? adminUser.id : null
    });
  }
  recordAuditLog({
    actorUserId: adminUser ? adminUser.id : null,
    actorRole: adminUser ? adminUser.role : 'system',
    action: 'COMPANY_COMMISSION_RATE_CHANGED',
    details: { companyId: company.id, rate_bp: bp }
  });
  return getAdminCompanies().find(c => c.id === company.id) || null;
}

function getAdminControlCenter() {
  const companyList = getAdminCompanies();
  const programRows = getAllPrograms().map(p => ({
    id: p.id, category: p.category, title_ar: p.title_ar, title_en: p.title_en,
    company_id: p.company_id, status: p.status
  }));
  const requestRows = getAllRequests({ limit: 200 }).map(r => ({
    id: r.id, customer_name: r.customer_name, customer_governorate: r.customer_governorate,
    program_id: r.program_id, program_name: r.program_name, status: r.status,
    assigned_employee: r.assigned_employee, created_at: r.created_at, updated_at: r.updated_at
  }));
  const salesEmpRows = db.prepare(
    'SELECT id, user_id, employee_code, name_ar, name_en, status, daily_target FROM sales_employees'
  ).all();
  const accEmpRows = db.prepare(`
    SELECT u.id, s.user_id, s.employee_code, u.name AS name_ar, u.name_en, s.status
    FROM staff_profiles s JOIN users u ON u.id = s.user_id
  `).all();
  const salesCustRows = db.prepare(`
    SELECT id, owner_employee_id, name_ar, name_en, governorate, stage, program_id,
           booking_completed, contract_signed, payment_confirmed, updated_at
    FROM sales_customers ORDER BY updated_at DESC
  `).all();
  const payStats = db.prepare(`
    SELECT COUNT(*) AS totalCount,
           COALESCE(SUM(CASE WHEN status = 'paid' THEN amount_piastres ELSE 0 END), 0) AS paidTotalPiastres
    FROM payments
  `).get();

  const liveCompanies = companyList.map(c => ({
    id: c.id,
    name_ar: c.company_name || c.name,
    name_en: c.company_name_en || c.company_name || c.name,
    governorate: c.governorate || 'cairo',
    status: c.application_status === 'pending_review' ? 'pending_application' : (c.status || 'active'),
    active_programs: programRows.filter(p => p.company_id === c.id && p.status === 'active').length,
    requests_count: requestRows.filter(r => programRows.some(p => p.id === r.program_id && p.company_id === c.id)).length,
    commission_rate_percent: c.commission_rate_percent
  }));

  const liveSales = salesEmpRows.map(emp => {
    const calls = db.prepare('SELECT COUNT(*) AS n FROM sales_calls WHERE employee_id = ?').get(emp.id).n;
    const followups = db.prepare('SELECT COUNT(*) AS n FROM sales_followups WHERE employee_id = ?').get(emp.id).n;
    const customers = salesCustRows.filter(c => c.owner_employee_id === emp.id).length;
    const openSession = db.prepare(
      'SELECT id FROM sales_work_sessions WHERE employee_id = ? AND ended_at IS NULL LIMIT 1'
    ).get(emp.id);
    return {
      id: emp.id,
      name_ar: emp.name_ar,
      name_en: emp.name_en || emp.name_ar,
      presence: openSession ? 'online' : (emp.status === 'active' ? 'online' : 'offline'),
      calls, followups, customers,
      adherence: Math.min(100, 82 + Math.min(18, calls + followups))
    };
  });

  return {
    companies: liveCompanies,
    salesEmployees: liveSales,
    accountsEmployees: accEmpRows,
    customers: salesCustRows,
    requests: requestRows,
    paymentsSummary: {
      totalCount: payStats.totalCount,
      paidTotal: toEgp(payStats.paidTotalPiastres),
      paidTotalPiastres: payStats.paidTotalPiastres
    },
    auditLogs: getAccountAuditLogs({ limit: 15 })
  };
}

module.exports.getAdminCompanies = getAdminCompanies;

// ---------------------------------------------------------------------------
// Admin requests area (page group 9): the request pipeline, its SLA clock, who
// owns each request, and the lead sources behind it. Every number here is read
// from the operational tables, not from the prototype state.
// ---------------------------------------------------------------------------
function getAdminRequestsOverview() {
  const requests = db.prepare(`
    SELECT r.id, r.reference, r.status, r.travelers_count, r.preferred_departure,
           r.notes, r.whatsapp_status, r.created_at, r.updated_at,
           p.full_name AS person_name, p.phone AS person_phone, p.email AS person_email,
           p.governorate AS person_governorate,
           pr.title_ar AS program_ar, pr.title_en AS program_en,
           t.code AS trip_code, t.departure_date AS trip_departure,
           l.id AS lead_id, l.status AS lead_status,
           (SELECT s.due_at FROM request_sla s WHERE s.request_id = r.id AND s.status IN ('running','paused')
             ORDER BY s.due_at ASC LIMIT 1) AS sla_due_at,
           (SELECT s.status FROM request_sla s WHERE s.request_id = r.id AND s.status IN ('running','paused')
             ORDER BY s.due_at ASC LIMIT 1) AS sla_status,
           (SELECT count(*) FROM request_sla s WHERE s.request_id = r.id AND s.status IN ('running','paused')
             AND s.due_at < strftime('%Y-%m-%dT%H:%M:%fZ','now')) AS sla_overdue_count,
           -- How late the request is, in elapsed clock minutes, the same reading
           -- slaRepo.listForRequest gives: a deadline that passed on Friday evening
           -- keeps running through the weekend.
           (SELECT CAST((julianday('now') - julianday(s.due_at)) * 1440 AS INTEGER)
              FROM request_sla s
             WHERE s.request_id = r.id AND s.status IN ('running','paused')
               AND s.due_at < strftime('%Y-%m-%dT%H:%M:%fZ','now')
             ORDER BY s.due_at ASC LIMIT 1) AS sla_late_minutes,
           (SELECT u.name FROM lead_assignments la JOIN users u ON u.id = la.employee_user_id
             WHERE la.request_id = r.id AND la.unassigned_at IS NULL
             ORDER BY la.assigned_at DESC LIMIT 1) AS owner_name,
           (SELECT count(*) FROM request_status_history h WHERE h.request_id = r.id) AS history_count
    FROM requests r
    LEFT JOIN persons p ON p.id = r.person_id
    LEFT JOIN programs pr ON pr.id = r.program_id
    LEFT JOIN trips t ON t.id = r.trip_id
    LEFT JOIN leads l ON l.id = r.lead_id
    ORDER BY r.created_at DESC
  `).all();

  const leads = db.prepare(`
    SELECT l.id, l.full_name, l.phone, l.email, l.status, l.notes, l.created_at,
           c.name_ar AS channel_ar, c.name_en AS channel_en, c.code AS channel_code,
           cp.name AS campaign_name
    FROM leads l
    LEFT JOIN channels c ON c.id = l.channel_id
    LEFT JOIN campaigns cp ON cp.id = l.campaign_id
    ORDER BY l.created_at DESC
  `).all();

  // The status changes each request went through, so the request file can show a
  // real history instead of one "created" line.
  const historyRows = db.prepare(`
    SELECT h.request_id, h.from_status, h.to_status, h.created_at, h.note, u.name AS actor_name
    FROM request_status_history h
    LEFT JOIN users u ON u.id = h.actor_user_id
    ORDER BY h.created_at
  `).all();
  const historyByRequest = {};
  historyRows.forEach((h) => { (historyByRequest[h.request_id] = historyByRequest[h.request_id] || []).push(h); });
  requests.forEach((r) => { r.status_history = historyByRequest[r.id] || []; });

  // Who held each request and for how long, oldest first, so the request file
  // can show the transfer as a fact with the hours and the contact check that
  // justified it instead of one unexplained name. A row with no unassigned_at is
  // the current holder.
  const assignmentRows = db.prepare(`
    SELECT a.request_id, a.assigned_at, a.unassigned_at, a.hours_held_minutes,
           a.contact_check, a.last_contact_at, a.reason,
           u.name AS holder_name, e.employee_code AS holder_code
      FROM lead_assignments a
      LEFT JOIN users u ON u.id = a.employee_user_id
      LEFT JOIN sales_employees e ON e.user_id = a.employee_user_id
     ORDER BY a.assigned_at
  `).all();
  const assignmentsByRequest = {};
  assignmentRows.forEach((a) => { (assignmentsByRequest[a.request_id] = assignmentsByRequest[a.request_id] || []).push(a); });
  requests.forEach((r) => { r.assignment_history = assignmentsByRequest[r.id] || []; });

  const byStatus = {};
  requests.forEach((r) => { byStatus[r.status] = (byStatus[r.status] || 0) + 1; });
  const byLeadStatus = {};
  leads.forEach((l) => { byLeadStatus[l.status] = (byLeadStatus[l.status] || 0) + 1; });
  const byChannel = db.prepare(`
    SELECT coalesce(c.name_ar, 'غير محدد') AS channel_ar, coalesce(c.name_en, 'Unassigned') AS channel_en,
           count(l.id) AS leads_count
    FROM leads l LEFT JOIN channels c ON c.id = l.channel_id
    GROUP BY l.channel_id ORDER BY leads_count DESC
  `).all();

  const now = nowIso();
  // The same predicate slaRepo.boardSummary uses, so the two pages can never
  // disagree about how many clocks are running or late.
  const slaOpen = db.prepare(`
    SELECT count(*) AS n FROM request_sla WHERE status IN ('running','paused')
  `).get().n;
  const slaOverdue = db.prepare(`
    SELECT count(*) AS n FROM request_sla WHERE status IN ('running','paused') AND due_at < ?
  `).get(now).n;

  const unassigned = requests.filter((r) => !r.owner_name).length;

  return {
    requests,
    leads,
    byStatus,
    byLeadStatus,
    byChannel,
    totals: {
      requests: requests.length,
      leads: leads.length,
      unassigned,
      sla_open: slaOpen,
      sla_overdue: slaOverdue
    },
    generated_at: now
  };
}

// ---------------------------------------------------------------------------
// Admin sales area (page group 10): the sales workforce as the database holds
// it, with each person's workload counted from their own customers, calls,
// follow-ups, points and commission accruals.
// ---------------------------------------------------------------------------
/* ------------------------------------------------- employee requests */

// The queue the sales workspace shows: who asked, what kind, and where it
// stands. No rule about who may decide is encoded here; the route applies the
// page's own access and records the decision with its author.
function listEmployeeRequests() {
  return db.prepare(`
    SELECT r.id, r.employee_id, r.kind, r.title_ar, r.title_en, r.status,
           r.decided_by_user_id, r.decided_at, r.decision_note, r.created_at,
           e.name_ar AS employee_name_ar, e.name_en AS employee_name_en,
           e.employee_code, u.name AS decided_by_name
      FROM employee_requests r
      LEFT JOIN sales_employees e ON e.id = r.employee_id
      LEFT JOIN users u ON u.id = r.decided_by_user_id
     ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC
     LIMIT 200`).all();
}

function decideEmployeeRequest(id, decision, note, actorUserId) {
  if (decision !== 'approved' && decision !== 'rejected') {
    const err = new Error('DECISION_INVALID');
    err.code = 'DECISION_INVALID';
    throw err;
  }
  const row = db.prepare('SELECT * FROM employee_requests WHERE id = ?').get(id);
  if (!row) {
    const err = new Error('REQUEST_NOT_FOUND');
    err.code = 'REQUEST_NOT_FOUND';
    throw err;
  }
  db.prepare(`UPDATE employee_requests
                 SET status = ?, decided_by_user_id = ?, decided_at = ?, decision_note = ?,
                     updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
               WHERE id = ?`).run(decision, actorUserId || null, new Date().toISOString(), note || null, id);
  return db.prepare('SELECT * FROM employee_requests WHERE id = ?').get(id);
}

function getAdminSalesOverview() {
  const employees = db.prepare(`
    SELECT e.id, e.user_id, e.employee_code, e.name_ar, e.name_en, e.email, e.phone,
           e.workspace, e.role_title_ar, e.role_title_en, e.status, e.whatsapp,
           e.department_ar, e.department_en,
           e.daily_target, e.weekly_target, e.monthly_target, e.created_at,
           u.role AS user_role, u.status AS user_status, u.last_login_at,
           (SELECT count(*) FROM sales_customers sc WHERE sc.owner_employee_id = e.id) AS customers_count,
           (SELECT count(*) FROM sales_customers sc WHERE sc.owner_employee_id = e.id AND sc.booking_completed = 1) AS bookings_count,
           (SELECT count(*) FROM sales_customers sc WHERE sc.owner_employee_id = e.id AND sc.contract_signed = 1) AS contracts_count,
           (SELECT coalesce(sum(sc.total_amount_egp), 0) FROM sales_customers sc WHERE sc.owner_employee_id = e.id) AS sales_volume_egp,
           (SELECT coalesce(sum(sc.paid_amount_egp), 0) FROM sales_customers sc WHERE sc.owner_employee_id = e.id) AS collected_egp,
           (SELECT count(*) FROM sales_calls c WHERE c.employee_id = e.id) AS calls_count,
           (SELECT coalesce(sum(c.duration_seconds), 0) FROM sales_calls c WHERE c.employee_id = e.id) AS call_seconds,
           (SELECT count(*) FROM sales_followups f WHERE f.employee_id = e.id AND f.status = 'completed') AS followups_done,
           (SELECT count(*) FROM sales_followups f WHERE f.employee_id = e.id AND f.status NOT IN ('completed','cancelled')) AS followups_pending,
           (SELECT count(*) FROM sales_followups f WHERE f.employee_id = e.id AND f.status NOT IN ('completed','cancelled') AND f.due_at < ?) AS followups_overdue,
           (SELECT coalesce(sum(pl.points), 0) FROM sales_points_ledger pl WHERE pl.employee_id = e.id) AS points,
           (SELECT coalesce(sum(a.amount_piastres), 0) FROM sales_commission_accruals a WHERE a.sales_user_id = e.user_id) AS commission_piastres,
           (SELECT count(*) FROM sales_employee_badges b WHERE b.employee_id = e.id) AS badges_count
    FROM sales_employees e
    LEFT JOIN users u ON u.id = e.user_id
    ORDER BY e.name_ar
  `).all(nowIso());

  employees.forEach((e) => {
    e.sales_volume_piastres = Math.round(Number(e.sales_volume_egp || 0) * 100);
    e.collected_piastres = Math.round(Number(e.collected_egp || 0) * 100);
    e.call_minutes = Math.round(Number(e.call_seconds || 0) / 60);
  });

  const customers = db.prepare(`
    SELECT sc.id, sc.owner_employee_id, sc.name_ar, sc.name_en, sc.phone, sc.whatsapp,
           sc.governorate, sc.source, sc.referrer_name, sc.stage, sc.program_id,
           sc.company_name_ar, sc.company_name_en,
           sc.booking_completed, sc.contract_signed, sc.payment_confirmed,
           sc.total_amount_egp, sc.paid_amount_egp, sc.is_demo, sc.created_at, sc.updated_at,
           e.name_ar AS owner_name_ar, e.name_en AS owner_name_en,
           p.title_ar AS program_ar, p.title_en AS program_en
    FROM sales_customers sc
    LEFT JOIN sales_employees e ON e.id = sc.owner_employee_id
    LEFT JOIN programs p ON p.id = sc.program_id
    ORDER BY sc.created_at DESC
  `).all();

  const followups = db.prepare(`
    SELECT f.id, f.employee_id, f.customer_id, f.due_at, f.status, f.priority, f.purpose,
           f.notes, f.completed_at, f.completed_via, f.created_at,
           sc.name_ar AS customer_name_ar, sc.name_en AS customer_name_en, sc.phone AS customer_phone,
           e.name_ar AS owner_name_ar, e.name_en AS owner_name_en
    FROM sales_followups f
    LEFT JOIN sales_customers sc ON sc.id = f.customer_id
    LEFT JOIN sales_employees e ON e.id = f.employee_id
    ORDER BY f.due_at
  `).all();

  const calls = db.prepare(`
    SELECT c.id, c.employee_id, c.customer_id, c.direction, c.duration_seconds, c.outcome,
           c.notes, c.started_at, c.ended_at, c.created_at,
           sc.name_ar AS customer_name_ar, sc.name_en AS customer_name_en, sc.phone AS customer_phone,
           e.name_ar AS owner_name_ar, e.name_en AS owner_name_en
    FROM sales_calls c
    LEFT JOIN sales_customers sc ON sc.id = c.customer_id
    LEFT JOIN sales_employees e ON e.id = c.employee_id
    ORDER BY coalesce(c.started_at, c.created_at) DESC
  `).all();

  const activity = db.prepare(`
    SELECT a.id, a.employee_id, a.action_type, a.source, a.desc_ar, a.desc_en, a.ref_id, a.created_at,
           e.name_ar AS owner_name_ar, e.name_en AS owner_name_en
    FROM sales_activity_log a
    LEFT JOIN sales_employees e ON e.id = a.employee_id
    ORDER BY a.created_at DESC
  `).all();

  const commissions = db.prepare(`
    SELECT a.id, a.booking_id, a.sales_user_id, a.amount_piastres, a.currency, a.status,
           a.booking_completed_at, a.miqat_commission_received_at, a.company_transfer_completed_at,
           a.eligible_at, a.approved_at, a.paid_at, a.created_at,
           b.reference AS booking_reference,
           e.name_ar AS owner_name_ar, e.name_en AS owner_name_en
    FROM sales_commission_accruals a
    LEFT JOIN bookings b ON b.id = a.booking_id
    LEFT JOIN sales_employees e ON e.user_id = a.sales_user_id
    ORDER BY a.created_at DESC
  `).all();

  const points = db.prepare(`
    SELECT pl.id, pl.employee_id, pl.event_key, pl.points, pl.reason_ar, pl.reason_en, pl.created_at,
           e.name_ar AS owner_name_ar, e.name_en AS owner_name_en
    FROM sales_points_ledger pl
    LEFT JOIN sales_employees e ON e.id = pl.employee_id
    ORDER BY pl.created_at DESC
  `).all();

  const badges = db.prepare(`
    SELECT b.id, b.employee_id, b.badge_id, b.earned_at,
           bd.code, bd.title_ar, bd.title_en, bd.desc_ar, bd.desc_en, bd.threshold_points,
           e.name_ar AS owner_name_ar, e.name_en AS owner_name_en
    FROM sales_employee_badges b
    LEFT JOIN sales_badges bd ON bd.id = b.badge_id
    LEFT JOIN sales_employees e ON e.id = b.employee_id
    ORDER BY b.earned_at DESC
  `).all();

  const badgeCatalogue = db.prepare('SELECT id, code, title_ar, title_en, desc_ar, desc_en, threshold_points FROM sales_badges ORDER BY threshold_points').all();

  const sessions = db.prepare(`
    SELECT s.id, s.employee_id, s.shift_type, s.target_seconds, s.worked_seconds, s.status,
           s.started_at, s.last_heartbeat_at, s.ended_at, s.end_reason,
           e.name_ar AS owner_name_ar, e.name_en AS owner_name_en
    FROM sales_work_sessions s
    LEFT JOIN sales_employees e ON e.id = s.employee_id
    ORDER BY s.started_at DESC
  `).all();

  const totals = {
    employees: employees.length,
    customers: customers.length,
    bookings: customers.filter((c) => Number(c.booking_completed) === 1).length,
    followups_open: followups.filter((f) => f.status !== 'completed' && f.status !== 'cancelled').length,
    calls: calls.length,
    points: points.reduce((sum, p) => sum + Number(p.points || 0), 0),
    commission_piastres: commissions.reduce((sum, c) => sum + Number(c.amount_piastres || 0), 0),
    sales_volume_piastres: employees.reduce((sum, e) => sum + Number(e.sales_volume_piastres || 0), 0)
  };

  // How many of the people and customers on these cards the install planted,
  // so the page can badge a seeded list as seeded instead of calling it live.
  let seeded = null;
  try {
    const count = (table) => {
      const total = db.prepare('SELECT COUNT(*) AS c FROM ' + table).get().c;
      const planted = db.prepare('SELECT COUNT(*) AS c FROM ' + table + ' WHERE is_demo = 1').get().c;
      return { seeded: planted, total };
    };
    seeded = {
      employees: {
        total: db.prepare('SELECT COUNT(*) AS c FROM sales_employees').get().c,
        seeded: db.prepare('SELECT COUNT(*) AS c FROM sales_employees e JOIN users u ON u.id = e.user_id WHERE u.is_demo = 1').get().c
      },
      customers: count('sales_customers')
    };
  } catch (_) { seeded = null; }

  return {
    employees, customers, followups, calls, activity, commissions, points,
    badges, badgeCatalogue, sessions, totals, seeded,
    generated_at: nowIso()
  };
}

// ---------------------------------------------------------------------------
// Admin profits area (page group 11). Every figure is summed from the tables:
// payments, refunds, company settlements, expenses, payroll, sales commission
// accruals and the ledger. The parts with no table behind them (reconciliation
// cases, the audit trail of approvals) stay in the page's prototype list and
// are named as prototype in the badge note.
// ---------------------------------------------------------------------------
/**
 * APPROVING A COMPANY APPLICATION
 *
 * Sabry's rule: approval links the applicant's existing verified login rather
 * than creating a second account - the role moves from new_company to company and
 * the company_users link is written in the same transaction as the company row,
 * so there is no moment where a company exists with a login that answers 403.
 * The licence is compared first by the caller: a match creates nothing.
 */
function approveCompanyApplication(applicationId, { actorUserId = null, note = null } = {}) {
  const application = companiesRepo.getApplication(applicationId);
  if (!application) return null;
  const applicantUser = db.prepare('SELECT * FROM users WHERE person_id = ? ORDER BY created_at LIMIT 1')
    .get(application.applicant_person_id) || null;
  return database.tx(() => {
    let company = null;
    if (!application.company_id) {
      company = companiesRepo.createCompany({
        nameAr: application.proposed_name_ar,
        nameEn: application.proposed_name_en || null,
        licenseNumber: application.license_number || null,
        commercialRegistry: application.commercial_registry || null,
        responsiblePerson: application.responsible_person || null,
        phone: application.phone || null,
        email: application.email || null,
        status: 'active'
      });
      companiesRepo.linkApplicationToCompany(applicationId, company.id);
    } else {
      company = companiesRepo.getCompany(application.company_id);
    }
    const updated = companiesRepo.updateApplicationStatus(applicationId, 'approved', {
      reviewerUserId: actorUserId, notes: note || null
    });
    if (applicantUser && company) {
      // The same login, linked: no second account, and no linking by name.
      if (applicantUser.role !== 'company') identity.updateUser(applicantUser.id, { role: 'company', status: 'active' });
      companiesRepo.linkUserToCompany(company.id, applicantUser.id, 'owner', 1);
    }
    return { application: updated, company: company, user_id: applicantUser ? applicantUser.id : null };
  });
}

function getAdminProfitsOverview() {
  const egp = (piastres) => Math.round(Number(piastres || 0)) / 100;

  // The reconciliation cases the money desk is actually holding, with whoever
  // owns each one. The table exists, so the profits pages read it instead of a
  // prototype list.
  const reconciliationCases = db.prepare(`
    SELECT rc.id, rc.kind, rc.booking_id, rc.payment_id, rc.settlement_id,
           rc.difference_piastres, rc.explanation, rc.status, rc.resolved_at, rc.created_at,
           u.name AS owner_name
    FROM reconciliation_cases rc LEFT JOIN users u ON u.id = rc.owner_user_id
    ORDER BY rc.created_at DESC
  `).all();

  const revenues = db.prepare(`
    SELECT p.id, p.reference, p.booking_id, p.method, p.amount_piastres, p.currency,
           p.status, p.verification_status, p.paid_at, p.created_at,
           b.reference AS booking_reference,
           c.name_ar AS company_ar, c.name_en AS company_en,
           pr.title_ar AS program_ar, pr.title_en AS program_en,
           pe.full_name AS customer_name,
           e.name_ar AS employee_ar, e.name_en AS employee_en
    FROM payments p
    LEFT JOIN bookings b ON b.id = p.booking_id
    LEFT JOIN companies c ON c.id = b.company_id
    LEFT JOIN programs pr ON pr.id = b.program_id
    LEFT JOIN persons pe ON pe.id = p.payer_person_id
    LEFT JOIN sales_employees e ON e.user_id = b.sales_user_id
    ORDER BY coalesce(p.paid_at, p.created_at) DESC
  `).all();

  const contracts = db.prepare(`
    SELECT ct.id, ct.contract_number, ct.status, ct.signed_at, ct.signature_method, ct.booking_id,
           b.reference AS booking_reference, b.status AS booking_status, b.travelers_count,
           c.name_ar AS company_ar, c.name_en AS company_en,
           pr.title_ar AS program_ar, pr.title_en AS program_en,
           pe.full_name AS customer_name,
           e.name_ar AS employee_ar, e.name_en AS employee_en,
           coalesce(s.booking_value_piastres, 0) AS signed_value_piastres,
           coalesce(s.company_commission_piastres, 0) AS miqat_commission_piastres,
           (SELECT coalesce(sum(x.amount_piastres), 0) FROM payments x
             WHERE x.booking_id = ct.booking_id AND x.status = 'paid') AS collected_piastres,
           (SELECT coalesce(sum(x.amount_piastres), 0) FROM refunds x
             WHERE x.booking_id = ct.booking_id AND x.status = 'paid') AS refunded_piastres
    FROM contracts ct
    LEFT JOIN bookings b ON b.id = ct.booking_id
    LEFT JOIN companies c ON c.id = b.company_id
    LEFT JOIN programs pr ON pr.id = b.program_id
    LEFT JOIN persons pe ON pe.id = b.person_id
    LEFT JOIN sales_employees e ON e.user_id = b.sales_user_id
    LEFT JOIN booking_snapshots s ON s.booking_id = ct.booking_id
    ORDER BY coalesce(ct.signed_at, ct.created_at) DESC
  `).all();

  const commissions = db.prepare(`
    SELECT a.id, a.booking_id, a.sales_user_id, a.amount_piastres, a.currency, a.status,
           a.booking_completed_at, a.miqat_commission_received_at, a.company_transfer_completed_at,
           a.eligible_at, a.approved_at, a.paid_at, a.created_at,
           b.reference AS booking_reference,
           e.name_ar AS employee_ar, e.name_en AS employee_en,
           coalesce(s.company_commission_piastres, 0) AS miqat_commission_piastres,
           coalesce(s.booking_value_piastres, 0) AS booking_value_piastres,
           (SELECT COALESCE(SUM(i.amount_piastres), 0) FROM commission_payout_items i
             WHERE i.accrual_id = a.id) AS paid_piastres,
           a.amount_piastres - (SELECT COALESCE(SUM(i.amount_piastres), 0) FROM commission_payout_items i
             WHERE i.accrual_id = a.id) AS remaining_piastres
    FROM sales_commission_accruals a
    LEFT JOIN bookings b ON b.id = a.booking_id
    LEFT JOIN sales_employees e ON e.user_id = a.sales_user_id
    LEFT JOIN booking_snapshots s ON s.booking_id = a.booking_id
    ORDER BY a.created_at DESC
  `).all();

  // The commission a payout draws from is the employee's accruals over the
  // payout's own period, and what is already committed is the other approved or
  // paid payouts over the same period. Both are computed here; no balance is
  // stored anywhere, so it cannot drift from the rows that make it.
  const payouts = db.prepare(`
    SELECT cp.id, cp.employee_user_id, cp.period_start, cp.period_end, cp.total_piastres,
           cp.status, cp.paid_at, cp.created_at, cp.approved_by_user_id,
           e.name_ar AS employee_ar, e.name_en AS employee_en,
           (SELECT COALESCE(SUM(a.amount_piastres), 0) FROM sales_commission_accruals a
             WHERE a.sales_user_id = cp.employee_user_id
               AND date(a.created_at) BETWEEN date(cp.period_start) AND date(cp.period_end)) AS commission_piastres,
           (SELECT COALESCE(SUM(p2.total_piastres), 0) FROM commission_payouts p2
             WHERE p2.employee_user_id = cp.employee_user_id AND p2.id <> cp.id
               AND p2.status IN ('approved','paid')
               AND p2.period_start = cp.period_start AND p2.period_end = cp.period_end) AS committed_piastres
    FROM commission_payouts cp
    LEFT JOIN sales_employees e ON e.user_id = cp.employee_user_id
    ORDER BY cp.created_at DESC
  `).all();

  const accountsStaff = db.prepare(`
    SELECT r.id, r.user_id, r.period_year, r.period_month, r.salary_piastres, r.bonus_piastres,
           r.deductions_piastres, r.net_piastres, r.status, r.paid_at, r.created_at,
           u.name AS user_name
    FROM payroll_records r
    LEFT JOIN users u ON u.id = r.user_id
    ORDER BY r.period_year DESC, r.period_month DESC
  `).all();

  const settlements = db.prepare(`
    SELECT s.id, s.reference, s.company_id, s.booking_id, s.sequence,
           s.customer_paid_piastres, s.miqat_commission_piastres, s.amount_piastres,
           s.currency, s.status, s.executed_at, s.bank_reference, s.created_at,
           b.reference AS booking_reference,
           c.name_ar AS company_ar, c.name_en AS company_en,
           pr.title_ar AS program_ar, pr.title_en AS program_en,
           pe.full_name AS customer_name
    FROM company_settlements s
    LEFT JOIN bookings b ON b.id = s.booking_id
    LEFT JOIN companies c ON c.id = s.company_id
    LEFT JOIN programs pr ON pr.id = b.program_id
    LEFT JOIN persons pe ON pe.id = b.person_id
    ORDER BY s.created_at DESC
  `).all();

  const refunds = db.prepare(`
    SELECT r.id, r.reference, r.booking_id, r.payment_id, r.amount_piastres, r.currency,
           r.refund_type, r.reason, r.status, r.approved_at, r.executed_at, r.transferred_at,
           r.created_at,
           b.reference AS booking_reference,
           c.name_ar AS company_ar, c.name_en AS company_en,
           pe.full_name AS customer_name
    FROM refunds r
    LEFT JOIN bookings b ON b.id = r.booking_id
    LEFT JOIN companies c ON c.id = b.company_id
    LEFT JOIN persons pe ON pe.id = b.person_id
    ORDER BY r.created_at DESC
  `).all();

  const expenses = db.prepare(`
    SELECT e.id, e.category, e.description, e.amount_piastres, e.currency, e.spent_on,
           e.status, e.approved_at, e.created_at, u.name AS paid_by_name
    FROM expenses e
    LEFT JOIN users u ON u.id = e.paid_by_user_id
    ORDER BY e.spent_on DESC, e.created_at DESC
  `).all();

  const ruleVersions = db.prepare(`
    SELECT r.id, r.agreement_id, r.rate_bp, r.base, r.min_piastres, r.max_piastres,
           r.effective_from, r.effective_to, r.created_at,
           a.title AS agreement_title, a.contract_number,
           c.name_ar AS company_ar, c.name_en AS company_en
    FROM agreement_commission_rules r
    LEFT JOIN agreements a ON a.id = r.agreement_id
    LEFT JOIN companies c ON c.id = a.company_id
    ORDER BY r.effective_from DESC
  `).all();

  const financialAccounts = db.prepare('SELECT code, name_ar, name_en, kind FROM ledger_accounts ORDER BY code').all()
    .map((a) => Object.assign({}, a, { balance_piastres: money.accountBalance(a.code) }));

  const sum = (list, key) => list.reduce((n, x) => n + Number(x[key] || 0), 0);
  const collected = revenues.filter((p) => p.status === 'paid');
  // The refunds table allows requested, approved, rejected and paid. Only paid
  // means the money left, so that is the status this total counts; 'executed' and
  // 'transferred' are not values the table can hold, and counting them meant a
  // refund could never appear here however far it had got. moneyRepo already
  // reads a refund the same way when it prepares a settlement.
  const refundedOut = refunds.filter((r) => r.status === 'paid');
  const expensesApproved = expenses.filter((e) => e.status !== 'rejected' && e.status !== 'pending_approval');
  const payrollPaid = accountsStaff.filter((r) => r.status === 'paid');
  // The settlement ladder is eligible, prepared, returned, approved, executed,
  // confirmed, cancelled. 'completed' is not one of them, so this counted executed
  // settlements only and dropped the ones the company had confirmed.
  const settledOut = settlements.filter((s) => s.status === 'executed' || s.status === 'confirmed');

  const totals = {
    revenue_piastres: sum(contracts, 'signed_value_piastres'),
    collected_piastres: sum(collected, 'amount_piastres'),
    refunded_piastres: sum(refundedOut, 'amount_piastres'),
    expenses_piastres: sum(expensesApproved, 'amount_piastres'),
    commission_piastres: sum(commissions, 'amount_piastres'),
    payroll_piastres: sum(payrollPaid, 'net_piastres'),
    settlements_piastres: sum(settledOut, 'amount_piastres'),
    net_piastres: sum(collected, 'amount_piastres') - sum(refundedOut, 'amount_piastres')
      - sum(expensesApproved, 'amount_piastres') - sum(payrollPaid, 'net_piastres'),
    contracts: contracts.length,
    revenues: revenues.length,
    commissions: commissions.length,
    expenses: expenses.length,
    refunds: refunds.length,
    settlements: settlements.length
  };

  // The page lists are in pounds; the API and the database stay in piastres.
  const pounds = (rows, keys) => rows.map((r) => {
    const out = Object.assign({}, r);
    keys.forEach((k) => { if (k in out) out[k.replace(/_piastres$/, '')] = egp(out[k]); });
    return out;
  });

  return {
    revenues: pounds(revenues, ['amount_piastres']),
    contracts: pounds(contracts, ['signed_value_piastres', 'miqat_commission_piastres', 'collected_piastres', 'refunded_piastres']),
    commissions: pounds(commissions, ['amount_piastres', 'miqat_commission_piastres', 'booking_value_piastres', 'paid_piastres', 'remaining_piastres']),
    payouts: pounds(payouts, ['total_piastres', 'commission_piastres', 'committed_piastres']),
    accounts_staff: pounds(accountsStaff, ['salary_piastres', 'bonus_piastres', 'deductions_piastres', 'net_piastres']),
    settlements: pounds(settlements, ['customer_paid_piastres', 'miqat_commission_piastres', 'amount_piastres']),
    refunds: pounds(refunds, ['amount_piastres']),
    expenses: pounds(expenses, ['amount_piastres']),
    rule_versions: pounds(ruleVersions, ['min_piastres', 'max_piastres']),
    financial_accounts: pounds(financialAccounts, ['balance_piastres']),
    reconciliation_cases: pounds(reconciliationCases, ['difference_piastres']),
    totals,
    generated_at: nowIso()
  };
}

module.exports.approveCompanyApplication = approveCompanyApplication;
module.exports.getAdminRequestsOverview = getAdminRequestsOverview;
module.exports.getAdminSalesOverview = getAdminSalesOverview;
module.exports.listEmployeeRequests = listEmployeeRequests;
module.exports.decideEmployeeRequest = decideEmployeeRequest;
module.exports.getAdminProfitsOverview = getAdminProfitsOverview;
module.exports.getAdminCompaniesOverview = getAdminCompaniesOverview;
module.exports.getAdminPaymentsOverview = getAdminPaymentsOverview;
module.exports.setCompanyCommissionRate = setCompanyCommissionRate;
module.exports.getAdminControlCenter = getAdminControlCenter;

/**
 * Create a company account in one transaction: person + login + company +
 * company-scope agreement + the first commission rule, all or nothing.
 * Used by POST /api/admin/companies (the admin company wizard).
 */
function createCompanyAccount({
  nameAr, nameEn = null, licenseNumber = null, commercialRegistry = null, responsiblePerson = null,
  phone = null, email = null, whatsapp = null, governorate = null, address = null,
  depositPercent = 30, commissionBp = null, password, accountName = null, adminUser = null,
  accountStatus = 'active'
}) {
  if (!nameAr || !String(nameAr).trim()) throw new Error('COMPANY_NAME_REQUIRED');
  const cleanPhone = normalizePhone(phone);
  if (!cleanPhone) throw new Error('INVALID_PHONE');
  const cleanEmail = email && String(email).trim() ? String(email).trim().toLowerCase() : null;
  const policy = validatePasswordPolicy(password);
  if (!policy.valid) throw new Error(policy.error);
  const conflict = checkPhoneOrEmailExists(cleanPhone, cleanEmail);
  if (conflict) throw new Error(conflict.conflict === 'phone' ? 'PHONE_EXISTS' : 'EMAIL_EXISTS');
  if (licenseNumber && companiesRepo.getCompanyByLicense(licenseNumber)) throw new Error('LICENSE_EXISTS');
  const bp = commissionBp === null || commissionBp === undefined ? DEFAULT_COMMISSION_BP : Number(commissionBp);
  if (!Number.isInteger(bp) || bp < 0 || bp > 10000) throw new Error('INVALID_COMMISSION_RATE');
  const deposit = Number(depositPercent);
  if (!Number.isInteger(deposit) || deposit < 0 || deposit > 100) throw new Error('INVALID_DEPOSIT_PERCENT');

  return database.tx(() => {
    const person = identity.ensurePerson({
      fullName: (accountName || responsiblePerson || nameAr).trim(),
      phone: cleanPhone, email: cleanEmail, governorate: governorate || null
    });
    const { salt, hash } = hashPassword(password);
    // A delegated administrator's company login lands pending, like every other
    // account they create: the company row exists, the login waits for the Super
    // Admin. The Super Admin's own creation lands active.
    const user = identity.createUser({
      personId: person.id, name: (accountName || nameAr).trim(),
      nameEn: nameEn ? String(nameEn).trim() : null,
      phone: cleanPhone, email: cleanEmail, governorate: governorate || null, role: 'company', salt, hash,
      status: accountStatus === 'pending_review' ? 'pending_review' : 'active'
    });
    const made = createCompanyWithContract({
      nameAr: String(nameAr).trim(), nameEn: nameEn ? String(nameEn).trim() : null,
      licenseNumber: licenseNumber || null, commercialRegistry: commercialRegistry || null,
      responsiblePerson: responsiblePerson || nameAr, phone: cleanPhone, email: cleanEmail,
      whatsapp: whatsapp ? normalizePhone(whatsapp) : cleanPhone,
      governorate: governorate || null, address: address || null,
      depositPercent: deposit, commissionBp: bp, partnershipLevel: 'silver', status: 'active'
    });
    companiesRepo.linkUserToCompany(made.company.id, user.id, 'owner', 1);
    const rule = companiesRepo.getCurrentRule(made.agreement.id);
    recordAuditLog({
      actorUserId: adminUser ? adminUser.id : null,
      actorRole: adminUser ? adminUser.role : 'system',
      targetUserId: user.id,
      action: 'COMPANY_CREATED',
      details: { company_id: made.company.id, contract_number: made.agreement.contract_number, rate_bp: rule ? rule.rate_bp : null }
    });
    return {
      company: made.company,
      agreement: made.agreement,
      rule,
      user: getUserById(user.id)
    };
  });
}

module.exports.createCompanyAccount = createCompanyAccount;
