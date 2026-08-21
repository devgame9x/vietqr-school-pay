#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

type JsonObject = Record<string, any>;

const DB_CFG = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'vietqr',
  password: process.env.DB_PASSWORD || 'vietqr_password',
  database: process.env.DB_NAME || 'vietqr_schoolpay',
  charset: 'utf8mb4_unicode_ci',
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function toMysqlDatetime(value?: string | Date | null): string {
  if (value === null || value === undefined || value === '') {
    return toMysqlDatetime(new Date());
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed} 00:00:00`;
    value = trimmed;
  }

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return toMysqlDatetime(new Date());

  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

function toMysqlDate(value?: string | Date | null): string {
  if (value === null || value === undefined || value === '') {
    return toMysqlDatetime(new Date()).slice(0, 10);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    value = trimmed;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return toMysqlDatetime(new Date()).slice(0, 10);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function readBackup(filePath: string): JsonObject {
  const resolved = path.resolve(filePath);
  const raw = fs.readFileSync(resolved, 'utf-8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed.collections)) {
    throw new Error('File backup thiếu mảng "collections".');
  }
  if (!Array.isArray(parsed.students)) {
    throw new Error('File backup thiếu mảng "students".');
  }
  return parsed;
}

async function bulkInsert(
  conn: mysql.Connection,
  table: string,
  columns: string[],
  rows: any[][]
): Promise<void> {
  if (rows.length === 0) return;
  const placeholders = rows.map(() => `(${columns.map(() => '?').join(', ')})`).join(', ');
  const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${placeholders}`;
  await conn.execute(sql, rows.flat());
}

function printHelp(): void {
  console.log('Cách dùng: npm run db:seed -- "<duong-dan-backup.json>"');
  console.log('Ví dụ: npm run db:seed -- "C:\\Users\\thang\\OneDrive\\Máy tính\\vietqr-school-pay-backup-2026-08-21T11-17-42.json"');
}

async function main() {
  const backupPath = process.argv[2];
  if (!backupPath) {
    printHelp();
    process.exit(1);
  }

  const parsed = readBackup(backupPath);
  const collections = (parsed.collections || []).map((c: JsonObject, idx: number) => ({
    id: String(c.id || `col_seed_${Date.now()}_${idx}`),
    name: String(c.name || '').trim(),
    code: String(c.code || '').trim().toUpperCase(),
    start_date: toMysqlDate(c.start_date),
    end_date: toMysqlDate(c.end_date),
    status: String(c.status || 'active'),
    bank_code: String(c.bank_code || '').trim(),
    bank_name: String(c.bank_name || '').trim(),
    bank_bin: c.bank_bin ? String(c.bank_bin) : null,
    bank_account: String(c.bank_account || '').trim(),
    account_name: String(c.account_name || '').trim(),
    public_token: String(c.public_token || `SEED${idx}`),
    description: c.description ? String(c.description) : null,
    created_at: toMysqlDatetime(c.created_at),
  }));

  const collectionIds = new Set(collections.map(c => c.id));
  const students = (parsed.students || []).map((s: JsonObject, idx: number) => ({
    id: String(s.id || `stu_seed_${Date.now()}_${idx}`),
    collection_id: String(s.collection_id || ''),
    student_name: String(s.student_name || '').trim(),
    student_code: String(s.student_code || '').trim().toUpperCase(),
    payment_code: String(s.payment_code || '').trim().toUpperCase(),
    amount: Number(s.amount) || 0,
    payment_content: String(s.payment_content || '').trim(),
    vietqr_link: String(s.vietqr_link || '').trim(),
    is_paid: s.is_paid ? 1 : 0,
    paid_at: s.paid_at ? toMysqlDatetime(s.paid_at) : null,
    created_at: toMysqlDatetime(s.created_at),
    reconciliation_status: String(s.reconciliation_status || (s.is_paid ? 'DA_NOP_DU' : 'CHUA_NOP')),
    paid_amount: s.paid_amount !== undefined ? Number(s.paid_amount) || 0 : (s.is_paid ? (Number(s.amount) || 0) : 0),
    missing_amount: s.missing_amount !== undefined ? Number(s.missing_amount) || 0 : (s.is_paid ? 0 : (Number(s.amount) || 0)),
    overpaid_amount: s.overpaid_amount !== undefined ? Number(s.overpaid_amount) || 0 : 0,
  }));

  const invalidStudent = students.find(s => !collectionIds.has(s.collection_id));
  if (invalidStudent) {
    throw new Error(`Học sinh ${invalidStudent.student_name || invalidStudent.student_code} tham chiếu collection_id không tồn tại: ${invalidStudent.collection_id}`);
  }

  const reconciliations = (parsed.reconciliations || []).map((r: JsonObject, idx: number) => ({
    id: String(r.id || `rec_seed_${Date.now()}_${idx}`),
    collection_id: String(r.collection_id || ''),
    file_name: String(r.file_name || 'seed-backup.json'),
    method: String(r.method || 'file'),
    uploaded_at: toMysqlDatetime(r.uploaded_at),
    total_transactions: Number(r.total_transactions) || 0,
    matched_transactions_count: Number(r.matched_transactions_count) || 0,
    unmatched_transactions_count: Number(r.unmatched_transactions_count) || 0,
    suspicious_transactions_count: Number(r.suspicious_transactions_count) || 0,
    total_expected: Number(r.total_expected) || 0,
    total_collected: Number(r.total_collected) || 0,
    total_missing: Number(r.total_missing) || 0,
    total_students: Number(r.total_students) || 0,
    paid_full_count: Number(r.paid_full_count) || 0,
    underpaid_count: Number(r.underpaid_count) || 0,
    unpaid_count: Number(r.unpaid_count) || 0,
    overpaid_count: Number(r.overpaid_count) || 0,
    status: String(r.status || 'completed'),
    pasted_lines_count: r.pasted_lines_count !== undefined ? Number(r.pasted_lines_count) || 0 : null,
    unidentified_lines: r.unidentified_lines ? JSON.stringify(r.unidentified_lines) : null,
    raw_text: r.raw_text ? String(r.raw_text) : null,
    items: r.items ? JSON.stringify(r.items) : null,
    unmatched_transactions: r.unmatched_transactions ? JSON.stringify(r.unmatched_transactions) : null,
    suspicious_transactions: r.suspicious_transactions ? JSON.stringify(r.suspicious_transactions) : null,
  }));

  const bankTransactions = (parsed.bank_transactions || []).map((t: JsonObject, idx: number) => ({
    id: String(t.id || `tx_seed_${Date.now()}_${idx}`),
    reconciliation_id: t.reconciliation_id ? String(t.reconciliation_id) : null,
    collection_id: String(t.collection_id || ''),
    transaction_date: toMysqlDate(t.transaction_date || t.date),
    description: String(t.description || '').trim(),
    amount: Number(t.amount) || 0,
    sender_name: t.sender_name ? String(t.sender_name).trim() : null,
    raw_data: t.raw_data ? JSON.stringify(t.raw_data) : null,
    created_at: toMysqlDatetime(t.created_at),
    matched_student_id: t.matched_student_id ? String(t.matched_student_id) : null,
    matched_student_name: t.matched_student_name ? String(t.matched_student_name) : null,
    matched_student_code: t.matched_student_code ? String(t.matched_student_code) : null,
    is_manual_match: t.is_manual_match ? 1 : 0,
    is_suspicious: t.is_suspicious ? 1 : 0,
    suspicious_reason: t.suspicious_reason ? String(t.suspicious_reason) : null,
  }));

  const paymentMatches = (parsed.payment_matches || []).map((m: JsonObject, idx: number) => ({
    id: String(m.id || `pm_seed_${Date.now()}_${idx}`),
    reconciliation_id: String(m.reconciliation_id || ''),
    student_id: String(m.student_id || ''),
    transaction_id: String(m.transaction_id || ''),
    matched_amount: Number(m.matched_amount) || 0,
    match_type: String(m.match_type || 'exact'),
    created_at: toMysqlDatetime(m.created_at),
  }));

  const conn = await mysql.createConnection(DB_CFG);
  try {
    await conn.beginTransaction();
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    await conn.query('DELETE FROM payment_matches');
    await conn.query('DELETE FROM bank_transactions');
    await conn.query('DELETE FROM reconciliations');
    await conn.query('DELETE FROM students');
    await conn.query('DELETE FROM collections');

    await bulkInsert(conn, 'collections', [
      'id', 'name', 'code', 'start_date', 'end_date', 'status', 'bank_code', 'bank_name', 'bank_bin',
      'bank_account', 'account_name', 'public_token', 'description', 'created_at',
    ], collections.map(c => [
      c.id, c.name, c.code, c.start_date, c.end_date, c.status, c.bank_code, c.bank_name, c.bank_bin,
      c.bank_account, c.account_name, c.public_token, c.description, c.created_at,
    ]));

    await bulkInsert(conn, 'students', [
      'id', 'collection_id', 'student_name', 'student_code', 'payment_code', 'amount', 'payment_content',
      'vietqr_link', 'is_paid', 'paid_at', 'created_at', 'reconciliation_status', 'paid_amount',
      'missing_amount', 'overpaid_amount',
    ], students.map(s => [
      s.id, s.collection_id, s.student_name, s.student_code, s.payment_code, s.amount, s.payment_content,
      s.vietqr_link, s.is_paid, s.paid_at, s.created_at, s.reconciliation_status, s.paid_amount,
      s.missing_amount, s.overpaid_amount,
    ]));

    await bulkInsert(conn, 'reconciliations', [
      'id', 'collection_id', 'file_name', 'method', 'uploaded_at', 'total_transactions',
      'matched_transactions_count', 'unmatched_transactions_count', 'suspicious_transactions_count',
      'total_expected', 'total_collected', 'total_missing', 'total_students', 'paid_full_count',
      'underpaid_count', 'unpaid_count', 'overpaid_count', 'status', 'pasted_lines_count',
      'unidentified_lines', 'raw_text', 'items', 'unmatched_transactions', 'suspicious_transactions',
    ], reconciliations.map(r => [
      r.id, r.collection_id, r.file_name, r.method, r.uploaded_at, r.total_transactions,
      r.matched_transactions_count, r.unmatched_transactions_count, r.suspicious_transactions_count,
      r.total_expected, r.total_collected, r.total_missing, r.total_students, r.paid_full_count,
      r.underpaid_count, r.unpaid_count, r.overpaid_count, r.status, r.pasted_lines_count,
      r.unidentified_lines, r.raw_text, r.items, r.unmatched_transactions, r.suspicious_transactions,
    ]));

    await bulkInsert(conn, 'bank_transactions', [
      'id', 'reconciliation_id', 'collection_id', 'transaction_date', 'description', 'amount',
      'sender_name', 'raw_data', 'created_at', 'matched_student_id', 'matched_student_name',
      'matched_student_code', 'is_manual_match', 'is_suspicious', 'suspicious_reason',
    ], bankTransactions.map(t => [
      t.id, t.reconciliation_id, t.collection_id, t.transaction_date, t.description, t.amount,
      t.sender_name, t.raw_data, t.created_at, t.matched_student_id, t.matched_student_name,
      t.matched_student_code, t.is_manual_match, t.is_suspicious, t.suspicious_reason,
    ]));

    await bulkInsert(conn, 'payment_matches', [
      'id', 'reconciliation_id', 'student_id', 'transaction_id', 'matched_amount', 'match_type', 'created_at',
    ], paymentMatches.map(m => [
      m.id, m.reconciliation_id, m.student_id, m.transaction_id, m.matched_amount, m.match_type, m.created_at,
    ]));

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    await conn.commit();

    console.log(`Seed thành công: ${collections.length} collections, ${students.length} students, ${reconciliations.length} reconciliations, ${bankTransactions.length} bank_transactions, ${paymentMatches.length} payment_matches.`);
  } catch (err) {
    await conn.rollback().catch(() => {});
    await conn.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    throw err;
  } finally {
    await conn.end().catch(() => {});
  }
}

main().catch((err: any) => {
  console.error(`Seed thất bại: ${err?.message || err}`);
  if (process.env.DEBUG) console.error(err);
  process.exit(1);
});
