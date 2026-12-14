/**
 * MIQAT - migration 001: give one account the Super Admin tier.
 *
 * Sabry's rule is that only the Super Admin ends another account's sessions and
 * approves a new account. The tier exists in the roles table (super_admin, with
 * admin:*) but no account holds it in a database that was seeded before this
 * migration, so until it runs nobody can do either.
 *
 * It names the account and does nothing without one. There is no default and
 * nothing promotes on boot:
 *
 *   node server/migrations/001-promote-super-admin.js <user-id>
 *
 * It promotes one existing administrator to super_admin and writes an audit row
 * naming the account, the previous role and the new one.
 */
require('../env').loadEnv();

const db = require('../db');

function main() {
  const raw = (process.argv[2] || '').trim();
  if (!raw) {
    console.error('usage: node server/migrations/001-promote-super-admin.js <user-id>');
    console.error('Nothing was changed: this migration refuses to run without an account.');
    process.exit(2);
  }
  const user = db.getUserById(raw);
  if (!user) {
    console.error('No account has the id ' + raw + '. Nothing was changed.');
    process.exit(3);
  }
  if (user.role === 'super_admin') {
    console.log('Account ' + user.id + ' already holds super_admin. Nothing was changed.');
    return;
  }
  if (user.role !== 'admin') {
    console.error('Account ' + user.id + ' holds ' + user.role + ', not admin. Only an existing administrator can be promoted. Nothing was changed.');
    process.exit(4);
  }
  db.db.prepare("UPDATE users SET role = 'super_admin', updated_at = ? WHERE id = ?")
    .run(new Date().toISOString(), user.id);
  db.recordAuditLog({
    actorUserId: null,
    actorRole: 'migration',
    targetUserId: user.id,
    action: 'ADMIN_PROMOTED_SUPER_ADMIN',
    details: {
      migration: '001-promote-super-admin',
      previous_role: 'admin',
      new_role: 'super_admin',
      reason: 'Only the Super Admin ends another account sessions and approves a new account.'
    }
  });
  console.log('Promoted ' + user.id + ' (' + (user.phone || '') + ') from admin to super_admin, and wrote the audit row.');
}

main();
