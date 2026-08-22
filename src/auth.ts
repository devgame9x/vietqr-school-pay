import crypto from 'crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { OAuth2Client, TokenPayload } from 'google-auth-library';
import { AdminUser } from './types';
import { query } from './data/db';

// ==========================================
// CẤU HÌNH
// ==========================================
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID?.trim() || '';
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || '';
const SESSION_COOKIE = 'vietqr_admin_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 ngày
const isProd = process.env.NODE_ENV === 'production';

if (!SESSION_SECRET) {
  console.warn(
    '[AUTH] Thiếu SESSION_SECRET trong .env — phiên đăng nhập dùng khóa dev không an toàn. ' +
      'Tạo bằng: openssl rand -hex 32'
  );
}
if (!GOOGLE_CLIENT_ID) {
  console.warn('[AUTH] Thiếu GOOGLE_CLIENT_ID trong .env — đăng nhập Google sẽ không hoạt động.');
}
const sessionKey = SESSION_SECRET || 'vietqr-dev-insecure-session-secret';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      adminUser?: AdminUser;
    }
  }
}

// ==========================================
// PHIÊN ĐĂNG NHẬP (cookie httpOnly có chữ ký HMAC)
// ==========================================
const b64url = (buf: Buffer | string) => Buffer.from(buf).toString('base64url');

function sign(data: string): string {
  return crypto.createHmac('sha256', sessionKey).update(data).digest('base64url');
}

function createSessionToken(email: string): string {
  const payload = b64url(JSON.stringify({ email, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS }));
  return `${payload}.${sign(payload)}`;
}

function verifySessionToken(token: string): { email: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payload, signature] = parts;
  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof data.email !== 'string' || typeof data.exp !== 'number') return null;
    if (data.exp < Math.floor(Date.now() / 1000)) return null;
    return { email: data.email };
  } catch {
    return null;
  }
}

function setSessionCookie(res: express.Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: SESSION_TTL_SECONDS * 1000,
    path: '/',
  });
}

function clearSessionCookie(res: express.Response) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: isProd, path: '/' });
}

// ==========================================
// MIDDLEWARE BẢO VỆ API QUẢN TRỊ
// ==========================================
export async function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) {
    return res.status(401).json({ message: 'Chưa đăng nhập quản trị.' });
  }

  const session = verifySessionToken(token);
  if (!session) {
    return res.status(401).json({ message: 'Phiên đăng nhập hết hạn hoặc không hợp lệ.' });
  }

  try {
    // Tra lại DB mỗi request để khóa email (is_active=0) đá ra ngay lập tức.
    const rows = (await query(
      'SELECT email, display_name, avatar_url FROM admin_users WHERE email = ? AND is_active = 1 LIMIT 1',
      [session.email]
    )) as any[];
    if (rows.length === 0) {
      clearSessionCookie(res);
      return res.status(401).json({ message: 'Tài khoản này đã bị khóa quyền quản trị.' });
    }

    req.adminUser = { email: rows[0].email, display_name: rows[0].display_name, avatar_url: rows[0].avatar_url };
    return next();
  } catch (err) {
    console.error('[AUTH] requireAdmin error:', err);
    return res.status(500).json({ message: 'Lỗi xác thực.' });
  }
}

// ==========================================
// ROUTER /api/auth
// ==========================================
const oauthClient = new OAuth2Client(GOOGLE_CLIENT_ID);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Quá nhiều lần thử đăng nhập. Thử lại sau ít phút.' },
});

export const authRouter = express.Router();

// Client ID là thông tin công khai (nút đăng nhập Google cần nó) — frontend lấy lúc chạy
// để không phụ thuộc biến build-time VITE_*.
authRouter.get('/config', (_req, res) => {
  res.json({ googleClientId: GOOGLE_CLIENT_ID });
});

// Nhận ID token từ nút "Đăng nhập bằng Google" (Google Identity Services) phía frontend,
// xác thực với Google rồi kiểm tra email có trong bảng admin_users.
authRouter.post('/google', authLimiter, async (req, res) => {
  if (!GOOGLE_CLIENT_ID) {
    return res.status(500).json({ message: 'Server chưa cấu hình GOOGLE_CLIENT_ID.' });
  }

  const credential = typeof req.body?.credential === 'string' ? req.body.credential : '';
  if (!credential) {
    return res.status(400).json({ message: 'Thiếu token đăng nhập Google.' });
  }

  let payload: TokenPayload;
  try {
    const ticket = await oauthClient.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
    payload = ticket.getPayload()!;
  } catch (err) {
    console.warn('[AUTH] Google ID token không hợp lệ:', (err as Error).message);
    return res.status(401).json({ message: 'Token Google không hợp lệ hoặc đã hết hạn.' });
  }

  const emailVerified = payload.email_verified === true;
  if (!payload.email || !emailVerified) {
    return res.status(401).json({ message: 'Tài khoản Google chưa xác thực email.' });
  }

  const email = payload.email.toLowerCase();
  try {
    const rows = (await query(
      'SELECT id, email, display_name, avatar_url FROM admin_users WHERE email = ? AND is_active = 1 LIMIT 1',
      [email]
    )) as any[];

    if (rows.length === 0) {
      // Không tiết lộ email nào được phép — chỉ báo chưa có quyền.
      return res.status(403).json({ message: 'Tài khoản Google này chưa được cấp quyền quản trị.' });
    }

    await query(
      'UPDATE admin_users SET display_name = ?, avatar_url = ?, last_login_at = NOW() WHERE id = ?',
      [payload.name || rows[0].display_name, payload.picture || rows[0].avatar_url, rows[0].id]
    );

    setSessionCookie(res, createSessionToken(email));
    return res.json({
      email,
      display_name: payload.name || rows[0].display_name,
      avatar_url: payload.picture || rows[0].avatar_url,
    });
  } catch (err) {
    console.error('[AUTH] Login error:', err);
    return res.status(500).json({ message: 'Lỗi khi đăng nhập.' });
  }
});

authRouter.get('/me', requireAdmin, (req, res) => {
  res.json(req.adminUser);
});

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});
