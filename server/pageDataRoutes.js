/**
 * Which API routes each page depends on, read from the page's own controller and
 * its inline script.
 *
 * Used for one thing: when a page is hidden for an employee, the data routes that
 * exist only for that page stop answering for them as well, so a hidden page is
 * unreachable rather than merely not drawn. A route another page also depends on
 * is never denied, because denying it would break a page the employee still has.
 *
 * Routes a page only reaches through a shared shell script are not attributed to
 * it here; that is deliberate, since the same script serves several pages.
 */
const PAGE_DATA_ROUTES = {
 "/accounts-manual-backup.html": [
  "/api/accounts/portal/backups"
 ],
 "/accounts-profile.html": [
  "/api/accounts/profile",
  "/api/accounts/profile/contact",
  "/api/accounts/profile/sessions/terminate-others"
 ],
 "/accounts-reports-backup.html": [
  "/api/accounts/portal/reports/runs/"
 ],
 "/admin-companies-contracts.html": [
  "/api/admin/companies/agreement-history"
 ],
 "/admin-control-center.html": [
  "/api/admin/control-center",
  "/api/admin/workforce"
 ],
 "/admin-create-account.html": [
  "/api/admin/users"
 ],
 "/admin-payments-alerts.html": [
  "/api/admin/payments/notices"
 ],
 "/admin-payments-bonuses.html": [
  "/api/admin/payments/bonuses"
 ],
 "/admin-profits-governance.html": [
  "/api/admin/profits/approvals",
  "/api/admin/profits/audit"
 ],
 "/admin-sales-workflows.html": [
  "/api/admin/sales/working-hours"
 ],
 "/sales-activity.html": [
  "/api/sales/activity"
 ],
 "/sales-call-log.html": [
  "/api/sales/calls",
  "/api/sales/dashboard"
 ],
 "/sales-companies.html": [
  "/api/sales/companies",
  "/api/sales/programs/favorites/toggle",
  "/api/sales/programs/pin/toggle",
  "/api/sales/programs/recent",
  "/api/sales/programs/smart-search"
 ],
 "/sales-company-programs.html": [
  "/api/sales/companies",
  "/api/sales/programs/changelog",
  "/api/sales/programs/favorites/toggle",
  "/api/sales/programs/pin/toggle"
 ],
 "/sales-company-sync.html": [
  "/api/sales/companies",
  "/api/sales/companies/sync-history"
 ],
 "/sales-customer-cancel.html": [
  "/api/sales/customers/"
 ],
 "/sales-customer-details.html": [
  "/api/sales/customers/"
 ],
 "/sales-customer-edit.html": [
  "/api/sales/customers/"
 ],
 "/sales-customers.html": [
  "/api/sales/customers",
  "/api/sales/customers/bulk"
 ],
 "/sales-dashboard.html": [
  "/api/sales/dashboard",
  "/api/sales/followups/",
  "/api/sales/fun-corner/submit",
  "/api/sales/notifications/"
 ],
 "/sales-followup-details.html": [
  "/api/sales/followups/"
 ],
 "/sales-followup-form.html": [
  "/api/sales/dashboard",
  "/api/sales/followups",
  "/api/sales/followups/"
 ],
 "/sales-followups.html": [
  "/api/sales/followups",
  "/api/sales/followups/",
  "/api/sales/followups/bulk",
  "/api/sales/saved-filters"
 ],
 "/sales-lead-request.html": [
  "/api/sales/lead-requests"
 ],
 "/sales-notifications.html": [
  "/api/sales/notifications",
  "/api/sales/notifications/"
 ],
 "/sales-profile-permission.html": [
  "/api/sales/profile/permission-requests"
 ],
 "/sales-profile.html": [
  "/api/sales/profile",
  "/api/sales/profile/celebrate",
  "/api/sales/profile/contact",
  "/api/sales/profile/sessions/terminate-others"
 ],
 "/sales-program-changelog.html": [
  "/api/sales/companies",
  "/api/sales/programs/changelog",
  "/api/sales/programs/changelog/simulate"
 ],
 "/sales-program-compare.html": [
  "/api/sales/companies"
 ],
 "/sales-program-details.html": [
  "/api/sales/customers",
  "/api/sales/programs/",
  "/api/sales/programs/favorites/toggle",
  "/api/sales/programs/recent",
  "/api/sales/programs/recommend",
  "/api/sales/programs/scripts",
  "/api/sales/programs/scripts/"
 ],
 "/sales-program-report.html": [
  "/api/sales/companies",
  "/api/sales/programs/error-reports"
 ]
};

const ROUTE_PAGES = (() => {
  const out = {};
  Object.keys(PAGE_DATA_ROUTES).forEach((page) => {
    PAGE_DATA_ROUTES[page].forEach((route) => {
      if (!out[route]) out[route] = [];
      if (out[route].indexOf(page) === -1) out[route].push(page);
    });
  });
  return out;
})();

function pagesForRoute(route) { return ROUTE_PAGES[route] || []; }

module.exports = { PAGE_DATA_ROUTES, ROUTE_PAGES, pagesForRoute };
