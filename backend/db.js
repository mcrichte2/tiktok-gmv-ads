const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'gmvads.db');

// Ensure data directory exists
const fs = require('fs');
const dir = path.dirname(DB_PATH);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

function initDB() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      tiktok_campaign_id TEXT UNIQUE,
      name TEXT NOT NULL,
      status TEXT DEFAULT 'ACTIVE',
      objective TEXT DEFAULT 'GMV',
      daily_budget REAL DEFAULT 0,
      total_budget REAL DEFAULT 0,
      cost_cap REAL DEFAULT 0,
      roas_target REAL DEFAULT 0,
      auto_control INTEGER DEFAULT 1,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS ad_groups (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL,
      tiktok_adgroup_id TEXT UNIQUE,
      name TEXT NOT NULL,
      status TEXT DEFAULT 'ACTIVE',
      daily_budget REAL DEFAULT 0,
      bid_type TEXT DEFAULT 'CPC',
      bid_price REAL DEFAULT 0,
      cost_cap REAL DEFAULT 0,
      auto_bidding INTEGER DEFAULT 0,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch()),
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id)
    );

    CREATE TABLE IF NOT EXISTS performance_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      tiktok_id TEXT,
      spend REAL DEFAULT 0,
      revenue REAL DEFAULT 0,
      roas REAL DEFAULT 0,
      impressions INTEGER DEFAULT 0,
      clicks INTEGER DEFAULT 0,
      conversions INTEGER DEFAULT 0,
      cpc REAL DEFAULT 0,
      cpm REAL DEFAULT 0,
      cpa REAL DEFAULT 0,
      ai_analysis TEXT,
      ai_action TEXT,
      snapshot_at INTEGER DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS budget_actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action_type TEXT NOT NULL,
      old_value REAL,
      new_value REAL,
      reason TEXT,
      triggered_by TEXT DEFAULT 'ai',
      status TEXT DEFAULT 'pending',
      executed_at INTEGER,
      created_at INTEGER DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS ai_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      condition_metric TEXT NOT NULL,
      condition_operator TEXT NOT NULL,
      condition_value REAL NOT NULL,
      action_type TEXT NOT NULL,
      action_value REAL,
      action_percent REAL,
      max_budget REAL,
      min_budget REAL,
      enabled INTEGER DEFAULT 1,
      created_at INTEGER DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      level TEXT DEFAULT 'info',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      is_read INTEGER DEFAULT 0,
      created_at INTEGER DEFAULT (unixepoch())
    );

    INSERT OR IGNORE INTO settings (key, value) VALUES
      ('tiktok_app_id', ''),
      ('tiktok_secret', ''),
      ('tiktok_access_token', ''),
      ('tiktok_advertiser_id', ''),
      ('openai_api_key', ''),
      ('check_interval', '10'),
      ('auto_control_enabled', '1'),
      ('max_daily_spend', '10000'),
      ('cost_control_mode', 'cost_cap'),
      ('currency', 'THB'),
      ('timezone', 'Asia/Bangkok');
  `);

  // Default AI rules
  const rulesCount = db.prepare('SELECT COUNT(*) as c FROM ai_rules').get();
  if (rulesCount.c === 0) {
    db.exec(`
      INSERT INTO ai_rules (name, description, condition_metric, condition_operator, condition_value, action_type, action_percent, max_budget, min_budget) VALUES
        ('Scale Winner', 'เพิ่มงบเมื่อ ROAS ดี', 'roas', '>=', 3.0, 'increase_budget', 20, 50000, 100),
        ('Cut Loser', 'ลดงบเมื่อ ROAS แย่', 'roas', '<', 1.0, 'decrease_budget', 30, 50000, 50),
        ('Pause High CPA', 'หยุดเมื่อ CPA สูงเกิน', 'cpa', '>', 500, 'pause', null, null, null),
        ('Boost High CTR', 'เพิ่มงบเมื่อ CTR ดี', 'ctr', '>=', 3.0, 'increase_budget', 15, 30000, 100);
    `);
  }

  console.log('✅ Database initialized');
}

module.exports = { db, initDB };
