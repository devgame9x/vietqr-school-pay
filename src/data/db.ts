import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import { Collection, Student, Reconciliation, BankTransaction, PaymentMatch, ReconciliationResultItem } from '../types';

dotenv.config();

const DB_CONFIG = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'vietqr',
  password: process.env.DB_PASSWORD || 'vietqr_password',
  database: process.env.DB_NAME || 'vietqr_schoolpay',
  waitForConnections: true,
  connectionLimit: 20,
  queueLimit: 0,
  charset: 'utf8mb4_unicode_ci',
  dateStrings: true,
};

let pool: mysql.Pool | null = null;
let initialized = false;

export function getPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool(DB_CONFIG);
    console.log(`[DB] MySQL pool created -> ${DB_CONFIG.host}:${DB_CONFIG.port}/${DB_CONFIG.database}`);
  }
  return pool;
}

export async function query(sql: string, params: any[] = []): Promise<any> {
  const p = getPool();
  const [rows] = await p.execute(sql, params);
  return rows;
}

export async function getConnection(): Promise<mysql.PoolConnection> {
  return getPool().getConnection();
}

// The API and frontend use the database's snake_case field names.
// Normalize MySQL values without renaming fields, including nested JSON data.
function snakeToCamel(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(snakeToCamel);
  if (typeof obj !== 'object') return obj;
  const result: any = {};
  for (const key of Object.keys(obj)) {
    let value = obj[key];

    // === FIX DATETIME: handle ISO with Z ===
    if (typeof value === 'string' && key.endsWith('_at')) {
      try {
        let d = new Date(value);
        if (value.includes('Z')) {
          d = new Date(value.replace('Z', '+07:00'));
        }
        if (!isNaN(d.getTime())) {
          result[key] = d.toISOString();
          continue;
        }
      } catch {
        /* ignore */
      }
    }

    if (['is_paid', 'is_manual_match', 'is_suspicious'].includes(key) && typeof value === 'number') {
      result[key] = value === 1;
    } else if (
      [
        'amount',
        'paid_amount',
        'missing_amount',
        'overpaid_amount',
        'total_expected',
        'total_collected',
        'total_missing',
        'matched_amount',
      ].includes(key) &&
      typeof value === 'string'
    ) {
      result[key] = Number(value);
    } else if (
      (key.endsWith('_lines') ||
        key === 'items' ||
        key.endsWith('_transactions') ||
        key === 'raw_data') &&
      typeof value === 'string'
    ) {
      try {
        result[key] = JSON.parse(value);
      } catch {
        result[key] = value;
      }
    } else {
      result[key] = value;
    }
  }
  return result;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function toMysqlDatetime(value?: string | Date | null): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed} 00:00:00`;
    value = trimmed;
  }

  const date = value instanceof Date ? value : new Date(value);
  if (isNaN(date.getTime())) return undefined;

  return [
    date.getFullYear(),
    pad2(date.getMonth() + 1),
    pad2(date.getDate()),
  ].join('-') + ` ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

/**
 * Chuẩn hóa ngày về YYYY-MM-DD cho cột DATE của MySQL.
 * Hỗ trợ DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, YYYY-MM-DD (kèm giờ), MM/DD/YYYY,
 * số serial Excel và epoch milliseconds. Trả về undefined nếu không parse được.
 */
export function toMysqlDate(value?: string | number | Date | null): string | undefined {
  if (value === null || value === undefined) return undefined;

  if (value instanceof Date) {
    return isNaN(value.getTime())
      ? undefined
      : `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
  }

  if (typeof value === 'number') {
    if (value >= 1e12) return toMysqlDate(new Date(value)); // epoch milliseconds
    if (value >= 1 && value < 100000) {
      // Excel serial date (ngày gốc 1900-01-00); serial 25569 = 1970-01-01
      const d = new Date(Math.round((value - 25569) * 86400000));
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    }
    return undefined;
  }

  const s = String(value).trim();
  if (!s) return undefined;

  const validIso = (iso: string): string | undefined => {
    // Loại ngày không tồn tại (vd: 31/02/2026 -> 2026-02-31) mà MySQL vẫn sẽ từ chối
    const check = new Date(`${iso}T00:00:00Z`);
    const [y, m, d] = iso.split('-').map(Number);
    if (isNaN(check.getTime()) || check.getUTCFullYear() !== y || check.getUTCMonth() + 1 !== m || check.getUTCDate() !== d) {
      return undefined;
    }
    return iso;
  };

  // YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD, có thể kèm giờ phía sau
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return validIso(`${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`);

  // DD/MM/YYYY (chuẩn sao kê Việt Nam), có thể kèm giờ phía sau
  m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/);
  if (m) {
    let day = Number(m[1]);
    let month = Number(m[2]);
    if (month > 12 && day <= 12) [day, month] = [month, day]; // lại là MM/DD/YYYY
    if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
    return validIso(`${m[3]}-${pad2(month)}-${pad2(day)}`);
  }

  // Định dạng khác mà JS hiểu được (vd: "Aug 21, 2026")
  const d = new Date(s);
  return isNaN(d.getTime())
    ? undefined
    : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}


export async function initializeDatabase(): Promise<void> {
  if (initialized) return;
  const p = getPool();
  try {
    const [tables] = (await p.query(
      "SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_schema = ? AND table_name IN ('collections','students','reconciliations','bank_transactions','payment_matches')",
      [DB_CONFIG.database]
    )) as any;
    const tableCount = Number(tables[0].cnt || 0);
    if (tableCount < 5) {
      console.log('[DB] Missing tables. Run init.sql or docker-compose to initialize MySQL schema.');
    } else {
      console.log('[DB] MySQL schema verified. Ready.');
    }
    initialized = true;
  } catch (err: any) {
    console.warn('[DB] MySQL initialization warning:', err.message);
  }
}

/* ===== Collections ===== */
export async function getAllCollections(): Promise<Collection[]> {
  const rows = (await query('SELECT * FROM collections ORDER BY created_at DESC')) as any[];
  return snakeToCamel(rows);
}

export async function getCollectionById(id: string): Promise<Collection | undefined> {
  const rows = (await query('SELECT * FROM collections WHERE id = ? LIMIT 1', [id])) as any[];
  if (rows.length === 0) return undefined;
  return snakeToCamel(rows[0]);
}

export async function getCollectionByPublicToken(token: string): Promise<Collection | undefined> {
  const rows = (await query(
    'SELECT * FROM collections WHERE UPPER(public_token) = UPPER(?) OR id = ? LIMIT 1',
    [token, token]
  )) as any[];
  if (rows.length === 0) return undefined;
  return snakeToCamel(rows[0]);
}

export async function insertCollection(col: Collection): Promise<void> {
  await query(
    `INSERT INTO collections (id, name, code, start_date, end_date, status, bank_code, bank_name, bank_bin, bank_account, account_name, public_token, description, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      col.id,
      col.name,
      col.code,
      col.start_date,
      col.end_date,
      col.status,
      col.bank_code,
      col.bank_name,
      col.bank_bin || null,
      col.bank_account,
      col.account_name,
      col.public_token,
      col.description || null,
      toMysqlDatetime(col.created_at) || toMysqlDatetime(new Date())!,
    ]
  );
}

export async function updateCollection(id: string, patch: Partial<Collection>): Promise<void> {
  const fields: string[] = [];
  const values: any[] = [];
  if (patch.name !== undefined) { fields.push('name=?'); values.push(patch.name); }
  if (patch.code !== undefined) { fields.push('code=?'); values.push(patch.code); }
  if (patch.start_date !== undefined) { fields.push('start_date=?'); values.push(patch.start_date); }
  if (patch.end_date !== undefined) { fields.push('end_date=?'); values.push(patch.end_date); }
  if (patch.status !== undefined) { fields.push('status=?'); values.push(patch.status); }
  if (patch.bank_code !== undefined) { fields.push('bank_code=?'); values.push(patch.bank_code); }
  if (patch.bank_name !== undefined) { fields.push('bank_name=?'); values.push(patch.bank_name); }
  if (patch.bank_bin !== undefined) { fields.push('bank_bin=?'); values.push(patch.bank_bin); }
  if (patch.bank_account !== undefined) { fields.push('bank_account=?'); values.push(patch.bank_account); }
  if (patch.account_name !== undefined) { fields.push('account_name=?'); values.push(patch.account_name); }
  if (patch.description !== undefined) { fields.push('description=?'); values.push(patch.description); }
  if (patch.public_token !== undefined) { fields.push('public_token=?'); values.push(patch.public_token); }
  if (fields.length === 0) return;
  values.push(id);
  await query(`UPDATE collections SET ${fields.join(', ')} WHERE id = ?`, values);
}

export async function deleteCollection(id: string): Promise<number> {
  const result: any = await query('DELETE FROM collections WHERE id = ?', [id]);
  return Number(result.affectedRows || 0);
}

/* ===== Students ===== */
export async function getAllStudents(): Promise<Student[]> {
  const rows = (await query('SELECT * FROM students ORDER BY created_at DESC')) as any[];
  return snakeToCamel(rows);
}

export async function getStudentsByCollection(collectionId: string): Promise<Student[]> {
  const rows = (await query('SELECT * FROM students WHERE collection_id = ? ORDER BY student_code ASC', [collectionId])) as any[];
  return snakeToCamel(rows);
}

export async function getStudentByCodeInCollection(collectionId: string, studentCode: string): Promise<Student | undefined> {
  const rows = (await query(
    'SELECT * FROM students WHERE collection_id = ? AND UPPER(student_code) = UPPER(?) LIMIT 1',
    [collectionId, studentCode]
  )) as any[];
  if (rows.length === 0) return undefined;
  return snakeToCamel(rows[0]);
}

export async function insertStudent(stu: Student): Promise<void> {
  await query(
    `INSERT INTO students (id, collection_id, student_name, student_code, payment_code, amount, payment_content, vietqr_link, is_paid, paid_at, created_at, reconciliation_status, paid_amount, missing_amount, overpaid_amount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      stu.id,
      stu.collection_id,
      stu.student_name,
      stu.student_code,
      stu.payment_code,
      stu.amount,
      stu.payment_content,
      stu.vietqr_link,
      stu.is_paid ? 1 : 0,
      toMysqlDatetime(stu.paid_at) || null,
      toMysqlDatetime(stu.created_at) || toMysqlDatetime(new Date())!,
      stu.reconciliation_status || 'CHUA_NOP',
      stu.paid_amount || 0,
      stu.missing_amount !== undefined ? stu.missing_amount : stu.amount,
      stu.overpaid_amount || 0,
    ]
  );
}

export async function replaceStudentsByCollection(collectionId: string, students: Student[]): Promise<void> {
  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('DELETE FROM students WHERE collection_id = ?', [collectionId]);
    for (const stu of students) {
      await conn.execute(
        `INSERT INTO students (id, collection_id, student_name, student_code, payment_code, amount, payment_content, vietqr_link, is_paid, paid_at, created_at, reconciliation_status, paid_amount, missing_amount, overpaid_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          stu.id,
          stu.collection_id,
          stu.student_name,
          stu.student_code,
          stu.payment_code,
          stu.amount,
          stu.payment_content,
          stu.vietqr_link,
          stu.is_paid ? 1 : 0,
          toMysqlDatetime(stu.paid_at) || null,
          toMysqlDatetime(stu.created_at) || toMysqlDatetime(new Date())!,
          stu.reconciliation_status || 'CHUA_NOP',
          stu.paid_amount || 0,
          stu.missing_amount !== undefined ? stu.missing_amount : stu.amount,
          stu.overpaid_amount || 0,
        ]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function deleteStudent(id: string, collectionId: string): Promise<number> {
  const result: any = await query('DELETE FROM students WHERE id = ? AND collection_id = ?', [id, collectionId]);
  return Number(result.affectedRows || 0);
}

export async function updateStudent(id: string, patch: Partial<Student>): Promise<void> {
  const fields: string[] = [];
  const values: any[] = [];
  if (patch.student_name !== undefined) { fields.push('student_name=?'); values.push(patch.student_name); }
  if (patch.student_code !== undefined) { fields.push('student_code=?'); values.push(patch.student_code); }
  if (patch.payment_code !== undefined) { fields.push('payment_code=?'); values.push(patch.payment_code); }
  if (patch.amount !== undefined) { fields.push('amount=?'); values.push(patch.amount); }
  if (patch.payment_content !== undefined) { fields.push('payment_content=?'); values.push(patch.payment_content); }
  if (patch.is_paid !== undefined) { fields.push('is_paid=?'); values.push(patch.is_paid ? 1 : 0); }
  if (patch.paid_at !== undefined) { fields.push('paid_at=?'); values.push(toMysqlDatetime(patch.paid_at) || null); }
  if (patch.reconciliation_status !== undefined) { fields.push('reconciliation_status=?'); values.push(patch.reconciliation_status); }
  if (patch.paid_amount !== undefined) { fields.push('paid_amount=?'); values.push(patch.paid_amount); }
  if (patch.missing_amount !== undefined) { fields.push('missing_amount=?'); values.push(patch.missing_amount); }
  if (patch.overpaid_amount !== undefined) { fields.push('overpaid_amount=?'); values.push(patch.overpaid_amount); }
  if (patch.vietqr_link !== undefined) { fields.push('vietqr_link=?'); values.push(patch.vietqr_link); }
  if (fields.length === 0) return;
  values.push(id);
  await query(`UPDATE students SET ${fields.join(', ')} WHERE id = ?`, values);
}

export async function bulkUpdateStudentsByCollection(collectionId: string, updateFn: (s: Student) => void): Promise<void> {
  const students = await getStudentsByCollection(collectionId);
  for (const s of students) {
    const snapshot: Student = { ...s };
    updateFn(snapshot);
    await updateStudent(snapshot.id, snapshot);
  }
}

/* ===== Reconciliations ===== */
export async function insertReconciliation(rec: Reconciliation): Promise<void> {
  await query(
    `INSERT INTO reconciliations
       (id, collection_id, file_name, method, uploaded_at, total_transactions, matched_transactions_count, unmatched_transactions_count,
        suspicious_transactions_count, total_expected, total_collected, total_missing, total_students, paid_full_count, underpaid_count,
        unpaid_count, overpaid_count, status, pasted_lines_count, unidentified_lines, raw_text, items, unmatched_transactions, suspicious_transactions)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      rec.id,
      rec.collection_id,
      rec.file_name,
      rec.method || 'file',
      toMysqlDatetime(rec.uploaded_at) || toMysqlDatetime(new Date())!,
      rec.total_transactions,
      rec.matched_transactions_count,
      rec.unmatched_transactions_count,
      rec.suspicious_transactions_count,
      rec.total_expected,
      rec.total_collected,
      rec.total_missing,
      rec.total_students,
      rec.paid_full_count,
      rec.underpaid_count,
      rec.unpaid_count,
      rec.overpaid_count,
      rec.status,
      rec.pasted_lines_count || null,
      rec.unidentified_lines ? JSON.stringify(rec.unidentified_lines) : null,
      rec.raw_text || null,
      rec.items ? JSON.stringify(rec.items) : null,
      rec.unmatched_transactions ? JSON.stringify(rec.unmatched_transactions) : null,
      rec.suspicious_transactions ? JSON.stringify(rec.suspicious_transactions) : null,
    ]
  );
}

export async function getReconciliation(id: string, collectionId: string): Promise<Reconciliation | undefined> {
  const rows = (await query('SELECT * FROM reconciliations WHERE id = ? AND collection_id = ? LIMIT 1', [id, collectionId])) as any[];
  if (rows.length === 0) return undefined;
  const row = snakeToCamel(rows[0]);
  return normalizeReconciliation(row);
}

export async function getReconciliationHistory(collectionId: string): Promise<Reconciliation[]> {
  const rows = (await query(
    'SELECT * FROM reconciliations WHERE collection_id = ? ORDER BY uploaded_at DESC',
    [collectionId]
  )) as any[];
  return snakeToCamel(rows).map(normalizeReconciliation);
}

export async function getLatestReconciliation(collectionId: string): Promise<Reconciliation | undefined> {
  const rows = (await query(
    'SELECT * FROM reconciliations WHERE collection_id = ? ORDER BY uploaded_at DESC LIMIT 1',
    [collectionId]
  )) as any[];
  if (rows.length === 0) return undefined;
  const row = snakeToCamel(rows[0]);
  return normalizeReconciliation(row);
}

export async function updateReconciliation(id: string, patch: Partial<Reconciliation>): Promise<void> {
  const fields: string[] = [];
  const values: any[] = [];
  if (patch.unmatched_transactions !== undefined) {
    fields.push('unmatched_transactions=?');
    values.push(patch.unmatched_transactions ? JSON.stringify(patch.unmatched_transactions) : null);
  }
  if (patch.unmatched_transactions_count !== undefined) { fields.push('unmatched_transactions_count=?'); values.push(patch.unmatched_transactions_count); }
  if (patch.matched_transactions_count !== undefined) { fields.push('matched_transactions_count=?'); values.push(patch.matched_transactions_count); }
  if (patch.paid_full_count !== undefined) { fields.push('paid_full_count=?'); values.push(patch.paid_full_count); }
  if (patch.underpaid_count !== undefined) { fields.push('underpaid_count=?'); values.push(patch.underpaid_count); }
  if (patch.unpaid_count !== undefined) { fields.push('unpaid_count=?'); values.push(patch.unpaid_count); }
  if (patch.overpaid_count !== undefined) { fields.push('overpaid_count=?'); values.push(patch.overpaid_count); }
  if (patch.total_collected !== undefined) { fields.push('total_collected=?'); values.push(patch.total_collected); }
  if (patch.total_missing !== undefined) { fields.push('total_missing=?'); values.push(patch.total_missing); }
  if (patch.items !== undefined) { fields.push('items=?'); values.push(patch.items ? JSON.stringify(patch.items) : null); }
  if (fields.length === 0) return;
  values.push(id);
  await query(`UPDATE reconciliations SET ${fields.join(', ')} WHERE id = ?`, values);
}

function normalizeReconciliation(row: any): Reconciliation {
  // JSON fields are strings, keep as arrays
  const rec: Reconciliation = { ...row };
  rec.unidentified_lines = Array.isArray(rec.unidentified_lines) ? rec.unidentified_lines : [];
  rec.items = Array.isArray(rec.items) ? (rec.items as ReconciliationResultItem[]) : [];
  rec.unmatched_transactions = Array.isArray(rec.unmatched_transactions) ? (rec.unmatched_transactions as BankTransaction[]) : [];
  rec.suspicious_transactions = Array.isArray(rec.suspicious_transactions) ? (rec.suspicious_transactions as BankTransaction[]) : [];
  return rec;
}

/* ===== Bank Transactions ===== */
export async function insertBankTransactions(txs: BankTransaction[]): Promise<void> {
  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    for (const tx of txs) {
      await conn.execute(
        `INSERT INTO bank_transactions
           (id, reconciliation_id, collection_id, transaction_date, description, amount, sender_name, raw_data, created_at,
            matched_student_id, matched_student_name, matched_student_code, is_manual_match, is_suspicious, suspicious_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tx.id,
          tx.reconciliation_id || null,
          tx.collection_id,
          toMysqlDate(tx.transaction_date) || new Date().toISOString().slice(0, 10),
          tx.description,
          tx.amount,
          tx.sender_name || null,
          tx.raw_data ? JSON.stringify(tx.raw_data) : null,
          toMysqlDatetime(tx.created_at) || toMysqlDatetime(new Date())!,
          tx.matched_student_id || null,
          tx.matched_student_name || null,
          tx.matched_student_code || null,
          tx.is_manual_match ? 1 : 0,
          tx.is_suspicious ? 1 : 0,
          tx.suspicious_reason || null,
        ]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function getBankTransaction(id: string): Promise<BankTransaction | undefined> {
  const rows = (await query('SELECT * FROM bank_transactions WHERE id = ? LIMIT 1', [id])) as any[];
  if (rows.length === 0) return undefined;
  return snakeToCamel(rows[0]);
}

export async function updateBankTransaction(id: string, patch: Partial<BankTransaction>): Promise<void> {
  const fields: string[] = [];
  const values: any[] = [];
  if (patch.matched_student_id !== undefined) { fields.push('matched_student_id=?'); values.push(patch.matched_student_id); }
  if (patch.matched_student_name !== undefined) { fields.push('matched_student_name=?'); values.push(patch.matched_student_name); }
  if (patch.matched_student_code !== undefined) { fields.push('matched_student_code=?'); values.push(patch.matched_student_code); }
  if (patch.is_manual_match !== undefined) { fields.push('is_manual_match=?'); values.push(patch.is_manual_match ? 1 : 0); }
  if (patch.is_suspicious !== undefined) { fields.push('is_suspicious=?'); values.push(patch.is_suspicious ? 1 : 0); }
  if (patch.suspicious_reason !== undefined) { fields.push('suspicious_reason=?'); values.push(patch.suspicious_reason); }
  if (fields.length === 0) return;
  values.push(id);
  await query(`UPDATE bank_transactions SET ${fields.join(', ')} WHERE id = ?`, values);
}

/* ===== Payment Matches ===== */
export async function insertPaymentMatches(matches: PaymentMatch[]): Promise<void> {
  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    for (const m of matches) {
      await conn.execute(
        `INSERT INTO payment_matches (id, reconciliation_id, student_id, transaction_id, matched_amount, match_type, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          m.id,
          m.reconciliation_id,
          m.student_id,
          m.transaction_id,
          m.matched_amount,
          m.match_type,
          toMysqlDatetime(m.created_at) || toMysqlDatetime(new Date())!,
        ]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function deleteMatchesByReconciliation(reconciliationId: string): Promise<void> {
  await query('DELETE FROM payment_matches WHERE reconciliation_id = ?', [reconciliationId]);
}
