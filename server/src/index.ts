import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initDatabase } from './database';
import authRoutes from './routes/auth';
import configRoutes from './routes/config';
import workerRoutes from './routes/workers';
import stationRoutes from './routes/stations';
import shiftRoutes from './routes/shifts';
import productionRoutes from './routes/production';
import qualityRoutes from './routes/quality';
import dashboardRoutes from './routes/dashboard';
import exportRoutes from './routes/export';
import auditRoutes from './routes/audit';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173', credentials: true }));
app.use(express.json());

// Init DB
initDatabase();

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/config', configRoutes);
app.use('/api/workers', workerRoutes);
app.use('/api/stations', stationRoutes);
app.use('/api/shifts', shiftRoutes);
app.use('/api/production', productionRoutes);
app.use('/api/quality', qualityRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/export', exportRoutes);
app.use('/api/audit', auditRoutes);

app.get('/api/health', (_req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

app.listen(PORT, () => {
  console.log(`🚀 Livebox Monitor Server running on port ${PORT}`);
});

export default app;
