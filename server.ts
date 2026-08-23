import express from 'express';
import path from 'path';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import { authRouter, requireAdmin } from './src/auth';
import { VIETNAMESE_BANKS, findBank } from './src/data/banks';
import {
  initializeDatabase,
  getAllCollections,
  getCollectionById,
  getCollectionByPublicToken,
  insertCollection,
  updateCollection,
  deleteCollection,
  getAllStudents,
  getStudentsByCollection,
  getStudentByCodeInCollection,
  insertStudent,
  replaceStudentsByCollection,
  deleteStudent,
  updateStudent,
  insertReconciliation,
  getReconciliation,
  getReconciliationHistory,
  getLatestReconciliation,
  updateReconciliation,
  insertBankTransactions,
  getBankTransaction,
  updateBankTransaction,
  insertPaymentMatches,
  getConnection,
  toMysqlDatetime,
  toMysqlDate,
} from './src/data/db';
import { Collection, Student, BankTransaction, Reconciliation, PaymentMatch, ReconciliationResultItem } from './src/types';
import { generateTransferContent, generateVietQrQuickLink, generatePublicToken } from './src/utils/vietqr';

const PORT = Number(process.env.PORT) || 3000;

const app = express();
// Sau reverse proxy (Fly.io/Nginx) để express-rate-limit thấy IP thật và cookie Secure hoạt động.
app.set('trust proxy', 1);
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));
app.use(cookieParser());

// ==========================================
// AUTH — Đăng nhập Google + bảo vệ API quản trị
// ==========================================
app.use('/api/auth', authRouter);

// Mọi /api/* ngoài health / public / auth đều phải đăng nhập quản trị
// (bao gồm cả route thêm sau này).
app.use('/api', (req, res, next) => {
  if (
    req.path === '/health' ||
    req.path === '/qr-image' ||
    req.path.startsWith('/public/') ||
    req.path.startsWith('/auth/')
  ) {
    return next();
  }
  return requireAdmin(req, res, next);
});

// ==========================================
// API ROUTES
// ==========================================

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

app.get('/api/banks', (req, res) => {
  res.json(VIETNAMESE_BANKS);
});

// Proxy QR images so browsers can download cross-origin images instead of opening them.
app.get('/api/qr-image', async (req, res) => {
  const allowedHosts = new Set(['img.vietqr.io', 'api.qrserver.com']);
  const rawUrl = String(req.query.url || '');
  let target: URL;

  try {
    target = new URL(rawUrl);
  } catch {
    return res.status(400).send('URL ảnh QR không hợp lệ.');
  }

  if (target.protocol !== 'https:' || !allowedHosts.has(target.hostname)) {
    return res.status(400).send('Nguồn ảnh QR không được phép.');
  }

  try {
    const imageResponse = await fetch(target);
    if (!imageResponse.ok) {
      return res.status(502).send(`Không thể tải ảnh QR (${imageResponse.status}).`);
    }

    const contentType = imageResponse.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) {
      return res.status(502).send('Nguồn không trả về ảnh QR.');
    }

    const filename = (String(req.query.filename || 'qr.png')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 100) || 'qr.png');
    const image = Buffer.from(await imageResponse.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(image);
  } catch (error) {
    console.error('[API] QR image proxy error:', error);
    return res.status(502).send('Không thể kết nối đến nguồn ảnh QR.');
  }
});

// ==========================================
// BACKUP / RESTORE (JSON export/import)
// ==========================================
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

app.get('/api/backup/export', async (req, res) => {
  try {
    const collections = await getAllCollections();
    const students = await getAllStudents();
    let bankTransactions: BankTransaction[] = [];
    let reconciliations: Reconciliation[] = [];
    let paymentMatches: PaymentMatch[] = [];
    try {
      const txRows = (await (await import('./src/data/db')).query(
        'SELECT * FROM bank_transactions ORDER BY created_at DESC'
      )) as any[];
      bankTransactions = txRows.map(row => {
        const r = { ...row };
        for (const k of Object.keys(r)) {
          if (k.endsWith('_data') || k.endsWith('_lines') || k === 'items' || k.endsWith('_transactions')) {
            try { r[k] = typeof r[k] === 'string' ? JSON.parse(r[k]) : r[k]; } catch { /* ignore */ }
          }
        }
        const out: any = {};
        for (const k of Object.keys(r)) {
          const camel = k.replace(/_([a-z])/g, (_m, letter) => letter.toUpperCase());
          out[camel] = r[k];
          if (camel === 'isPaid' || camel === 'isManualMatch' || camel === 'isSuspicious')
            out[camel] = Number(r[k]) === 1;
          if (typeof out[camel] === 'string' && (
            camel === 'amount' || camel === 'paidAmount' || camel === 'missingAmount' ||
            camel === 'overpaidAmount' || camel === 'totalExpected' || camel === 'totalCollected' ||
            camel === 'totalMissing' || camel === 'matchedAmount')) {
            out[camel] = Number(out[camel]);
          }
          if (typeof out[camel] === 'string' && k.endsWith('_at')) {
            try {
              const d = new Date(out[camel]);
              if (!isNaN(d.getTime())) out[camel] = d.toISOString();
            } catch { /* ignore */ }
          }
        }
        return out as BankTransaction;
      });
    } catch { /* MySQL may be unavailable */ }
    try {
      const recRows = (await (await import('./src/data/db')).query(
        'SELECT * FROM reconciliations ORDER BY uploaded_at DESC'
      )) as any[];
      reconciliations = recRows.map(row => {
        const r = { ...row };
        for (const k of Object.keys(r)) {
          if (k.endsWith('_lines') || k === 'items' || k.endsWith('_transactions')) {
            try { r[k] = typeof r[k] === 'string' ? JSON.parse(r[k]) : r[k]; } catch { /* ignore */ }
          }
        }
        const out: any = {};
        for (const k of Object.keys(r)) {
          const camel = k.replace(/_([a-z])/g, (_m, letter) => letter.toUpperCase());
          out[camel] = r[k];
          if (typeof out[camel] === 'string' && (
            camel === 'amount' || camel === 'paidAmount' || camel === 'missingAmount' ||
            camel === 'overpaidAmount' || camel === 'totalExpected' || camel === 'totalCollected' ||
            camel === 'totalMissing' || camel === 'matchedAmount' ||
            camel === 'totalTransactions' || camel === 'matchedTransactionsCount' ||
            camel === 'unmatchedTransactionsCount' || camel === 'suspiciousTransactionsCount' ||
            camel === 'totalStudents' || camel === 'paidFullCount' || camel === 'underpaidCount' ||
            camel === 'unpaidCount' || camel === 'overpaidCount' ||
            camel === 'pastedLinesCount')) {
            out[camel] = Number(out[camel]);
          }
          if (typeof out[camel] === 'string' && k.endsWith('_at')) {
            try {
              const d = new Date(out[camel]);
              if (!isNaN(d.getTime())) out[camel] = d.toISOString();
            } catch { /* ignore */ }
          }
        }
        return out as Reconciliation;
      });
    } catch { /* ignore */ }
    try {
      const pmRows = (await (await import('./src/data/db')).query(
        'SELECT * FROM payment_matches ORDER BY created_at DESC'
      )) as any[];
      paymentMatches = pmRows.map(row => {
        const out: any = {};
        for (const k of Object.keys(row)) {
          const camel = k.replace(/_([a-z])/g, (_m, letter) => letter.toUpperCase());
          out[camel] = row[k];
          if (camel === 'matchedAmount') out[camel] = Number(out[camel]);
          if (k.endsWith('_at')) {
            try {
              const d = new Date(out[camel]);
              if (!isNaN(d.getTime())) out[camel] = d.toISOString();
            } catch { /* ignore */ }
          }
        }
        return out as PaymentMatch;
      });
    } catch { /* ignore */ }

    const snapshot = {
      exported_at: new Date().toISOString(),
      collections,
      students,
      bank_transactions: bankTransactions,
      reconciliations,
      payment_matches: paymentMatches,
    };
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `vietqr-school-pay-backup-${timestamp}.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(snapshot, null, 2));
  } catch (err: any) {
    console.error('[Backup] Export failed:', err);
    res.status(500).json({ error: 'Không thể xuất file backup: ' + (err?.message || 'Lỗi không xác định') });
  }
});

app.post('/api/backup/import', upload.single('backup'), async (req, res) => {
  let parsed: any = null;
  let stats = { collections: 0, students: 0, bank_transactions: 0, reconciliations: 0, payment_matches: 0 };
  try {
    if (!req.file) return res.status(400).json({ error: 'Không tìm thấy file upload. Vui lòng chọn file backup (.json) trước khi khôi phục.' });
    if (req.file.size > 50 * 1024 * 1024) {
      return res.status(413).json({ error: `File quá lớn (${(req.file.size / 1024 / 1024).toFixed(2)} MB). Giới hạn cho phép là 50 MB.` });
    }
    const raw = req.file.buffer.toString('utf-8');
    try {
      parsed = JSON.parse(raw);
    } catch (e: any) {
      return res.status(400).json({
        error: 'File JSON không hợp lệ: ' + (e?.message || 'Không thể parse nội dung file'),
        tip: 'Hãy đảm bảo file backup có định dạng đúng được xuất từ hệ thống VietQR School Pay.'
      });
    }
    if (!parsed || typeof parsed !== 'object') {
      return res.status(400).json({ error: 'File backup sai định dạng: nội dung không phải object JSON.' });
    }
    if (!Array.isArray(parsed.collections)) {
      return res.status(400).json({ error: 'File backup thiếu mảng "collections".', tip: 'Cấu trúc file phải có: { collections, students }' });
    }
    if (!Array.isArray(parsed.students)) {
      return res.status(400).json({ error: 'File backup thiếu mảng "students".', tip: 'Cấu trúc file phải có: { collections, students }' });
    }
    if (parsed.collections.length === 0) {
      return res.status(400).json({ error: 'File backup không có đợt thu nào (mảng collections rỗng).' });
    }

    stats.collections = parsed.collections.length;
    stats.students = parsed.students.length;
    stats.bank_transactions = Array.isArray(parsed.bank_transactions) ? parsed.bank_transactions.length : 0;
    stats.reconciliations = Array.isArray(parsed.reconciliations) ? parsed.reconciliations.length : 0;
    stats.payment_matches = Array.isArray(parsed.payment_matches) ? parsed.payment_matches.length : 0;

    // Validate all students reference collection_id that exists in the backup
    const colIds = new Set(parsed.collections.map((c: any) => String(c.id)));
    const invalidStu = parsed.students.findIndex((s: any) => !colIds.has(String(s.collection_id)));
    if (invalidStu >= 0) {
      return res.status(400).json({
        error: `Học sinh #${invalidStu + 1} (${parsed.students[invalidStu].student_name || parsed.students[invalidStu].student_code}) tham chiếu collection_id="${parsed.students[invalidStu].collection_id}" không tồn tại trong danh sách đợt thu của file backup.`,
      });
    }

    // Fill default values for legacy backup (missing reconciliation fields)
    const normalizedCollections: Collection[] = [];
    for (let idx = 0; idx < parsed.collections.length; idx++) {
      const c = parsed.collections[idx];
      if (!c.id) c.id = `col_bak_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      c.created_at = toMysqlDatetime(c.created_at) || toMysqlDatetime(new Date().toISOString())!;
      if (!c.public_token) c.public_token = generatePublicToken();
      normalizedCollections.push(c as Collection);
    }

    const normalizedStudents: Student[] = parsed.students.map((s: any, idx: number): Student => {
      if (!s.id) s.id = `stu_bak_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      s.created_at = toMysqlDatetime(s.created_at) || toMysqlDatetime(new Date().toISOString())!;
      if (!s.amount) s.amount = 0;
      s.amount = Number(s.amount) || 0;
      if (s.is_paid === undefined) s.is_paid = false;
      if (!s.reconciliation_status) {
        if (s.is_paid) s.reconciliation_status = 'DA_NOP_DU';
        else s.reconciliation_status = 'CHUA_NOP';
      }
      if (s.paid_amount === undefined) s.paid_amount = s.is_paid ? s.amount : 0;
      else s.paid_amount = Number(s.paid_amount) || 0;
      if (s.missing_amount === undefined) {
        if (s.reconciliation_status === 'DA_NOP_DU' || s.reconciliation_status === 'NOP_THUA') s.missing_amount = 0;
        else if (s.reconciliation_status === 'NOP_THIEU') s.missing_amount = Math.max(0, s.amount - s.paid_amount);
        else s.missing_amount = s.amount;
      } else {
        s.missing_amount = Number(s.missing_amount) || 0;
      }
      if (s.overpaid_amount === undefined) {
        if (s.reconciliation_status === 'NOP_THUA') s.overpaid_amount = Math.max(0, s.paid_amount - s.amount);
        else s.overpaid_amount = 0;
      } else {
        s.overpaid_amount = Number(s.overpaid_amount) || 0;
      }
      return s as Student;
    });

    // Normalize extra tables
    const normalizedTx: BankTransaction[] = (parsed.bank_transactions || []).map((t: any, idx: number): BankTransaction => {
      if (!t.id) t.id = `tx_bak_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      t.created_at = toMysqlDatetime(t.created_at) || toMysqlDatetime(new Date().toISOString())!;
      t.transaction_date = toMysqlDate(t.transaction_date) || new Date().toISOString().slice(0, 10);
      t.amount = Number(t.amount) || 0;
      if (t.is_manual_match === undefined) t.is_manual_match = false;
      if (t.is_suspicious === undefined) t.is_suspicious = false;
      return t as BankTransaction;
    });

    const normalizedRecs: Reconciliation[] = (parsed.reconciliations || []).map((r: any, idx: number): Reconciliation => {
      if (!r.id) r.id = `rec_bak_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      r.uploaded_at = toMysqlDatetime(r.uploaded_at) || toMysqlDatetime(new Date().toISOString())!;
      r.total_transactions = Number(r.total_transactions) || 0;
      r.matched_transactions_count = Number(r.matched_transactions_count) || 0;
      r.unmatched_transactions_count = Number(r.unmatched_transactions_count) || 0;
      r.suspicious_transactions_count = Number(r.suspicious_transactions_count) || 0;
      r.total_expected = Number(r.total_expected) || 0;
      r.total_collected = Number(r.total_collected) || 0;
      r.total_missing = Number(r.total_missing) || 0;
      r.total_students = Number(r.total_students) || 0;
      r.paid_full_count = Number(r.paid_full_count) || 0;
      r.underpaid_count = Number(r.underpaid_count) || 0;
      r.unpaid_count = Number(r.unpaid_count) || 0;
      r.overpaid_count = Number(r.overpaid_count) || 0;
      if (!r.status) r.status = 'completed';
      if (!r.items) r.items = [];
      if (!r.unmatched_transactions) r.unmatched_transactions = [];
      if (!r.suspicious_transactions) r.suspicious_transactions = [];
      if (!r.unidentified_lines) r.unidentified_lines = [];
      return r as Reconciliation;
    });

    const normalizedPm: PaymentMatch[] = (parsed.payment_matches || []).map((m: any, idx: number): PaymentMatch => {
      if (!m.id) m.id = `pm_bak_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      m.created_at = toMysqlDatetime(m.created_at) || toMysqlDatetime(new Date().toISOString())!;
      m.matched_amount = Number(m.matched_amount) || 0;
      if (!m.match_type) m.match_type = 'exact';
      return m as PaymentMatch;
    });

    // Perform transaction-safe restore via MySQL connection
    let conn: any = null;
    try {
      conn = await getConnection();
    } catch (err: any) {
      return res.status(503).json({
        error: `Không kết nối được MySQL. Bạn có chắc MySQL đã chạy không?`,
        tip: 'Chạy `docker-compose up -d mysql` trước khi khôi phục. Hoặc kiểm tra DB_HOST, DB_PORT, DB_USER, DB_PASSWORD trong file .env.',
        detail: err?.message || 'MySQL connection refused',
      });
    }
    try {
      await conn.beginTransaction();

      // Disable FK checks temporarily to allow clean wipe
      try { await conn.query('SET FOREIGN_KEY_CHECKS = 0'); } catch { /* ignore */ }

      // Wipe all existing data in reverse dependency order
      await conn.query('DELETE FROM payment_matches');
      await conn.query('DELETE FROM bank_transactions');
      await conn.query('DELETE FROM reconciliations');
      await conn.query('DELETE FROM students');
      await conn.query('DELETE FROM collections');

      // Restore on the same connection/transaction to avoid self-locking between pooled connections.
      for (const col of normalizedCollections) {
        await conn.execute(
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
            col.created_at,
          ]
        );
      }

      for (const stu of normalizedStudents) {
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
            stu.paid_at || null,
            stu.created_at,
            stu.reconciliation_status || 'CHUA_NOP',
            stu.paid_amount || 0,
            stu.missing_amount !== undefined ? stu.missing_amount : stu.amount,
            stu.overpaid_amount || 0,
          ]
        );
      }

      for (const rec of normalizedRecs) {
        await conn.execute(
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
            rec.uploaded_at,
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

      for (const tx of normalizedTx) {
        await conn.execute(
          `INSERT INTO bank_transactions
             (id, reconciliation_id, collection_id, transaction_date, description, amount, sender_name, raw_data, created_at,
              matched_student_id, matched_student_name, matched_student_code, is_manual_match, is_suspicious, suspicious_reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            tx.id,
            tx.reconciliation_id || null,
            tx.collection_id,
            tx.transaction_date,
            tx.description,
            tx.amount,
            tx.sender_name || null,
            tx.raw_data ? JSON.stringify(tx.raw_data) : null,
            tx.created_at,
            tx.matched_student_id || null,
            tx.matched_student_name || null,
            tx.matched_student_code || null,
            tx.is_manual_match ? 1 : 0,
            tx.is_suspicious ? 1 : 0,
            tx.suspicious_reason || null,
          ]
        );
      }

      for (const match of normalizedPm) {
        await conn.execute(
          `INSERT INTO payment_matches (id, reconciliation_id, student_id, transaction_id, matched_amount, match_type, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            match.id,
            match.reconciliation_id,
            match.student_id,
            match.transaction_id,
            match.matched_amount,
            match.match_type,
            match.created_at,
          ]
        );
      }

      try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch { /* ignore */ }
      await conn.commit();

      console.log(`[Backup] Restored transactional OK: ${JSON.stringify(stats)}`);
      res.json({
        success: true,
        message: 'Đã khôi phục dữ liệu thành công (transaction-safe).',
        stats,
      });
    } catch (err: any) {
      try { await conn.rollback(); } catch { /* ignore */ }
      try { await conn.query('SET FOREIGN_KEY_CHECKS = 1'); } catch { /* ignore */ }
      let msg = 'Lỗi khi ghi dữ liệu vào MySQL: ' + (err?.message || 'Không xác định');
      if (err?.code === 'ER_DUP_ENTRY') {
        msg = 'Lỗi trùng khóa (duplicate key). File backup có dữ liệu bị trùng ID hoặc mã code/public_token với bản cũ: ' + (err?.message || '');
      } else if (err?.code === 'ER_NO_REFERENCED_ROW_2' || err?.code === 'ER_ROW_IS_REFERENCED_2') {
        msg = 'Lỗi khóa ngoại (foreign key). Dữ liệu tham chiếu không khớp: ' + (err?.message || '');
      } else if (err?.code === 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD' || err?.code === 'WARN_DATA_TRUNCATED') {
        msg = 'Lỗi kiểu dữ liệu hoặc quá dài: ' + (err?.message || '');
      }
      return res.status(422).json({ error: msg, detail: err?.sqlMessage || err?.message });
    } finally {
      try { if (conn) conn.release(); } catch { /* ignore */ }
    }
  } catch (err: any) {
    console.error('[Backup] Import top-level failed:', err);
    let msg = 'Lỗi khi khôi phục dữ liệu: ' + (err?.message || 'Không xác định');
    if (err?.code === 'ECONNREFUSED' || err?.message?.includes('ECONNREFUSED') || err?.message?.includes('connect ETIMEDOUT')) {
      msg = `Không kết nối được MySQL tại ${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 3306}. Hãy chạy MySQL trước (docker-compose up -d mysql).`;
    }
    if (err?.code === 'ER_ACCESS_DENIED_ERROR') {
      msg = 'MySQL từ chối xác thực. Kiểm tra DB_USER và DB_PASSWORD trong file .env.';
    }
    if (err?.code === 'ER_BAD_DB_ERROR') {
      msg = `Database "${process.env.DB_NAME || 'vietqr_schoolpay'}" không tồn tại. Chạy init.sql hoặc docker-compose up -d để khởi tạo schema.`;
    }
    res.status(500).json({ error: msg, detail: err?.message, code: err?.code });
  }
});

// ==========================================
// DASHBOARD STATS
// ==========================================
app.get('/api/stats', async (req, res) => {
  const collections = await getAllCollections();
  const students = await getAllStudents();
  const totalCollections = collections.length;
  const activeCollections = collections.filter(c => c.status === 'active').length;
  const totalStudents = students.length;
  const totalAmount = students.reduce((sum, s) => sum + (s.amount || 0), 0);

  let totalCollected = 0;
  for (const c of collections) {
    const colStudents = students.filter(s => s.collection_id === c.id);
    const latestRec = await getLatestReconciliation(c.id);
    if (latestRec) {
      totalCollected += latestRec.total_collected;
    } else {
      const manualPaidSum = colStudents.filter(s => s.is_paid).reduce((sum, s) => sum + (s.amount || 0), 0);
      totalCollected += manualPaidSum;
    }
  }
  const totalMissing = Math.max(0, totalAmount - totalCollected);

  res.json({ totalCollections, activeCollections, totalStudents, totalAmount, totalCollected, totalMissing });
});

// ==========================================
// COLLECTIONS
// ==========================================
app.get('/api/collections', async (req, res) => {
  const collections = await getAllCollections();
  const students = await getAllStudents();

  const enriched = [] as any[];
  for (const c of collections) {
    const colStudents = students.filter(s => s.collection_id === c.id);
    const total_amount = colStudents.reduce((sum, s) => sum + (s.amount || 0), 0);
    const latestRec = await getLatestReconciliation(c.id);
    let paid_count = 0, total_collected = 0, total_missing = total_amount;
    if (latestRec) {
      paid_count = latestRec.paid_full_count;
      total_collected = latestRec.total_collected;
      total_missing = latestRec.total_missing;
    } else {
      paid_count = colStudents.filter(s => s.is_paid).length;
      total_collected = colStudents.filter(s => s.is_paid).reduce((sum, s) => sum + (s.amount || 0), 0);
      total_missing = Math.max(0, total_amount - total_collected);
    }
    enriched.push({
      ...c,
      total_students: colStudents.length,
      total_amount,
      paid_students: paid_count,
      total_collected,
      total_missing,
      last_reconciliation_id: latestRec?.id,
      last_reconciliation_date: latestRec?.uploaded_at,
    });
  }
  enriched.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  res.json(enriched);
});

app.post('/api/collections', async (req, res) => {
  try {
    const { name, code, start_date, end_date, bank_code, bank_account, account_name, description, students = [] } = req.body;
    if (!name || !code || !bank_code || !bank_account || !account_name) {
      return res.status(400).json({ error: 'Thiếu thông tin bắt buộc (Tên đợt thu, Mã đợt thu, Ngân hàng, Số tài khoản, Tên chủ tài khoản)' });
    }
    const bank = findBank(bank_code);
    const bank_name = bank ? `${bank.shortName} - ${bank.name}` : bank_code;
    const bank_bin = bank?.bin;
    const collection_id = `col_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const public_token = generatePublicToken();

    const newCollection: Collection = {
      id: collection_id,
      name: name.trim(),
      code: code.trim().toUpperCase(),
      start_date: start_date || new Date().toISOString().slice(0, 10),
      end_date: end_date || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      status: 'active',
      bank_code: bank ? bank.code : bank_code,
      bank_name,
      bank_bin,
      bank_account: bank_account.trim(),
      account_name: account_name.trim().toUpperCase(),
      public_token,
      description: description || '',
      created_at: new Date().toISOString(),
    };
    await insertCollection(newCollection);

    const insertedStudents: Student[] = [];
    if (Array.isArray(students) && students.length > 0) {
      // Mã học sinh chỉ cần unique trong phạm vi 1 đợt thu (không phân biệt hoa/thường)
      const seenCodes = new Set<string>();
      const duplicateCodes: string[] = [];
      for (const s of students) {
        const code = String(s.student_code || '').trim().toUpperCase();
        if (!code) continue;
        if (seenCodes.has(code) && !duplicateCodes.includes(code)) duplicateCodes.push(code);
        seenCodes.add(code);
      }
      if (duplicateCodes.length > 0) {
        return res.status(400).json({
          error: `Mã học sinh bị trùng lặp trong danh sách: ${duplicateCodes.join(', ')}.`,
        });
      }

      students.forEach((s: any, idx: number) => {
        const studentCode = String(s.student_code || '').trim().toUpperCase();
        const paymentCode = String(s.payment_code || newCollection.code).trim().toUpperCase();
        const studentName = String(s.student_name || '').trim();
        const amount = Number(s.amount) || 0;
        const transferContent = generateTransferContent(studentCode, paymentCode);
        const vietqrLink = generateVietQrQuickLink({
          bankCode: newCollection.bank_code,
          bankAccount: newCollection.bank_account,
          accountName: newCollection.account_name,
          amount,
          transferContent,
          template: 'compact2',
        });
        const newStudent: Student = {
          id: `stu_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
          collection_id,
          student_name: studentName,
          student_code: studentCode,
          payment_code: paymentCode,
          amount,
          payment_content: transferContent,
          vietqr_link: vietqrLink,
          created_at: new Date().toISOString(),
          is_paid: false,
          reconciliation_status: 'CHUA_NOP',
          paid_amount: 0,
          missing_amount: amount,
          overpaid_amount: 0,
        };
        insertedStudents.push(newStudent);
      });
      for (const stu of insertedStudents) await insertStudent(stu);
    }

    res.status(201).json({
      success: true,
      collection: {
        ...newCollection,
        total_students: insertedStudents.length,
        total_amount: insertedStudents.reduce((sum, s) => sum + s.amount, 0),
      },
      students: insertedStudents,
    });
  } catch (err: any) {
    console.error('[API] Error creating collection:', err);
    res.status(500).json({ error: err.message || 'Lỗi server khi tạo đợt thu' });
  }
});

app.get('/api/collections/:id', async (req, res) => {
  const { id } = req.params;
  const collection = (await getCollectionById(id)) || (await getCollectionByPublicToken(id));
  if (!collection) return res.status(404).json({ error: 'Không tìm thấy đợt thu' });

  const students = await getStudentsByCollection(collection.id);
  const total_amount = students.reduce((sum, s) => sum + (s.amount || 0), 0);
  const latestRec = await getLatestReconciliation(collection.id);

  const enrichedStudents = students.map(s => {
    if (latestRec && latestRec.items) {
      const item = latestRec.items.find(i => i.student.id === s.id);
      if (item) {
        return {
          ...s,
          reconciliation_status: item.status,
          paid_amount: item.paid_amount,
          missing_amount: item.missing_amount,
          overpaid_amount: item.overpaid_amount,
          matched_transactions: item.matched_transactions,
          is_paid: item.status === 'DA_NOP_DU' || item.status === 'NOP_THUA',
        };
      }
    }
    return s;
  });

  res.json({
    collection: {
      ...collection,
      total_students: students.length,
      total_amount,
      paid_students: latestRec ? latestRec.paid_full_count : students.filter(s => s.is_paid).length,
      total_collected: latestRec ? latestRec.total_collected : students.filter(s => s.is_paid).reduce((sum, s) => sum + (s.amount || 0), 0),
      total_missing: latestRec ? latestRec.total_missing : total_amount - students.filter(s => s.is_paid).reduce((sum, s) => sum + (s.amount || 0), 0),
      last_reconciliation_id: latestRec?.id,
      last_reconciliation_date: latestRec?.uploaded_at,
    },
    students: enrichedStudents,
    latest_reconciliation: latestRec || null,
  });
});

app.patch('/api/collections/:id', async (req, res) => {
  const { id } = req.params;
  const existing = await getCollectionById(id);
  if (!existing) return res.status(404).json({ error: 'Không tìm thấy đợt thu' });

  const { status, name, code, start_date, end_date, bank_code, bank_account, account_name, description } = req.body;
  let bank_name = existing.bank_name;
  let bank_bin = existing.bank_bin;
  if (bank_code && bank_code !== existing.bank_code) {
    const bank = findBank(bank_code);
    bank_name = bank ? `${bank.shortName} - ${bank.name}` : bank_code;
    bank_bin = bank?.bin;
  }

  const updated: Collection = {
    ...existing,
    status: status !== undefined ? status : existing.status,
    name: name !== undefined ? name.trim() : existing.name,
    code: code !== undefined ? code.trim().toUpperCase() : existing.code,
    start_date: start_date || existing.start_date,
    end_date: end_date || existing.end_date,
    bank_code: bank_code || existing.bank_code,
    bank_name,
    bank_bin,
    bank_account: bank_account !== undefined ? bank_account.trim() : existing.bank_account,
    account_name: account_name !== undefined ? account_name.trim().toUpperCase() : existing.account_name,
    description: description !== undefined ? description : existing.description,
  };
  await updateCollection(id, updated);

  const bankChanged =
    bank_code !== undefined && bank_code !== existing.bank_code ||
    bank_account !== undefined && bank_account !== existing.bank_account ||
    account_name !== undefined && account_name !== existing.account_name;

  if (bankChanged) {
    const colStudents = await getStudentsByCollection(id);
    for (const s of colStudents) {
      const newLink = generateVietQrQuickLink({
        bankCode: updated.bank_code,
        bankAccount: updated.bank_account,
        accountName: updated.account_name,
        amount: s.amount,
        transferContent: s.payment_content,
        template: 'compact2',
      });
      await updateStudent(s.id, { vietqr_link: newLink });
    }
  }

  res.json({ success: true, collection: updated });
});

app.post('/api/collections/:id/regenerate-token', async (req, res) => {
  const { id } = req.params;
  const existing = await getCollectionById(id);
  if (!existing) return res.status(404).json({ error: 'Không tìm thấy đợt thu' });
  const newToken = generatePublicToken();
  await updateCollection(id, { public_token: newToken });
  const after = await getCollectionById(id);
  res.json({ success: true, public_token: newToken, collection: after });
});

app.delete('/api/collections/:id', async (req, res) => {
  const { id } = req.params;
  const removed = await deleteCollection(id);
  if (removed === 0) return res.status(404).json({ error: 'Không tìm thấy đợt thu' });
  res.json({ success: true, message: 'Đã xóa đợt thu thành công' });
});

// ==========================================
// STUDENTS
// ==========================================
app.post('/api/collections/:id/students', async (req, res) => {
  const { id } = req.params;
  const collection = await getCollectionById(id);
  if (!collection) return res.status(404).json({ error: 'Không tìm thấy đợt thu' });

  const { students = [], replace = false } = req.body;
  if (!Array.isArray(students) || students.length === 0) {
    return res.status(400).json({ error: 'Danh sách học sinh không hợp lệ hoặc trống.' });
  }

  // Mã học sinh chỉ cần unique trong phạm vi 1 đợt thu (không phân biệt hoa/thường)
  if (!replace) {
    const existingStudents = await getStudentsByCollection(id);
    const existingCodes = new Set(existingStudents.map(s => String(s.student_code || '').toUpperCase()));
    const seenCodes = new Set<string>();
    const duplicateCodes: string[] = [];
    for (const s of students) {
      const code = String(s.student_code || '').trim().toUpperCase();
      if (!code) continue;
      if (existingCodes.has(code) || seenCodes.has(code)) {
        if (!duplicateCodes.includes(code)) duplicateCodes.push(code);
      }
      seenCodes.add(code);
    }
    if (duplicateCodes.length > 0) {
      return res.status(400).json({
        error: `Mã học sinh đã tồn tại trong đợt thu này: ${duplicateCodes.join(', ')}. Mã học sinh chỉ cần unique trong 1 đợt thu — vui lòng dùng mã khác hoặc xóa học sinh cũ trước.`,
      });
    }
  }

  const added: Student[] = [];
  students.forEach((s: any, idx: number) => {
    const studentCode = String(s.student_code || '').trim().toUpperCase();
    // Mã thu tiền độc lập với mã đợt thu; mặc định theo mã đợt nếu không nhập
    const paymentCode = String(s.payment_code || collection.code).trim().toUpperCase();
    const studentName = String(s.student_name || '').trim();
    const amount = Number(s.amount) || 0;
    const transferContent = generateTransferContent(studentCode, paymentCode);
    const vietqrLink = generateVietQrQuickLink({
      bankCode: collection.bank_code,
      bankAccount: collection.bank_account,
      accountName: collection.account_name,
      amount,
      transferContent,
      template: 'compact2',
    });
    added.push({
      id: `stu_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
      collection_id: id,
      student_name: studentName,
      student_code: studentCode,
      payment_code: paymentCode,
      amount,
      payment_content: transferContent,
      vietqr_link: vietqrLink,
      created_at: new Date().toISOString(),
      is_paid: false,
      reconciliation_status: 'CHUA_NOP',
      paid_amount: 0,
      missing_amount: amount,
      overpaid_amount: 0,
    });
  });

  try {
    if (replace) {
      await replaceStudentsByCollection(id, added);
    } else {
      for (const stu of added) await insertStudent(stu);
    }
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'Có mã học sinh bị trùng trong đợt thu này. Vui lòng kiểm tra lại danh sách.' });
    }
    console.error('[API] Error adding students:', err);
    return res.status(500).json({ error: err.message || 'Lỗi server khi thêm học sinh' });
  }
  res.json({ success: true, count: added.length, students: added });
});

app.patch('/api/collections/:id/students/:studentId', async (req, res) => {
  try {
    const { id, studentId } = req.params;
    const collection = await getCollectionById(id);
    if (!collection) return res.status(404).json({ error: 'Không tìm thấy đợt thu' });

    const students = await getStudentsByCollection(id);
    const student = students.find(s => s.id === studentId);
    if (!student) return res.status(404).json({ error: 'Không tìm thấy học sinh' });

    const { student_name, student_code, payment_code, amount, paid_amount } = req.body;

    // Chế độ sửa thông tin học sinh — CHỈ cho phép với học sinh CHƯA NỘP tiền
    if (student_name !== undefined || student_code !== undefined || payment_code !== undefined || amount !== undefined) {
      const hasPaid =
        student.is_paid === true ||
        (student.paid_amount || 0) > 0 ||
        (!!student.reconciliation_status && student.reconciliation_status !== 'CHUA_NOP');
      if (hasPaid) {
        return res.status(400).json({
          error: 'Học sinh này đã nộp tiền (đủ/thiếu/thừa) nên không được sửa thông tin. Chỉ sửa được học sinh chưa nộp.',
        });
      }

      const newName = student_name !== undefined ? String(student_name).trim() : student.student_name;
      const newCode = student_code !== undefined ? String(student_code).trim().toUpperCase() : student.student_code;
      const newPayCode = payment_code !== undefined ? String(payment_code).trim().toUpperCase() : student.payment_code;
      const newAmount = amount !== undefined ? Number(amount) : Number(student.amount);

      if (!newName || !newCode || !newPayCode) {
        return res.status(400).json({ error: 'Tên học sinh, mã học sinh và mã thu tiền không được để trống.' });
      }
      if (isNaN(newAmount) || newAmount <= 0) {
        return res.status(400).json({ error: 'Số tiền không hợp lệ. Phải là số lớn hơn 0.' });
      }

      // Mã học sinh unique trong phạm vi đợt thu (bỏ chính học sinh đang sửa)
      const dup = students.find(
        s => s.id !== studentId && String(s.student_code || '').toUpperCase() === newCode.toUpperCase()
      );
      if (dup) {
        return res.status(400).json({ error: `Mã học sinh "${newCode}" đã tồn tại trong đợt thu này.` });
      }

      // Nội dung chuyển khoản = [Mã HS]-[Mã thu], mã thu độc lập với mã đợt thu
      const transferContent = generateTransferContent(newCode, newPayCode);
      const vietqrLink = generateVietQrQuickLink({
        bankCode: collection.bank_code,
        bankAccount: collection.bank_account,
        accountName: collection.account_name,
        amount: newAmount,
        transferContent,
        template: 'compact2',
      });

      await updateStudent(studentId, {
        student_name: newName,
        student_code: newCode,
        payment_code: newPayCode,
        amount: newAmount,
        payment_content: transferContent,
        vietqr_link: vietqrLink,
        paid_amount: 0,
        missing_amount: newAmount,
        overpaid_amount: 0,
      });

      const updated = (await getStudentsByCollection(id)).find(s => s.id === studentId);
      return res.json({ success: true, student: updated });
    }

    // Ghi nhận số tiền đã nộp — tự suy trạng thái: Chưa nộp / Nộp thiếu / Đã nộp đủ / Nộp thừa
    if (paid_amount !== undefined) {
      const paid = Math.max(0, Math.round(Number(paid_amount) || 0));
      const required = Number(student.amount) || 0;

      let status: Student['reconciliation_status'];
      let missing = 0;
      let overpaid = 0;
      if (paid <= 0) {
        status = 'CHUA_NOP';
        missing = required;
      } else if (paid < required) {
        status = 'NOP_THIEU';
        missing = required - paid;
      } else if (paid === required) {
        status = 'DA_NOP_DU';
      } else {
        status = 'NOP_THUA';
        overpaid = paid - required;
      }

      await updateStudent(studentId, {
        is_paid: status === 'DA_NOP_DU' || status === 'NOP_THUA',
        paid_at: paid > 0 ? (student.paid_at || new Date().toISOString()) : null,
        reconciliation_status: status,
        paid_amount: paid,
        missing_amount: missing,
        overpaid_amount: overpaid,
      });
      const updated = (await getStudentsByCollection(id)).find(s => s.id === studentId);
      return res.json({ success: true, student: updated });
    }

    return res.status(400).json({ error: 'Không có trường nào để cập nhật.' });
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'Mã học sinh bị trùng trong đợt thu này.' });
    }
    console.error('[API] Error updating student:', err);
    res.status(500).json({ error: err.message || 'Lỗi server khi cập nhật học sinh' });
  }
});

app.delete('/api/collections/:id/students/:studentId', async (req, res) => {
  const { id, studentId } = req.params;
  const removed = await deleteStudent(studentId, id);
  if (removed === 0) return res.status(404).json({ error: 'Không tìm thấy học sinh' });
  res.json({ success: true, message: 'Đã xóa học sinh' });
});

app.get('/api/students', async (req, res) => {
  const { search, collection_id } = req.query as any;
  let list = await getAllStudents();
  if (collection_id) list = list.filter(s => s.collection_id === collection_id);
  if (search) {
    const q = String(search).toLowerCase();
    list = list.filter(s =>
      s.student_name.toLowerCase().includes(q) ||
      s.student_code.toLowerCase().includes(q) ||
      (s.payment_content || '').toLowerCase().includes(q)
    );
  }
  const collections = await getAllCollections();
  const colMap = new Map(collections.map(c => [c.id, c]));
  const enriched = list.map(s => {
    const col = colMap.get(s.collection_id);
    return {
      ...s,
      collection_name: col?.name || 'Đợt thu',
      collection_code: col?.code || '',
      bank_name: col?.bank_name || '',
      bank_account: col?.bank_account || '',
      account_name: col?.account_name || '',
    };
  });
  res.json(enriched);
});

// ==========================================
// RECONCILIATION (ĐỐI SOÁT)
// ==========================================
app.post('/api/collections/:id/reconcile', async (req, res) => {
  try {
    const { id } = req.params;
    const { file_name, raw_transactions } = req.body;
    const collection = await getCollectionById(id);
    if (!collection) return res.status(404).json({ error: 'Không tìm thấy đợt thu' });
    if (!Array.isArray(raw_transactions) || raw_transactions.length === 0) {
      return res.status(400).json({ error: 'Danh sách giao dịch ngân hàng trống.' });
    }
    const students = await getStudentsByCollection(id);
    if (students.length === 0) {
      return res.status(400).json({ error: 'Đợt thu này chưa có học sinh nào để đối soát.' });
    }

    const reconciliationId = `rec_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const savedTransactions: BankTransaction[] = [];
    const paymentMatches: PaymentMatch[] = [];

    const parsedTransactions: BankTransaction[] = raw_transactions.map((tx: any, idx: number) => {
      const txId = `tx_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
      let amount = 0;
      if (typeof tx.amount === 'number') amount = tx.amount;
      else amount = Number(String(tx.amount || '').replace(/[,.\s₫đVNDvnd]/g, '')) || 0;
      return {
        id: txId,
        reconciliation_id: reconciliationId,
        collection_id: id,
        transaction_date: toMysqlDate(tx.transaction_date || tx.date) || new Date().toISOString().slice(0, 10),
        description: String(tx.description || tx.content || '').trim(),
        amount: Math.abs(amount),
        sender_name: tx.sender_name ? String(tx.sender_name).trim() : undefined,
        raw_data: tx.raw_data || null,
        created_at: new Date().toISOString(),
      };
    });

    const suspiciousTxMap = new Set<string>();
    parsedTransactions.forEach(tx => {
      const descUpper = tx.description.toUpperCase();
      const matchedPaymentContents = students.filter(s => descUpper.includes(s.payment_content.toUpperCase()));
      if (matchedPaymentContents.length > 1) {
        tx.is_suspicious = true;
        tx.suspicious_reason = `Giao dịch chứa ${matchedPaymentContents.length} mã thanh toán khác nhau (${matchedPaymentContents.map(s => s.payment_content).join(', ')})`;
        suspiciousTxMap.add(tx.id);
      }
    });

    const assignedTxIds = new Set<string>();
    const studentMatchMap = new Map<string, BankTransaction[]>();
    students.forEach(s => studentMatchMap.set(s.id, []));

    const sortedStudents = [...students].sort((a, b) => b.payment_content.length - a.payment_content.length);
    sortedStudents.forEach(student => {
      const paymentCode = student.payment_content.trim().toUpperCase();
      const normalizedPaymentCode = paymentCode.replace(/[\s\-_.]/g, '');
      const studentCode = student.student_code.trim().toUpperCase();
      const collectionCode = (collection.code || '').trim().toUpperCase();
      parsedTransactions.forEach(tx => {
        if (suspiciousTxMap.has(tx.id)) return;
        if (assignedTxIds.has(tx.id)) return;
        const descUpper = tx.description.toUpperCase();
        const descNormalized = descUpper.replace(/[\s\-_.]/g, '');
        const isMatch = (paymentCode.length > 0 && descUpper.includes(paymentCode))
          || (normalizedPaymentCode.length >= 3 && descNormalized.includes(normalizedPaymentCode))
          || (studentCode.length >= 3 && descUpper.includes(studentCode) && collectionCode.length >= 2 && descUpper.includes(collectionCode));
        if (isMatch) {
          studentMatchMap.get(student.id)?.push(tx);
          assignedTxIds.add(tx.id);
          tx.matched_student_id = student.id;
          tx.matched_student_name = student.student_name;
          tx.matched_student_code = student.student_code;
          paymentMatches.push({
            id: `match_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            reconciliation_id: reconciliationId,
            student_id: student.id,
            transaction_id: tx.id,
            matched_amount: tx.amount,
            match_type: 'exact',
            created_at: new Date().toISOString(),
          });
        }
      });
    });

    let paidFullCount = 0, underpaidCount = 0, unpaidCount = 0, overpaidCount = 0, totalCollected = 0, totalExpected = 0;
    const items: ReconciliationResultItem[] = students.map(student => {
      const matched = studentMatchMap.get(student.id) || [];
      const expected = student.amount;
      totalExpected += expected;
      const totalPaid = matched.reduce((sum, t) => sum + t.amount, 0);
      totalCollected += totalPaid;
      let status: 'DA_NOP_DU' | 'NOP_THIEU' | 'CHUA_NOP' | 'NOP_THUA' = 'CHUA_NOP';
      let missing = expected, overpaid = 0;
      if (matched.length === 0) { status = 'CHUA_NOP'; unpaidCount++; missing = expected; }
      else if (totalPaid === expected) { status = 'DA_NOP_DU'; paidFullCount++; missing = 0; }
      else if (totalPaid > expected) { status = 'NOP_THUA'; overpaidCount++; overpaid = totalPaid - expected; missing = 0; }
      else { status = 'NOP_THIEU'; underpaidCount++; missing = expected - totalPaid; }

      updateStudent(student.id, {
        reconciliation_status: status,
        paid_amount: totalPaid,
        missing_amount: missing,
        overpaid_amount: overpaid,
        is_paid: status === 'DA_NOP_DU' || status === 'NOP_THUA',
        paid_at: (status === 'DA_NOP_DU' || status === 'NOP_THUA') ? (matched[0]?.transaction_date || new Date().toISOString()) : student.paid_at,
      }).catch(err => console.error('[Reconcile] Update student failed:', err));

      return {
        student: { ...student, is_paid: status === 'DA_NOP_DU' || status === 'NOP_THUA' },
        status,
        expected_amount: expected,
        paid_amount: totalPaid,
        missing_amount: missing,
        overpaid_amount: overpaid,
        matched_transactions: matched,
      };
    });

    const unmatchedTransactions = parsedTransactions.filter(tx => !assignedTxIds.has(tx.id) && !tx.is_suspicious);
    const suspiciousTransactions = parsedTransactions.filter(tx => tx.is_suspicious);

    const reconciliation: Reconciliation = {
      id: reconciliationId,
      collection_id: id,
      file_name: file_name || 'Sao_Ke_Ngan_Hang.xlsx',
      uploaded_at: new Date().toISOString(),
      total_transactions: parsedTransactions.length,
      matched_transactions_count: assignedTxIds.size,
      unmatched_transactions_count: unmatchedTransactions.length,
      suspicious_transactions_count: suspiciousTransactions.length,
      total_expected: totalExpected,
      total_collected: totalCollected,
      total_missing: Math.max(0, totalExpected - totalCollected),
      total_students: students.length,
      paid_full_count: paidFullCount,
      underpaid_count: underpaidCount,
      unpaid_count: unpaidCount,
      overpaid_count: overpaidCount,
      status: 'completed',
      items,
      unmatched_transactions: unmatchedTransactions,
      suspicious_transactions: suspiciousTransactions,
    };

    await insertReconciliation(reconciliation);
    await insertBankTransactions(parsedTransactions);
    if (paymentMatches.length > 0) await insertPaymentMatches(paymentMatches);

    await updateCollection(id, {
      total_students: students.length,
      total_amount: totalExpected,
      paid_students: paidFullCount + overpaidCount,
      total_collected: totalCollected,
      total_missing: Math.max(0, totalExpected - totalCollected),
      last_reconciliation_id: reconciliationId,
      last_reconciliation_date: reconciliation.uploaded_at,
    });

    res.status(201).json({ success: true, reconciliation });
  } catch (err: any) {
    console.error('[API] Error in reconciliation:', err);
    res.status(500).json({ error: err.message || 'Lỗi xử lý đối soát ngân hàng' });
  }
});

// ==========================================
// RECONCILE-PASTE
// ==========================================
app.post('/api/collections/:id/reconcile-paste', async (req, res) => {
  try {
    const { id } = req.params;
    const { raw_text } = req.body;
    const collection = await getCollectionById(id);
    if (!collection) return res.status(404).json({ error: 'Không tìm thấy đợt thu' });
    if (typeof raw_text !== 'string' || !raw_text.trim()) {
      return res.status(400).json({ error: 'Vui lòng dán ít nhất 1 dòng nội dung chuyển khoản.' });
    }
    const students = await getStudentsByCollection(id);
    if (students.length === 0) {
      return res.status(400).json({ error: 'Đợt thu này chưa có học sinh nào để đối soát.' });
    }

    const allLines = raw_text.split(/\r?\n/);
    const validLines = allLines.map(l => l.trim()).filter(l => l.length > 0);
    if (validLines.length === 0) return res.status(400).json({ error: 'Dữ liệu dán không có dòng nội dung hợp lệ.' });

    const reconciliationId = `rec_paste_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const studentMatchedAmounts = new Map<string, { lines: string[]; totalAmount: number }>();
    const matchedLineIndices = new Set<number>();
    students.forEach(student => studentMatchedAmounts.set(student.id, { lines: [], totalAmount: 0 }));

    function extractAmountFromPastedLine(line: string, paymentContent: string, defaultAmount: number): number {
      try {
        const regex = new RegExp(paymentContent.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'), 'i');
        const remaining = line.replace(regex, ' ').trim();
        if (!remaining) return defaultAmount;
        const clean = remaining.replace(/\b(VND|VNĐ|vnd|vnđ|d|đ|dong|đồng)\b/gi, ' ');
        const matches = clean.match(/(?:\d{1,3}(?:[.,]\d{3})+|\d+)/g);
        if (matches && matches.length > 0) {
          for (let i = matches.length - 1; i >= 0; i--) {
            const rawNum = matches[i].replace(/[.,]/g, '');
            const parsed = parseInt(rawNum, 10);
            if (!isNaN(parsed) && parsed > 0) return parsed;
          }
        }
      } catch { /* ignore */ }
      return defaultAmount;
    }

    const sortedStudents = [...students].sort((a, b) => b.payment_content.length - a.payment_content.length);
    sortedStudents.forEach(student => {
      const targetCode = student.payment_content.trim().toUpperCase();
      validLines.forEach((line, lineIdx) => {
        if (line.toUpperCase().includes(targetCode)) {
          const entry = studentMatchedAmounts.get(student.id)!;
          entry.lines.push(line);
          const lineAmount = extractAmountFromPastedLine(line, student.payment_content, student.amount);
          entry.totalAmount += lineAmount;
          matchedLineIndices.add(lineIdx);
        }
      });
    });

    const unidentifiedLines: string[] = [];
    validLines.forEach((line, lineIdx) => { if (!matchedLineIndices.has(lineIdx)) unidentifiedLines.push(line); });

    let paidFullCount = 0, underpaidCount = 0, unpaidCount = 0, overpaidCount = 0, totalCollected = 0, totalExpected = 0;
    const items: ReconciliationResultItem[] = students.map(student => {
      const matchData = studentMatchedAmounts.get(student.id) || { lines: [], totalAmount: 0 };
      const matchedLines = matchData.lines;
      const totalPaid = matchData.totalAmount;
      const expected = student.amount;
      totalExpected += expected;
      totalCollected += totalPaid;
      let status: 'DA_NOP_DU' | 'NOP_THIEU' | 'CHUA_NOP' | 'NOP_THUA' = 'CHUA_NOP';
      let missingAmount = expected, overpaidAmount = 0;
      if (totalPaid === 0) { status = 'CHUA_NOP'; unpaidCount++; missingAmount = expected; }
      else if (totalPaid === expected) { status = 'DA_NOP_DU'; paidFullCount++; missingAmount = 0; }
      else if (totalPaid > expected) { status = 'NOP_THUA'; overpaidCount++; missingAmount = 0; overpaidAmount = totalPaid - expected; }
      else { status = 'NOP_THIEU'; underpaidCount++; missingAmount = expected - totalPaid; }
      const isPaid = status === 'DA_NOP_DU' || status === 'NOP_THUA';

      updateStudent(student.id, {
        is_paid: isPaid,
        reconciliation_status: status,
        paid_amount: totalPaid,
        missing_amount: missingAmount,
        overpaid_amount: overpaidAmount,
        paid_at: totalPaid > 0 ? (student.paid_at || new Date().toISOString()) : student.paid_at,
      }).catch(err => console.error('[RecPaste] Update student failed:', err));

      return {
        student: { ...student, is_paid: isPaid },
        status,
        expected_amount: expected,
        paid_amount: totalPaid,
        missing_amount: missingAmount,
        overpaid_amount: overpaidAmount,
        occurrences_count: matchedLines.length,
        matched_lines: matchedLines,
        matched_transactions: [],
      };
    });

    const reconciliation: Reconciliation = {
      id: reconciliationId,
      collection_id: id,
      file_name: 'Dán nội dung chuyển khoản',
      method: 'paste',
      uploaded_at: new Date().toISOString(),
      total_transactions: validLines.length,
      pasted_lines_count: validLines.length,
      matched_transactions_count: validLines.length - unidentifiedLines.length,
      unmatched_transactions_count: unidentifiedLines.length,
      suspicious_transactions_count: 0,
      total_expected: totalExpected,
      total_collected: totalCollected,
      total_missing: Math.max(0, totalExpected - totalCollected),
      total_students: students.length,
      paid_full_count: paidFullCount,
      underpaid_count: underpaidCount,
      unpaid_count: unpaidCount,
      overpaid_count: overpaidCount,
      status: 'completed',
      unidentified_lines: unidentifiedLines,
      raw_text,
      items,
      unmatched_transactions: [],
      suspicious_transactions: [],
    };

    await insertReconciliation(reconciliation);

    await updateCollection(id, {
      total_students: students.length,
      total_amount: totalExpected,
      paid_students: paidFullCount + overpaidCount,
      total_collected: totalCollected,
      total_missing: Math.max(0, totalExpected - totalCollected),
      last_reconciliation_id: reconciliationId,
      last_reconciliation_date: reconciliation.uploaded_at,
    });

    res.status(201).json({ success: true, reconciliation });
  } catch (err: any) {
    console.error('[API] Error in reconcile-paste:', err);
    res.status(500).json({ error: err.message || 'Lỗi xử lý đối soát nội dung chuyển khoản' });
  }
});

app.get('/api/collections/:id/reconciliations', async (req, res) => {
  const { id } = req.params;
  const history = await getReconciliationHistory(id);
  res.json(history);
});

app.get('/api/collections/:id/reconciliations/:recId', async (req, res) => {
  const { id, recId } = req.params;
  const rec = await getReconciliation(recId, id);
  if (!rec) return res.status(404).json({ error: 'Không tìm thấy phiên đối soát' });
  res.json(rec);
});

app.post('/api/collections/:id/reconciliations/:recId/manual-match', async (req, res) => {
  const { id, recId } = req.params;
  const { transaction_id, student_id } = req.body;

  const rec = await getReconciliation(recId, id);
  if (!rec) return res.status(404).json({ error: 'Không tìm thấy phiên đối soát' });
  const student = await getStudentByCodeInCollection(id, '') || (await getStudentsByCollection(id)).find(s => s.id === student_id);
  if (!student) return res.status(404).json({ error: 'Không tìm thấy học sinh' });
  const tx = await getBankTransaction(transaction_id);
  if (!tx) return res.status(404).json({ error: 'Không tìm thấy giao dịch ngân hàng' });

  await updateBankTransaction(transaction_id, {
    matched_student_id: student.id,
    matched_student_name: student.student_name,
    matched_student_code: student.student_code,
    is_manual_match: true,
  });
  await insertPaymentMatches([{
    id: `match_manual_${Date.now()}`,
    reconciliation_id: recId,
    student_id: student.id,
    transaction_id,
    matched_amount: tx.amount,
    match_type: 'manual',
    created_at: new Date().toISOString(),
  }]);

  if (rec.unmatched_transactions) {
    rec.unmatched_transactions = rec.unmatched_transactions.filter(t => t.id !== transaction_id);
    rec.unmatched_transactions_count = rec.unmatched_transactions.length;
    rec.matched_transactions_count++;
  }

  if (rec.items) {
    const item = rec.items.find(i => i.student.id === student.id);
    if (item) {
      item.matched_transactions.push(tx);
      item.paid_amount += tx.amount;
      if (item.paid_amount >= item.expected_amount) {
        if (item.paid_amount === item.expected_amount) item.status = 'DA_NOP_DU';
        else { item.status = 'NOP_THUA'; item.overpaid_amount = item.paid_amount - item.expected_amount; }
        item.missing_amount = 0;
      } else {
        item.status = 'NOP_THIEU';
        item.missing_amount = item.expected_amount - item.paid_amount;
      }
      await updateStudent(student.id, {
        reconciliation_status: item.status,
        paid_amount: item.paid_amount,
        missing_amount: item.missing_amount,
        is_paid: item.status === 'DA_NOP_DU' || item.status === 'NOP_THUA',
      });
    }
    rec.paid_full_count = rec.items.filter(i => i.status === 'DA_NOP_DU').length;
    rec.underpaid_count = rec.items.filter(i => i.status === 'NOP_THIEU').length;
    rec.unpaid_count = rec.items.filter(i => i.status === 'CHUA_NOP').length;
    rec.overpaid_count = rec.items.filter(i => i.status === 'NOP_THUA').length;
    rec.total_collected = rec.items.reduce((sum, i) => sum + i.paid_amount, 0);
    rec.total_missing = Math.max(0, rec.total_expected - rec.total_collected);
  }

  await updateReconciliation(recId, {
    unmatched_transactions: rec.unmatched_transactions,
    unmatched_transactions_count: rec.unmatched_transactions_count,
    matched_transactions_count: rec.matched_transactions_count,
    paid_full_count: rec.paid_full_count,
    underpaid_count: rec.underpaid_count,
    unpaid_count: rec.unpaid_count,
    overpaid_count: rec.overpaid_count,
    total_collected: rec.total_collected,
    total_missing: rec.total_missing,
    items: rec.items,
  });

  res.json({ success: true, reconciliation: rec });
});

// ==========================================
// PUBLIC PARENT LOOKUP ENDPOINTS
// ==========================================
const publicLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { success: false, error: 'RATE_LIMITED', message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau 1 phút.' },
});

app.get('/api/public/collection/:token', publicLimiter, async (req, res) => {
  const { token } = req.params;
  if (!token) return res.status(400).json({ error: 'Thiếu mã đợt thu' });
  const collection = await getCollectionByPublicToken(token);
  if (!collection) {
    return res.status(404).json({
      success: false, error: 'COLLECTION_NOT_FOUND',
      message: 'Đợt thu không tồn tại hoặc link không đúng.',
    });
  }
  res.json({
    success: true,
    collection: {
      name: collection.name,
      code: collection.code,
      status: collection.status,
      start_date: collection.start_date,
      end_date: collection.end_date,
      public_token: collection.public_token,
      description: collection.description,
      bank_name: collection.bank_name,
      account_name: collection.account_name,
    },
  });
});

app.post('/api/public/lookup', publicLimiter, async (req, res) => {
  const { publicToken, studentCode } = req.body;
  if (!publicToken || !studentCode) {
    return res.status(400).json({ success: false, error: 'MISSING_PARAMS', message: 'Vui lòng nhập đầy đủ thông tin mã học sinh.' });
  }
  const cleanToken = String(publicToken).trim().toUpperCase();
  const cleanStudentCode = String(studentCode).trim().toUpperCase();
  const collection = await getCollectionByPublicToken(cleanToken);
  if (!collection) {
    return res.status(404).json({
      success: false, error: 'COLLECTION_NOT_FOUND',
      message: 'Đợt thu không tồn tại hoặc link truy cập đã hết hiệu lực.',
    });
  }
  if (collection.status === 'closed') {
    return res.status(400).json({
      success: false, error: 'COLLECTION_CLOSED',
      message: 'Đợt thu này đã kết thúc. Vui lòng liên hệ nhà trường hoặc giáo viên chủ nhiệm nếu cần hỗ trợ.',
    });
  }
  const student = await getStudentByCodeInCollection(collection.id, cleanStudentCode);
  if (!student) {
    return res.status(404).json({
      success: false, error: 'STUDENT_NOT_FOUND',
      message: 'Không tìm thấy mã học sinh. Vui lòng kiểm tra lại chính xác mã đã được nhà trường cung cấp.',
    });
  }
  res.json({
    success: true,
    collection: {
      name: collection.name,
      code: collection.code,
      status: collection.status,
      bank_code: collection.bank_code,
      bank_name: collection.bank_name,
      bank_account: collection.bank_account,
      account_name: collection.account_name,
    },
    student: {
      student_name: student.student_name,
      student_code: student.student_code,
      payment_code: student.payment_code,
      amount: student.amount,
      payment_content: student.payment_content,
      vietqr_link: student.vietqr_link,
    },
  });
});

// Danh sách trạng thái đóng tiền của CẢ ĐỢT THU cho phụ huynh — CHỈ ĐỌC,
// không kèm thông tin thanh toán (QR/STK) và vẫn xem được khi đợt thu đã đóng.
app.get('/api/public/status/:token', publicLimiter, async (req, res) => {
  const { token } = req.params;
  if (!token) return res.status(400).json({ error: 'Thiếu mã đợt thu' });
  const collection = await getCollectionByPublicToken(String(token).trim().toUpperCase());
  if (!collection) {
    return res.status(404).json({
      success: false, error: 'COLLECTION_NOT_FOUND',
      message: 'Đợt thu không tồn tại hoặc link truy cập đã hết hiệu lực.',
    });
  }
  const students = await getStudentsByCollection(collection.id);
  res.json({
    success: true,
    collection: {
      name: collection.name,
      code: collection.code,
      status: collection.status,
      end_date: collection.end_date,
    },
    students: students.map((s: any) => ({
      student_name: s.student_name,
      student_code: s.student_code,
      amount: Number(s.amount),
      is_paid: !!s.is_paid,
      paid_amount: Number(s.paid_amount || 0),
      missing_amount: Number(s.missing_amount ?? s.amount),
      overpaid_amount: Number(s.overpaid_amount || 0),
      reconciliation_status: s.reconciliation_status || (s.is_paid ? 'DA_NOP_DU' : 'CHUA_NOP'),
    })),
  });
});

// ==========================================
// VITE / STATIC SERVING & START
// ==========================================
async function startServer() {
  try {
    await initializeDatabase();
  } catch (err: any) {
    console.warn('[DB] Initialize warning:', err.message);
  }

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VietQR School Pay server running on http://localhost:${PORT}`);
  });
}

startServer();
