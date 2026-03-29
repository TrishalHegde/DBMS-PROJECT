require('dotenv').config();
const fs = require('fs');
const { Client } = require('pg');

async function run() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: false
  });
  
  await client.connect();
  console.log('Dropping schema...');
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  
  console.log('Running schema.sql...');
  const sql = fs.readFileSync('sql/schema.sql', 'utf8');
  await client.query(sql);
  
  console.log('Done!');
  await client.end();
}
run().catch(console.error);
