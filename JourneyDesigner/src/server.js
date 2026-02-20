import express from 'express';
import dotenv from 'dotenv';
import pool from './db.js';
import { runMigrations } from './migrate.js';
import apiRoutes from './routes/api.js';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 4400);

app.use(express.json({ limit: '4mb' }));

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ status: 'ok', service: 'journey-definition-engine' });
  } catch (error) {
    return res.status(500).json({ status: 'error', service: 'journey-definition-engine', error: error.message });
  }
});

app.use('/api', apiRoutes);

app.use((error, _req, res, _next) => {
  console.error('Unhandled error:', error);
  return res.status(500).json({ message: 'Internal error', error: error.message });
});

runMigrations()
  .then(() => {
    app.listen(port, () => {
      console.log(`Journey Definition Engine listening on port ${port}`);
    });
  })
  .catch((error) => {
    console.error('Migration failed:', error);
    process.exit(1);
  });
