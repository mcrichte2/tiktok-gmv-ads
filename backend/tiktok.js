const axios = require('axios');
const { db } = require('./db');

const TIKTOK_API_BASE = 'https://business-api.tiktok.com/open_api/v1.3';

function getCredentials() {
  const rows = db.prepare('SELECT key, value FROM settings WHERE key IN (?, ?, ?)').all(
    'tiktok_access_token', 'tiktok_advertiser_id', 'tiktok_app_id'
  );
  const creds = {};
  rows.forEach(r => { creds[r.key] = r.value; });
  return creds;
}

function tiktokHeaders() {
  const { tiktok_access_token } = getCredentials();
  return {
    'Access-Token': tiktok_access_token,
    'Content-Type': 'application/json'
  };
}

// ─── Campaigns ───────────────────────────────────────────────────────────────

async function getCampaigns() {
  const { tiktok_advertiser_id } = getCredentials();
  try {
    const res = await axios.get(`${TIKTOK_API_BASE}/campaign/get/`, {
      headers: tiktokHeaders(),
      params: {
        advertiser_id: tiktok_advertiser_id,
        fields: JSON.stringify(['campaign_id','campaign_name','status','budget','budget_mode','objective_type','create_time','modify_time'])
      }
    });
    if (res.data.code !== 0) throw new Error(res.data.message);
    return res.data.data?.list || [];
  } catch (err) {
    console.error('TikTok getCampaigns error:', err.message);
    throw err;
  }
}

async function updateCampaignBudget(campaignId, newBudget) {
  const { tiktok_advertiser_id } = getCredentials();
  try {
    const res = await axios.post(`${TIKTOK_API_BASE}/campaign/update/`, {
      advertiser_id: tiktok_advertiser_id,
      campaign_id: campaignId,
      budget: newBudget
    }, { headers: tiktokHeaders() });
    if (res.data.code !== 0) throw new Error(res.data.message);
    return res.data;
  } catch (err) {
    console.error('TikTok updateCampaignBudget error:', err.message);
    throw err;
  }
}

async function updateCampaignStatus(campaignId, status) {
  const { tiktok_advertiser_id } = getCredentials();
  try {
    const res = await axios.post(`${TIKTOK_API_BASE}/campaign/status/update/`, {
      advertiser_id: tiktok_advertiser_id,
      campaign_ids: [campaignId],
      operation_status: status
    }, { headers: tiktokHeaders() });
    if (res.data.code !== 0) throw new Error(res.data.message);
    return res.data;
  } catch (err) {
    console.error('TikTok updateCampaignStatus error:', err.message);
    throw err;
  }
}

// ─── Ad Groups ────────────────────────────────────────────────────────────────

async function getAdGroups(campaignId = null) {
  const { tiktok_advertiser_id } = getCredentials();
  const params = {
    advertiser_id: tiktok_advertiser_id,
    fields: JSON.stringify(['adgroup_id','adgroup_name','campaign_id','status','budget','budget_mode','bid_type','bid_price','cost_cap','create_time','modify_time'])
  };
  if (campaignId) params.filtering = JSON.stringify({ campaign_ids: [campaignId] });
  try {
    const res = await axios.get(`${TIKTOK_API_BASE}/adgroup/get/`, {
      headers: tiktokHeaders(), params
    });
    if (res.data.code !== 0) throw new Error(res.data.message);
    return res.data.data?.list || [];
  } catch (err) {
    console.error('TikTok getAdGroups error:', err.message);
    throw err;
  }
}

async function updateAdGroupBudget(adgroupId, newBudget, costCap = null) {
  const { tiktok_advertiser_id } = getCredentials();
  const payload = {
    advertiser_id: tiktok_advertiser_id,
    adgroup_id: adgroupId,
    budget: newBudget
  };
  if (costCap !== null) payload.cost_cap = costCap;
  try {
    const res = await axios.post(`${TIKTOK_API_BASE}/adgroup/update/`, payload, { headers: tiktokHeaders() });
    if (res.data.code !== 0) throw new Error(res.data.message);
    return res.data;
  } catch (err) {
    console.error('TikTok updateAdGroupBudget error:', err.message);
    throw err;
  }
}

async function updateAdGroupStatus(adgroupId, status) {
  const { tiktok_advertiser_id } = getCredentials();
  try {
    const res = await axios.post(`${TIKTOK_API_BASE}/adgroup/status/update/`, {
      advertiser_id: tiktok_advertiser_id,
      adgroup_ids: [adgroupId],
      operation_status: status
    }, { headers: tiktokHeaders() });
    if (res.data.code !== 0) throw new Error(res.data.message);
    return res.data;
  } catch (err) {
    console.error('TikTok updateAdGroupStatus error:', err.message);
    throw err;
  }
}

// ─── Reports ──────────────────────────────────────────────────────────────────

async function getCampaignReport(campaignIds = [], dateRange = 'today') {
  const { tiktok_advertiser_id } = getCredentials();
  const today = new Date().toISOString().split('T')[0];
  let startDate = today, endDate = today;
  if (dateRange === 'yesterday') {
    const y = new Date(); y.setDate(y.getDate() - 1);
    startDate = endDate = y.toISOString().split('T')[0];
  } else if (dateRange === '7d') {
    const s = new Date(); s.setDate(s.getDate() - 6);
    startDate = s.toISOString().split('T')[0];
  } else if (dateRange === '30d') {
    const s = new Date(); s.setDate(s.getDate() - 29);
    startDate = s.toISOString().split('T')[0];
  }

  const filtering = campaignIds.length > 0
    ? [{ filter_type: 'IN', field_name: 'campaign_id', filter_value: JSON.stringify(campaignIds) }]
    : [];

  try {
    const res = await axios.post(`${TIKTOK_API_BASE}/report/integrated/get/`, {
      advertiser_id: tiktok_advertiser_id,
      report_type: 'BASIC',
      data_level: 'AUCTION_CAMPAIGN',
      dimensions: ['campaign_id', 'stat_time_day'],
      metrics: ['spend','revenue','roas','impressions','clicks','conversion','cpc','cpm','cpa','ctr','frequency'],
      start_date: startDate,
      end_date: endDate,
      filtering,
      page_size: 1000
    }, { headers: tiktokHeaders() });
    if (res.data.code !== 0) throw new Error(res.data.message);
    return res.data.data?.list || [];
  } catch (err) {
    console.error('TikTok getCampaignReport error:', err.message);
    throw err;
  }
}

async function getAdGroupReport(adgroupIds = []) {
  const { tiktok_advertiser_id } = getCredentials();
  const today = new Date().toISOString().split('T')[0];
  const filtering = adgroupIds.length > 0
    ? [{ filter_type: 'IN', field_name: 'adgroup_id', filter_value: JSON.stringify(adgroupIds) }]
    : [];
  try {
    const res = await axios.post(`${TIKTOK_API_BASE}/report/integrated/get/`, {
      advertiser_id: tiktok_advertiser_id,
      report_type: 'BASIC',
      data_level: 'AUCTION_ADGROUP',
      dimensions: ['adgroup_id'],
      metrics: ['spend','revenue','roas','impressions','clicks','conversion','cpc','cpm','cpa','ctr'],
      start_date: today,
      end_date: today,
      filtering,
      page_size: 1000
    }, { headers: tiktokHeaders() });
    if (res.data.code !== 0) throw new Error(res.data.message);
    return res.data.data?.list || [];
  } catch (err) {
    console.error('TikTok getAdGroupReport error:', err.message);
    throw err;
  }
}

// ─── Account Info ─────────────────────────────────────────────────────────────

async function getAdvertiserInfo() {
  const { tiktok_advertiser_id } = getCredentials();
  try {
    const res = await axios.get(`${TIKTOK_API_BASE}/advertiser/info/`, {
      headers: tiktokHeaders(),
      params: {
        advertiser_ids: JSON.stringify([tiktok_advertiser_id]),
        fields: JSON.stringify(['name','balance','currency','timezone','status'])
      }
    });
    if (res.data.code !== 0) throw new Error(res.data.message);
    return res.data.data?.list?.[0] || null;
  } catch (err) {
    console.error('TikTok getAdvertiserInfo error:', err.message);
    throw err;
  }
}

module.exports = {
  getCampaigns, updateCampaignBudget, updateCampaignStatus,
  getAdGroups, updateAdGroupBudget, updateAdGroupStatus,
  getCampaignReport, getAdGroupReport, getAdvertiserInfo
};
