import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const MONGODB_URI = process.env.MONGODB_URI;
const PORT = Number(process.env.PORT || 4000);

if (!MONGODB_URI) {
  console.error('Missing env var MONGODB_URI. Create server/.env (see server/.env.example).');
  process.exit(1);
}

const client = new MongoClient(MONGODB_URI);

async function getDb() {
  // Reuse the connection (MongoClient internally pools connections)
  if (!client.topology?.isConnected?.()) {
    await client.connect();
  }
  // Prefer explicit db name in URI (recommended), fallback to "att"
  return client.db();
}

app.get('/api/health', async (_req, res) => {
  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false });
  }
});

app.post('/api/contact', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim();
    const message = String(req.body?.message || '').trim();

    if (!name || !email || !message) {
      return res.status(400).json({ ok: false, error: 'MISSING_FIELDS' });
    }

    const db = await getDb();
    await db.collection('contactMessages').insertOne({
      name,
      email,
      message,
      createdAt: new Date(),
      userAgent: String(req.headers['user-agent'] || ''),
    });

    return res.status(201).json({ ok: true });
  } catch (e) {
    console.error('Contact insert failed:', e);
    return res.status(500).json({ ok: false, error: 'DB_ERROR' });
  }
});

// Fetch global portfolio data (viewed by all visitors)
app.get('/api/portfolio', async (_req, res) => {
  try {
    const db = await getDb();
    const doc = await db.collection('portfolio').findOne({ _id: 'main' });
    return res.json({ ok: true, data: doc ? doc.data : null });
  } catch (e) {
    console.error('Portfolio fetch failed:', e);
    return res.status(500).json({ ok: false, error: 'DB_ERROR' });
  }
});

// Update global portfolio data (admin only, enforced in frontend)
app.put('/api/portfolio', async (req, res) => {
  try {
    const incoming = req.body;
    if (!incoming || typeof incoming !== 'object') {
      return res.status(400).json({ ok: false, error: 'INVALID_BODY' });
    }

    const db = await getDb();
    await db.collection('portfolio').updateOne(
      { _id: 'main' },
      {
        $set: {
          data: incoming,
          updatedAt: new Date(),
        },
      },
      { upsert: true },
    );

    return res.json({ ok: true });
  } catch (e) {
    console.error('Portfolio update failed:', e);
    return res.status(500).json({ ok: false, error: 'DB_ERROR' });
  }
});

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});

