import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'buddy',
  user: process.env.DB_USER || 'buddy',
  password: process.env.DB_PASSWORD || 'buddy',
});

export default pool;
