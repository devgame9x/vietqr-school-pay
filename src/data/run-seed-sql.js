#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const DB_CFG = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'vietqr',
  password: process.env.DB_PASSWORD || 'vietqr_password',
  database: process.env.DB_NAME || 'vietqr_schoolpay',
  charset: 'utf8mb4',
  multipleStatements: true,
};

async function main() {
  const sqlPath = path.resolve(process.argv[2] || path.join('data', 'seed-from-backup.sql'));
  if (!fs.existsSync(sqlPath)) {
    throw new Error(`Không tìm thấy file SQL seed: ${sqlPath}. Hãy chạy npm run db:seed:generate trước.`);
  }

  if (path.extname(sqlPath).toLowerCase() !== '.sql') {
    throw new Error(`db:seed chỉ nhận file .sql, không nhận ${path.extname(sqlPath) || 'file không có phần mở rộng'}.`);
  }

  const sql = fs.readFileSync(sqlPath, 'utf-8');
  const conn = await mysql.createConnection(DB_CFG);
  try {
    await conn.query(sql);
    console.log(`Đã chạy seed SQL: ${sqlPath}`);
    console.log(`Database: ${DB_CFG.database}`);
  } catch (err) {
    await conn.query('ROLLBACK').catch(() => {});
    await conn.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    throw err;
  } finally {
    await conn.end().catch(() => {});
  }
}

main().catch(err => {
  console.error(`Seed thất bại: ${err?.message || err}`);
  if (process.env.DEBUG) console.error(err);
  process.exit(1);
});
