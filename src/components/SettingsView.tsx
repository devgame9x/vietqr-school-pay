import React, { useState, useRef } from 'react';
import {
  Building2,
  RefreshCw,
  ShieldCheck,
  Zap,
  HelpCircle,
  FileSpreadsheet,
  CheckCircle2,
  Download,
  Upload,
  Database,
  AlertCircle
} from 'lucide-react';
import { downloadSampleExcelTemplate } from '../utils/excel';

interface Props {
  onResetDemo: () => void;
}

export const SettingsView: React.FC<Props> = ({ onResetDemo }) => {
  const [resetLoading, setResetLoading] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Backup / restore
  const [importLoading, setImportLoading] = useState(false);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExportBackup = () => {
    setActionError(null);
    setBackupSuccess(null);
    // Let the browser handle the download via Content-Disposition header
    window.location.href = '/api/backup/export';
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!confirm(`Khôi phục từ file "${file.name}"?\nToàn bộ dữ liệu hiện tại sẽ bị GHI ĐÈ và không thể hoàn tác.\nNên bấm "Tải file backup" trước để lưu lại bản hiện tại.`)) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const formData = new FormData();
    formData.append('backup', file);

    try {
      setImportLoading(true);
      setActionError(null);
      setBackupSuccess(null);

      const res = await fetch('/api/backup/import', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setBackupSuccess(
          `Khôi phục thành công: ${data.stats.collections} đợt thu, ${data.stats.students} học sinh, ${data.stats.reconciliations} phiên đối soát.`
        );
        onResetDemo(); // reuse parent refresh callback to reload admin data
      } else {
        setActionError(data.error || 'Không thể khôi phục dữ liệu từ file backup.');
      }
    } catch (err) {
      setActionError('Không thể khôi phục dữ liệu. Lỗi mạng hoặc file quá lớn.');
    } finally {
      setImportLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleReset = async () => {
    if (!confirm('Bạn có chắc muốn khôi phục dữ liệu mẫu ban đầu? Các đợt thu mới thêm sẽ được làm mới.')) {
      return;
    }

    try {
      setResetLoading(true);
      setActionError(null);
      const res = await fetch('/api/reset-demo', { method: 'POST' });
      if (res.ok) {
        onResetDemo();
        setResetSuccess(true);
        setTimeout(() => setResetSuccess(false), 3000);
      } else {
        const data = await res.json().catch(() => null);
        setActionError(data?.error || 'Không thể khôi phục dữ liệu demo.');
      }
    } catch (err) {
      setActionError('Không thể khôi phục dữ liệu demo. Lỗi mạng.');
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn max-w-4xl">
      {actionError && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-xs">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="flex-1">{actionError}</span>
          <button
            onClick={() => setActionError(null)}
            className="text-red-500 hover:text-red-700 cursor-pointer shrink-0"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>
      )}
      {/* Header */}
      <div className="pb-4 border-b border-slate-200">
        <h1 className="text-xl font-bold text-slate-900">Cài Đặt &amp; Hướng Dẫn Hệ Thống</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Quản lý cấu hình tài khoản VietQR, khôi phục dữ liệu kiểm thử và tài liệu hướng dẫn
        </p>
      </div>

      {/* Backup & Restore Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-2xs space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Sao lưu &amp; Khôi phục dữ liệu</h3>
            <p className="text-xs text-slate-500">
              Toàn bộ dữ liệu nằm trong file <span className="font-mono text-indigo-700">data/database.json</span> trên máy chủ (không đưa lên Git)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Export */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <div className="flex items-center gap-2">
              <Download className="w-4 h-4 text-emerald-600" />
              <h4 className="text-xs font-bold text-slate-900">Tải file backup</h4>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Tải toàn bộ dữ liệu hiện tại về máy dưới dạng file <span className="font-mono">.json</span>. Nên làm định kỳ và trước mỗi lần deploy.
            </p>
            <button
              onClick={handleExportBackup}
              className="w-full px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Tải file backup
            </button>
          </div>

          {/* Import */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <div className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-amber-600" />
              <h4 className="text-xs font-bold text-slate-900">Khôi phục từ file</h4>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Nạp lại dữ liệu từ file backup <span className="font-mono">.json</span>.{' '}
              <span className="font-bold text-rose-700">Ghi đè toàn bộ dữ liệu hiện tại.</span>
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportBackup}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={importLoading}
              className="w-full px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Upload className={`w-3.5 h-3.5 ${importLoading ? 'animate-pulse' : ''}`} />
              {importLoading ? 'Đang khôi phục...' : 'Chọn file backup'}
            </button>
          </div>
        </div>

        {backupSuccess && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{backupSuccess}</span>
          </div>
        )}
      </div>

      {/* Demo Reset Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Khôi phục dữ liệu mẫu (Demo Data)</h3>
              <p className="text-xs text-slate-500">
                Tải lại bộ dữ liệu đợt thu "Quỹ lớp Tháng 9" và "Tiền tham quan" để kiểm thử nhanh các tính năng
              </p>
            </div>
          </div>

          <button
            onClick={handleReset}
            disabled={resetLoading}
            className="px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resetLoading ? 'animate-spin' : ''}`} />
            <span>{resetLoading ? 'Đang khôi phục...' : 'Khôi phục Demo'}</span>
          </button>
        </div>

        {resetSuccess && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Đã khôi phục thành công toàn bộ dữ liệu mẫu ban đầu!</span>
          </div>
        )}
      </div>

      {/* Excel Template & Rule reference */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-2xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Quy tắc chuẩn File Excel Import</h3>
          </div>
          <button
            onClick={downloadSampleExcelTemplate}
            className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            Tải mẫu .xlsx
          </button>
        </div>

        <div className="text-xs text-slate-600 space-y-2">
          <p>
            File Excel bắt buộc phải có dòng tiêu đề chứa 4 cột sau (hệ thống tự động nhận diện kể cả khi viết hoa/thường hoặc không dấu):
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px] pt-1">
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
              <span className="font-bold text-indigo-700">Tên học sinh:</span> Họ và tên hiển thị cho phụ huynh
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
              <span className="font-bold text-indigo-700">Mã học sinh:</span> Mã định danh duy nhất (ví dụ: HS001)
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
              <span className="font-bold text-indigo-700">Mã thu tiền:</span> Mã định danh khoản thu (ví dụ: QUYLOP)
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
              <span className="font-bold text-indigo-700">Tổng số tiền thu:</span> Số tiền nộp (ví dụ: 200000)
            </div>
          </div>
        </div>
      </div>

      {/* VietQR Architecture & Future Extensions Info */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-2xs space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
          <Zap className="w-5 h-5 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-900">Cơ chế bảo mật &amp; Khả năng mở rộng SePay</h3>
        </div>

        <div className="text-xs text-slate-600 space-y-3 leading-relaxed">
          <div className="p-3 bg-indigo-50/50 border border-indigo-100 rounded-xl">
            <h4 className="font-bold text-indigo-950 mb-1 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-indigo-600" />
              Bảo mật tuyệt đối thông tin học sinh
            </h4>
            <p className="text-indigo-900/90 text-[11px]">
              Trang công khai dành cho phụ huynh (<code>/pay/:publicToken</code>) hoàn toàn không chứa danh sách toàn trường. API chỉ trả về đúng thông tin khi phụ huynh nhập chính xác Mã học sinh.
            </p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <h4 className="font-bold text-slate-900 mb-1 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-slate-700" />
              Tích hợp SePay / Webhook ngân hàng tự động
            </h4>
            <p className="text-slate-600 text-[11px]">
              Kiến trúc hệ thống sử dụng cú pháp <code>[MãHS]-[MãThu]</code> (ví dụ: <code>HS001-QUYLOP</code>). Khi tích hợp cổng SePay hoặc Webhook biến động số dư ngân hàng, hệ thống có thể đối chiếu tự động 100% nội dung chuyển khoản và đánh dấu <strong>Đã nộp</strong> ngay khi tiền về tài khoản.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
