require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const morgan = require('morgan');
const cron = require('node-cron');
const { db, initDB } = require('./db');
const tiktok = require('./tiktok');
const { runAutoControl } = require('./ai-engine');

const app = express();
const PORT = process.env.PORT || 3001;

// Init DB
initDB();

// Middleware
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// ─── Serve Frontend ───────────────────────────────────────────────────────────
const frontendBuild = path.join(__dirname, '../frontend/build');
app.use(express.static(frontendBuild));

// ─── Settings API ─────────────────────────────────────────────────────────────
app.get('/api/settings', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const settings = {};
  rows.forEach(r => {
    // Mask secrets
    if (['tiktok_secret', 'openai_api_key', 'tiktok_access_token'].includes(r.key)) {
      settings[r.key] = r.value ? '***' + r.value.slice(-4) : '';
    } else {
      settings[r.key] = r.value;
    }
  });
  res.json(settings);
});

app.post('/api/settings', (req, res) => {
  const updates = req.body;
  const update = db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, unixepoch())');
  const tx = db.transaction(() => {
    for (const [key, value] of Object.entries(updates)) {
      if (value !== '***' + (value.slice(-4))) { // don't overwrite if masked
        update.run(key, value);
      }
    }
  });
  tx();
  
  // Reschedule cron if interval changed
  if (updates.check_interval) reschedule(parseInt(updates.check_interval));
  
  res.json({ success: true });
});

// ─── Dashboard / Stats ────────────────────────────────────────────────────────
app.get('/api/dashboard', async (req, res) => {
  try {
    const totalCampaigns = db.prepare('SELECT COUNT(*) as c FROM campaigns').get().c;
    const activeCampaigns = db.prepare("SELECT COUNT(*) as c FROM campaigns WHERE status = 'ACTIVE'").get().c;
    const recentActions = db.prepare('SELECT * FROM budget_actions ORDER BY created_at DESC LIMIT 10').all();
    const unreadAlerts = db.prepare('SELECT COUNT(*) as c FROM alerts WHERE is_read = 0').get().c;
    const lastLog = db.prepare('SELECT * FROM performance_logs ORDER BY snapshot_at DESC LIMIT 1').get();
    const lastCheck = db.prepare("SELECT value FROM settings WHERE key = 'last_check_time'").get();
    
    // Today's total spend/revenue from logs
    const todayStats = db.prepare(`
      SELECT 
        SUM(spend) as total_spend, 
        SUM(revenue) as total_revenue,
        AVG(roas) as avg_roas,
        SUM(conversions) as total_conversions
      FROM performance_logs 
      WHERE snapshot_at > unixepoch('now', 'start of day')
    `).get();

    res.json({
      totalCampaigns,
      activeCampaigns,
      recentActions,
      unreadAlerts,
      todayStats: todayStats || {},
      lastCheck: lastCheck?.value || null,
      autoControlEnabled: db.prepare("SELECT value FROM settings WHERE key = 'auto_control_enabled'").get()?.value === '1'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Campaigns API ────────────────────────────────────────────────────────────
app.get('/api/campaigns', async (req, res) => {
  try {
    // Try TikTok API first
    let tiktokCampaigns = [];
    try {
      tiktokCampaigns = await tiktok.getCampaigns();
      // Sync to local DB
      const upsert = db.prepare(`
        INSERT INTO campaigns (id, tiktok_campaign_id, name, status, daily_budget, updated_at)
        VALUES (?, ?, ?, ?, ?, unixepoch())
        ON CONFLICT(tiktok_campaign_id) DO UPDATE SET
          name = excluded.name, status = excluded.status,
          daily_budget = excluded.daily_budget, updated_at = unixepoch()
      `);
      tiktokCampaigns.forEach(c => {
        upsert.run(c.campaign_id, c.campaign_id, c.campaign_name, c.status, c.budget || 0);
      });
    } catch (e) {
      console.log('Using local campaigns data');
    }

    const campaigns = db.prepare('SELECT * FROM campaigns ORDER BY created_at DESC').all();
    res.json(campaigns);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/campaigns', (req, res) => {
  const { name, daily_budget, cost_cap, roas_target, auto_control } = req.body;
  const id = 'local_' + Date.now();
  db.prepare(`
    INSERT INTO campaigns (id, name, daily_budget, cost_cap, roas_target, auto_control)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, name, daily_budget || 0, cost_cap || 0, roas_target || 0, auto_control ? 1 : 0);
  res.json({ success: true, id });
});

app.put('/api/campaigns/:id/budget', async (req, res) => {
  const { id } = req.params;
  const { budget, cost_cap } = req.body;
  try {
    const campaign = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });

    const oldBudget = campaign.daily_budget;
    db.prepare('UPDATE campaigns SET daily_budget = ?, cost_cap = ?, updated_at = unixepoch() WHERE id = ?')
      .run(budget, cost_cap || campaign.cost_cap, id);

    if (campaign.tiktok_campaign_id) {
      await tiktok.updateCampaignBudget(campaign.tiktok_campaign_id, budget);
    }

    db.prepare('INSERT INTO budget_actions (entity_type, entity_id, action_type, old_value, new_value, reason, triggered_by, status, executed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('campaign', id, budget > oldBudget ? 'increase_budget' : 'decrease_budget', oldBudget, budget, 'Manual update', 'manual', 'executed', Date.now() / 1000);

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/campaigns/:id/status', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  try {
    const campaign = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });

    db.prepare('UPDATE campaigns SET status = ?, updated_at = unixepoch() WHERE id = ?').run(status, id);

    if (campaign.tiktok_campaign_id) {
      const tiktokStatus = status === 'ACTIVE' ? 'ENABLE' : 'DISABLE';
      await tiktok.updateCampaignStatus(campaign.tiktok_campaign_id, tiktokStatus);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Ad Groups API ────────────────────────────────────────────────────────────
app.get('/api/adgroups', async (req, res) => {
  try {
    let adgroups = [];
    try {
      adgroups = await tiktok.getAdGroups();
      const upsert = db.prepare(`
        INSERT INTO ad_groups (id, campaign_id, tiktok_adgroup_id, name, status, daily_budget, bid_type, bid_price, cost_cap)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tiktok_adgroup_id) DO UPDATE SET
          name=excluded.name, status=excluded.status, daily_budget=excluded.daily_budget,
          bid_type=excluded.bid_type, bid_price=excluded.bid_price, cost_cap=excluded.cost_cap
      `);
      adgroups.forEach(ag => {
        upsert.run(ag.adgroup_id, ag.campaign_id, ag.adgroup_id, ag.adgroup_name, ag.status, ag.budget || 0, ag.bid_type || 'CPC', ag.bid_price || 0, ag.cost_cap || 0);
      });
    } catch (e) {}

    const local = db.prepare(`
      SELECT ag.*, c.name as campaign_name 
      FROM ad_groups ag LEFT JOIN campaigns c ON ag.campaign_id = c.id 
      ORDER BY ag.created_at DESC
    `).all();
    res.json(local);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/adgroups/:id/budget', async (req, res) => {
  const { id } = req.params;
  const { budget, cost_cap } = req.body;
  try {
    const ag = db.prepare('SELECT * FROM ad_groups WHERE id = ?').get(id);
    if (!ag) return res.status(404).json({ error: 'Ad group not found' });

    db.prepare('UPDATE ad_groups SET daily_budget = ?, cost_cap = ?, updated_at = unixepoch() WHERE id = ?')
      .run(budget, cost_cap || ag.cost_cap, id);

    if (ag.tiktok_adgroup_id) {
      await tiktok.updateAdGroupBudget(ag.tiktok_adgroup_id, budget, cost_cap);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Performance Reports ──────────────────────────────────────────────────────
app.get('/api/reports', async (req, res) => {
  const { range = 'today', entity = 'campaign' } = req.query;
  try {
    let data = [];
    try {
      if (entity === 'campaign') data = await tiktok.getCampaignReport([], range);
      else data = await tiktok.getAdGroupReport([]);
    } catch (e) {
      // Return local logs
      data = db.prepare(`
        SELECT * FROM performance_logs 
        WHERE entity_type = ? 
        ORDER BY snapshot_at DESC LIMIT 100
      `).all(entity);
    }
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── AI Rules API ─────────────────────────────────────────────────────────────
app.get('/api/rules', (req, res) => {
  const rules = db.prepare('SELECT * FROM ai_rules ORDER BY id').all();
  res.json(rules);
});

app.post('/api/rules', (req, res) => {
  const { name, description, condition_metric, condition_operator, condition_value, action_type, action_percent, action_value, max_budget, min_budget } = req.body;
  const result = db.prepare(`
    INSERT INTO ai_rules (name, description, condition_metric, condition_operator, condition_value, action_type, action_percent, action_value, max_budget, min_budget)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(name, description, condition_metric, condition_operator, condition_value, action_type, action_percent, action_value, max_budget, min_budget);
  res.json({ success: true, id: result.lastInsertRowid });
});

app.put('/api/rules/:id', (req, res) => {
  const { id } = req.params;
  const fields = req.body;
  const updates = Object.entries(fields).map(([k]) => `${k} = ?`).join(', ');
  db.prepare(`UPDATE ai_rules SET ${updates} WHERE id = ?`).run(...Object.values(fields), id);
  res.json({ success: true });
});

app.delete('/api/rules/:id', (req, res) => {
  db.prepare('DELETE FROM ai_rules WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ─── Budget Actions Log ───────────────────────────────────────────────────────
app.get('/api/actions', (req, res) => {
  const actions = db.prepare(`
    SELECT ba.*, c.name as campaign_name
    FROM budget_actions ba
    LEFT JOIN campaigns c ON ba.entity_id = c.id
    ORDER BY ba.created_at DESC LIMIT 50
  `).all();
  res.json(actions);
});

// ─── Alerts API ───────────────────────────────────────────────────────────────
app.get('/api/alerts', (req, res) => {
  const alerts = db.prepare('SELECT * FROM alerts ORDER BY created_at DESC LIMIT 30').all();
  res.json(alerts);
});

app.put('/api/alerts/read', (req, res) => {
  db.prepare('UPDATE alerts SET is_read = 1').run();
  res.json({ success: true });
});

// ─── Manual Trigger ───────────────────────────────────────────────────────────
app.post('/api/control/run', async (req, res) => {
  try {
    const result = await runAutoControl();
    res.json({ success: true, result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/control/status', (req, res) => {
  const lastCheck = db.prepare("SELECT value FROM settings WHERE key = 'last_check_time'").get();
  const interval = db.prepare("SELECT value FROM settings WHERE key = 'check_interval'").get();
  const autoEnabled = db.prepare("SELECT value FROM settings WHERE key = 'auto_control_enabled'").get();
  res.json({
    lastCheck: lastCheck?.value,
    interval: parseInt(interval?.value || '10'),
    autoEnabled: autoEnabled?.value === '1',
    nextRun: lastCheck?.value ? new Date(new Date(lastCheck.value).getTime() + parseInt(interval?.value || '10') * 60000).toISOString() : null
  });
});

// ─── Test TikTok Connection ────────────────────────────────────────────────────
app.get('/api/test-connection', async (req, res) => {
  try {
    const info = await tiktok.getAdvertiserInfo();
    res.json({ success: true, advertiser: info });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ─── Cron Scheduler ──────────────────────────────────────────────────────────
let cronJob = null;

function reschedule(intervalMinutes) {
  if (cronJob) { cronJob.destroy(); cronJob = null; }
  const mins = Math.max(5, Math.min(60, intervalMinutes));
  console.log(`⏰ Scheduling auto control every ${mins} minutes`);
  cronJob = cron.schedule(`*/${mins} * * * *`, async () => {
    console.log(`🔄 Cron triggered (every ${mins}m)`);
    await runAutoControl();
  });
}

// Start with saved interval
const savedInterval = db.prepare("SELECT value FROM settings WHERE key = 'check_interval'").get();
reschedule(parseInt(savedInterval?.value || '10'));

// ─── Catch-all → React ────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  const indexPath = path.join(frontendBuild, 'index.html');
  if (require('fs').existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.json({ message: 'TikTok GMV Ads API running', docs: '/api/dashboard' });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📊 Dashboard: http://localhost:${PORT}`);
});

module.exports = app;
