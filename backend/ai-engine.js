const axios = require('axios');
const { db } = require('./db');

function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row?.value || '';
}

// ─── GPT-4o-mini Analysis ─────────────────────────────────────────────────────

async function analyzeWithAI(campaignData, rules) {
  const apiKey = getSetting('openai_api_key');
  if (!apiKey) return { analysis: 'No OpenAI API key configured', actions: [] };

  const prompt = `You are a TikTok GMV Ads optimization expert. Analyze the following campaign performance data and recommend actions.

CAMPAIGN DATA:
${JSON.stringify(campaignData, null, 2)}

ACTIVE RULES:
${JSON.stringify(rules, null, 2)}

INSTRUCTIONS:
- Focus on GMV (Gross Merchandise Value) and ROAS optimization
- Consider cost control as the PRIMARY objective
- Identify campaigns that need budget scaling up or down
- Flag any campaigns with abnormal CPA or ROAS
- Consider spend velocity vs. daily budget remaining

Respond in JSON format ONLY:
{
  "summary": "brief overall assessment in Thai",
  "campaigns": [
    {
      "campaign_id": "...",
      "status": "good|warning|critical",
      "insight": "Thai language insight",
      "recommended_action": "none|increase_budget|decrease_budget|pause|resume",
      "budget_change_percent": 0,
      "reason": "Thai language reason"
    }
  ],
  "urgent_alerts": ["alert messages in Thai"]
}`;

  try {
    const res = await axios.post('https://api.openai.com/v1/chat/completions', {
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: 'You are a TikTok ads optimization AI. Always respond with valid JSON only.' },
        { role: 'user', content: prompt }
      ],
      max_tokens: 1500,
      temperature: 0.3
    }, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    });

    const content = res.data.choices[0]?.message?.content || '{}';
    const cleanJson = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    return JSON.parse(cleanJson);
  } catch (err) {
    console.error('AI analysis error:', err.message);
    return { summary: 'AI analysis failed: ' + err.message, campaigns: [], urgent_alerts: [] };
  }
}

// ─── Rule Engine ──────────────────────────────────────────────────────────────

function evaluateRules(metrics, rules) {
  const actions = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const metricValue = metrics[rule.condition_metric];
    if (metricValue === undefined) continue;
    
    let triggered = false;
    switch (rule.condition_operator) {
      case '>=': triggered = metricValue >= rule.condition_value; break;
      case '>':  triggered = metricValue > rule.condition_value; break;
      case '<=': triggered = metricValue <= rule.condition_value; break;
      case '<':  triggered = metricValue < rule.condition_value; break;
      case '==': triggered = metricValue === rule.condition_value; break;
    }

    if (triggered) {
      actions.push({
        rule_id: rule.id,
        rule_name: rule.name,
        action_type: rule.action_type,
        action_percent: rule.action_percent,
        action_value: rule.action_value,
        max_budget: rule.max_budget,
        min_budget: rule.min_budget,
        triggered_metric: rule.condition_metric,
        triggered_value: metricValue
      });
    }
  }
  return actions;
}

// ─── Auto Control Engine ──────────────────────────────────────────────────────

async function runAutoControl() {
  const autoEnabled = getSetting('auto_control_enabled') === '1';
  if (!autoEnabled) {
    console.log('⏸ Auto control is disabled');
    return { skipped: true, reason: 'Auto control disabled' };
  }

  console.log('🤖 Running auto control check...');

  const tiktok = require('./tiktok');
  const rules = db.prepare('SELECT * FROM ai_rules WHERE enabled = 1').all();
  const results = { checked: 0, actions_taken: 0, errors: 0, ai_insights: null };

  try {
    // Get all campaigns and their performance
    let campaigns, reports;
    try {
      campaigns = await tiktok.getCampaigns();
      reports = await tiktok.getCampaignReport();
    } catch (err) {
      // Use mock data if TikTok API not configured
      console.log('📊 Using local data (TikTok API not configured)');
      campaigns = db.prepare('SELECT * FROM campaigns').all().map(c => ({
        campaign_id: c.tiktok_campaign_id || c.id,
        campaign_name: c.name,
        status: c.status,
        budget: c.daily_budget
      }));
      reports = [];
    }

    // Build metrics map
    const metricsMap = {};
    reports.forEach(r => {
      const cid = r.dimensions?.campaign_id;
      if (cid) {
        metricsMap[cid] = {
          spend: parseFloat(r.metrics?.spend || 0),
          revenue: parseFloat(r.metrics?.revenue || 0),
          roas: parseFloat(r.metrics?.roas || 0),
          impressions: parseInt(r.metrics?.impressions || 0),
          clicks: parseInt(r.metrics?.clicks || 0),
          conversions: parseInt(r.metrics?.conversion || 0),
          cpc: parseFloat(r.metrics?.cpc || 0),
          cpm: parseFloat(r.metrics?.cpm || 0),
          cpa: parseFloat(r.metrics?.cpa || 0),
          ctr: parseFloat(r.metrics?.ctr || 0)
        };
      }
    });

    // Prepare data for AI analysis
    const campaignDataForAI = campaigns.map(c => ({
      campaign_id: c.campaign_id,
      name: c.campaign_name,
      status: c.status,
      budget: c.budget,
      ...metricsMap[c.campaign_id]
    }));

    // AI Analysis
    let aiResult = { summary: '', campaigns: [], urgent_alerts: [] };
    try {
      aiResult = await analyzeWithAI(campaignDataForAI, rules);
      results.ai_insights = aiResult.summary;

      // Save AI alerts
      if (aiResult.urgent_alerts?.length > 0) {
        const insertAlert = db.prepare(`
          INSERT INTO alerts (level, title, message) VALUES (?, ?, ?)
        `);
        aiResult.urgent_alerts.forEach(alert => {
          insertAlert.run('warning', '🤖 AI Alert', alert);
        });
      }
    } catch (aiErr) {
      console.error('AI analysis failed:', aiErr.message);
    }

    // Process each campaign
    for (const campaign of campaigns) {
      results.checked++;
      const metrics = metricsMap[campaign.campaign_id] || {};
      const ruleActions = evaluateRules(metrics, rules);

      // Log performance
      db.prepare(`
        INSERT INTO performance_logs 
        (entity_type, entity_id, tiktok_id, spend, revenue, roas, impressions, clicks, conversions, cpc, cpm, cpa, ai_analysis)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        'campaign', campaign.campaign_id, campaign.campaign_id,
        metrics.spend || 0, metrics.revenue || 0, metrics.roas || 0,
        metrics.impressions || 0, metrics.clicks || 0, metrics.conversions || 0,
        metrics.cpc || 0, metrics.cpm || 0, metrics.cpa || 0,
        aiResult.summary || ''
      );

      // Get AI recommendation for this campaign
      const aiCampaign = aiResult.campaigns?.find(c => c.campaign_id === campaign.campaign_id);

      // Apply rule actions
      for (const action of ruleActions) {
        try {
          await executeAction(campaign, action, metrics, 'rule');
          results.actions_taken++;
        } catch (err) {
          console.error('Action execution error:', err.message);
          results.errors++;
        }
      }

      // Apply AI recommendation
      if (aiCampaign && aiCampaign.recommended_action !== 'none') {
        try {
          await executeAIAction(campaign, aiCampaign);
          results.actions_taken++;
        } catch (err) {
          console.error('AI action error:', err.message);
          results.errors++;
        }
      }
    }

    // Update last run time
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
      'last_check_time', new Date().toISOString()
    );

    console.log(`✅ Auto control done: ${results.checked} campaigns, ${results.actions_taken} actions`);
    return results;

  } catch (err) {
    console.error('Auto control run error:', err.message);
    return { ...results, error: err.message };
  }
}

async function executeAction(campaign, action, metrics, triggeredBy) {
  const tiktok = require('./tiktok');
  const localCampaign = db.prepare('SELECT * FROM campaigns WHERE tiktok_campaign_id = ?').get(campaign.campaign_id);
  const currentBudget = localCampaign?.daily_budget || campaign.budget || 0;
  const maxDailySpend = parseFloat(getSetting('max_daily_spend') || '10000');

  let newBudget = currentBudget;
  let actionTaken = false;

  if (action.action_type === 'increase_budget') {
    newBudget = currentBudget * (1 + (action.action_percent / 100));
    if (action.max_budget) newBudget = Math.min(newBudget, action.max_budget);
    newBudget = Math.min(newBudget, maxDailySpend);
    actionTaken = true;
  } else if (action.action_type === 'decrease_budget') {
    newBudget = currentBudget * (1 - (action.action_percent / 100));
    if (action.min_budget) newBudget = Math.max(newBudget, action.min_budget);
    actionTaken = true;
  } else if (action.action_type === 'pause') {
    await tiktok.updateCampaignStatus(campaign.campaign_id, 'DISABLE');
    db.prepare('INSERT INTO budget_actions (entity_type, entity_id, action_type, reason, triggered_by, status, executed_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('campaign', campaign.campaign_id, 'pause', `Rule: ${action.rule_name}`, triggeredBy, 'executed', Date.now() / 1000);
    db.prepare("INSERT INTO alerts (level, title, message, entity_type, entity_id) VALUES (?, ?, ?, ?, ?)")
      .run('warning', '⏸ Campaign Paused', `${campaign.campaign_name} ถูกหยุดโดย Rule: ${action.rule_name}`, 'campaign', campaign.campaign_id);
    return;
  }

  if (actionTaken && newBudget !== currentBudget) {
    newBudget = Math.round(newBudget * 100) / 100;
    await tiktok.updateCampaignBudget(campaign.campaign_id, newBudget);
    
    db.prepare('INSERT INTO budget_actions (entity_type, entity_id, action_type, old_value, new_value, reason, triggered_by, status, executed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('campaign', campaign.campaign_id, action.action_type, currentBudget, newBudget, `Rule: ${action.rule_name}`, triggeredBy, 'executed', Date.now() / 1000);

    if (localCampaign) {
      db.prepare('UPDATE campaigns SET daily_budget = ?, updated_at = unixepoch() WHERE tiktok_campaign_id = ?')
        .run(newBudget, campaign.campaign_id);
    }
  }
}

async function executeAIAction(campaign, aiRecommendation) {
  const tiktok = require('./tiktok');
  const localCampaign = db.prepare('SELECT * FROM campaigns WHERE tiktok_campaign_id = ?').get(campaign.campaign_id);
  const currentBudget = localCampaign?.daily_budget || campaign.budget || 0;

  if (aiRecommendation.recommended_action === 'pause') {
    await tiktok.updateCampaignStatus(campaign.campaign_id, 'DISABLE');
    db.prepare('INSERT INTO budget_actions (entity_type, entity_id, action_type, reason, triggered_by, status, executed_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('campaign', campaign.campaign_id, 'pause', aiRecommendation.reason, 'ai', 'executed', Date.now() / 1000);
  } else if (['increase_budget', 'decrease_budget'].includes(aiRecommendation.recommended_action)) {
    const percent = Math.abs(aiRecommendation.budget_change_percent || 10);
    let newBudget = aiRecommendation.recommended_action === 'increase_budget'
      ? currentBudget * (1 + percent / 100)
      : currentBudget * (1 - percent / 100);
    newBudget = Math.max(50, Math.round(newBudget));

    await tiktok.updateCampaignBudget(campaign.campaign_id, newBudget);
    db.prepare('INSERT INTO budget_actions (entity_type, entity_id, action_type, old_value, new_value, reason, triggered_by, status, executed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('campaign', campaign.campaign_id, aiRecommendation.recommended_action, currentBudget, newBudget, aiRecommendation.reason, 'ai', 'executed', Date.now() / 1000);
  }
}

module.exports = { runAutoControl, analyzeWithAI, evaluateRules };
