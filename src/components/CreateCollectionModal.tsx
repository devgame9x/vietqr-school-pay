import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  AlertCircle,
  CheckCircle2,
  Building2,
  CreditCard,
  User,
  Calendar,
  Layers,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Info
} from 'lucide-react';
import { VIETNAMESE_BANKS } from '../data/banks';
import { ExcelParseResult, ExcelImportRow } from '../types';
import { parseExcelData, downloadSampleExcelTemplate } from '../utils/excel';
import { generateTransferContent, formatVND } from '../utils/vietqr';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newCollectionId: string) => void;
}

export const CreateCollectionModal: React.FC<Props> = ({ isOpen, onClose, onSuccess }) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Form Step 1: Collection & Bank Details
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [bankCode, setBankCode] = useState('MB');
  const [bankAccount, setBankAccount] = useState('');
  const [accountName, setAccountName] = useState('');
  const [description, setDescription] = useState('');

  // Form Step 2: Excel Upload & Validation
  const [file, setFile] = useState<File | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parseResult, setParseResult] = useState<ExcelParseResult | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileChange = async (selectedFile: File) => {
    setFile(selectedFile);
    setIsParsing(true);
    setSubmitError(null);

    try {
      const buffer = await selectedFile.arrayBuffer();
      const result = await parseExcelData(buffer);
      setParseResult(result);
    } catch (err: any) {
      setParseResult({
        validRows: [],
        errors: [{ row: 0, field: 'parse', message: 'Không thể đọc file Excel. Vui lòng kiểm tra lại định dạng file (.xlsx, .xls).' }],
        totalRows: 0,
      });
    } finally {
      setIsParsing(false);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  const handleStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim() || !bankCode || !bankAccount.trim() || !accountName.trim()) {
      setSubmitError('Vui lòng điền đầy đủ các thông tin bắt buộc.');
      return;
    }
    setSubmitError(null);
    setStep(2);
  };

  const handleSubmit = async () => {
    if (!parseResult || parseResult.validRows.length === 0) {
      setSubmitError('Vui lòng tải lên file Excel có ít nhất một dòng dữ liệu hợp lệ.');
      return;
    }

    if (parseResult.errors.length > 0) {
      setSubmitError('Vui lòng sửa các lỗi trong file Excel trước khi tiếp tục.');
      return;
    }

    try {
      setIsSubmitting(true);
      setSubmitError(null);

      const res = await fetch('/api/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim().toUpperCase(),
          start_date: startDate,
          end_date: endDate,
          bank_code: bankCode,
          bank_account: bankAccount.trim(),
          account_name: accountName.trim().toUpperCase(),
          description: description.trim(),
          students: parseResult.validRows,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Có lỗi xảy ra khi tạo đợt thu.');
      }

      onSuccess(data.collection.id);
    } catch (err: any) {
      setSubmitError(err.message || 'Lỗi kết nối máy chủ.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Tạo Đợt Thu Học Phí Mới</h2>
              <p className="text-xs text-slate-500">
                {step === 1 && 'Bước 1: Thiết lập thông tin đợt thu & tài khoản thụ hưởng'}
                {step === 2 && 'Bước 2: Upload Excel & Kiểm tra dữ liệu học sinh'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-2 rounded-xl hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper indicator */}
        <div className="px-6 py-2.5 bg-indigo-50/50 border-b border-indigo-100 flex items-center justify-between text-xs font-semibold shrink-0">
          <div className="flex items-center gap-2">
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] ${
                step >= 1 ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600'
              }`}
            >
              1
            </span>
            <span className={step === 1 ? 'text-indigo-900' : 'text-slate-500'}>Thông tin & Tài khoản</span>
          </div>

          <div className="w-12 h-0.5 bg-slate-200" />

          <div className="flex items-center gap-2">
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] ${
                step >= 2 ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600'
              }`}
            >
              2
            </span>
            <span className={step === 2 ? 'text-indigo-900' : 'text-slate-500'}>Import Excel & VietQR</span>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {submitError && (
            <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Lỗi không thể tiếp tục:</p>
                <p className="mt-0.5">{submitError}</p>
              </div>
            </div>
          )}

          {/* STEP 1: Details and Bank Account */}
          {step === 1 && (
            <form id="step1-form" onSubmit={handleStep1Next} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Tên đợt thu <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ví dụ: Quỹ lớp tháng 9, Tiền tham quan..."
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (!code) {
                        // Suggest code
                        const clean = e.target.value
                          .normalize('NFD')
                          .replace(/[\u0300-\u036f]/g, '')
                          .replace(/[^a-zA-Z0-9]/g, '')
                          .toUpperCase()
                          .slice(0, 12);
                        if (clean) setCode(clean);
                      }
                    }}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Mã đợt thu <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ví dụ: QUYLOP09, THAMQUAN09"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 outline-none uppercase"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">Dùng để tự động tạo nội dung CK: [MãHS]-[MãThu]</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Ngày bắt đầu
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-indigo-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Ngày kết thúc
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-indigo-600 outline-none"
                  />
                </div>
              </div>

              {/* Bank Information Section */}
              <div className="pt-3 border-t border-slate-200">
                <h3 className="text-xs font-bold text-indigo-900 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-indigo-600" />
                  Thông tin tài khoản nhận tiền (Tạo mã VietQR)
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Ngân hàng <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={bankCode}
                      onChange={(e) => setBankCode(e.target.value)}
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-indigo-600 outline-none font-medium"
                    >
                      {VIETNAMESE_BANKS.map((b) => (
                        <option key={b.code} value={b.code}>
                          {b.shortName} - {b.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Số tài khoản <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ví dụ: 0388999888"
                      value={bankAccount}
                      onChange={(e) => setBankAccount(e.target.value.replace(/\s+/g, ''))}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-indigo-600 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Tên chủ tài khoản <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ví dụ: NGUYEN THI CO GIAO"
                      value={accountName}
                      onChange={(e) => setAccountName(e.target.value.toUpperCase())}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:border-indigo-600 outline-none uppercase"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Ghi chú / Hướng dẫn phụ huynh
                </label>
                <textarea
                  rows={2}
                  placeholder="Ghi chú thêm về mục đích thu hoặc thời hạn..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-indigo-600 outline-none resize-none"
                />
              </div>
            </form>
          )}

          {/* STEP 2: Upload Excel & Real-Time Validator */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Template download card */}
              <div className="flex items-center justify-between p-3.5 bg-indigo-50 border border-indigo-200 rounded-xl text-xs">
                <div className="flex items-center gap-2.5">
                  <FileSpreadsheet className="w-5 h-5 text-indigo-600 shrink-0" />
                  <div>
                    <p className="font-bold text-indigo-950">Chưa có file mẫu Excel?</p>
                    <p className="text-indigo-800 text-[11px]">
                      File mẫu gồm các cột: <code>Tên học sinh</code>, <code>Mã học sinh</code>, <code>Mã thu tiền</code>, <code>Tổng số tiền thu</code>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={downloadSampleExcelTemplate}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 text-indigo-700 font-bold rounded-lg border border-indigo-300 shadow-2xs transition-colors shrink-0 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải file Excel mẫu
                </button>
              </div>

              {/* Upload Drop Zone */}
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all ${
                  dragActive
                    ? 'border-indigo-600 bg-indigo-50/50'
                    : 'border-slate-300 hover:border-indigo-400 bg-slate-50/50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx, .xls"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleFileChange(e.target.files[0]);
                    }
                  }}
                />

                <div className="w-12 h-12 bg-indigo-100 text-indigo-700 rounded-2xl flex items-center justify-center mx-auto mb-3">
                  <Upload className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-slate-800">
                  {file ? file.name : 'Kéo thả file Excel vào đây hoặc bấm để chọn'}
                </h4>
                <p className="text-xs text-slate-500 mt-1">Hỗ trợ định dạng .xlsx, .xls</p>
              </div>

              {/* Parsing State */}
              {isParsing && (
                <div className="p-4 bg-slate-50 rounded-xl text-center">
                  <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <p className="text-xs text-slate-600">Đang đọc và kiểm tra tính hợp lệ của file Excel...</p>
                </div>
              )}

              {/* Errors Detected Display */}
              {parseResult && parseResult.errors.length > 0 && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl">
                  <div className="flex items-center gap-2 text-rose-800 font-bold text-xs mb-2">
                    <AlertCircle className="w-4 h-4 text-rose-600" />
                    <span>Phát hiện {parseResult.errors.length} lỗi trong file Excel:</span>
                  </div>
                  <ul className="space-y-1 max-h-36 overflow-y-auto text-xs text-rose-700 pl-6 list-disc">
                    {parseResult.errors.map((err, idx) => (
                      <li key={idx} className="leading-tight font-medium">
                        {err.message}
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-rose-600 mt-2 font-medium">
                    * Vui lòng chỉnh sửa file Excel theo các dòng cảnh báo trên và tải lên lại.
                  </p>
                </div>
              )}

              {/* Success Preview Table */}
              {parseResult && parseResult.validRows.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="bg-slate-100 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span className="text-xs font-bold text-slate-800">
                        Đã kiểm tra: {parseResult.validRows.length} học sinh hợp lệ
                      </span>
                    </div>
                    <span className="text-xs font-bold text-indigo-700">
                      Tổng tiền: {formatVND(parseResult.validRows.reduce((sum, r) => sum + r.amount, 0))}
                    </span>
                  </div>

                  <div className="max-h-56 overflow-y-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 text-slate-600 sticky top-0 border-b border-slate-200">
                        <tr>
                          <th className="p-2 text-center w-10">STT</th>
                          <th className="p-2">Tên học sinh</th>
                          <th className="p-2">Mã HS</th>
                          <th className="p-2">Mã thu</th>
                          <th className="p-2 text-right">Số tiền</th>
                          <th className="p-2">Nội dung CK dự kiến</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-800">
                        {parseResult.validRows.map((row, idx) => {
                          const previewContent = generateTransferContent(row.student_code, row.payment_code);
                          return (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="p-2 text-center text-slate-400 font-mono">{idx + 1}</td>
                              <td className="p-2 font-medium">{row.student_name}</td>
                              <td className="p-2 font-mono font-bold text-indigo-700">{row.student_code}</td>
                              <td className="p-2 font-mono text-slate-600">{row.payment_code}</td>
                              <td className="p-2 text-right font-bold text-rose-600 font-mono">
                                {formatVND(row.amount)}
                              </td>
                              <td className="p-2 font-mono text-slate-700 bg-slate-50/50">
                                {previewContent}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between shrink-0">
          {step === 1 ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-xl hover:bg-slate-200 transition-colors"
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                form="step1-form"
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <span>Tiếp tục: Upload Excel</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-xl hover:bg-slate-200 transition-colors flex items-center gap-1"
              >
                <ArrowLeft className="w-4 h-4" />
                Quay lại Bước 1
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={
                  isSubmitting ||
                  !parseResult ||
                  parseResult.validRows.length === 0 ||
                  parseResult.errors.length > 0
                }
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Đang tạo đợt thu &amp; VietQR...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Hoàn tất &amp; Sinh VietQR hàng loạt</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
