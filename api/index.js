import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from '../server/routes/auth.js';
import workspaceRoutes from '../server/routes/workspaces.js';
import toolsRoutes from '../server/routes/tools.js';
import leadsRoutes from '../server/routes/leads.js';

dotenv.config();

const app = express();

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '100kb' }));

let cachedPromise = null;
async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  if (!cachedPromise) {
    cachedPromise = mongoose
      .connect(process.env.MONGO_URI, {
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 10000,
        maxPoolSize: 5,
      })
      .catch((err) => {
        cachedPromise = null;
        throw err;
      });
  }
  await cachedPromise;
}

app.get('/api/health', (req, res) => {
  res.status(200).json({ ok: true, status: 'RankReady Full-Stack Online' });
});

app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    res.status(503).json({ message: 'Database waking up — please retry in 1 second.' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/workspaces', workspaceRoutes);
app.use('/api/tools', toolsRoutes);
app.use('/api/leads', leadsRoutes);

app.use((err, req, res, next) => {
  console.error('API Error:', err.message);
  res.status(err.status || 500).json({ message: 'Internal server error.' });
});

export default app;
