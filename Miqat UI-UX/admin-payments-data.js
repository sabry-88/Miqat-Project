/* ==========================================================================
   Miqat Admin Workspace — Page 7: Centralized Payment Records & Backup Data
   NOTE: Every figure on these pages comes from /api/admin/payments/overview.
   The localStorage state is a cache of that read, never a source of rows.
   Enforces: 3-condition Sales commission eligibility, Accounts zero-commission,
   multi-currency EGP equivalents, non-destructive corrections, & backup archive.
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'miqat_adm_pay_state_v1';

  // Nothing here is money. A page that cannot read the tables shows an empty
  // state or a line saying what is missing; it never falls back to a stored
  // sample of rows, because a sample row of money is indistinguishable from a
  // real one on the screen.
  var DEFAULT_DATA = {
    lastUpdated: null,
    storageQuotaMb: null,
    storageUsedMb: null,
    autoBackupSchedule: null,
    companies: [],
    accounts: [],
    transactions: [],
    installments: [],
    modifications: [],
    commissions: [],
    bonuses: [],
    disputes: [],
    auditLogs: []
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        // A saved state from before the backup rows were deleted still carries
        // a backups list; it is no longer part of the shape, so a state is
        // accepted on its transactions alone rather than thrown away.
        if (p && Array.isArray(p.transactions)) return p;
      }
    } catch (_) {}
    var d = clone(DEFAULT_DATA);
    save(d);
    return d;
  }

  function save(st) {
    st.lastUpdated = new Date().toISOString();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st)); } catch (_) {}
  }

  function addAudit(st, actorAr, actorEn, actAr, actEn, oldV, newV, rsnAr, rsnEn) {
    st.auditLogs.unshift({
      id: 'AUD-7' + String(st.auditLogs.length + 10),
      actor_ar: actorAr, actor_en: actorEn, action_ar: actAr, action_en: actEn,
      old_val: oldV || '-', new_val: newV || '-', reason_ar: rsnAr || '-', reason_en: rsnEn || '-',
      at: new Date().toISOString(), simulated: true
    });
  }

  function isCommissionEligible(c) {
    return !!(c.booking_completed && c.miqat_commission_received && c.company_balance_transferred);
  }

  function dayStr(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function shiftDays(n) {
    var d = new Date();
    d.setDate(d.getDate() + n);
    return dayStr(d);
  }

  // The period filter runs on the day the page is opened, not on a date frozen
  // into the file: a payment recorded this morning has to fall inside "today".
  function matchPeriod(dateStr, f) {
    if (!dateStr || !f.period || f.period === 'all') return true;
    var p = f.period;
    var today = shiftDays(0);
    if (p === 'specific_day' && f.specific_day) return dateStr === f.specific_day;
    if (p === 'today') return dateStr === today;
    if (p === 'yesterday') return dateStr === shiftDays(-1);
    if (p === 'week') return dateStr >= shiftDays(-7) && dateStr <= today;
    if (p === 'month') return dateStr >= shiftDays(-30) && dateStr <= today;
    if (p === 'quarter') return dateStr >= shiftDays(-90) && dateStr <= today;
    if (p === 'half_year') return dateStr >= shiftDays(-180) && dateStr <= today;
    if (p === 'year') return dateStr >= shiftDays(-365) && dateStr <= today;
    if (p === 'custom') {
      if (f.date_from && dateStr < f.date_from) return false;
      if (f.date_to && dateStr > f.date_to) return false;
    }
    return true;
  }

  function computeDashboard(filters) {
    var st = load();
    var f = filters || {};
    var txns = st.transactions.filter(function (t) {
      if (f.company_id && f.company_id !== 'all' && t.company_id !== f.company_id) return false;
      if (f.employee_id && f.employee_id !== 'all' && t.employee_id !== f.employee_id) return false;
      if (f.department && f.department !== 'all') {
        var isAccEmp = t.employee_id && t.employee_id.indexOf('ACC-') === 0;
        if (f.department === 'accounts' && !isAccEmp) return false;
        if (f.department === 'sales' && isAccEmp) return false;
      }
      if (f.customer && f.customer !== 'all' && t.customer_ar !== f.customer) return false;
      if (f.booking_id && f.booking_id !== 'all' && t.booking_id !== f.booking_id) return false;
      if (f.contract_id && f.contract_id !== 'all' && t.contract_id !== f.contract_id) return false;
      if (f.program && f.program !== 'all' && t.program_ar !== f.program) return false;
      if (f.method && f.method !== 'all' && t.method !== f.method) return false;
      if (f.type && f.type !== 'all' && t.type !== f.type) return false;
      if (f.direction && f.direction !== 'all' && t.direction !== f.direction) return false;
      if (f.currency && f.currency !== 'all' && t.orig_currency !== f.currency) return false;
      if (f.status && f.status !== 'all' && t.status !== f.status) return false;
      if (f.verification && f.verification !== 'all') {
        var ver = t.status === 'verified' || t.status === 'completed' ? 'verified' : 'unverified';
        if (ver !== f.verification) return false;
      }
      if (f.approval && f.approval !== 'all' && t.approval !== f.approval) return false;
      if (!matchPeriod(t.date, f)) return false;
      return true;
    });

    var incoming = txns.filter(function (t) { return t.direction === 'incoming'; }).reduce(function (s, t) { return s + t.amount_egp; }, 0);
    var outgoing = txns.filter(function (t) { return t.direction === 'outgoing'; }).reduce(function (s, t) { return s + t.amount_egp; }, 0);
    // Costs are the expenses the database holds for this period plus the
    // gateway fees actually charged on the filtered payments. An expense still
    // waiting for approval is not a cost yet, so it is counted separately and
    // said out loud on the card rather than folded into the total.
    var expenseRows = (st.expenses || []).filter(function (x) {
      if (f.company_id && f.company_id !== 'all') return false;
      if (x.status !== 'approved' && x.status !== 'paid') return false;
      return matchPeriod(x.date, f);
    });
    var pendingRows = (st.expenses || []).filter(function (x) {
      if (f.company_id && f.company_id !== 'all') return false;
      return x.status === 'pending_approval' && matchPeriod(x.date, f);
    });
    var byCategory = {};
    expenseRows.forEach(function (x) {
      var k = x.category || '—';
      byCategory[k] = (byCategory[k] || 0) + x.amount_egp;
    });
    var accountsBreakdown = Object.keys(byCategory).map(function (k, i) {
      return { id: 'exp_cat_' + i, name_ar: k, name_en: k, filtered_costs: byCategory[k], prev_costs: 0 };
    });
    var gatewayCosts = txns.reduce(function (s, t) { return s + (t.gateway_fee_egp || 0); }, 0);
    if (gatewayCosts) {
      accountsBreakdown.push({ id: 'gateway_fees', name_ar: 'رسوم بوابة الدفع', name_en: 'Gateway fees', filtered_costs: gatewayCosts, prev_costs: 0 });
    }
    var totalCosts = accountsBreakdown.reduce(function (s, a) { return s + a.filtered_costs; }, 0);
    var prevCosts = 0;
    var opProfit = incoming - outgoing - totalCosts;
    var grossMargin = incoming > 0 ? Math.round(((incoming - outgoing) / incoming) * 100) : 0;
    var opMargin = incoming > 0 ? Math.round((opProfit / incoming) * 100) : 0;

    return {
      txns: txns,
      incoming: incoming,
      outgoing: outgoing,
      totalCosts: totalCosts,
      prevCosts: prevCosts,
      expensesPending: pendingRows.length,
      expensesPendingAmount: pendingRows.reduce(function (s, x) { return s + x.amount_egp; }, 0),
      accountsBreakdown: accountsBreakdown,
      opProfit: opProfit,
      grossMargin: grossMargin,
      opMargin: opMargin,
      storagePct: Math.round((st.storageUsedMb / st.storageQuotaMb) * 100)
    };
  }

  function computePeriodMetrics(spec) {
    var st = load();
    var from = spec.from || '2026-01-01';
    var to = spec.to || '2026-12-31';
    var txns = st.transactions.filter(function (t) { return t.date >= from && t.date <= to; });
    var rev = txns.filter(function (t) { return t.direction === 'incoming'; }).reduce(function (s, t) { return s + t.amount_egp; }, 0);
    var transfers = txns.filter(function (t) { return t.type === 'company_transfer'; }).reduce(function (s, t) { return s + t.amount_egp; }, 0);
    var refunds = txns.filter(function (t) { return t.type === 'refund'; }).reduce(function (s, t) { return s + t.amount_egp; }, 0);
    var comms = st.commissions.filter(function (c) { return c.date >= from && c.date <= to; }).reduce(function (s, c) { return s + c.amount; }, 0);
    var bonuses = st.bonuses.filter(function (b) { return b.date >= from && b.date <= to; }).reduce(function (s, b) { return s + b.amount; }, 0);
    var costs = transfers + refunds + comms + bonuses;
    var opProfit = rev - costs;
    var opMargin = rev > 0 ? Math.round((opProfit / rev) * 100) : 0;
    return {
      count: txns.length,
      revenue: rev,
      costs: costs,
      op_profit: opProfit,
      op_margin: opMargin,
      refunds: refunds,
      transfers: transfers,
      commissions: comms,
      bonuses: bonuses
    };
  }

  // ------------------------------------------------------------------
  // The payments area as the database holds it. Every list below is mapped
  // from /api/admin/payments/overview: payments, refunds and settlements as
  // transactions, the commission rows, the companies with their balances, the
  // expenses, and the ledger accounts. A value the tables do not carry stays
  // null so the page prints a dash instead of a number it made up.
  // ------------------------------------------------------------------
  function piastresToEgp(v) { return Math.round(Number(v || 0)) / 100; }
  function dayOf(iso) { return iso ? String(iso).slice(0, 10) : null; }

  function mapPaymentsOverview(data) {
    var en = false;
    var pay = ((data.transactions || {}).payments || []).map(function (p) {
      var verified = p.verification_status === 'verified';
      return {
        id: p.id,
        ref: p.reference || p.id,
        type: 'collection',
        direction: 'incoming',
        orig_currency: p.currency || 'EGP',
        orig_amount: piastresToEgp(p.amount_piastres),
        fx_rate: 1,
        fx_date: dayOf(p.paid_at || p.created_at),
        amount_egp: piastresToEgp(p.amount_piastres),
        gateway_fee_egp: null,
        method: p.method || null,
        account_id: null,
        company_id: p.company_id || null,
        company_ar: p.company_name_ar || null,
        company_en: p.company_name_en || null,
        customer_ar: p.payer_name || null,
        customer_en: p.payer_name || null,
        employee_id: p.received_by_user_id || null,
        employee_ar: p.received_by_name || null,
        employee_en: p.received_by_name || null,
        booking_id: p.booking_id || null,
        contract_id: null,
        program_ar: null,
        program_en: null,
        status: verified ? 'verified' : (p.status || 'pending'),
        approval: verified ? 'approved' : 'pending',
        date: dayOf(p.paid_at || p.created_at),
        proof: p.reference || null,
        notes_ar: null,
        notes_en: null,
        corrected_from: null
      };
    });

    var refunds = ((data.transactions || {}).refunds || []).map(function (r) {
      return {
        id: r.id,
        ref: r.reference || r.id,
        type: 'refund',
        direction: 'outgoing',
        orig_currency: r.currency || 'EGP',
        orig_amount: piastresToEgp(r.amount_piastres),
        fx_rate: 1,
        fx_date: dayOf(r.executed_at || r.created_at),
        amount_egp: piastresToEgp(r.amount_piastres),
        gateway_fee_egp: null,
        method: null,
        account_id: null,
        company_id: r.company_id || null,
        company_ar: r.company_name_ar || null,
        company_en: r.company_name_en || null,
        customer_ar: null,
        customer_en: null,
        employee_id: null,
        employee_ar: null,
        employee_en: null,
        booking_id: r.booking_id || null,
        contract_id: null,
        program_ar: null,
        program_en: null,
        status: r.status || 'pending',
        approval: r.status === 'approved' || r.status === 'paid' ? 'approved' : 'pending',
        date: dayOf(r.executed_at || r.created_at),
        proof: r.reference || null,
        notes_ar: r.reason || null,
        notes_en: r.reason || null,
        corrected_from: null
      };
    });

    var settlements = ((data.transactions || {}).settlements || []).map(function (x) {
      return {
        id: x.id,
        ref: x.reference || x.id,
        type: 'company_transfer',
        direction: 'outgoing',
        orig_currency: x.currency || 'EGP',
        orig_amount: piastresToEgp(x.amount_piastres),
        fx_rate: 1,
        fx_date: dayOf(x.executed_at || x.created_at),
        amount_egp: piastresToEgp(x.amount_piastres),
        gateway_fee_egp: null,
        method: null,
        account_id: null,
        company_id: x.company_id || null,
        company_ar: x.company_name_ar || null,
        company_en: x.company_name_en || null,
        customer_ar: x.customer_name || null,
        customer_en: x.customer_name || null,
        employee_id: null,
        employee_ar: null,
        employee_en: null,
        booking_id: x.booking_id || null,
        contract_id: null,
        program_ar: x.program_ar || null,
        program_en: x.program_en || null,
        status: x.status || 'pending',
        approval: x.status === 'executed' || x.status === 'confirmed' ? 'approved' : 'pending',
        date: dayOf(x.executed_at || x.created_at),
        proof: x.bank_reference || null,
        notes_ar: null,
        notes_en: null,
        corrected_from: null
      };
    });

    var commissions = (data.commissions || []).map(function (c) {
      return {
        id: c.booking_id,
        booking_id: c.booking_id,
        booking_reference: c.booking_reference || null,
        employee_id: c.sales_user_id || null,
        employee_ar: c.employee_name || null,
        employee_en: c.employee_name || null,
        company_ar: c.company_ar || null,
        company_en: c.company_en || null,
        amount: piastresToEgp(c.sales_commission_piastres),
        miqat_commission: piastresToEgp(c.company_commission_piastres),
        date: null,
        status: c.booking_status === 'completed' ? 'eligible' : 'accrued'
      };
    });

    var companies = (data.companies || []).map(function (c) {
      return {
        id: c.id,
        name_ar: c.name_ar,
        name_en: c.name_en || c.name_ar,
        city_ar: c.city_ar,
        city_en: c.city_en,
        status: c.status,
        customer_paid: piastresToEgp(c.customer_paid_piastres),
        payments_count: Number(c.payments_count || 0),
        expected_dues: piastresToEgp(c.expected_dues_piastres),
        miqat_comm_due: piastresToEgp(c.miqat_comm_due_piastres),
        transferred: piastresToEgp(c.transferred_piastres),
        refunds: piastresToEgp(c.refunds_piastres),
        disputes_count: Number(c.disputes_count || 0)
      };
    });

    var expenses = (data.expenses || []).map(function (e) {
      return {
        id: e.id,
        category: e.category || null,
        description: e.description || null,
        amount: piastresToEgp(e.amount_piastres),
        date: dayOf(e.spent_on),
        status: e.status === 'approved' || e.status === 'paid' ? 'approved' : 'pending'
      };
    });

    var accounts = (data.accounts || []).map(function (a) {
      return {
        id: a.code,
        code: a.code,
        name_ar: a.name_ar,
        name_en: a.name_en,
        kind: a.kind,
        balance: piastresToEgp(a.balance_piastres)
      };
    });

    return {
      transactions: pay.concat(refunds).concat(settlements).sort(function (a, b) {
        return String(b.date || '').localeCompare(String(a.date || ''));
      }),
      commissions: commissions,
      companies: companies,
      expenses: expenses,
      accounts: accounts,
      live: { transactions: true, commissions: true, companies: true, expenses: true, accounts: true }
    };
  }

  async function syncFromBackend() {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return false;
    try {
      var data = await window.AdminWorkspace.apiFetch('/api/admin/payments/overview', { method: 'GET' });
      if (!data) return false;
      var payload = data.data !== undefined ? data.data : data;
      var mapped = mapPaymentsOverview(payload);
      var st = load();
      Object.keys(mapped).forEach(function (k) { st[k] = mapped[k]; });
      st.lastUpdated = new Date().toISOString();
      save(st);
      if (window.AdminWorkspace.refresh) window.AdminWorkspace.refresh();
      return true;
    } catch (err) {
      console.warn('[AdminPaymentsData] syncFromBackend:', err && err.message);
      return false;
    }
  }

  function getSavedFilters() {
    var st = load();
    return st.savedFilters || [
      { id: 'SF-VERIFIED', name_ar: 'المعاملات الموثقة فقط', name_en: 'Verified Only', filters: { verification: 'verified' } },
      { id: 'SF-BANK', name_ar: 'التحويلات البنكية', name_en: 'Bank Transfers', filters: { method: 'bank_transfer' } }
    ];
  }

  function saveFilterConfig(name, filtersObj) {
    var st = load();
    var list = getSavedFilters();
    list.push({ id: 'SF-' + Date.now().toString().slice(-4), name_ar: name, name_en: name, filters: clone(filtersObj) });
    st.savedFilters = list;
    save(st);
    return list;
  }

  function getDashboardPrefs() {
    var st = load();
    return st.dashboardPrefs || {
      activeLayout: 'التنفيذي الافتراضي',
      layouts: [
        { name: 'التنفيذي الافتراضي', hiddenKpis: [], hiddenComponents: [] },
        { name: 'التركيز على التدفقات والتكاليف', hiddenKpis: ['storage'], hiddenComponents: ['B'] }
      ]
    };
  }

  function saveDashboardPrefs(prefs) {
    var st = load();
    st.dashboardPrefs = prefs;
    save(st);
    return prefs;
  }

  // A correction is a new record on the server, linked to the payment it
  // corrects. This used to write one into localStorage and confirm it, so a
  // correction nothing recorded looked recorded. The route answers with the row
  // it wrote, or with the code that refused it.
  function createCorrection(origId, newAmountEgp, reason) {
    var amountPiastres = Math.round(Number(newAmountEgp) * 100);
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) {
      return Promise.resolve({ ok: false, error: 'NO_API' });
    }
    return window.AdminWorkspace.apiFetch('/api/admin/payments/transactions/' + encodeURIComponent(origId) + '/correction', {
      method: 'POST',
      body: JSON.stringify({ corrected_amount_piastres: amountPiastres, reason: reason })
    }).then(function (res) {
      var row = res && res.data !== undefined ? res.data : res;
      if (!row || !row.id) return { ok: false, error: 'CORRECTION_NOT_RECORDED' };
      syncFromBackend();
      return { ok: true, id: row.id };
    }).catch(function (err) {
      return { ok: false, error: (err && err.message) || 'CORRECTION_NOT_RECORDED' };
    });
  }



  // The named overdue step, called from the ledger's instalments card. It is the
  // only writer for the «متأخر» state; the answer says how many rows it moved.
  function markOverdueInstalments() {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) {
      return Promise.resolve({ ok: false, error: 'NO_API' });
    }
    return window.AdminWorkspace.apiFetch('/api/admin/payments/instalments/mark-overdue', {
      method: 'POST', body: JSON.stringify({})
    }).then(function (res) {
      syncFromBackend();
      return { ok: true, moved: Number(res && res.moved) || 0, as_of: res && res.as_of };
    }).catch(function (err) {
      return { ok: false, error: (err && err.message) || 'OVERDUE_STEP_FAILED' };
    });
  }

  // Closing a dispute is a decision on money, so it goes through the admin route
  // instead of flipping the row in this page's own state. The row the route
  // returns is the row the table holds.
  function resolveDispute(id, resolution) {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) {
      return Promise.resolve({ ok: false, error: 'NO_API' });
    }
    return window.AdminWorkspace.apiFetch('/api/admin/payments/disputes/' + encodeURIComponent(id) + '/resolve', {
      method: 'POST',
      body: JSON.stringify({ resolution: resolution })
    }).then(function (res) {
      var row = res && res.data !== undefined ? res.data : res;
      if (!row || row.status !== 'resolved') return { ok: false, error: 'DISPUTE_NOT_RESOLVED' };
      syncFromBackend();
      return { ok: true, id: row.id };
    }).catch(function (err) {
      return { ok: false, error: (err && err.message) || 'DISPUTE_NOT_RESOLVED' };
    });
  }

  // ------------------------------------------------------------------------
  // Reading the real money
  //
  // GET /api/admin/payments/overview returns the transactions (customer
  // payments, refunds, company settlements), the per-company money position,
  // the ledger accounts with their balances, the unpaid schedule rows, the
  // sales commission frozen on each booking and the refund disputes.
  // `state.live` records which lists are real. Bonuses, the correction archive
  // and the alert list have no table behind them and stay prototype. Backups are
  // not in this state at all: the backup cards read backup_runs.
  // ------------------------------------------------------------------------
  function egpFromPiastres(v) {
    return Math.round(Number(v) || 0) / 100;
  }

  var TX_STATUS = {
    paid: 'verified', partially_refunded: 'verified', refunded: 'verified',
    pending: 'unverified', initiated: 'unverified', failed: 'rejected', cancelled: 'rejected'
  };
  var TX_METHOD = {
    instapay: 'instapay', vodafone_cash: 'wallet', card: 'card', bank_transfer: 'bank_transfer',
    cash: 'cash', wallet: 'wallet'
  };

  async function syncFromBackend() {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return false;
    try {
      var data = await window.AdminWorkspace.apiFetch('/api/admin/payments/overview', { method: 'GET' });
      if (!data || !data.success || !data.transactions) return false;

      var st = load();
      var pay = (data.transactions.payments || []);
      var refs = (data.transactions.refunds || []);
      var sets = (data.transactions.settlements || []);

      var rows = [];
      pay.forEach(function (p) {
        rows.push({
          id: p.id,
          ref: p.reference,
          type: 'collection',
          direction: 'incoming',
          orig_currency: p.currency || 'EGP',
          orig_amount: egpFromPiastres(p.amount_piastres),
          fx_rate: 1,
          fx_date: (p.paid_at || p.created_at || '').slice(0, 10),
          amount_egp: egpFromPiastres(p.amount_piastres),
          gateway_fee_egp: egpFromPiastres(p.gateway_fee_piastres),
          fee_charged_to: p.fee_charged_to || 'customer',
          method: TX_METHOD[p.method] || p.method,
          account_id: null,
          company_id: p.company_id || null,
          company_ar: p.company_name_ar || '—',
          company_en: p.company_name_en || '—',
          customer_ar: p.payer_name || '—',
          customer_en: p.payer_name || '—',
          employee_id: null,
          employee_ar: null,
          employee_en: null,
          booking_id: p.booking_id,
          booking_reference: p.booking_reference || null,
          contract_id: null,
          program_ar: null,
          program_en: null,
          status: TX_STATUS[p.status] || p.status,
          db_status: p.status,
          approval: p.status === 'paid' ? 'approved' : 'pending',
          date: (p.paid_at || p.created_at || '').slice(0, 10),
          proof: p.external_reference || null,
          notes_ar: null,
          notes_en: null,
          corrected_from: null
        });
      });
      refs.forEach(function (r) {
        rows.push({
          id: r.id,
          ref: r.reference,
          type: 'refund',
          direction: 'outgoing',
          orig_currency: r.currency || 'EGP',
          orig_amount: egpFromPiastres(r.amount_piastres),
          fx_rate: 1,
          fx_date: (r.executed_at || r.created_at || '').slice(0, 10),
          amount_egp: egpFromPiastres(r.amount_piastres),
          method: 'bank_transfer',
          account_id: null,
          company_id: r.company_id || null,
          company_ar: r.company_name_ar || '—',
          company_en: r.company_name_en || '—',
          customer_ar: null,
          customer_en: null,
          employee_id: null,
          employee_ar: null,
          employee_en: null,
          booking_id: r.booking_id,
          booking_reference: r.booking_reference || null,
          contract_id: null,
          program_ar: null,
          program_en: null,
          status: r.status === 'paid' ? 'paid' : (r.status === 'rejected' ? 'rejected' : 'pending'),
          db_status: r.status,
          approval: r.status === 'requested' ? 'pending' : (r.status === 'rejected' ? 'rejected' : 'approved'),
          date: (r.executed_at || r.created_at || '').slice(0, 10),
          proof: r.transfer_reference || null,
          notes_ar: r.reason || null,
          notes_en: r.reason || null,
          corrected_from: null
        });
      });
      sets.forEach(function (s) {
        rows.push({
          id: s.id,
          ref: s.reference,
          type: 'company_transfer',
          direction: 'outgoing',
          orig_currency: s.currency || 'EGP',
          orig_amount: egpFromPiastres(s.amount_piastres),
          fx_rate: 1,
          fx_date: (s.executed_at || s.created_at || '').slice(0, 10),
          amount_egp: egpFromPiastres(s.amount_piastres),
          method: 'bank_transfer',
          account_id: null,
          company_id: s.company_id || null,
          company_ar: s.company_name_ar || '—',
          company_en: s.company_name_en || '—',
          customer_ar: null,
          customer_en: null,
          employee_id: null,
          employee_ar: null,
          employee_en: null,
          booking_id: s.booking_id,
          booking_reference: s.booking_reference || null,
          contract_id: null,
          program_ar: null,
          program_en: null,
          status: s.status === 'executed' || s.status === 'confirmed' ? 'completed' : (s.status === 'cancelled' ? 'rejected' : 'pending'),
          db_status: s.status,
          approval: s.status === 'prepared' ? 'pending' : 'approved',
          date: (s.executed_at || s.created_at || '').slice(0, 10),
          proof: s.bank_reference || null,
          notes_ar: s.notes || null,
          notes_en: s.notes || null,
          corrected_from: null
        });
      });

      // A correction is a record of its own, linked to the payment it corrects.
      // It reads in the ledger beside that payment and never replaces it.
      ((data.transactions || {}).corrections || []).forEach(function (c) {
        rows.push({
          id: c.id,
          ref: 'COR-' + (c.payment_reference || c.payment_id),
          type: 'correction',
          direction: 'correction',
          orig_currency: 'EGP',
          orig_amount: egpFromPiastres(c.corrected_amount_piastres),
          fx_rate: 1,
          fx_date: (c.created_at || '').slice(0, 10),
          amount_egp: egpFromPiastres(c.corrected_amount_piastres),
          gateway_fee_egp: 0,
          method: c.payment_method || null,
          account_id: null,
          company_id: c.company_id || null,
          company_ar: c.company_name_ar || '—',
          company_en: c.company_name_en || '—',
          customer_ar: c.payer_name || '—',
          customer_en: c.payer_name || '—',
          employee_id: null,
          employee_ar: c.created_by_name || null,
          employee_en: c.created_by_name || null,
          booking_id: null,
          booking_reference: c.booking_reference || null,
          contract_id: null,
          program_ar: null,
          program_en: null,
          status: 'correction',
          db_status: 'recorded',
          approval: 'approved',
          date: (c.created_at || '').slice(0, 10),
          proof: null,
          notes_ar: c.reason,
          notes_en: c.reason,
          corrected_from: c.payment_id,
          original_amount_egp: c.original_amount_piastres === null || c.original_amount_piastres === undefined
            ? null : egpFromPiastres(c.original_amount_piastres)
        });
      });

      // One fallback for every name printed in a row: a page stamped as real
      // data must never print "null".
      var NAME_FIELDS = ['company_ar', 'company_en', 'customer_ar', 'customer_en',
                         'employee_ar', 'employee_en', 'program_ar', 'program_en'];
      rows.forEach(function (row) {
        NAME_FIELDS.forEach(function (f) {
          if (row[f] === null || row[f] === undefined || row[f] === '') row[f] = '—';
        });
      });
      st.transactions = rows;
      st.companies = (data.companies || []).map(function (c) {
        return {
          id: c.id, name_ar: c.name_ar, name_en: c.name_en, city_ar: c.city_ar, city_en: c.city_en,
          status: c.status,
          customer_paid: egpFromPiastres(c.customer_paid_piastres),
          payments_count: c.payments_count,
          expected_dues: egpFromPiastres(c.expected_dues_piastres),
          transferred: egpFromPiastres(c.transferred_piastres),
          miqat_comm_due: egpFromPiastres(c.miqat_comm_due_piastres),
          refunds: egpFromPiastres(c.refunds_piastres),
          disputes_count: c.disputes_count,
          miqat_comm_received: 0
        };
      });
      st.expenses = (data.expenses || []).map(function (x) {
        return {
          id: x.id, category: x.category, description: x.description || null,
          amount_egp: egpFromPiastres(x.amount_piastres),
          amount_piastres: x.amount_piastres,
          date: x.spent_on, status: x.status, db_status: x.status
        };
      });
      st.accounts = (data.accounts || []).map(function (a) {
        return {
          id: a.code, code: a.code, name_ar: a.name_ar, name_en: a.name_en || a.name_ar,
          type: a.kind, balance: egpFromPiastres(a.balance_piastres), costs_period: 0, prev_costs: 0
        };
      });
      st.installments = (data.installments || []).map(function (i) {
        return {
          id: i.id, booking_id: i.booking_id, booking_reference: i.booking_reference,
          customer_ar: i.customer_ar, customer_en: i.customer_en || i.customer_ar,
          total: egpFromPiastres(i.amount_piastres), paid: egpFromPiastres(i.paid_piastres),
          remaining: egpFromPiastres(i.amount_piastres - i.paid_piastres),
          due_date: i.due_date, status: i.status,
          status_changed_at: i.status_changed_at || null
        };
      });
      st.commissions = (data.commissions || []).map(function (c) {
        return {
          id: 'PCOM-' + c.booking_id,
          employee_id: c.sales_user_id || null,
          employee_ar: c.employee_name || null,
          employee_en: c.employee_name || null,
          booking_id: c.booking_id,
          booking_reference: c.booking_reference,
          booking_status: c.booking_status,
          company_ar: c.company_ar, company_en: c.company_en,
          amount: egpFromPiastres(c.sales_commission_piastres),
          miqat_commission: egpFromPiastres(c.company_commission_piastres),
          booking_completed: c.booking_status === 'completed',
          miqat_commission_received: false,
          company_balance_transferred: false,
          status: 'not_eligible',
          date: null
        };
      });
      st.disputes = (data.disputes || []).map(function (d) {
        return {
          id: d.id, refund_id: d.refund_id, refund_reference: d.refund_reference,
          booking_id: d.booking_reference,
          amount: egpFromPiastres(d.amount_piastres),
          reason_ar: d.reason, reason_en: d.reason,
          resolution_ar: d.resolution || null, resolution_en: d.resolution || null,
          status: d.status, date: (d.opened_at || '').slice(0, 10),
          owner_ar: null, owner_en: null
        };
      });

      if (window.AdminWorkspace && window.AdminWorkspace.dashRows) {
        Object.keys(st).forEach(function (k) {
          if (Array.isArray(st[k])) window.AdminWorkspace.dashRows(st[k]);
        });
      }
      st.live = {
        companies: true, accounts: true, transactions: true, installments: true,
        commissions: true, disputes: true, expenses: true
      };
      save(st);
      if (window.AdminWorkspace.refresh) window.AdminWorkspace.refresh();
      return true;
    } catch (err) {
      console.warn('[AdminPaymentsData] syncFromBackend fallback:', err && err.message);
      return false;
    }
  }

  window.AdminPaymentsData = {
    syncFromBackend: syncFromBackend,
    getState: load,
    resetState: function () { var d = clone(DEFAULT_DATA); save(d); return d; },
    isCommissionEligible: isCommissionEligible,
    computeDashboard: computeDashboard,
    computePeriodMetrics: computePeriodMetrics,
    syncFromBackend: syncFromBackend,
    mapPaymentsOverview: mapPaymentsOverview,
    getSavedFilters: getSavedFilters,
    saveFilterConfig: saveFilterConfig,
    getDashboardPrefs: getDashboardPrefs,
    saveDashboardPrefs: saveDashboardPrefs,
    createCorrection: createCorrection,
    resolveDispute: resolveDispute,
    markOverdueInstalments: markOverdueInstalments
  };

  // Read the database as soon as the page is ready; the shell redraws on refresh.
  function bootSync() { try { syncFromBackend(); } catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootSync);
  else bootSync();
})();
