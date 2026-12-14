require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

(async () => {
  const db = process.env.DB_NAME;
  if (!/^[A-Za-z0-9_]+$/.test(db)) throw new Error('Invalid DB_NAME');
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, multipleStatements: true,
  });
  if (process.argv.includes('--reset')) {
    await conn.query(`DROP DATABASE IF EXISTS \`${db}\``);
    console.log(`Dropped database ${db}`);
  }
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${db}\``);
  await conn.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  const [t] = await conn.query('SHOW TABLES');
  console.log(`Database ${db} ready with ${t.length} tables`);
  await conn.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
