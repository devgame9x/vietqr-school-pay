import React, { useState, useEffect } from 'react';
import {
  Search,
  Copy,
  Check,
  Building2,
  CreditCard,
  User,
  AlertCircle,
  QrCode,
  ArrowLeft,
  ShieldCheck,
  FileText,
  Download,
  School,
  Lock,
  Wallet,
  Eye
} from 'lucide-react';
import { PublicCollectionInfo, PublicStudentLookupResult } from '../types';
import { formatVND } from '../utils/vietqr';
import { downloadImage } from '../utils/download';
import { ParentStatusView } from './ParentStatusView';

interface Props {
  token: string;
}

type ParentMode = 'pay' | 'status';

const ModeTabs: React.FC<{ mode: ParentMode; onChange: (mode: ParentMode) => void }> = ({ mode, onChange }) => (
  <div className="bg-white rounded-2xl p-1.5 border border-slate-200 shadow-xs mb-4 flex gap-1">
    <button
      onClick={() => onChange('pay')}
      className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
        mode === 'pay' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
      }`}
    >
      <Wallet className="w-4 h-4" />
      Tra cứu &amp; Thanh toán
    </button>
    <button
      onClick={() => onChange('status')}
      className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
        mode === 'status' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
      }`}
    >
      <Eye className="w-4 h-4" />
      Trạng thái đóng tiền
    </button>
  </div>
);

export const ParentPaymentView: React.FC<Props> = ({ token }) => {
  const [collectionInfo, setCollectionInfo] = useState<PublicCollectionInfo | null>(null);
  const [loadingCollection, setLoadingCollection] = useState(true);
  const [collectionError, setCollectionError] = useState<string | null>(null);

  // 'pay' = tra cứu & thanh toán (mặc định), 'status' = tra cứu trạng thái đóng tiền (chỉ xem)
  const [mode, setMode] = useState<'pay' | 'status'>('pay');

  const [studentCodeInput, setStudentCodeInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<PublicStudentLookupResult | null>(null);

  // Copy feedback states
  const [copiedContent, setCopiedContent] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);

  useEffect(() => {
    fetchCollectionInfo();
  }, [token]);

  const fetchCollectionInfo = async () => {
    try {
      setLoadingCollection(true);
      setCollectionError(null);
      const res = await fetch(`/api/public/collection/${token}`);
      const data = await res.json();

      if (!res.ok || !data.success) {
        setCollectionError(data.message || 'Đợt thu không tồn tại hoặc link truy cập đã hết hạn.');
        return;
      }

      setCollectionInfo(data.collection);
    } catch (err) {
      setCollectionError('Không thể kết nối đến máy chủ. Vui lòng thử lại sau.');
    } finally {
      setLoadingCollection(false);
    }
  };

  const handleLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanCode = studentCodeInput.trim().toUpperCase();
    if (!cleanCode) {
      setLookupError('Vui lòng nhập Mã học sinh để tra cứu.');
      return;
    }

    try {
      setLookupLoading(true);
      setLookupError(null);
      setLookupResult(null);

      const res = await fetch('/api/public/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          publicToken: token,
          studentCode: cleanCode,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setLookupError(data.message || 'Không tìm thấy mã học sinh. Vui lòng kiểm tra lại.');
        return;
      }

      setLookupResult(data);
    } catch (err) {
      setLookupError('Không thể tra cứu thông tin lúc này. Vui lòng thử lại.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleCopy = (text: string, type: 'content' | 'account' | 'amount') => {
    navigator.clipboard.writeText(text);
    if (type === 'content') {
      setCopiedContent(true);
      setTimeout(() => setCopiedContent(false), 2000);
    } else if (type === 'account') {
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2000);
    } else if (type === 'amount') {
      setCopiedAmount(true);
      setTimeout(() => setCopiedAmount(false), 2000);
    }
  };

  const handleResetSearch = () => {
    setLookupResult(null);
    setLookupError(null);
    setStudentCodeInput('');
  };

  const handleDownloadQr = async () => {
    if (!lookupResult) return;
    try {
      setDownloadingQr(true);
      await downloadImage(
        lookupResult.student.vietqr_link,
        `VietQR_${lookupResult.student.student_code}.png`
      );
    } catch (error) {
      console.error('Không thể tải ảnh QR:', error);
      setLookupError('Không thể tải ảnh QR. Vui lòng thử lại.');
    } finally {
      setDownloadingQr(false);
    }
  };

  // Loading Collection State
  if (loadingCollection) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200 text-center max-w-sm w-full">
          <div className="w-12 h-12 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <h3 className="text-sm font-semibold text-slate-800">Đang tải thông tin đợt thu...</h3>
          <p className="text-xs text-slate-500 mt-1">Vui lòng chờ trong giây lát</p>
        </div>
      </div>
    );
  }

  // Error Collection State
  if (collectionError || !collectionInfo) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200 text-center max-w-md w-full">
          <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 mb-2">Thông báo</h2>
          <p className="text-sm text-slate-600 mb-6 leading-relaxed">
            {collectionError || 'Không tìm thấy đợt thu hợp lệ.'}
          </p>
        </div>
      </div>
    );
  }

  // Collection Closed State — vẫn cho phép sang tab tra cứu trạng thái đóng tiền
  if (collectionInfo.status === 'closed' && mode === 'pay') {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-slate-100 text-slate-900 pb-12">
        <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
          <div className="max-w-xl mx-auto px-4 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <School className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xs font-bold uppercase tracking-wider text-indigo-700">Cổng Thanh Toán Học Phí</h1>
                <p className="text-[11px] text-slate-500 font-medium">Chuẩn thanh toán VietQR Napas247</p>
              </div>
            </div>
          </div>
        </header>

        <main className="max-w-xl mx-auto px-4 pt-5">
          <ModeTabs mode={mode} onChange={setMode} />

          <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200 text-center max-w-md w-full mx-auto">
            <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Lock className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 mb-1">{collectionInfo.name}</h2>
            <span className="inline-block px-2.5 py-1 bg-rose-100 text-rose-800 text-xs font-medium rounded-full mb-3">
              Đợt thu đã đóng
            </span>
            <p className="text-sm text-slate-600 mb-6 leading-relaxed">
              Đợt thu này hiện đã kết thúc hoặc tạm ngưng nhận chuyển khoản. Vui lòng liên hệ nhà trường hoặc giáo viên chủ nhiệm nếu cần trợ giúp.
            </p>
            <button
              onClick={() => setMode('status')}
              className="w-full py-3 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5"
            >
              <Eye className="w-4 h-4" />
              Xem trạng thái đóng tiền của học sinh
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-slate-100 text-slate-900 pb-12">
      {/* Top Bar with School/App Branding */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <School className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xs font-bold uppercase tracking-wider text-indigo-700">Cổng Thanh Toán Học Phí</h1>
              <p className="text-[11px] text-slate-500 font-medium">Chuẩn thanh toán VietQR Napas247</p>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 pt-5">
        <ModeTabs mode={mode} onChange={setMode} />

        {mode === 'status' ? (
          <ParentStatusView token={token} />
        ) : (
        <>
        {/* Collection Header Banner */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs mb-4">
          <div className="flex items-start justify-between gap-3 mb-2">
            <div>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Đang mở thu tiền
              </span>
              <h2 className="text-base font-bold text-slate-900 mt-2 uppercase tracking-wide">
                {collectionInfo.name}
              </h2>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-slate-400 font-mono">Mã đợt: {collectionInfo.code}</span>
            </div>
          </div>

          {collectionInfo.description && (
            <p className="text-xs text-slate-600 mt-1 line-clamp-2">
              {collectionInfo.description}
            </p>
          )}
        </div>

        {/* Search Input State (when no student is selected yet) */}
        {!lookupResult ? (
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm animate-fadeIn">
            <div className="text-center mb-6">
              <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-3">
                <Search className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Tra Cứu Khoản Thu Học Sinh</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                Vui lòng nhập chính xác <strong className="text-slate-700">Mã học sinh</strong> do nhà trường hoặc giáo viên chủ nhiệm cung cấp.
              </p>
            </div>

            <form onSubmit={handleLookup} className="space-y-4">
              <div>
                <label htmlFor="studentCode" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Mã học sinh
                </label>
                <div className="relative">
                  <input
                    id="studentCode"
                    type="text"
                    value={studentCodeInput}
                    onChange={(e) => {
                      setStudentCodeInput(e.target.value);
                      if (lookupError) setLookupError(null);
                    }}
                    placeholder="Ví dụ: HS001, HS002..."
                    className="w-full pl-4 pr-10 py-3 text-base font-mono uppercase bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none transition-all placeholder:text-slate-400 font-semibold text-slate-800"
                    autoFocus
                  />
                  {studentCodeInput && (
                    <button
                      type="button"
                      onClick={() => setStudentCodeInput('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1.5 py-0.5 rounded"
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </div>

              {lookupError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2 animate-shake">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <p className="font-medium leading-relaxed">{lookupError}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={lookupLoading || !studentCodeInput.trim()}
                className="w-full py-3.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
              >
                {lookupLoading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Đang tìm kiếm học sinh...</span>
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    <span>XEM KHOẢN THU</span>
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-100 text-center">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Bảo mật: Phụ huynh chỉ xem được đúng thông tin học sinh của mình</span>
              </div>
            </div>
          </div>
        ) : (
          /* Result: Student Fee & VietQR Payment Display */
          <div className="space-y-4 animate-fadeIn">
            {/* Student Info Card */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <span className="text-[11px] font-bold text-indigo-600 uppercase tracking-wider">Học sinh</span>
                  <h3 className="text-lg font-bold text-slate-900 mt-0.5">{lookupResult.student.student_name}</h3>
                </div>
                <div className="text-right">
                  <span className="inline-block px-3 py-1 bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-mono font-bold rounded-lg">
                    {lookupResult.student.student_code}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-4 text-xs">
                <div>
                  <span className="text-slate-400 block text-[11px]">Khoản thu:</span>
                  <span className="font-semibold text-slate-800">{lookupResult.collection.name}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Số tiền cần nộp:</span>
                  <span className="font-bold text-rose-600 text-base">
                    {formatVND(lookupResult.student.amount)}
                  </span>
                </div>
              </div>
            </div>

            {/* VietQR Quick Link Display Card */}
            <div className="bg-white rounded-2xl p-6 border-2 border-indigo-100 shadow-sm text-center">
              <div className="flex items-center justify-center gap-2 mb-3">
                <QrCode className="w-5 h-5 text-indigo-600" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Mã VietQR Chuyển Khoản Tự Động
                </span>
              </div>

              <p className="text-xs text-slate-500 mb-4 max-w-sm mx-auto">
                Mở ứng dụng Ngân hàng (App Banking) bất kỳ và <strong>Quét mã QR</strong> bên dưới để tự động điền đúng Số tiền &amp; Nội dung.
              </p>

              {/* VietQR Image Container */}
              <div className="bg-white p-3 rounded-2xl border-2 border-slate-200 inline-block shadow-sm mb-4">
                <img
                  src={lookupResult.student.vietqr_link}
                  alt={`VietQR ${lookupResult.student.student_name}`}
                  className="w-64 h-auto max-w-full mx-auto rounded-xl"
                  referrerPolicy="no-referrer"
                />
              </div>

              <div className="flex justify-center mb-2">
                <button
                  onClick={handleDownloadQr}
                  disabled={downloadingQr}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingQr ? 'Đang tải...' : 'Tải ảnh mã QR về máy'}
                </button>
              </div>
            </div>

            {/* Bank Transfer Details Breakdown (with Copy buttons) */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 pb-2 border-b border-slate-100">
                Thông tin chuyển khoản thủ công
              </h4>

              {/* 1. Transfer Content (CRITICAL) */}
              <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-bold text-amber-900 flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5" />
                    Nội dung chuyển khoản (Bắt buộc giữ nguyên):
                  </span>
                  <button
                    onClick={() => handleCopy(lookupResult.student.payment_content, 'content')}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all flex items-center gap-1 ${
                      copiedContent
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-600 hover:bg-amber-700 text-white shadow-xs'
                    }`}
                  >
                    {copiedContent ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedContent ? 'Đã sao chép' : 'Sao chép'}
                  </button>
                </div>
                <div className="text-base font-mono font-black text-amber-950 tracking-wider">
                  {lookupResult.student.payment_content}
                </div>
                <p className="text-[11px] text-amber-800 mt-1">
                  * Hệ thống sẽ tự động gạch nợ học phí dựa trên chính xác nội dung này.
                </p>
              </div>

              {/* 2. Amount */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-[11px] text-slate-400 block font-medium">Số tiền chính xác</span>
                  <span className="text-base font-bold text-rose-600 font-mono">
                    {formatVND(lookupResult.student.amount)}
                  </span>
                </div>
                <button
                  onClick={() => handleCopy(String(lookupResult.student.amount), 'amount')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1 ${
                    copiedAmount
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  {copiedAmount ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-slate-500" />}
                  {copiedAmount ? 'Đã sao chép' : 'Sao chép số tiền'}
                </button>
              </div>

              {/* 3. Bank Account */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-[11px] text-slate-400 block font-medium">Số tài khoản nhận</span>
                  <span className="text-sm font-bold text-slate-900 font-mono">
                    {lookupResult.collection.bank_account}
                  </span>
                </div>
                <button
                  onClick={() => handleCopy(lookupResult.collection.bank_account, 'account')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1 ${
                    copiedAccount
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  {copiedAccount ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-slate-500" />}
                  {copiedAccount ? 'Đã sao chép' : 'Sao chép STK'}
                </button>
              </div>

              {/* 4. Bank Name & Account Holder */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Ngân hàng thụ hưởng:</span>
                  <span className="font-semibold text-slate-900 text-right">{lookupResult.collection.bank_name}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Tên chủ tài khoản:</span>
                  <span className="font-bold text-slate-900 uppercase">{lookupResult.collection.account_name}</span>
                </div>
              </div>
            </div>

            {/* Back to search other student button */}
            <div className="pt-2">
              <button
                onClick={handleResetSearch}
                className="w-full py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                Tra cứu cho học sinh khác
              </button>
            </div>
          </div>
        )}
        </>
        )}
      </main>
    </div>
  );
};
