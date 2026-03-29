require('dotenv').config();
const { Pool } = require('pg');

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });

  try {
    const res = await pool.query(`INSERT INTO organization (name, type, wallet_balance) VALUES ('SQL Test Org ' || extract(epoch from now()), 'BOTH', 1000) RETURNING *`);
    console.log('SUCCESS:', res.rows[0]);
  } catch (err) {
    console.error('SQL ERROR:', err.message);
    if (err.detail) console.error('DETAIL:', err.detail);
    if (err.table) console.error('TABLE:', err.table);
    if (err.constraint) console.error('CONSTRAINT:', err.constraint);
  } finally {
    await pool.end();
  }
}

main();
