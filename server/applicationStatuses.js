// The one list of company-application statuses that still need a decision.
//
// The writer picks a status from this list, the applications card counts it, the
// decisions card counts it, and the command centre lists it. They used to be three
// separate literals - 'NOT IN (approved,rejected)' in one query, a hand-written IN
// list in another - so an application written as 'submitted' was counted as pending
// by one card and as not-pending by another on the same screen.
'use strict';

const OPEN_APPLICATION_STATUSES = ['pending', 'pending_review', 'submitted', 'license_review'];
const CLOSED_APPLICATION_STATUSES = ['approved', 'rejected'];

function isOpenApplicationStatus(status) {
  return OPEN_APPLICATION_STATUSES.indexOf(status) !== -1;
}

module.exports = { OPEN_APPLICATION_STATUSES, CLOSED_APPLICATION_STATUSES, isOpenApplicationStatus };
