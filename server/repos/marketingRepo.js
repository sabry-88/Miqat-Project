/**
 * MARKETING CHANNELS AND CAMPAIGNS
 *
 * What the database holds: the channels leads arrive through, and the paid
 * campaigns with their budget and run dates. The marketing page used to show a
 * prototype campaign table with invented spend and ROAS; these are the rows a
 * reviewer can check against the table.
 */
const { db } = require('../database');

function listChannels() {
  return db.prepare(`
    SELECT c.id, c.code, c.name_ar, c.name_en, c.kind,
           (SELECT count(*) FROM campaigns k WHERE k.channel_id = c.id) AS campaigns_count
    FROM channels c
    ORDER BY c.kind, c.code
  `).all();
}

function listCampaigns(limit = 100) {
  return db.prepare(`
    SELECT k.id, k.name, k.external_id, k.budget_piastres, k.starts_on, k.ends_on, k.created_at,
           c.code AS channel_code, c.name_ar AS channel_name_ar, c.name_en AS channel_name_en
    FROM campaigns k
    LEFT JOIN channels c ON c.id = k.channel_id
    ORDER BY COALESCE(k.starts_on, k.created_at) DESC
    LIMIT ?
  `).all(limit);
}

module.exports = { listChannels, listCampaigns };
