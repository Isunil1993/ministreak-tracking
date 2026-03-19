const express  = require('express');
const cors     = require('cors');
const fetch    = require('node-fetch');
const low      = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');

const app = express();
app.use(cors());
app.use(express.json());

// Simple file-based database (free, no external DB needed)
const adapter = new FileSync('db.json');
const db      = low(adapter);
db.defaults({ tracking: {}, unsubscribed: [] }).write();

// ── 1. Tracking Pixel (open tracking) ─────────────────────────
app.get('/track', async (req, res) => {
  const { id, type } = req.query;

  if (id) {
    const ip = (req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    const ua = req.headers['user-agent'] || 'unknown';

    // Get location from IP
    let location = 'Unknown';
    try {
      const r = await fetch('https://ipapi.co/' + ip + '/json/');
      const d = await r.json();
      if (d.city) location = d.city + ', ' + d.country_name;
    } catch(e) {}

    // Get or create tracking record
    const existing = db.get('tracking.' + id).value() || { opens: 0, clicks: 0 };

    if (type === 'open') {
      db.set('tracking.' + id, {
        ...existing,
        opens: (existing.opens || 0) + 1,
        lastOpenAt: new Date().toISOString(),
        location, device: ua
      }).write();
    } else if (type === 'click') {
      db.set('tracking.' + id, {
        ...existing,
        clicks: (existing.clicks || 0) + 1,
        lastClickAt: new Date().toISOString(),
        location, device: ua
      }).write();
    }
  }

  // Return 1x1 transparent GIF
  const pixel = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  res.set({ 'Content-Type': 'image/gif', 'Cache-Control': 'no-cache, no-store' });
  res.send(pixel);
});

// ── 2. Click Redirect ──────────────────────────────────────────
app.get('/click', async (req, res) => {
  const { id, url } = req.query;
  if (id) {
    const existing = db.get('tracking.' + id).value() || { opens: 0, clicks: 0 };
    db.set('tracking.' + id, {
      ...existing,
      clicks: (existing.clicks || 0) + 1,
      lastClickAt: new Date().toISOString()
    }).write();
  }
  res.redirect(url ? decodeURIComponent(url) : 'https://google.com');
});

// ── 3. Unsubscribe Page ────────────────────────────────────────
app.get('/unsubscribe', async (req, res) => {
  const { email } = req.query;
  if (email) {
    const list = db.get('unsubscribed').value();
    if (!list.includes(email)) {
      db.get('unsubscribed').push(email).write();
    }
  }

  res.send(`<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Unsubscribed</title>
  <style>
    body { font-family: -apple-system, sans-serif; background: #f5f5f5; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
    .card { background: white; border-radius: 12px; padding: 48px 40px; text-align: center; max-width: 400px; }
    h2 { color: #222; margin-bottom: 8px; }
    p { color: #666; font-size: 14px; }
    .email { margin-top: 16px; font-size: 12px; color: #999; }
  </style>
</head>
<body>
  <div class="card">
    <div style="font-size:48px;margin-bottom:16px">✅</div>
    <h2>You've been unsubscribed</h2>
    <p>You won't receive any more emails from this sender.</p>
    <div class="email">${email || ''}</div>
  </div>
</body>
</html>`);
});

// ── 4. Check if unsubscribed ───────────────────────────────────
app.get('/is-unsubscribed', (req, res) => {
  const { email } = req.query;
  const list = db.get('unsubscribed').value();
  res.json({ unsubscribed: list.includes(email) });
});

// ── 5. Get tracking stats ──────────────────────────────────────
app.get('/stats', (req, res) => {
  const { id } = req.query;
  if (!id) { res.json({}); return; }
  const data = db.get('tracking.' + id).value() || {};
  res.json(data);
});

// ── 6. Get all tracking data ───────────────────────────────────
app.get('/all-stats', (req, res) => {
  res.json(db.get('tracking').value());
});

// Health check
app.get('/', (req, res) => res.send('MiniStreak Tracking Server is running! ✅'));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log('Tracking server running on port', PORT));
