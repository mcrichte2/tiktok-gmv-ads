# 🎯 TikTok GMV Ads Control — Railway Deploy

Webapp ควบคุม TikTok Ads แบบ Full-Option พร้อม AI (GPT-4o-mini) วิเคราะห์อัตโนมัติ

## ✨ Features
- **Dashboard** — Spend, Revenue, ROAS, Conversions แบบ Realtime
- **Campaign Manager** — เพิ่มงบ/ลดงบ/หยุด แบบ Manual + Auto
- **Cost Control** — Cost Cap เป็นหลัก ป้องกันงบบาน
- **AI Engine** — GPT-4o-mini วิเคราะห์ทุก 5-60 นาที (ปรับได้)
- **Rule Engine** — กฎอัตโนมัติ เช่น ROAS ≥ 3 → เพิ่มงบ 20%
- **Alerts** — แจ้งเตือนทันทีเมื่อ CPA สูง / ROAS ต่ำ
- **Budget Actions Log** — ประวัติการเปลี่ยนแปลงงบทั้งหมด

## 🚀 Deploy บน Railway

### 1. Push ขึ้น GitHub
```bash
cd tiktok-gmv-ads
git init
git add .
git commit -m "initial"
git remote add origin https://github.com/YOUR_USERNAME/tiktok-gmv-ads.git
git push -u origin main
```

### 2. สร้าง Railway Project
1. ไปที่ [railway.app](https://railway.app)
2. กด **New Project → Deploy from GitHub Repo**
3. เลือก Repo ที่ push ไป
4. Railway จะ Detect Dockerfile อัตโนมัติ

### 3. เพิ่ม Volume (สำหรับ Database)
1. ใน Railway Dashboard → Service → **Volumes**
2. Add Volume: Mount Path = `/data`

### 4. ตั้ง Environment Variables (Optional — ตั้งได้ใน UI ด้วย)
```
PORT=3001
DB_PATH=/data/gmvads.db
NODE_ENV=production
```

### 5. Deploy! 🎉
Railway จะ Build + Deploy ให้อัตโนมัติ

---

## ⚙️ ตั้งค่าหลัง Deploy

เปิด URL จาก Railway แล้วไปที่ **Settings**:

### TikTok API
1. ไปที่ [TikTok Business Center](https://business.tiktok.com)
2. สร้าง App ใน **Developer Portal**
3. ใส่ `App ID`, `App Secret`, `Access Token`, `Advertiser ID`

### OpenAI API
1. ไปที่ [platform.openai.com](https://platform.openai.com)
2. สร้าง API Key
3. ใส่ใน Settings → OpenAI API Key
4. ตั้งช่วงเวลาตรวจสอบ (5-60 นาที)

---

## 📊 การใช้งาน

### เพิ่มงบเร็ว
- ไปที่ **Campaigns** → คลิก ✏️ ที่แคมเปญ
- กดปุ่ม `+50%`, `+100%`, `+200%` หรือพิมพ์ตัวเลขเอง
- กำหนด **Cost Cap** เพื่อควบคุมต้นทุนต่อ Conversion

### AI Rules
ตัวอย่าง Rules ที่ติดมาให้แล้ว:
- ROAS ≥ 3.0 → เพิ่มงบ 20% (Scale Winner)
- ROAS < 1.0 → ลดงบ 30% (Cut Loser)  
- CPA > ฿500 → หยุดแคมเปญ (Pause High CPA)
- CTR ≥ 3% → เพิ่มงบ 15% (Boost High CTR)

### Cost Control Modes
- **Cost Cap** — ควบคุมต้นทุนต่อ Conversion (แนะนำ)
- **Minimum ROAS** — ต้องได้ Return ขั้นต่ำ
- **Bid Cap** — ควบคุม Bid สูงสุด

---

## 🛠️ Local Development
```bash
# Terminal 1 — Backend
cd backend && npm install && node server.js

# Terminal 2 — Frontend  
cd frontend && npm install && npm start
```

---

## 📁 โครงสร้าง
```
tiktok-gmv-ads/
├── backend/
│   ├── server.js       # Express API
│   ├── db.js           # SQLite Database
│   ├── tiktok.js       # TikTok Ads API
│   ├── ai-engine.js    # GPT-4o-mini + Rule Engine
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.js      # React UI
│   │   └── App.css     # Styles
│   └── package.json
├── Dockerfile
├── railway.toml
└── package.json
```
