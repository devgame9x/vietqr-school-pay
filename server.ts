import express from 'express';
import path from 'path';
import fs from 'fs';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { VIETNAMESE_BANKS, findBank } from './src/data/banks';
import { INITIAL_COLLECTIONS, INITIAL_STUDENTS } from './src/data/sampleData';
import { Collection, Student, BankTransaction, Reconciliation, PaymentMatch, ReconciliationResultItem } from './src/types';
import { generateTransferContent, generateVietQrQuickLink, generatePublicToken } from './src/utils/vietqr';

const PORT = Number(process.env.PORT) || 3000;
const DB_FILE = path.join(process.cwd(), 'data', 'database.json');

// In-memory + disk persistent storage
interface DatabaseSchema {
  collections: Collection[];
  students: Student[];
  bank_transactions: BankTransaction[];
  reconciliations: Reconciliation[];
  payment_matches: PaymentMatch[];
}

let db: DatabaseSchema = {
  collections: [...INITIAL_COLLECTIONS],
  students: [...INITIAL_STUDENTS],
  bank_transactions: [],
  reconciliations: [],
  payment_matches: [],
};

function ensureDataDir(): void {
  const dir = path.dirname(DB_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadDatabase(): void {
  try {
    ensureDataDir();
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.collections) && Array.isArray(parsed.students)) {
        db = {
          collections: parsed.collections || [],
          students: parsed.students || [],
          bank_transactions: parsed.bank_transactions || [],
          reconciliations: parsed.reconciliations || [],
          payment_matches: parsed.payment_matches || [],
        };
        console.log(`[DB] Loaded ${db.collections.length} collections, ${db.students.length} students, ${db.reconciliations.length} reconciliations from ${DB_FILE}`);
        return;
      }
    }
  } catch (err) {
    console.error('[DB] Failed to load database file, using defaults', err);
  }
  // Initialize with samples
  saveDatabase();
}

function saveDatabase(): void {
  try {
    ensureDataDir();
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
  } catch (err) {
    console.error('[DB] Failed to save database file', err);
  }
}

loadDatabase();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));
  app.use(express.urlencoded({ extended: true, limit: '20mb' }));

  // ==========================================
  // API ROUTES
  // ==========================================

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // Banks list
  app.get('/api/banks', (req, res) => {
    res.json(VIETNAMESE_BANKS);
  });

  // Reset demo data
  app.post('/api/reset-demo', (req, res) => {
    db = {
      collections: JSON.parse(JSON.stringify(INITIAL_COLLECTIONS)),
      students: JSON.parse(JSON.stringify(INITIAL_STUDENTS)),
      bank_transactions: [],
      reconciliations: [],
      payment_matches: [],
    };
    saveDatabase();
    res.json({ success: true, message: 'Đã khôi phục dữ liệu mẫu thành công!' });
  });

  // ==========================================
  // DATABASE BACKUP / RESTORE
  // ==========================================
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
  });

  // Export: download database.json (snapshot current state)
  app.get('/api/backup/export', (req, res) => {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `vietqr-school-pay-backup-${timestamp}.json`;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(JSON.stringify(db, null, 2));
    } catch (err: any) {
      console.error('[Backup] Export failed:', err);
      res.status(500).json({ error: 'Không thể xuất file backup.' });
    }
  });

  // Import: restore database.json from uploaded file (overwrites current data)
  app.post('/api/backup/import', upload.single('backup'), (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Không tìm thấy file upload.' });
      }

      const raw = req.file.buffer.toString('utf-8');
      let parsed: any;
      try {
        parsed = JSON.parse(raw);
      } catch (e) {
        return res.status(400).json({ error: 'File không phải JSON hợp lệ.' });
      }

      // Validate required arrays
      if (!Array.isArray(parsed.collections) || !Array.isArray(parsed.students)) {
        return res.status(400).json({ error: 'File backup sai cấu trúc: thiếu collections hoặc students.' });
      }

      db = {
        collections: parsed.collections,
        students: parsed.students,
        bank_transactions: parsed.bank_transactions || [],
        reconciliations: parsed.reconciliations || [],
        payment_matches: parsed.payment_matches || [],
      };
      saveDatabase();

      console.log(`[Backup] Restored: ${db.collections.length} collections, ${db.students.length} students, ${db.reconciliations.length} reconciliations`);
      res.json({
        success: true,
        message: 'Đã khôi phục dữ liệu thành công.',
        stats: {
          collections: db.collections.length,
          students: db.students.length,
          reconciliations: db.reconciliations.length,
        },
      });
    } catch (err: any) {
      console.error('[Backup] Import failed:', err);
      res.status(500).json({ error: err.message || 'Lỗi khi khôi phục dữ liệu.' });
    }
  });

  // Dashboard Stats
  app.get('/api/stats', (req, res) => {
    const totalCollections = db.collections.length;
    const activeCollections = db.collections.filter(c => c.status === 'active').length;
    const totalStudents = db.students.length;
    const totalAmount = db.students.reduce((sum, s) => sum + (s.amount || 0), 0);
    
    // Calculate total collected and missing across all collections
    let totalCollected = 0;
    db.collections.forEach(c => {
      const colStudents = db.students.filter(s => s.collection_id === c.id);
      const latestRec = db.reconciliations
        .filter(r => r.collection_id === c.id)
        .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime())[0];

      if (latestRec) {
        totalCollected += latestRec.total_collected;
      } else {
        // Fallback to manual marked paid students
        const manualPaidSum = colStudents.filter(s => s.is_paid).reduce((sum, s) => sum + s.amount, 0);
        totalCollected += manualPaidSum;
      }
    });

    const totalMissing = Math.max(0, totalAmount - totalCollected);

    res.json({
      totalCollections,
      activeCollections,
      totalStudents,
      totalAmount,
      totalCollected,
      totalMissing,
    });
  });

  // Get all collections with enriched stats
  app.get('/api/collections', (req, res) => {
    const enrichedCollections = db.collections.map(c => {
      const colStudents = db.students.filter(s => s.collection_id === c.id);
      const total_amount = colStudents.reduce((sum, s) => sum + (s.amount || 0), 0);

      // Check for latest reconciliation
      const latestRec = db.reconciliations
        .filter(r => r.collection_id === c.id)
        .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime())[0];

      let paid_count = 0;
      let total_collected = 0;
      let total_missing = total_amount;

      if (latestRec) {
        paid_count = latestRec.paid_full_count;
        total_collected = latestRec.total_collected;
        total_missing = latestRec.total_missing;
      } else {
        paid_count = colStudents.filter(s => s.is_paid).length;
        total_collected = colStudents.filter(s => s.is_paid).reduce((sum, s) => sum + s.amount, 0);
        total_missing = Math.max(0, total_amount - total_collected);
      }

      return {
        ...c,
        total_students: colStudents.length,
        total_amount,
        paid_students: paid_count,
        total_collected,
        total_missing,
        last_reconciliation_id: latestRec?.id,
        last_reconciliation_date: latestRec?.uploaded_at,
      };
    });

    // Sort newest first
    enrichedCollections.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    res.json(enrichedCollections);
  });

  // Create new collection (with optional initial students)
  app.post('/api/collections', (req, res) => {
    try {
      const {
        name,
        code,
        start_date,
        end_date,
        bank_code,
        bank_account,
        account_name,
        description,
        students = [],
      } = req.body;

      if (!name || !code || !bank_code || !bank_account || !account_name) {
        return res.status(400).json({
          error: 'Thiếu thông tin bắt buộc (Tên đợt thu, Mã đợt thu, Ngân hàng, Số tài khoản, Tên chủ tài khoản)',
        });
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

      db.collections.unshift(newCollection);

      // Process students if provided
      const insertedStudents: Student[] = [];
      if (Array.isArray(students) && students.length > 0) {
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
          };

          db.students.push(newStudent);
          insertedStudents.push(newStudent);
        });
      }

      saveDatabase();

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

  // Get single collection with students and latest reconciliation info
  app.get('/api/collections/:id', (req, res) => {
    const { id } = req.params;
    const collection = db.collections.find(c => c.id === id || c.public_token === id);
    if (!collection) {
      return res.status(404).json({ error: 'Không tìm thấy đợt thu' });
    }

    const students = db.students.filter(s => s.collection_id === collection.id);
    const total_amount = students.reduce((sum, s) => sum + (s.amount || 0), 0);

    // Latest reconciliation
    const latestRec = db.reconciliations
      .filter(r => r.collection_id === collection.id)
      .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime())[0];

    // Build enriched students with reconciliation matching history if available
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
        total_collected: latestRec ? latestRec.total_collected : students.filter(s => s.is_paid).reduce((sum, s) => sum + s.amount, 0),
        total_missing: latestRec ? latestRec.total_missing : total_amount - students.filter(s => s.is_paid).reduce((sum, s) => sum + s.amount, 0),
        last_reconciliation_id: latestRec?.id,
        last_reconciliation_date: latestRec?.uploaded_at,
      },
      students: enrichedStudents,
      latest_reconciliation: latestRec || null,
    });
  });

  // Update collection details or status
  app.patch('/api/collections/:id', (req, res) => {
    const { id } = req.params;
    const index = db.collections.findIndex(c => c.id === id);
    if (index === -1) {
      return res.status(404).json({ error: 'Không tìm thấy đợt thu' });
    }

    const existing = db.collections[index];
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

    // If bank info changed, refresh all student VietQR links
    if (
      bank_code !== existing.bank_code ||
      bank_account !== existing.bank_account ||
      account_name !== existing.account_name
    ) {
      db.students.forEach(s => {
        if (s.collection_id === existing.id) {
          s.vietqr_link = generateVietQrQuickLink({
            bankCode: updated.bank_code,
            bankAccount: updated.bank_account,
            accountName: updated.account_name,
            amount: s.amount,
            transferContent: s.payment_content,
            template: 'compact2',
          });
        }
      });
    }

    db.collections[index] = updated;
    saveDatabase();

    res.json({ success: true, collection: updated });
  });

  // Regenerate public token for collection
  app.post('/api/collections/:id/regenerate-token', (req, res) => {
    const { id } = req.params;
    const index = db.collections.findIndex(c => c.id === id);
    if (index === -1) {
      return res.status(404).json({ error: 'Không tìm thấy đợt thu' });
    }

    const newToken = generatePublicToken();
    db.collections[index].public_token = newToken;
    saveDatabase();

    res.json({ success: true, public_token: newToken, collection: db.collections[index] });
  });

  // Delete collection and its students & reconciliations
  app.delete('/api/collections/:id', (req, res) => {
    const { id } = req.params;
    const initialLen = db.collections.length;
    db.collections = db.collections.filter(c => c.id !== id);

    if (db.collections.length === initialLen) {
      return res.status(404).json({ error: 'Không tìm thấy đợt thu' });
    }

    // Delete associated records (including nested payment_matches via reconciliations)
    db.students = db.students.filter(s => s.collection_id !== id);
    db.bank_transactions = db.bank_transactions.filter(t => t.collection_id !== id);
    const recIdsToDelete = new Set(
      db.reconciliations.filter(r => r.collection_id === id).map(r => r.id)
    );
    db.reconciliations = db.reconciliations.filter(r => r.collection_id !== id);
    db.payment_matches = db.payment_matches.filter(m => !recIdsToDelete.has(m.reconciliation_id));
    saveDatabase();

    res.json({ success: true, message: 'Đã xóa đợt thu thành công' });
  });

  // Bulk add/replace students in collection
  app.post('/api/collections/:id/students', (req, res) => {
    const { id } = req.params;
    const collection = db.collections.find(c => c.id === id);
    if (!collection) {
      return res.status(404).json({ error: 'Không tìm thấy đợt thu' });
    }

    const { students = [], replace = false } = req.body;
    if (!Array.isArray(students) || students.length === 0) {
      return res.status(400).json({ error: 'Danh sách học sinh không hợp lệ hoặc trống.' });
    }

    if (replace) {
      db.students = db.students.filter(s => s.collection_id !== id);
    }

    const added: Student[] = [];
    students.forEach((s: any, idx: number) => {
      const studentCode = String(s.student_code || '').trim().toUpperCase();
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

      const newStudent: Student = {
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
      };

      db.students.push(newStudent);
      added.push(newStudent);
    });

    saveDatabase();
    res.json({ success: true, count: added.length, students: added });
  });

  // Delete single student
  app.delete('/api/collections/:id/students/:studentId', (req, res) => {
    const { id, studentId } = req.params;
    const initialLen = db.students.length;
    db.students = db.students.filter(s => !(s.id === studentId && s.collection_id === id));

    if (db.students.length === initialLen) {
      return res.status(404).json({ error: 'Không tìm thấy học sinh' });
    }

    saveDatabase();
    res.json({ success: true, message: 'Đã xóa học sinh' });
  });

  // All students for Admin table
  app.get('/api/students', (req, res) => {
    const { search, collection_id } = req.query;
    let list = [...db.students];

    if (collection_id) {
      list = list.filter(s => s.collection_id === collection_id);
    }

    if (search) {
      const q = String(search).toLowerCase();
      list = list.filter(
        s =>
          s.student_name.toLowerCase().includes(q) ||
          s.student_code.toLowerCase().includes(q) ||
          s.payment_content.toLowerCase().includes(q)
      );
    }

    // Attach collection info and reconciliation status
    const enriched = list.map(s => {
      const col = db.collections.find(c => c.id === s.collection_id);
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

  // =========================================================================
  // CORE RECONCILIATION API (ĐỐI SOÁT TỰ ĐỘNG GIAO DỊCH NGÂN HÀNG)
  // =========================================================================

  // Run reconciliation for a collection
  app.post('/api/collections/:id/reconcile', (req, res) => {
    try {
      const { id } = req.params;
      const { file_name, raw_transactions } = req.body;

      const collection = db.collections.find(c => c.id === id);
      if (!collection) {
        return res.status(404).json({ error: 'Không tìm thấy đợt thu' });
      }

      if (!Array.isArray(raw_transactions) || raw_transactions.length === 0) {
        return res.status(400).json({ error: 'Danh sách giao dịch ngân hàng trống.' });
      }

      const students = db.students.filter(s => s.collection_id === id);
      if (students.length === 0) {
        return res.status(400).json({ error: 'Đợt thu này chưa có học sinh nào để đối soát.' });
      }

      const reconciliationId = `rec_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const savedTransactions: BankTransaction[] = [];
      const paymentMatches: PaymentMatch[] = [];

      // Step 1: Preprocess bank transactions
      const parsedTransactions: BankTransaction[] = raw_transactions.map((tx: any, idx: number) => {
        const txId = `tx_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
        let amount = 0;
        if (typeof tx.amount === 'number') {
          amount = tx.amount;
        } else {
          amount = Number(String(tx.amount || '').replace(/[,.\s₫đVNDvnd]/g, '')) || 0;
        }

        return {
          id: txId,
          reconciliation_id: reconciliationId,
          collection_id: id,
          transaction_date: String(tx.transaction_date || tx.date || new Date().toISOString().slice(0, 10)).trim(),
          description: String(tx.description || tx.content || '').trim(),
          amount: Math.abs(amount),
          sender_name: tx.sender_name ? String(tx.sender_name).trim() : undefined,
          raw_data: tx.raw_data || null,
          created_at: new Date().toISOString(),
        };
      });

      // Step 2: Check for suspicious transactions (e.g. description containing multiple distinct student payment codes)
      const suspiciousTxMap = new Set<string>();
      parsedTransactions.forEach(tx => {
        const descUpper = tx.description.toUpperCase();
        // Check how many students' payment_content appear in this single transaction description
        const matchedPaymentContents = students.filter(s => {
          const codeUpper = s.payment_content.toUpperCase();
          return descUpper.includes(codeUpper);
        });

        if (matchedPaymentContents.length > 1) {
          tx.is_suspicious = true;
          tx.suspicious_reason = `Giao dịch chứa ${matchedPaymentContents.length} mã thanh toán khác nhau (${matchedPaymentContents.map(s => s.payment_content).join(', ')})`;
          suspiciousTxMap.add(tx.id);
        }
      });

      // Step 3: Match transactions to students
      // Rule: Each transaction is only matched once to avoid double counting
      const assignedTxIds = new Set<string>();
      const studentMatchMap = new Map<string, BankTransaction[]>(); // studentId -> matched transactions

      students.forEach(student => {
        studentMatchMap.set(student.id, []);
      });

      // Process students and find matching non-suspicious transactions
      // Sort students by payment_content length descending so longer/more specific codes match first
      const sortedStudents = [...students].sort((a, b) => b.payment_content.length - a.payment_content.length);

      sortedStudents.forEach(student => {
        const paymentCode = student.payment_content.trim().toUpperCase();
        const normalizedPaymentCode = paymentCode.replace(/[\s\-_.]/g, '');
        const studentCode = student.student_code.trim().toUpperCase();
        const collectionCode = (collection.code || '').trim().toUpperCase();
        
        parsedTransactions.forEach(tx => {
          if (suspiciousTxMap.has(tx.id)) return; // Do not auto-assign suspicious multi-code tx
          if (assignedTxIds.has(tx.id)) return;

          const descUpper = tx.description.toUpperCase();
          const descNormalized = descUpper.replace(/[\s\-_.]/g, '');

          // Check for exact payment code or normalized match (e.g. HS001-THAMQUAN, HS001 - THAMQUAN, HS001_THAMQUAN)
          const isMatch = (paymentCode.length > 0 && descUpper.includes(paymentCode))
            || (normalizedPaymentCode.length >= 3 && descNormalized.includes(normalizedPaymentCode))
            || (studentCode.length >= 3 && descUpper.includes(studentCode) && collectionCode.length >= 2 && descUpper.includes(collectionCode));

          if (isMatch) {
            // Found match! Push this transaction to the student's matched list
            // Multiple transactions for the same student will all be collected here and summed!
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

      // Step 4: Calculate status per student
      let paidFullCount = 0;
      let underpaidCount = 0;
      let unpaidCount = 0;
      let overpaidCount = 0;
      let totalCollected = 0;
      let totalExpected = 0;

      const items: ReconciliationResultItem[] = students.map(student => {
        const matched = studentMatchMap.get(student.id) || [];
        const expected = student.amount;
        totalExpected += expected;

        const totalPaid = matched.reduce((sum, t) => sum + t.amount, 0);
        totalCollected += totalPaid;

        let status: 'DA_NOP_DU' | 'NOP_THIEU' | 'CHUA_NOP' | 'NOP_THUA' = 'CHUA_NOP';
        let missing = expected;
        let overpaid = 0;

        if (matched.length === 0) {
          status = 'CHUA_NOP';
          unpaidCount++;
          missing = expected;
        } else if (totalPaid === expected) {
          status = 'DA_NOP_DU';
          paidFullCount++;
          missing = 0;
        } else if (totalPaid > expected) {
          status = 'NOP_THUA';
          overpaidCount++;
          overpaid = totalPaid - expected;
          missing = 0;
        } else {
          status = 'NOP_THIEU';
          underpaidCount++;
          missing = expected - totalPaid;
        }

        // Update student record in database with proof of transaction
        student.reconciliation_status = status;
        student.paid_amount = totalPaid;
        student.missing_amount = missing;
        student.overpaid_amount = overpaid;
        student.is_paid = status === 'DA_NOP_DU' || status === 'NOP_THUA';
        if (student.is_paid) {
          student.paid_at = matched[0]?.transaction_date || new Date().toISOString();
        }

        return {
          student: {
            ...student,
            is_paid: student.is_paid,
          },
          status,
          expected_amount: expected,
          paid_amount: totalPaid,
          missing_amount: missing,
          overpaid_amount: overpaid,
          matched_transactions: matched,
        };
      });

      // Step 5: Identify unmatched and suspicious transactions
      const unmatchedTransactions = parsedTransactions.filter(
        tx => !assignedTxIds.has(tx.id) && !tx.is_suspicious
      );
      const suspiciousTransactions = parsedTransactions.filter(tx => tx.is_suspicious);

      // Step 6: Create Reconciliation Record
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

      // Persist to database without deleting previous history
      db.reconciliations.unshift(reconciliation);
      db.bank_transactions.push(...parsedTransactions);
      db.payment_matches.push(...paymentMatches);

      // Update collection summary cache
      collection.total_students = students.length;
      collection.total_amount = totalExpected;
      collection.paid_students = paidFullCount + overpaidCount;
      collection.total_collected = totalCollected;
      collection.total_missing = Math.max(0, totalExpected - totalCollected);
      collection.last_reconciliation_id = reconciliationId;
      collection.last_reconciliation_date = reconciliation.uploaded_at;

      saveDatabase();

      res.status(201).json({
        success: true,
        reconciliation,
      });
    } catch (err: any) {
      console.error('[API] Error in reconciliation:', err);
      res.status(500).json({ error: err.message || 'Lỗi xử lý đối soát ngân hàng' });
    }
  });

  // =========================================================================
  // COPY / PASTE RECONCILIATION API (ĐỐI SOÁT BẰNG DÁN NỘI DUNG CHUYỂN KHOẢN)
  // =========================================================================
  app.post('/api/collections/:id/reconcile-paste', (req, res) => {
    try {
      const { id } = req.params;
      const { raw_text } = req.body;

      const collection = db.collections.find(c => c.id === id);
      if (!collection) {
        return res.status(404).json({ error: 'Không tìm thấy đợt thu' });
      }

      if (typeof raw_text !== 'string' || !raw_text.trim()) {
        return res.status(400).json({ error: 'Vui lòng dán ít nhất 1 dòng nội dung chuyển khoản.' });
      }

      const students = db.students.filter(s => s.collection_id === id);
      if (students.length === 0) {
        return res.status(400).json({ error: 'Đợt thu này chưa có học sinh nào để đối soát.' });
      }

      // Step 1: Split by newlines, trim and filter empty lines
      const allLines = raw_text.split(/\r?\n/);
      const validLines = allLines.map(l => l.trim()).filter(l => l.length > 0);

      if (validLines.length === 0) {
        return res.status(400).json({ error: 'Dữ liệu dán không có dòng nội dung hợp lệ.' });
      }

      const reconciliationId = `rec_paste_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      
      // Step 2: Track line matches and amounts
      // A line matches a student if line.toUpperCase() includes student.payment_content.toUpperCase()
      const studentMatchedAmounts = new Map<string, { lines: string[]; totalAmount: number }>();
      const matchedLineIndices = new Set<number>(); // set of indices in validLines that matched at least one student

      students.forEach(student => {
        studentMatchedAmounts.set(student.id, { lines: [], totalAmount: 0 });
      });

      function extractAmountFromPastedLine(line: string, paymentContent: string, defaultAmount: number): number {
        try {
          const regex = new RegExp(paymentContent.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'), 'i');
          const remaining = line.replace(regex, ' ').trim();
          if (!remaining) {
            return defaultAmount;
          }
          const clean = remaining.replace(/\b(VND|VNĐ|vnd|vnđ|d|đ|dong|đồng)\b/gi, ' ');
          const matches = clean.match(/(?:\d{1,3}(?:[.,]\d{3})+|\d+)/g);
          if (matches && matches.length > 0) {
            for (let i = matches.length - 1; i >= 0; i--) {
              const rawNum = matches[i].replace(/[.,]/g, '');
              const parsed = parseInt(rawNum, 10);
              if (!isNaN(parsed) && parsed > 0) {
                return parsed;
              }
            }
          }
        } catch {
          // Fallback
        }
        return defaultAmount;
      }

      // Match students (sort by length descending for specificity)
      const sortedStudents = [...students].sort((a, b) => b.payment_content.length - a.payment_content.length);

      sortedStudents.forEach(student => {
        const targetCode = student.payment_content.trim().toUpperCase();
        validLines.forEach((line, lineIdx) => {
          const lineUpper = line.toUpperCase();
          if (lineUpper.includes(targetCode)) {
            const entry = studentMatchedAmounts.get(student.id)!;
            entry.lines.push(line);
            const lineAmount = extractAmountFromPastedLine(line, student.payment_content, student.amount);
            entry.totalAmount += lineAmount;
            matchedLineIndices.add(lineIdx);
          }
        });
      });

      // Step 3: Identify unidentified lines
      const unidentifiedLines: string[] = [];
      validLines.forEach((line, lineIdx) => {
        if (!matchedLineIndices.has(lineIdx)) {
          unidentifiedLines.push(line);
        }
      });

      // Step 4: Calculate statuses & totals
      let paidFullCount = 0;
      let underpaidCount = 0;
      let unpaidCount = 0;
      let overpaidCount = 0;
      let totalCollected = 0;
      let totalExpected = 0;

      const items: ReconciliationResultItem[] = students.map(student => {
        const matchData = studentMatchedAmounts.get(student.id) || { lines: [], totalAmount: 0 };
        const matchedLines = matchData.lines;
        const totalPaid = matchData.totalAmount;
        const expected = student.amount;
        totalExpected += expected;
        totalCollected += totalPaid;

        let status: 'DA_NOP_DU' | 'NOP_THIEU' | 'CHUA_NOP' | 'NOP_THUA' = 'CHUA_NOP';
        let missingAmount = expected;
        let overpaidAmount = 0;

        if (totalPaid === 0) {
          status = 'CHUA_NOP';
          unpaidCount++;
          missingAmount = expected;
        } else if (totalPaid === expected) {
          status = 'DA_NOP_DU';
          paidFullCount++;
          missingAmount = 0;
        } else if (totalPaid > expected) {
          status = 'NOP_THUA';
          overpaidCount++;
          missingAmount = 0;
          overpaidAmount = totalPaid - expected;
        } else {
          status = 'NOP_THIEU';
          underpaidCount++;
          missingAmount = expected - totalPaid;
        }

        const isPaid = status === 'DA_NOP_DU' || status === 'NOP_THUA';

        // Update student in database
        student.is_paid = isPaid;
        student.reconciliation_status = status;
        student.paid_amount = totalPaid;
        student.missing_amount = missingAmount;
        student.overpaid_amount = overpaidAmount;
        if (totalPaid > 0) {
          student.paid_at = student.paid_at || new Date().toISOString();
        }

        return {
          student: {
            ...student,
            is_paid: isPaid,
          },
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

      // Step 5: Create Reconciliation Record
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

      // Persist history
      db.reconciliations.unshift(reconciliation);

      // Update collection stats
      collection.total_students = students.length;
      collection.total_amount = totalExpected;
      collection.paid_students = paidFullCount + overpaidCount;
      collection.total_collected = totalCollected;
      collection.total_missing = Math.max(0, totalExpected - totalCollected);
      collection.last_reconciliation_id = reconciliationId;
      collection.last_reconciliation_date = reconciliation.uploaded_at;

      saveDatabase();

      res.status(201).json({
        success: true,
        reconciliation,
      });
    } catch (err: any) {
      console.error('[API] Error in reconcile-paste:', err);
      res.status(500).json({ error: err.message || 'Lỗi xử lý đối soát nội dung chuyển khoản' });
    }
  });

  // Get reconciliation history of a collection
  app.get('/api/collections/:id/reconciliations', (req, res) => {
    const { id } = req.params;
    const history = db.reconciliations
      .filter(r => r.collection_id === id)
      .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime());
    res.json(history);
  });

  // Get specific reconciliation with full item list
  app.get('/api/collections/:id/reconciliations/:recId', (req, res) => {
    const { id, recId } = req.params;
    const rec = db.reconciliations.find(r => r.id === recId && r.collection_id === id);
    if (!rec) {
      return res.status(404).json({ error: 'Không tìm thấy phiên đối soát' });
    }
    res.json(rec);
  });

  // Manual assign an unmatched transaction to a student
  app.post('/api/collections/:id/reconciliations/:recId/manual-match', (req, res) => {
    const { id, recId } = req.params;
    const { transaction_id, student_id } = req.body;

    const rec = db.reconciliations.find(r => r.id === recId && r.collection_id === id);
    if (!rec) {
      return res.status(404).json({ error: 'Không tìm thấy phiên đối soát' });
    }

    const student = db.students.find(s => s.id === student_id && s.collection_id === id);
    if (!student) {
      return res.status(404).json({ error: 'Không tìm thấy học sinh' });
    }

    const tx = db.bank_transactions.find(t => t.id === transaction_id);
    if (!tx) {
      return res.status(404).json({ error: 'Không tìm thấy giao dịch ngân hàng' });
    }

    // Set transaction as manually matched
    tx.matched_student_id = student.id;
    tx.matched_student_name = student.student_name;
    tx.matched_student_code = student.student_code;
    tx.is_manual_match = true;

    // Record match
    db.payment_matches.push({
      id: `match_manual_${Date.now()}`,
      reconciliation_id: recId,
      student_id: student.id,
      transaction_id: tx.id,
      matched_amount: tx.amount,
      match_type: 'manual',
      created_at: new Date().toISOString(),
    });

    // Remove from unmatched list in this rec
    if (rec.unmatched_transactions) {
      rec.unmatched_transactions = rec.unmatched_transactions.filter(t => t.id !== transaction_id);
      rec.unmatched_transactions_count = rec.unmatched_transactions.length;
      rec.matched_transactions_count++;
    }

    // Recalculate student status in rec items
    if (rec.items) {
      const item = rec.items.find(i => i.student.id === student.id);
      if (item) {
        item.matched_transactions.push(tx);
        item.paid_amount += tx.amount;
        if (item.paid_amount >= item.expected_amount) {
          if (item.paid_amount === item.expected_amount) {
            item.status = 'DA_NOP_DU';
          } else {
            item.status = 'NOP_THUA';
            item.overpaid_amount = item.paid_amount - item.expected_amount;
          }
          item.missing_amount = 0;
        } else {
          item.status = 'NOP_THIEU';
          item.missing_amount = item.expected_amount - item.paid_amount;
        }

        student.reconciliation_status = item.status;
        student.paid_amount = item.paid_amount;
        student.missing_amount = item.missing_amount;
        student.is_paid = item.status === 'DA_NOP_DU' || item.status === 'NOP_THUA';
      }

      // Recompute stats
      rec.paid_full_count = rec.items.filter(i => i.status === 'DA_NOP_DU').length;
      rec.underpaid_count = rec.items.filter(i => i.status === 'NOP_THIEU').length;
      rec.unpaid_count = rec.items.filter(i => i.status === 'CHUA_NOP').length;
      rec.overpaid_count = rec.items.filter(i => i.status === 'NOP_THUA').length;
      rec.total_collected = rec.items.reduce((sum, i) => sum + i.paid_amount, 0);
      rec.total_missing = Math.max(0, rec.total_expected - rec.total_collected);
    }

    saveDatabase();
    res.json({ success: true, reconciliation: rec });
  });

  // =========================================================================
  // PUBLIC PARENT LOOKUP ENDPOINTS (STRICT SECURITY: NO STUDENT LIST LEAKAGE)
  // =========================================================================

  // Rate limit public endpoints to prevent brute-force attacks on student codes
  const publicLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 30, // limit each IP to 30 requests per windowMs
    message: {
      success: false,
      error: 'RATE_LIMITED',
      message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau 1 phút.',
    },
  });

  // 1. Get minimal public info of the collection (for header display)
  app.get('/api/public/collection/:token', publicLimiter, (req, res) => {
    const { token } = req.params;
    if (!token) {
      return res.status(400).json({ error: 'Thiếu mã đợt thu' });
    }

    const collection = db.collections.find(
      c => c.public_token.toUpperCase() === token.toUpperCase() || c.id === token
    );

    if (!collection) {
      return res.status(404).json({
        success: false,
        error: 'COLLECTION_NOT_FOUND',
        message: 'Đợt thu không tồn tại hoặc link không đúng.',
      });
    }

    // Return ONLY public metadata, STRICTLY NO student lists or totals that identify students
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

  // 2. Parent looks up their individual student fee
  app.post('/api/public/lookup', publicLimiter, (req, res) => {
    const { publicToken, studentCode } = req.body;

    if (!publicToken || !studentCode) {
      return res.status(400).json({
        success: false,
        error: 'MISSING_PARAMS',
        message: 'Vui lòng nhập đầy đủ thông tin mã học sinh.',
      });
    }

    const cleanToken = String(publicToken).trim().toUpperCase();
    const cleanStudentCode = String(studentCode).trim().toUpperCase();

    const collection = db.collections.find(
      c => c.public_token.toUpperCase() === cleanToken || c.id === publicToken
    );

    if (!collection) {
      return res.status(404).json({
        success: false,
        error: 'COLLECTION_NOT_FOUND',
        message: 'Đợt thu không tồn tại hoặc link truy cập đã hết hiệu lực.',
      });
    }

    if (collection.status === 'closed') {
      return res.status(400).json({
        success: false,
        error: 'COLLECTION_CLOSED',
        message: 'Đợt thu này đã kết thúc. Vui lòng liên hệ nhà trường hoặc giáo viên chủ nhiệm nếu cần hỗ trợ.',
      });
    }

    // Find student in this collection only
    const student = db.students.find(
      s => s.collection_id === collection.id && s.student_code.toUpperCase() === cleanStudentCode
    );

    if (!student) {
      // Intentional generic message: Do not reveal valid codes
      return res.status(404).json({
        success: false,
        error: 'STUDENT_NOT_FOUND',
        message: 'Không tìm thấy mã học sinh. Vui lòng kiểm tra lại chính xác mã đã được nhà trường cung cấp.',
      });
    }

    // Return ONLY the matched student and payment info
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

  // ==========================================
  // VITE / STATIC SERVING
  // ==========================================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VietQR School Pay server running on http://localhost:${PORT}`);
  });
}

startServer();

