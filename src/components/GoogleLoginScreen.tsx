import React, { useEffect, useRef, useState } from 'react';
import { AdminUser } from '../types';

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

const loadGisScript = (): Promise<void> =>
  new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();

    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('load-error')));
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('load-error'));
    document.head.appendChild(script);
  });

interface Props {
  onSuccess: (user: AdminUser) => void;
}

export const GoogleLoginScreen: React.FC<Props> = ({ onSuccess }) => {
  const buttonRef = useRef<HTMLDivElement>(null);
  const onSuccessRef = useRef(onSuccess);
  // null = đang lấy cấu hình, '' = server chưa cấu hình, có giá trị = sẵn sàng vẽ nút
  const [clientId, setClientId] = useState<string | null>(null);
  const [scriptState, setScriptState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    let cancelled = false;

    fetch('/api/auth/config')
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!cancelled) setClientId(typeof data.googleClientId === 'string' ? data.googleClientId : '');
      })
      .catch(() => {
        if (!cancelled) setClientId('');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (clientId === null || !clientId) return;

    let cancelled = false;

    const handleCredential = async (credential: string) => {
      setError('');
      try {
        const res = await fetch('/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential }),
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok) {
          onSuccessRef.current(data as AdminUser);
          return;
        }
        setError(data.message || 'Đăng nhập thất bại. Vui lòng thử lại.');
      } catch {
        setError('Không kết nối được server. Vui lòng thử lại.');
      }
    };

    loadGisScript()
      .then(() => {
        if (cancelled || !window.google || !buttonRef.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => handleCredential(response.credential),
          cancel_on_tap_outside: true,
        });
        window.google.accounts.id.renderButton(buttonRef.current, {
          theme: 'outline',
          size: 'large',
          text: 'signin_with',
          shape: 'rectangular',
          logo_alignment: 'center',
          locale: 'vi',
        });
        setScriptState('ready');
      })
      .catch(() => {
        if (!cancelled) setScriptState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [clientId]);

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-10">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-md items-center">
        <div className="w-full rounded-3xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/60 animate-fadeIn">
          <div className="mb-6">
            <p className="text-sm font-semibold uppercase tracking-[0.22em] text-slate-500">
              Khu vực quản trị
            </p>
            <h1 className="mt-3 text-2xl font-black text-slate-900">
              Đăng nhập để vào trang quản trị
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Chỉ những tài khoản Google được cấp quyền mới truy cập được. Các link thanh toán
              phụ huynh vẫn hoạt động bình thường.
            </p>
          </div>

          {clientId === '' ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800">
              <p className="font-bold">Chưa cấu hình đăng nhập Google</p>
              <p className="mt-1">
                Thêm <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">GOOGLE_CLIENT_ID</code> vào
                file <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">.env</code> (OAuth Client
                ID từ Google Cloud Console) rồi khởi động lại server.
              </p>
            </div>
          ) : scriptState === 'error' ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-700">
              <p className="font-bold">Không tải được nút đăng nhập Google</p>
              <p className="mt-1">
                Kiểm tra kết nối mạng hoặc tiện ích chặn script (vd. AdBlock) rồi tải lại trang.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div ref={buttonRef} className="flex min-h-11 justify-center" />

              {scriptState === 'loading' && (
                <p className="text-center text-xs text-slate-400">Đang tải nút đăng nhập Google...</p>
              )}

              {error && (
                <p className="text-sm font-medium text-red-600 animate-shake">{error}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
