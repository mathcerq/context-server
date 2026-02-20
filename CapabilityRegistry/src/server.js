import express from 'express';
import dotenv from 'dotenv';
import pool from './db.js';
import { runMigrations } from './migrate.js';
import routes from './routes/index.js';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 4200);

app.use(express.json({ limit: '2mb' }));

app.get('/health', async (_, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ status: 'ok', service: 'capability-registry' });
  } catch (error) {
    return res.status(500).json({ status: 'error', service: 'capability-registry', error: error.message });
  }
});

app.use('/', routes);

app.use((error, _req, res, _next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({ message: 'Internal error', error: error.message });
});

runMigrations()
  .then(() => {
    app.listen(port, () => {
      console.log(`Capability Registry listening on port ${port}`);
    });
  })
  .catch((error) => {
    console.error('Migration failed:', error);
    process.exit(1);
  });
