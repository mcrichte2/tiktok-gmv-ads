import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import {
  Activity, Settings, TrendingUp, TrendingDown, Zap, Bell,
  Play, Pause, Plus, RefreshCw, ChevronRight, Target,
  DollarSign, BarChart2, Cpu, AlertTriangle, CheckCircle,
  Clock, Edit3, Trash2, Save, X, Eye, EyeOff, ToggleLeft, ToggleRight
} from 'lucide-react';
import './App.css';

const API = axios.create({ baseURL: '/api' });

// ─── UTILITY ─────────────────────────────────────────────────────────────────
const fmt = (n, dec = 0) => (Number(n) || 0).toLocaleString('th-TH', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const fmtB = (n) => `฿${fmt(n)}`;
const fmtR = (n) => `${(Number(n) || 0).toFixed(2)}x`;
const timeAgo = (iso) => {
  if (!iso) return 'ยังไม่ได้รัน';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'เมื่อกี้';
  if (mins < 60) return `${mins} นาทีที่แล้ว`;
  return `${Math.floor(mins / 60)} ชม.ที่แล้ว`;
};

// ─── BADGE ────────────────────────────────────────────────────────────────────
const StatusBadge = ({ status }) => {
  const map = { ACTIVE: ['active-badge', 'ACTIVE'], PAUSED: ['pause-badge', 'PAUSED'], DISABLE: ['stop-badge', 'STOPPED'], DELETED: ['stop-badge', 'DELETED'] };
  const [cls, label] = map[status] || ['pause-badge', status];
  return <span className={`badge ${cls}`}>{label}</span>;
};

// ─── STAT CARD ────────────────────────────────────────────────────────────────
const StatCard = ({ icon: Icon, title, value, sub, color, trend }) => (
  <div className="stat-card">
    <div className="stat-icon" style={{ background: color }}><Icon size={20} /></div>
    <div className="stat-body">
      <p className="stat-title">{title}</p>
      <p className="stat-value">{value}</p>
      {sub && <p className="stat-sub">{sub}</p>}
    </div>
    {trend !== undefined && (
      <div className={`stat-trend ${trend >= 0 ? 'up' : 'down'}`}>
        {trend >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
        <span>{Math.abs(trend)}%</span>
      </div>
    )}
  </div>
);

// ─── MODAL ────────────────────────────────────────────────────────────────────
const Modal = ({ title, onClose, children }) => (
  <div className="modal-overlay" onClick={onClose}>
    <div className="modal-box" onClick={e => e.stopPropagation()}>
      <div className="modal-head">
        <h3>{title}</h3>
        <button className="icon-btn" onClick={onClose}><X size={18} /></button>
      </div>
      <div className="modal-body">{children}</div>
    </div>
  </div>
);

// ─── DASHBOARD PAGE ───────────────────────────────────────────────────────────
function DashboardPage() {
  const [dash, setDash] = useState(null);
  const [ctrlStatus, setCtrlStatus] = useState(null);
  const [running, setRunning] = useState(false);
  const [chartData] = useState([
    { time: '00:00', spend: 1200, revenue: 4800, roas: 4.0 },
    { time: '04:00', spend: 800, revenue: 2400, roas: 3.0 },
    { time: '08:00', spend: 3200, revenue: 12800, roas: 4.0 },
    { time: '12:00', spend: 5600, revenue: 19600, roas: 3.5 },
    { time: '16:00', spend: 7200, revenue: 28800, roas: 4.0 },
    { time: '20:00', spend: 6400, revenue: 22400, roas: 3.5 },
    { time: '23:59', spend: 4200, revenue: 16800, roas: 4.0 },
  ]);

  const load = useCallback(async () => {
    try {
      const [d, s] = await Promise.all([API.get('/dashboard'), API.get('/control/status')]);
      setDash(d.data);
      setCtrlStatus(s.data);
    } catch (e) { console.error(e); }
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const runNow = async () => {
    setRunning(true);
    try { await API.post('/control/run'); await load(); } catch (e) {}
    setRunning(false);
  };

  const toggleAuto = async () => {
    const newVal = ctrlStatus?.autoEnabled ? '0' : '1';
    await API.post('/settings', { auto_control_enabled: newVal });
    await load();
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-sub">TikTok GMV Ads Control Center</p>
        </div>
        <div className="header-actions">
          <button className={`btn btn-outline ${running ? 'loading' : ''}`} onClick={runNow} disabled={running}>
            <RefreshCw size={16} className={running ? 'spin' : ''} />
            {running ? 'กำลังรัน...' : 'รันตรวจสอบเดี๋ยวนี้'}
          </button>
          <button className={`btn ${ctrlStatus?.autoEnabled ? 'btn-success' : 'btn-secondary'}`} onClick={toggleAuto}>
            {ctrlStatus?.autoEnabled ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
            Auto Control {ctrlStatus?.autoEnabled ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Control Status Bar */}
      <div className="control-bar">
        <div className="ctrl-item">
          <Clock size={14} />
          <span>ตรวจสอบล่าสุด: <strong>{timeAgo(ctrlStatus?.lastCheck)}</strong></span>
        </div>
        <div className="ctrl-item">
          <Zap size={14} />
          <span>ทุก <strong>{ctrlStatus?.interval || 10} นาที</strong></span>
        </div>
        <div className="ctrl-item">
          <Activity size={14} />
          <span>Campaigns: <strong>{dash?.activeCampaigns}/{dash?.totalCampaigns}</strong> active</span>
        </div>
        {dash?.unreadAlerts > 0 && (
          <div className="ctrl-item alert-item">
            <Bell size={14} />
            <span><strong>{dash.unreadAlerts}</strong> alerts ใหม่</span>
          </div>
        )}
      </div>

      {/* Stats Grid */}
      <div className="stats-grid">
        <StatCard icon={DollarSign} title="ยอดใช้งบวันนี้" value={fmtB(dash?.todayStats?.total_spend)} sub="Total Spend" color="#ff4500" />
        <StatCard icon={TrendingUp} title="Revenue วันนี้" value={fmtB(dash?.todayStats?.total_revenue)} sub="Total Revenue" color="#00c851" />
        <StatCard icon={Target} title="ROAS เฉลี่ย" value={fmtR(dash?.todayStats?.avg_roas)} sub="Return on Ad Spend" color="#ff6b35" />
        <StatCard icon={BarChart2} title="Conversions" value={fmt(dash?.todayStats?.total_conversions)} sub="วันนี้" color="#7c3aed" />
      </div>

      {/* Charts */}
      <div className="chart-grid">
        <div className="card">
          <h3 className="card-title">Spend vs Revenue (วันนี้)</h3>
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="spendGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ff4500" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#ff4500" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#00c851" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#00c851" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3e" />
              <XAxis dataKey="time" stroke="#666" tick={{ fontSize: 11 }} />
              <YAxis stroke="#666" tick={{ fontSize: 11 }} tickFormatter={v => `฿${(v/1000).toFixed(0)}k`} />
              <Tooltip formatter={(v, n) => [`฿${fmt(v)}`, n]} contentStyle={{ background: '#1a1a2e', border: '1px solid #333', borderRadius: 8 }} />
              <Area type="monotone" dataKey="revenue" stroke="#00c851" fill="url(#revGrad)" name="Revenue" strokeWidth={2} />
              <Area type="monotone" dataKey="spend" stroke="#ff4500" fill="url(#spendGrad)" name="Spend" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <h3 className="card-title">ROAS Trend</h3>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3e" />
              <XAxis dataKey="time" stroke="#666" tick={{ fontSize: 11 }} />
              <YAxis stroke="#666" tick={{ fontSize: 11 }} domain={[0, 6]} />
              <Tooltip formatter={(v) => [`${v.toFixed(2)}x`, 'ROAS']} contentStyle={{ background: '#1a1a2e', border: '1px solid #333', borderRadius: 8 }} />
              <Line type="monotone" dataKey="roas" stroke="#ff6b35" strokeWidth={2} dot={{ fill: '#ff6b35', r: 3 }} name="ROAS" />
              <Line type="monotone" data={chartData.map(d => ({ ...d, target: 2.0 }))} dataKey="target" stroke="#444" strokeDasharray="5 5" name="Target" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Recent Actions */}
      <div className="card">
        <h3 className="card-title">การดำเนินการล่าสุด</h3>
        <div className="action-list">
          {dash?.recentActions?.length === 0 && <p className="empty-state">ยังไม่มีการดำเนินการ</p>}
          {dash?.recentActions?.map(action => (
            <div key={action.id} className="action-item">
              <div className={`action-dot ${action.triggered_by === 'ai' ? 'ai' : action.triggered_by === 'manual' ? 'manual' : 'rule'}`} />
              <div className="action-info">
                <span className="action-name">{action.campaign_name || action.entity_id}</span>
                <span className="action-type">{action.action_type} {action.old_value ? `฿${fmt(action.old_value)} → ฿${fmt(action.new_value)}` : ''}</span>
              </div>
              <div className="action-meta">
                <span className={`badge ${action.triggered_by === 'ai' ? 'ai-badge' : 'manual-badge'}`}>{action.triggered_by}</span>
                <span className="action-time">{new Date(action.created_at * 1000).toLocaleTimeString('th-TH')}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── CAMPAIGNS PAGE ───────────────────────────────────────────────────────────
function CampaignsPage() {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editModal, setEditModal] = useState(null);
  const [newCampaign, setNewCampaign] = useState(false);
  const [form, setForm] = useState({ name: '', daily_budget: '', cost_cap: '', roas_target: '' });

  const load = async () => {
    setLoading(true);
    try { const r = await API.get('/campaigns'); setCampaigns(r.data); } catch (e) {}
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const updateBudget = async (id, budget, cost_cap) => {
    await API.put(`/campaigns/${id}/budget`, { budget: parseFloat(budget), cost_cap: parseFloat(cost_cap || 0) });
    setEditModal(null);
    load();
  };

  const toggleStatus = async (c) => {
    const newStatus = c.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    await API.put(`/campaigns/${c.id}/status`, { status: newStatus });
    load();
  };

  const createCampaign = async () => {
    await API.post('/campaigns', { ...form, daily_budget: parseFloat(form.daily_budget), cost_cap: parseFloat(form.cost_cap || 0), roas_target: parseFloat(form.roas_target || 0) });
    setNewCampaign(false);
    setForm({ name: '', daily_budget: '', cost_cap: '', roas_target: '' });
    load();
  };

  return (
    <div className="page">
      <div className="page-header">
        <div><h1 className="page-title">Campaigns</h1><p className="page-sub">จัดการแคมเปญและงบประมาณ</p></div>
        <div className="header-actions">
          <button className="btn btn-outline" onClick={load}><RefreshCw size={16} /></button>
          <button className="btn btn-primary" onClick={() => setNewCampaign(true)}><Plus size={16} /> เพิ่มแคมเปญ</button>
        </div>
      </div>

      {loading ? <div className="loading-state"><RefreshCw size={24} className="spin" /></div> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr>
              <th>แคมเปญ</th><th>สถานะ</th><th>งบ/วัน</th><th>Cost Cap</th><th>ROAS Target</th><th>การดำเนินการ</th>
            </tr></thead>
            <tbody>
              {campaigns.map(c => (
                <tr key={c.id}>
                  <td>
                    <div className="camp-name">{c.name}</div>
                    <div className="camp-id">{c.tiktok_campaign_id || c.id}</div>
                  </td>
                  <td><StatusBadge status={c.status} /></td>
                  <td className="num-cell">{fmtB(c.daily_budget)}</td>
                  <td className="num-cell">{c.cost_cap ? fmtB(c.cost_cap) : <span className="dim">-</span>}</td>
                  <td className="num-cell">{c.roas_target ? `${c.roas_target}x` : <span className="dim">-</span>}</td>
                  <td>
                    <div className="row-actions">
                      <button className="icon-btn" title="แก้ไขงบ" onClick={() => setEditModal(c)}><Edit3 size={15} /></button>
                      <button className={`icon-btn ${c.status === 'ACTIVE' ? 'warn' : 'success'}`} onClick={() => toggleStatus(c)}>
                        {c.status === 'ACTIVE' ? <Pause size={15} /> : <Play size={15} />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {campaigns.length === 0 && (
                <tr><td colSpan={6} className="empty-cell">ยังไม่มีแคมเปญ — กด "เพิ่มแคมเปญ" หรือเชื่อม TikTok API ในหน้า Settings</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit Budget Modal */}
      {editModal && (
        <BudgetEditModal
          campaign={editModal}
          onClose={() => setEditModal(null)}
          onSave={updateBudget}
        />
      )}

      {/* New Campaign Modal */}
      {newCampaign && (
        <Modal title="เพิ่มแคมเปญใหม่ (Local)" onClose={() => setNewCampaign(false)}>
          <div className="form-grid">
            <div className="form-field">
              <label>ชื่อแคมเปญ</label>
              <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="เช่น Summer Sale 2024" />
            </div>
            <div className="form-field">
              <label>งบประมาณ/วัน (฿)</label>
              <input type="number" value={form.daily_budget} onChange={e => setForm({ ...form, daily_budget: e.target.value })} placeholder="1000" />
            </div>
            <div className="form-field">
              <label>Cost Cap (฿)</label>
              <input type="number" value={form.cost_cap} onChange={e => setForm({ ...form, cost_cap: e.target.value })} placeholder="500" />
            </div>
            <div className="form-field">
              <label>ROAS Target</label>
              <input type="number" step="0.1" value={form.roas_target} onChange={e => setForm({ ...form, roas_target: e.target.value })} placeholder="3.0" />
            </div>
          </div>
          <div className="modal-footer">
            <button className="btn btn-outline" onClick={() => setNewCampaign(false)}>ยกเลิก</button>
            <button className="btn btn-primary" onClick={createCampaign}>บันทึก</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── BUDGET EDIT MODAL ────────────────────────────────────────────────────────
function BudgetEditModal({ campaign, onClose, onSave }) {
  const [budget, setBudget] = useState(campaign.daily_budget || '');
  const [costCap, setCostCap] = useState(campaign.cost_cap || '');
  const [presets] = useState([50, 100, 200]);

  const adjust = (pct) => setBudget(v => Math.round(parseFloat(v || 0) * (1 + pct / 100)));

  return (
    <Modal title={`แก้ไขงบ: ${campaign.name}`} onClose={onClose}>
      <div className="form-grid">
        <div className="form-field">
          <label>งบประมาณ/วัน (฿)</label>
          <input type="number" value={budget} onChange={e => setBudget(e.target.value)} />
          <div className="quick-btns">
            <span className="quick-label">เพิ่มงบเร็ว:</span>
            {presets.map(p => (
              <button key={p} className="quick-btn" onClick={() => adjust(p)}>+{p}%</button>
            ))}
            {presets.map(p => (
              <button key={-p} className="quick-btn red" onClick={() => adjust(-p)}>-{p}%</button>
            ))}
          </div>
        </div>
        <div className="form-field">
          <label>Cost Cap (฿) — ต้นทุนควบคุม</label>
          <input type="number" value={costCap} onChange={e => setCostCap(e.target.value)} placeholder="0 = ไม่จำกัด" />
          <p className="field-hint">AI จะใช้ Cost Cap เป็นเกณฑ์หลักในการปรับงบ</p>
        </div>
      </div>
      <div className="modal-footer">
        <button className="btn btn-outline" onClick={onClose}>ยกเลิก</button>
        <button className="btn btn-primary" onClick={() => onSave(campaign.id, budget, costCap)}><Save size={15} /> บันทึก</button>
      </div>
    </Modal>
  );
}

// ─── AI RULES PAGE ────────────────────────────────────────────────────────────
function RulesPage() {
  const [rules, setRules] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: '', description: '',
    condition_metric: 'roas', condition_operator: '>=', condition_value: '3',
    action_type: 'increase_budget', action_percent: '20', max_budget: '50000', min_budget: '100'
  });

  const load = async () => { const r = await API.get('/rules'); setRules(r.data); };
  useEffect(() => { load(); }, []);

  const save = async () => {
    await API.post('/rules', { ...form, condition_value: parseFloat(form.condition_value), action_percent: parseFloat(form.action_percent), max_budget: parseFloat(form.max_budget), min_budget: parseFloat(form.min_budget) });
    setShowForm(false);
    load();
  };

  const toggle = async (rule) => {
    await API.put(`/rules/${rule.id}`, { enabled: rule.enabled ? 0 : 1 });
    load();
  };

  const del = async (id) => {
    if (window.confirm('ลบ Rule นี้?')) { await API.delete(`/rules/${id}`); load(); }
  };

  const metrics = ['roas', 'cpa', 'spend', 'revenue', 'ctr', 'cpc', 'cpm', 'impressions', 'clicks', 'conversions'];
  const operators = ['>=', '>', '<=', '<', '=='];
  const actions = ['increase_budget', 'decrease_budget', 'pause', 'resume'];

  return (
    <div className="page">
      <div className="page-header">
        <div><h1 className="page-title">AI Rules</h1><p className="page-sub">กฎการปรับงบอัตโนมัติ</p></div>
        <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={16} /> เพิ่ม Rule</button>
      </div>

      <div className="rules-grid">
        {rules.map(rule => (
          <div key={rule.id} className={`rule-card ${!rule.enabled ? 'disabled' : ''}`}>
            <div className="rule-head">
              <div>
                <h4 className="rule-name">{rule.name}</h4>
                <p className="rule-desc">{rule.description || 'ไม่มีคำอธิบาย'}</p>
              </div>
              <div className="rule-actions">
                <button className="icon-btn" onClick={() => toggle(rule)}>
                  {rule.enabled ? <ToggleRight size={20} color="#00c851" /> : <ToggleLeft size={20} color="#666" />}
                </button>
                <button className="icon-btn warn" onClick={() => del(rule.id)}><Trash2 size={15} /></button>
              </div>
            </div>
            <div className="rule-condition">
              <span className="cond-tag">ถ้า</span>
              <span className="cond-metric">{rule.condition_metric}</span>
              <span className="cond-op">{rule.condition_operator}</span>
              <span className="cond-val">{rule.condition_value}</span>
            </div>
            <div className="rule-action-row">
              <span className="act-tag">แล้ว</span>
              <span className={`act-type ${rule.action_type.includes('increase') ? 'green' : rule.action_type.includes('decrease') ? 'red' : 'orange'}`}>
                {rule.action_type}
              </span>
              {rule.action_percent && <span className="act-pct">{rule.action_percent}%</span>}
              {rule.max_budget && <span className="act-limit">max ฿{fmt(rule.max_budget)}</span>}
            </div>
          </div>
        ))}
      </div>

      {showForm && (
        <Modal title="เพิ่ม Rule ใหม่" onClose={() => setShowForm(false)}>
          <div className="form-grid">
            <div className="form-field">
              <label>ชื่อ Rule</label>
              <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Scale Winner" />
            </div>
            <div className="form-field">
              <label>คำอธิบาย</label>
              <input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="form-field">
              <label>Metric</label>
              <select value={form.condition_metric} onChange={e => setForm({ ...form, condition_metric: e.target.value })}>
                {metrics.map(m => <option key={m} value={m}>{m.toUpperCase()}</option>)}
              </select>
            </div>
            <div className="form-field">
              <label>Operator</label>
              <select value={form.condition_operator} onChange={e => setForm({ ...form, condition_operator: e.target.value })}>
                {operators.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
            <div className="form-field">
              <label>Value</label>
              <input type="number" step="0.1" value={form.condition_value} onChange={e => setForm({ ...form, condition_value: e.target.value })} />
            </div>
            <div className="form-field">
              <label>Action</label>
              <select value={form.action_type} onChange={e => setForm({ ...form, action_type: e.target.value })}>
                {actions.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            {form.action_type.includes('budget') && (<>
              <div className="form-field">
                <label>% เปลี่ยนแปลง</label>
                <input type="number" value={form.action_percent} onChange={e => setForm({ ...form, action_percent: e.target.value })} />
              </div>
              <div className="form-field">
                <label>Max Budget (฿)</label>
                <input type="number" value={form.max_budget} onChange={e => setForm({ ...form, max_budget: e.target.value })} />
              </div>
              <div className="form-field">
                <label>Min Budget (฿)</label>
                <input type="number" value={form.min_budget} onChange={e => setForm({ ...form, min_budget: e.target.value })} />
              </div>
            </>)}
          </div>
          <div className="modal-footer">
            <button className="btn btn-outline" onClick={() => setShowForm(false)}>ยกเลิก</button>
            <button className="btn btn-primary" onClick={save}><Save size={15} /> บันทึก</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── SETTINGS PAGE ────────────────────────────────────────────────────────────
function SettingsPage() {
  const [settings, setSettings] = useState({});
  const [saved, setSaved] = useState(false);
  const [showKey, setShowKey] = useState({});
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => { API.get('/settings').then(r => setSettings(r.data)); }, []);

  const save = async () => {
    await API.post('/settings', settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const testConn = async () => {
    setTesting(true); setTestResult(null);
    try {
      const r = await API.get('/test-connection');
      setTestResult({ ok: true, msg: `เชื่อมต่อสำเร็จ: ${r.data.advertiser?.name || 'Unknown Advertiser'}` });
    } catch (e) {
      setTestResult({ ok: false, msg: e.response?.data?.error || e.message });
    }
    setTesting(false);
  };

  const F = ({ label, k, type = 'text', hint }) => (
    <div className="form-field">
      <label>{label}</label>
      <div className="input-wrap">
        <input
          type={showKey[k] ? 'text' : type === 'secret' ? 'password' : type}
          value={settings[k] || ''}
          onChange={e => setSettings({ ...settings, [k]: e.target.value })}
          placeholder={hint}
        />
        {type === 'secret' && (
          <button className="show-btn" onClick={() => setShowKey(s => ({ ...s, [k]: !s[k] }))}>
            {showKey[k] ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="page">
      <div className="page-header">
        <div><h1 className="page-title">Settings</h1><p className="page-sub">ตั้งค่าระบบและ API</p></div>
        <button className={`btn btn-primary ${saved ? 'success' : ''}`} onClick={save}>
          {saved ? <><CheckCircle size={16} /> บันทึกแล้ว!</> : <><Save size={16} /> บันทึกการตั้งค่า</>}
        </button>
      </div>

      <div className="settings-grid">
        {/* TikTok Section */}
        <div className="card settings-section">
          <h3 className="section-title"><span className="section-icon tiktok">T</span> TikTok Ads API</h3>
          <F label="App ID" k="tiktok_app_id" hint="1234567890" />
          <F label="App Secret" k="tiktok_secret" type="secret" hint="xxxxxxxxxxxxxxxx" />
          <F label="Access Token" k="tiktok_access_token" type="secret" hint="xxxx-xxxx-xxxx-xxxx" />
          <F label="Advertiser ID" k="tiktok_advertiser_id" hint="6901234567890" />
          <div className="test-conn">
            <button className="btn btn-outline" onClick={testConn} disabled={testing}>
              <Activity size={15} /> {testing ? 'กำลังทดสอบ...' : 'ทดสอบการเชื่อมต่อ'}
            </button>
            {testResult && (
              <span className={`test-result ${testResult.ok ? 'ok' : 'fail'}`}>
                {testResult.ok ? <CheckCircle size={14} /> : <AlertTriangle size={14} />} {testResult.msg}
              </span>
            )}
          </div>
        </div>

        {/* OpenAI Section */}
        <div className="card settings-section">
          <h3 className="section-title"><span className="section-icon ai">AI</span> OpenAI API (GPT-4o-mini)</h3>
          <F label="OpenAI API Key" k="openai_api_key" type="secret" hint="sk-proj-..." />
          <div className="form-field">
            <label>ช่วงเวลาตรวจสอบ (นาที): <strong>{settings.check_interval || 10}</strong></label>
            <input type="range" min="5" max="60" step="5"
              value={settings.check_interval || 10}
              onChange={e => setSettings({ ...settings, check_interval: e.target.value })}
            />
            <div className="range-labels"><span>5 นาที</span><span>30 นาที</span><span>60 นาที</span></div>
          </div>
          <div className="form-field">
            <label className="toggle-label">
              <span>Auto Control</span>
              <button className="toggle-btn" onClick={() => setSettings({ ...settings, auto_control_enabled: settings.auto_control_enabled === '1' ? '0' : '1' })}>
                {settings.auto_control_enabled === '1' ? <ToggleRight size={28} color="#00c851" /> : <ToggleLeft size={28} color="#555" />}
              </button>
            </label>
          </div>
        </div>

        {/* Budget Control */}
        <div className="card settings-section">
          <h3 className="section-title"><span className="section-icon budget">฿</span> Budget Control</h3>
          <F label="Max Daily Spend (฿)" k="max_daily_spend" type="number" hint="10000" />
          <div className="form-field">
            <label>Cost Control Mode</label>
            <select value={settings.cost_control_mode || 'cost_cap'} onChange={e => setSettings({ ...settings, cost_control_mode: e.target.value })}>
              <option value="cost_cap">Cost Cap (ควบคุมต้นทุนต่อ conversion)</option>
              <option value="minimum_roas">Minimum ROAS (ควบคุม Return)</option>
              <option value="bid_cap">Bid Cap (ควบคุม Bid)</option>
            </select>
          </div>
          <div className="form-field">
            <label>Currency</label>
            <select value={settings.currency || 'THB'} onChange={e => setSettings({ ...settings, currency: e.target.value })}>
              <option value="THB">THB - บาทไทย</option>
              <option value="USD">USD - ดอลลาร์</option>
              <option value="MYR">MYR - ริงกิต</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── ALERTS PAGE ──────────────────────────────────────────────────────────────
function AlertsPage() {
  const [alerts, setAlerts] = useState([]);
  const load = async () => { const r = await API.get('/alerts'); setAlerts(r.data); };
  useEffect(() => { load(); }, []);
  const markRead = async () => { await API.put('/alerts/read'); load(); };
  const levelIcon = (l) => ({ info: <CheckCircle size={16} />, warning: <AlertTriangle size={16} />, critical: <AlertTriangle size={16} /> }[l] || <Bell size={16} />);
  return (
    <div className="page">
      <div className="page-header">
        <div><h1 className="page-title">Alerts</h1><p className="page-sub">การแจ้งเตือนจากระบบ AI</p></div>
        <button className="btn btn-outline" onClick={markRead}><CheckCircle size={16} /> อ่านทั้งหมด</button>
      </div>
      <div className="alerts-list">
        {alerts.map(a => (
          <div key={a.id} className={`alert-card ${a.level} ${a.is_read ? 'read' : ''}`}>
            <div className={`alert-icon ${a.level}`}>{levelIcon(a.level)}</div>
            <div className="alert-content">
              <h4>{a.title}</h4>
              <p>{a.message}</p>
              <span className="alert-time">{new Date(a.created_at * 1000).toLocaleString('th-TH')}</span>
            </div>
            {!a.is_read && <div className="unread-dot" />}
          </div>
        ))}
        {alerts.length === 0 && <div className="empty-state-big"><Bell size={48} /><p>ไม่มี Alerts</p></div>}
      </div>
    </div>
  );
}

// ─── MAIN APP ──────────────────────────────────────────────────────────────────
const PAGES = [
  { id: 'dashboard', icon: Activity, label: 'Dashboard' },
  { id: 'campaigns', icon: BarChart2, label: 'Campaigns' },
  { id: 'rules', icon: Cpu, label: 'AI Rules' },
  { id: 'alerts', icon: Bell, label: 'Alerts' },
  { id: 'settings', icon: Settings, label: 'Settings' },
];

export default function App() {
  const [page, setPage] = useState('dashboard');
  const pageMap = { dashboard: DashboardPage, campaigns: CampaignsPage, rules: RulesPage, alerts: AlertsPage, settings: SettingsPage };
  const Page = pageMap[page] || DashboardPage;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo">
          <div className="logo-icon">T</div>
          <div>
            <div className="logo-title">GMV Ads</div>
            <div className="logo-sub">TikTok Control</div>
          </div>
        </div>
        <nav className="nav">
          {PAGES.map(({ id, icon: Icon, label }) => (
            <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} onClick={() => setPage(id)}>
              <Icon size={18} />
              <span>{label}</span>
              {page === id && <ChevronRight size={14} className="nav-arrow" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="powered-by">Powered by GPT-4o-mini</div>
        </div>
      </aside>
      <main className="main">
        <Page />
      </main>
    </div>
  );
}
