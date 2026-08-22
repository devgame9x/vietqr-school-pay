/* CLI quản lý whitelist email được vào trang quản trị (bảng admin_users).

Cách dùng:
  npm run admin:add -- ten@gmail.com ten2@gmail.com   (thêm / mở khóa email)
  npm run admin:remove -- ten@gmail.com               (khóa email — đá ra ngay)
  npm run admin:list                                  (xem danh sách)
*/
import { getPool, query } from './db';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const usage = `
CLI quản lý email quản trị (admin_users):
  npm run admin:add -- <email> [email2 ...]   Thêm / mở khóa email
  npm run admin:remove -- <email>             Khóa email (đăng xuất ngay)
  npm run admin:list                          Xem danh sách
`;

async function addEmails(emails: string[]) {
  const invalid = emails.filter((e) => !EMAIL_REGEX.test(e));
  if (invalid.length > 0) {
    throw new Error(`Email không hợp lệ: ${invalid.join(', ')}`);
  }

  for (const email of emails.map((e) => e.toLowerCase())) {
    await query(
      'INSERT INTO admin_users (email, is_active) VALUES (?, 1) ON DUPLICATE KEY UPDATE is_active = 1',
      [email]
    );
    console.log(`✔ Đã thêm / mở khóa: ${email}`);
  }
}

async function removeEmails(emails: string[]) {
  for (const email of emails.map((e) => e.toLowerCase())) {
    const result: any = await query('UPDATE admin_users SET is_active = 0 WHERE email = ?', [email]);
    if (Number(result.affectedRows || 0) > 0) {
      console.log(`✔ Đã khóa: ${email} (phiên đang đăng nhập sẽ bị đá ra ngay)`);
    } else {
      console.log(`ℹ Không tìm thấy trong danh sách: ${email}`);
    }
  }
}

async function listEmails() {
  const rows = (await query(
    'SELECT email, display_name, is_active, last_login_at FROM admin_users ORDER BY created_at ASC'
  )) as any[];

  if (rows.length === 0) {
    console.log('Danh sách trống. Thêm email bằng: npm run admin:add -- ten@gmail.com');
    return;
  }

  for (const row of rows) {
    const status = row.is_active ? '✅ hoạt động' : '⛔ đã khóa';
    const lastLogin = row.last_login_at ? String(row.last_login_at) : 'chưa đăng nhập';
    const name = row.display_name ? ` (${row.display_name})` : '';
    console.log(`  ${row.email}${name} — ${status} — lần cuối: ${lastLogin}`);
  }
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);

  if (cmd === 'add') {
    if (args.length === 0) throw new Error('Thiếu email.\n' + usage);
    await addEmails(args);
  } else if (cmd === 'remove') {
    if (args.length === 0) throw new Error('Thiếu email.\n' + usage);
    await removeEmails(args);
  } else if (cmd === 'list') {
    await listEmails();
  } else {
    console.log(usage);
    process.exitCode = 1;
  }
}

main()
  .then(async () => {
    await getPool().end();
  })
  .catch(async (err) => {
    console.error('Lỗi:', err instanceof Error ? err.message : err);
    await getPool().end().catch(() => {});
    process.exitCode = 1;
  });
