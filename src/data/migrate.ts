#!/usr/bin/env node
/**
 * Migration runner (không dùng ORM)
 * File .sql trong thư mục migrations/ có định dạng:
 *
 *   -- UP
 *   CREATE TABLE ... ;
 *
 *   -- DOWN
 *   DROP TABLE ... ;
 *
 * Sử dụng:
 *   npx tsx src/data/migrate.ts status      # Xem trạng thái các file migration
 *   npx tsx src/data/migrate.ts up          # Apply mọi migration chưa chạy (sắp xếp theo tên file)
 *   npx tsx src/data/migrate.ts down        # Rollback migration cuối cùng (1 bước)
 *   npx tsx src/data/migrate.ts down all    # Rollback toàn bộ (từ mới về cũ)
 *   npx tsx src/data/migrate.ts create ten  # Tạo file migration mới (YYYYMMDDHHMMSS-ten.sql) với template UP/DOWN
 *   npx tsx src/data/migrate.ts reset       # DROP toàn bộ bảng (reverse order), sau đó chạy lại up từ đầu
 *   npx tsx src/data/migrate.ts force-up <filename>  # Force chạy 1 file cụ thể dù đã từng chạy
 */

import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const MIGRATIONS_DIR = path.join(process.cwd(), 'migrations');

const DB_CFG = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'vietqr',
  password: process.env.DB_PASSWORD || 'vietqr_password',
  database: process.env.DB_NAME || 'vietqr_schoolpay',
  charset: 'utf8mb4_unicode_ci',
  multipleStatements: true,
  namedPlaceholders: true,
};

const MIGRATION_TABLE = 'schema_migrations';

const color = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  blue: '\x1b[34m',
};

function log(s: string) { process.stdout.write(s + '\n'); }
function success(s: string) { log(`${color.green}✔${color.reset} ${s}`); }
function warn(s: string) { log(`${color.yellow}⚠${color.reset} ${s}`); }
function error(s: string) { log(`${color.red}✘${color.reset} ${s}`); }
function info(s: string) { log(`${color.cyan}ℹ${color.reset} ${s}`); }
function heading(s: string) { log(`\n${color.bold}${color.blue}── ${s} ──${color.reset}`); }

async function withConn<T>(fn: (c: mysql.Connection) => Promise<T>): Promise<T> {
  const conn = await mysql.createConnection(DB_CFG);
  try { return await fn(conn); }
  finally { await conn.end().catch(() => { /* ignore */ }); }
}

async function ensureMigrationTable(conn: mysql.Connection): Promise<void> {
  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${MIGRATION_TABLE}\` (
      version VARCHAR(255) NOT NULL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      batch INT DEFAULT 1
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
}

interface MigrationRow { version: string; name: string; applied_at: string; batch: number; }

async function getApplied(conn: mysql.Connection): Promise<Map<string, MigrationRow>> {
  const [rows] = await conn.query<mysql.RowDataPacket[]>(
    `SELECT version, name, applied_at, batch FROM \`${MIGRATION_TABLE}\` ORDER BY version ASC`
  );
  const m = new Map<string, MigrationRow>();
  for (const r of rows as any) m.set(r.version, r as MigrationRow);
  return m;
}

function listMigrationFiles(): string[] {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    error(`Thư mục migrations/ không tồn tại tại: ${MIGRATIONS_DIR}`);
    warn('Tạo thư mục và migration đầu tiên:  npx tsx src/data/migrate.ts create init');
    process.exit(1);
  }
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter(f => f.endsWith('.sql'))
    .sort();
}

function parseSQL(filePath: string): { up: string; down: string } {
  const content = fs.readFileSync(filePath, 'utf-8');
  const norm = content.replace(/\r\n/g, '\n');

  const upIdx = norm.search(/^\s*--\s*UP\b/im);
  const downIdx = norm.search(/^\s*--\s*DOWN\b/im);

  let up = '';
  let down = '';
  if (upIdx === -1 && downIdx === -1) {
    up = content;
  } else if (upIdx !== -1 && downIdx === -1) {
    up = norm.slice(upIdx).replace(/^\s*--\s*UP\b[^\n]*\n?/i, '');
  } else if (upIdx === -1 && downIdx !== -1) {
    down = norm.slice(downIdx).replace(/^\s*--\s*DOWN\b[^\n]*\n?/i, '');
  } else if (upIdx < downIdx) {
    up = norm.slice(upIdx, downIdx).replace(/^\s*--\s*UP\b[^\n]*\n?/i, '');
    down = norm.slice(downIdx).replace(/^\s*--\s*DOWN\b[^\n]*\n?/i, '');
  } else {
    down = norm.slice(downIdx, upIdx).replace(/^\s*--\s*DOWN\b[^\n]*\n?/i, '');
    up = norm.slice(upIdx).replace(/^\s*--\s*UP\b[^\n]*\n?/i, '');
  }
  return { up: up.trim(), down: down.trim() };
}

function extractVersion(fileName: string): string {
  const m = fileName.match(/^(\d{14})[_-](.*)\.sql$/);
  return m ? m[1] : fileName.replace(/\.sql$/i, '');
}

async function runStatements(conn: mysql.Connection, sql: string): Promise<void> {
  if (!sql.trim()) return;
  await conn.query(sql);
}

async function nextBatch(conn: mysql.Connection): Promise<number> {
  const [rows] = await conn.query<mysql.RowDataPacket[]>(
    `SELECT COALESCE(MAX(batch), 0) + 1 AS next_batch FROM \`${MIGRATION_TABLE}\``
  );
  return Number((rows as any)[0].next_batch || 1);
}

async function cmdStatus() {
  heading('Trạng thái migration');
  await withConn(async conn => {
    await ensureMigrationTable(conn);
    const applied = await getApplied(conn);
    const files = listMigrationFiles();
    if (files.length === 0) { warn('Chưa có file migration nào trong thư mục migrations/'); return; }
    let up = 0, down = 0;
    for (const f of files) {
      const v = extractVersion(f);
      const a = applied.get(v);
      if (a) {
        up++;
        success(`${f}  (applied ${a.applied_at}, batch #${a.batch})`);
      } else {
        down++;
        warn(`${f}  (PENDING)`);
      }
    }
    info(`${up} đã apply / ${down} pending / ${files.length} tổng`);
  });
}

async function cmdUp() {
  heading('Migrate UP (áp dụng các migration pending)');
  await withConn(async conn => {
    await ensureMigrationTable(conn);
    const applied = await getApplied(conn);
    const files = listMigrationFiles();
    const pending = files.filter(f => !applied.has(extractVersion(f)));
    if (pending.length === 0) { info('Không có migration nào pending. Mọi thứ đã cập nhật.'); return; }
    const batch = await nextBatch(conn);
    info(`Batch #${batch}: chuẩn bị apply ${pending.length} migration: ${pending.join(', ')}`);
    for (const f of pending) {
      const version = extractVersion(f);
      const filePath = path.join(MIGRATIONS_DIR, f);
      const { up } = parseSQL(filePath);
      if (!up) { warn(`${f}: không có đoạn -- UP, bỏ qua`); continue; }
      info(`→ ${f}`);
      await conn.beginTransaction();
      try {
        await runStatements(conn, up);
        await conn.query(
          `INSERT INTO \`${MIGRATION_TABLE}\` (version, name, batch) VALUES (?, ?, ?)`,
          [version, f, batch]
        );
        await conn.commit();
        success(`Đã apply ${f}`);
      } catch (err: any) {
        await conn.rollback().catch(() => { /* ignore */ });
        error(`Lỗi khi apply ${f}: ${err.message || err}`);
        if (err?.sql) info(`SQL đầu tiên lỗi: ${err.sql.slice(0, 300)}`);
        process.exit(2);
      }
    }
    success(`Hoàn thành batch #${batch}: ${pending.length} migration đã apply.`);
  });
}

async function cmdDown(mode: string) {
  heading(mode === 'all' ? 'Migrate DOWN TOÀN BỘ' : 'Migrate DOWN 1 bước (migration mới nhất)');
  await withConn(async conn => {
    await ensureMigrationTable(conn);
    const [rows] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT version, name, batch FROM \`${MIGRATION_TABLE}\` ORDER BY version DESC`
    );
    if ((rows as any).length === 0) { info('Không có migration nào để rollback.'); return; }

    let toRollback: MigrationRow[];
    if (mode === 'all') toRollback = (rows as any).map((r: any) => r);
    else {
      // 1 bước: các migration của batch cao nhất
      const top: MigrationRow[] = rows as any;
      const maxBatch = Math.max(...top.map(r => Number(r.batch)));
      toRollback = top.filter(r => Number(r.batch) === maxBatch);
    }

    const files = new Set(listMigrationFiles());
    info(`Chuẩn bị rollback ${toRollback.length} migration: ${toRollback.map(r => r.name).join(', ')}`);
    for (const m of toRollback) {
      if (!files.has(m.name)) {
        error(`File migration ${m.name} không tồn tại trong migrations/ → không rollback được. Dừng lại.`);
        process.exit(3);
      }
      const filePath = path.join(MIGRATIONS_DIR, m.name);
      const { down } = parseSQL(filePath);
      info(`← ${m.name}`);
      await conn.beginTransaction();
      try {
        if (down) await runStatements(conn, down);
        await conn.query(`DELETE FROM \`${MIGRATION_TABLE}\` WHERE version = ?`, [m.version]);
        await conn.commit();
        success(`Đã rollback ${m.name}`);
      } catch (err: any) {
        await conn.rollback().catch(() => { /* ignore */ });
        error(`Lỗi khi rollback ${m.name}: ${err.message || err}`);
        process.exit(4);
      }
    }
    success(`Hoàn thành rollback ${toRollback.length} migration.`);
  });
}

async function cmdCreate(args: string[]) {
  heading('Tạo file migration mới');
  const name = (args[0] || '').trim();
  if (!name) { error('Thiếu tên migration. Ví dụ:  npx tsx src/data/migrate.ts create them-bang-giao-vien'); process.exit(1); }
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    fs.mkdirSync(MIGRATIONS_DIR, { recursive: true });
    info(`Tạo thư mục migrations/: ${MIGRATIONS_DIR}`);
  }
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const ts =
    String(now.getFullYear()) + pad(now.getMonth() + 1) + pad(now.getDate()) +
    pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
  const safeName = name.replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '');
  const fileName = `${ts}-${safeName || 'migration'}.sql`;
  const fullPath = path.join(MIGRATIONS_DIR, fileName);
  const tmpl = `-- Migration: ${name}\n-- Created: ${new Date().toISOString()}\n\n-- UP\n-- Dưới đây là SQL chạy khi apply migration (up):\n--   VÍ DỤ:\n--   CREATE TABLE IF NOT EXISTS ...\n--   ALTER TABLE ... ADD COLUMN ...\n--   CREATE INDEX ...\n\n\n-- DOWN\n-- SQL chạy khi rollback (down), phải ngược hẳn so với -- UP:\n--   VÍ DỤ:\n--   DROP TABLE IF EXISTS ...\n--   ALTER TABLE ... DROP COLUMN ...\n--   DROP INDEX ...\n\n\n`;
  fs.writeFileSync(fullPath, tmpl, 'utf-8');
  success(`Tạo migration: ${fullPath}`);
  info(`Chỉnh sửa file này rồi chạy:  npx tsx src/data/migrate.ts up`);
}

async function cmdReset() {
  heading('Reset database: DROP toàn bộ bảng → migrate UP từ đầu');
  const q = (await import('node:readline')).createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise<string>(res =>
    q.question(
      `${color.red}CẢNH BÁO: Toàn bộ dữ liệu trong database "${DB_CFG.database}" sẽ bị XÓA. Tiếp tục? [y/N] ${color.reset}`,
      res
    )
  );
  q.close();
  if (!/^y(es)?$/i.test(answer.trim())) { warn('Hủy.'); process.exit(0); }

  await withConn(async conn => {
    // Drop all tables (FK off)
    await conn.query(`SET FOREIGN_KEY_CHECKS = 0`);
    const [tbls] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?`,
      [DB_CFG.database]
    );
    const tables = (tbls as any).map((r: any) => Object.values(r)[0] as string).filter((t: string) => t !== MIGRATION_TABLE);
    if (tables.length > 0) {
      info(`DROP ${tables.length} bảng: ${tables.join(', ')}`);
      for (const t of tables) { await conn.query(`DROP TABLE IF EXISTS \`${t}\``); }
    } else { warn('Không có bảng nào để drop.'); }
    // Xóa luôn schema_migrations để chạy lại từ 0
    await conn.query(`DROP TABLE IF EXISTS \`${MIGRATION_TABLE}\``);
    await conn.query(`SET FOREIGN_KEY_CHECKS = 1`);
    success('Đã xóa toàn bộ bảng. Bắt đầu migrate lại từ đầu...');
  });
  await cmdUp();
}

async function cmdForceUp(args: string[]) {
  const fileName = args[0];
  if (!fileName) { error('Thiếu tên file migration. Ví dụ: npx tsx src/data/migrate.ts force-up 00000000000000-init.sql'); process.exit(1); }
  heading(`Force apply migration: ${fileName}`);
  if (!fs.existsSync(path.join(MIGRATIONS_DIR, fileName))) {
    error(`File không tồn tại: ${path.join(MIGRATIONS_DIR, fileName)}`);
    process.exit(1);
  }
  await withConn(async conn => {
    await ensureMigrationTable(conn);
    const filePath = path.join(MIGRATIONS_DIR, fileName);
    const { up } = parseSQL(filePath);
    if (!up) { error('Không có đoạn -- UP'); process.exit(1); }
    const version = extractVersion(fileName);
    await conn.beginTransaction();
    try {
      await runStatements(conn, up);
      await conn.query(
        `INSERT INTO \`${MIGRATION_TABLE}\` (version, name, batch) VALUES (?, ?, ?) 
         ON DUPLICATE KEY UPDATE name=VALUES(name), applied_at=CURRENT_TIMESTAMP, batch=batch`,
        [version, fileName, 9999]
      );
      await conn.commit();
      success(`Force apply thành công ${fileName}`);
    } catch (err: any) {
      await conn.rollback().catch(() => {});
      error(`Lỗi: ${err.message || err}`);
      process.exit(5);
    }
  });
}

function printHelp() {
  log(`${color.bold}VietQR School Pay - Migration runner${color.reset}`);
  log('');
  log(`${color.bold}Cách dùng:${color.reset}`);
  log(`  ${color.cyan}npm run migrate <command>${color.reset}          # alias (dưới đây là các command)`);
  log(`  ${color.cyan}npm run migrate:up${color.reset}                   apply toàn bộ migration pending`);
  log(`  ${color.cyan}npm run migrate:down${color.reset}                 rollback migration batch mới nhất (1 bước)`);
  log(`  ${color.cyan}npm run migrate:reset${color.reset}                ⚠️  DROP toàn bộ DB → chạy lại UP từ đầu`);
  log(`  ${color.cyan}npm run migrate:status${color.reset}               xem trạng thái applied/pending`);
  log(`  ${color.cyan}npm run migrate:create ${color.yellow}<ten>${color.reset}   tạo file migration mới (template UP/DOWN)`);
  log('');
  log(`${color.bold}Các command chi tiết (npx tsx src/data/migrate.ts):${color.reset}`);
  log(`  status           xem danh sách migration đã chạy / pending`);
  log(`  up               apply các migration chưa chạy (theo thứ tự tên file)`);
  log(`  down             rollback 1 batch (batch cao nhất, thường = 1 bước up)`);
  log(`  down all         rollback toàn bộ (mới → cũ)`);
  log(`  create <name>    tạo migration mới trong migrations/`);
  log(`  force-up <file>  force apply 1 file cụ thể (dùng khi đã apply trước đó)`);
  log(`  reset            ⚠️  DROP toàn bộ bảng, migrate lại từ đầu (confirm y/N)`);
  log('');
  log(`${color.dim}Cấu hình đọc từ .env: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME${color.reset}`);
}

(async () => {
  const cmd = process.argv[2];
  const args = process.argv.slice(3);
  try {
    switch (cmd) {
      case 'status': return await cmdStatus();
      case 'up': return await cmdUp();
      case 'down': return await cmdDown(args[0] === 'all' ? 'all' : 'one');
      case 'create': return await cmdCreate(args);
      case 'reset': return await cmdReset();
      case 'force-up': return await cmdForceUp(args);
      case '-h':
      case '--help':
      case 'help':
      case undefined:
        return printHelp();
      default:
        error(`Command không hợp lệ: "${cmd}"`);
        printHelp();
        process.exit(1);
    }
  } catch (err: any) {
    if (err?.code === 'ECONNREFUSED' || err?.message?.includes('ECONNREFUSED')) {
      error(`Không thể kết nối MySQL ${DB_CFG.host}:${DB_CFG.port}`);
      info('1. MySQL đang chạy không? (docker-compose up -d mysql)');
      info(`2. Kiểm tra .env: DB_HOST=${DB_CFG.host}, DB_PORT=${DB_CFG.port}, DB_USER=${DB_CFG.user}, DB_NAME=${DB_CFG.database}`);
    } else if (err?.code === 'ER_ACCESS_DENIED_ERROR') {
      error('MySQL từ chối xác thực: Sai DB_USER / DB_PASSWORD');
    } else if (err?.code === 'ER_BAD_DB_ERROR') {
      error(`Database "${DB_CFG.database}" không tồn tại. Tạo DB trước: docker-compose up -d mysql (init.sql sẽ auto chạy)`);
    } else if (err?.code === 'ER_NO_SUCH_TABLE') {
      error(`Bảng ${MIGRATION_TABLE} không tồn tại.`);
    } else {
      error(`Lỗi: ${err?.message || err}`);
    }
    if (process.env.DEBUG) console.error(err);
    process.exit(99);
  }
})();
