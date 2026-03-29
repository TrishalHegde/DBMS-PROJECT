const fs = require('fs');
const { Client } = require('pg');
require('dotenv').config();

async function runSchema() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log('Connecting to database...');
    await client.connect();
    console.log('Connected! Creating tables, constraints, and triggers...');
    
    // Read the schema.sql file
    const sql = fs.readFileSync('sql/schema.sql', 'utf8');
    
    // Execute the full schema
    await client.query(sql);
    console.log('✅ Schema applied successfully!');
    
  } catch (error) {
    console.error('❌ Error applying schema:', error);
  } finally {
    await client.end();
  }
}

runSchema();
