import React, { useRef, useState } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  AlertCircle,
  CheckCircle2,
  UserPlus,
  Plus,
  Trash2,
  Keyboard,
  Sparkles,
} from 'lucide-react';
import { Collection, Student, ExcelParseResult } from '../types';
import { parseExcelData, downloadSampleExcelTemplate } from '../utils/excel';
import { generateTransferContent, formatVND, validateTransferContentLength } from '../utils/vietqr';

interface NewStudentRow {
  student_name: string;
  student_code: string;
  payment_code: string;
  amount: string;
}

interface Props {
  collection: Collection;
  existingStudents: Student[];
  isOpen: boolean;
  onClose: () => void;
  onAdded: () => void;
}

const emptyRow = (defaultPaymentCode: string): NewStudentRow => ({
  student_name: '',
  student_code: '',
  payment_code: defaultPaymentCode,
  amount: '',
});

export const AddStudentsModal: React.FC<Props> = ({
  collection,
  existingStudents,
  isOpen,
  onClose,
  onAdded,
}) => {
  const [mode, setMode] = useState<'manual' | 'excel'>('manual');

  // Manual rows
  const [rows, setRows] = useState<NewStudentRow[]>([emptyRow(collection.code)]);

  // Excel import
  const [isParsing, setIsParsing] = useState(false);
  const [parseResult, setParseResult] = useState<ExcelParseResult | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const existingCodeSet = new Set(existingStudents.map(s => String(s.student_code || '').toUpperCase()));

  /** Check trùng mã học sinh trong đợt thu (không phân biệt hoa/thường) */
  const findDuplicateCodes = (list: { student_code: string }[]): string[] => {
    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const item of list) {
      const code = String(item.student_code || '').trim().toUpperCase();
      if (!code) continue;
      if (existingCodeSet.has(code) || seen.has(code)) {
        if (!duplicates.includes(code)) duplicates.push(code);
      }
      seen.add(code);
    }
    return duplicates;
  };

  const handleFileChange = async (selectedFile: File) => {
    setIsParsing(true);
    setSubmitError(null);
    try {
      const buffer = await selectedFile.arrayBuffer();
      setParseResult(await parseExcelData(buffer));
    } catch {
      setParseResult({
        validRows: [],
        errors: [{ row: 0, field: 'parse', message: 'Không thể đọc file Excel. Vui lòng kiểm tra lại định dạng file (.xlsx, .xls).' }],
        totalRows: 0,
      });
    } finally {
      setIsParsing(false);
    }
  };

  const updateRow = (idx: number, patch: Partial<NewStudentRow>) => {
    setRows(prev => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handleManualSubmit = async () => {
    const filledRows = rows.filter(r => r.student_name.trim() || r.student_code.trim() || r.amount.trim());

    if (filledRows.length === 0) {
      setSubmitError('Vui lòng nhập thông tin ít nhất một học sinh.');
      return;
    }

    for (const r of filledRows) {
      if (!r.student_name.trim() || !r.student_code.trim() || !r.payment_code.trim()) {
        setSubmitError('Mỗi dòng cần đủ: Tên học sinh, Mã học sinh, Mã thu tiền.');
        return;
      }
      const amount = Number(String(r.amount).replace(/[.,\s]/g, ''));
      if (isNaN(amount) || amount <= 0) {
        setSubmitError(`Số tiền của học sinh "${r.student_name}" không hợp lệ. Phải là số lớn hơn 0.`);
        return;
      }
      const content = generateTransferContent(r.student_code, r.payment_code);
      const validation = validateTransferContentLength(content);
      if (!validation.isValid) {
        setSubmitError(`Nội dung chuyển khoản "${content}" quá dài (${validation.length}/${validation.max} ký tự).`);
        return;
      }
    }

    const duplicateCodes = findDuplicateCodes(filledRows);
    if (duplicateCodes.length > 0) {
      setSubmitError(
        `Mã học sinh đã tồn tại trong đợt thu này: ${duplicateCodes.join(', ')}. Mã học sinh chỉ cần unique trong 1 đợt thu — vui lòng dùng mã khác.`
      );
      return;
    }

    await submitStudents(
      filledRows.map(r => ({
        student_name: r.student_name.trim(),
        student_code: r.student_code.trim().toUpperCase(),
        payment_code: r.payment_code.trim().toUpperCase(),
        amount: Number(String(r.amount).replace(/[.,\s]/g, '')),
      }))
    );
  };

  const handleExcelSubmit = async () => {
    if (!parseResult || parseResult.validRows.length === 0 || parseResult.errors.length > 0) {
      setSubmitError('Vui lòng tải lên file Excel hợp lệ không có lỗi trước khi tiếp tục.');
      return;
    }

    const duplicateCodes = findDuplicateCodes(parseResult.validRows);
    if (duplicateCodes.length > 0) {
      setSubmitError(
        `Mã học sinh đã tồn tại trong đợt thu này: ${duplicateCodes.join(', ')}. Vui lòng xóa các dòng trùng hoặc dùng mã khác.`
      );
      return;
    }

    await submitStudents(
      parseResult.validRows.map(r => ({
        student_name: r.student_name,
        student_code: r.student_code,
        payment_code: r.payment_code,
        amount: r.amount,
      }))
    );
  };

  const submitStudents = async (students: { student_name: string; student_code: string; payment_code: string; amount: number }[]) => {
    try {
      setIsSubmitting(true);
      setSubmitError(null);
      const res = await fetch(`/api/collections/${collection.id}/students`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ students, replace: false }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Có lỗi xảy ra khi thêm học sinh.');
      }
      onAdded();
      onClose();
    } catch (err: any) {
      setSubmitError(err.message || 'Lỗi kết nối máy chủ.');
    } finally {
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
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Thêm Học Sinh Vào Đợt Thu</h2>
              <p className="text-xs text-slate-500">
                {collection.name} • Mã học sinh chỉ cần không trùng trong đợt thu này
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

        {/* Mode switcher */}
        <div className="px-6 py-3 border-b border-slate-200 bg-indigo-50/40 flex items-center gap-2 shrink-0">
          <button
            onClick={() => setMode('manual')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              mode === 'manual' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Keyboard className="w-4 h-4" />
            Nhập tay
          </button>
          <button
            onClick={() => setMode('excel')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              mode === 'excel' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Upload className="w-4 h-4" />
            Import từ Excel
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {submitError && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          {mode === 'manual' && (
            <>
              <p className="text-xs text-slate-500">
                Mã thu tiền mặc định theo mã đợt thu <span className="font-mono font-bold text-indigo-700">{collection.code}</span> nhưng có thể sửa
                riêng cho từng học sinh (mã đợt và mã thu không ràng buộc nhau). Hệ thống sẽ tự sinh nội dung chuyển khoản và mã VietQR.
              </p>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 text-slate-600 sticky top-0 border-b border-slate-200 text-[11px] uppercase tracking-wider">
                      <tr>
                        <th className="p-2 text-center w-10">STT</th>
                        <th className="p-2">Tên học sinh *</th>
                        <th className="p-2">Mã học sinh *</th>
                        <th className="p-2">Mã thu tiền *</th>
                        <th className="p-2 text-right">Số tiền (VNĐ) *</th>
                        <th className="p-2 w-12"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-800">
                      {rows.map((row, idx) => {
                        const previewContent =
                          row.student_code && row.payment_code ? generateTransferContent(row.student_code, row.payment_code) : '';
                        return (
                          <React.Fragment key={idx}>
                            <tr className="hover:bg-slate-50/60">
                              <td className="p-2 text-center text-slate-400 font-mono">{idx + 1}</td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  placeholder="Nguyễn Văn A"
                                  value={row.student_name}
                                  onChange={(e) => updateRow(idx, { student_name: e.target.value })}
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs outline-none focus:bg-white focus:border-indigo-600"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  placeholder="HS001"
                                  value={row.student_code}
                                  onChange={(e) => updateRow(idx, { student_code: e.target.value.toUpperCase() })}
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-bold outline-none focus:bg-white focus:border-indigo-600 uppercase"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  placeholder={collection.code}
                                  value={row.payment_code}
                                  onChange={(e) => updateRow(idx, { payment_code: e.target.value.toUpperCase() })}
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono outline-none focus:bg-white focus:border-indigo-600 uppercase"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  placeholder="200000"
                                  value={row.amount}
                                  onChange={(e) => updateRow(idx, { amount: e.target.value.replace(/[^0-9.,\s]/g, '') })}
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-right outline-none focus:bg-white focus:border-indigo-600"
                                />
                              </td>
                              <td className="p-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => setRows(prev => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))}
                                  disabled={rows.length <= 1}
                                  className="text-slate-400 hover:text-rose-600 disabled:opacity-30 disabled:hover:text-slate-400 transition-colors"
                                  title="Xóa dòng này"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                            {previewContent && (
                              <tr className="bg-slate-50/50">
                                <td></td>
                                <td colSpan={5} className="px-2 pb-2 text-[11px] text-slate-500">
                                  Nội dung CK dự kiến: <span className="font-mono font-bold text-amber-800">{previewContent}</span>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setRows(prev => [...prev, emptyRow(collection.code)])}
                className="px-4 py-2 bg-white border border-dashed border-indigo-400 text-indigo-700 hover:bg-indigo-50 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Thêm dòng
              </button>
            </>
          )}

          {mode === 'excel' && (
            <>
              <div className="flex items-center justify-between p-3.5 bg-indigo-50 border border-indigo-200 rounded-xl text-xs">
                <div className="flex items-center gap-2.5">
                  <FileSpreadsheet className="w-5 h-5 text-indigo-600 shrink-0" />
                  <div>
                    <p className="font-bold text-indigo-950">Chưa có file mẫu Excel?</p>
                    <p className="text-indigo-800 text-[11px]">
                      Các cột: <code>Tên học sinh</code>, <code>Mã học sinh</code>, <code>Mã thu tiền</code>, <code>Tổng số tiền thu</code>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={downloadSampleExcelTemplate}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 text-indigo-700 font-bold rounded-lg border border-indigo-300 shadow-2xs transition-colors shrink-0 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải file mẫu
                </button>
              </div>

              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50/50 rounded-2xl p-6 text-center cursor-pointer transition-all"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx, .xls"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) handleFileChange(e.target.files[0]);
                  }}
                />
                <div className="w-12 h-12 bg-indigo-100 text-indigo-700 rounded-2xl flex items-center justify-center mx-auto mb-3">
                  <Upload className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-slate-800">Bấm để chọn file Excel danh sách học sinh</h4>
                <p className="text-xs text-slate-500 mt-1">Hỗ trợ định dạng .xlsx, .xls</p>
              </div>

              {isParsing && (
                <div className="p-4 bg-slate-50 rounded-xl text-center">
                  <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <p className="text-xs text-slate-600">Đang đọc và kiểm tra file Excel...</p>
                </div>
              )}

              {parseResult && parseResult.errors.length > 0 && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl">
                  <div className="flex items-center gap-2 text-rose-800 font-bold text-xs mb-2">
                    <AlertCircle className="w-4 h-4 text-rose-600" />
                    <span>Phát hiện {parseResult.errors.length} lỗi trong file Excel:</span>
                  </div>
                  <ul className="space-y-1 max-h-36 overflow-y-auto text-xs text-rose-700 pl-6 list-disc">
                    {parseResult.errors.map((err, idx) => (
                      <li key={idx}>{err.message}</li>
                    ))}
                  </ul>
                </div>
              )}

              {parseResult && parseResult.validRows.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="bg-slate-100 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span className="text-xs font-bold text-slate-800">
                        {parseResult.validRows.length} học sinh hợp lệ sẽ được thêm
                      </span>
                    </div>
                    <span className="text-xs font-bold text-indigo-700">
                      Tổng tiền: {formatVND(parseResult.validRows.reduce((sum, r) => sum + r.amount, 0))}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-xl hover:bg-slate-200 transition-colors"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={mode === 'manual' ? handleManualSubmit : handleExcelSubmit}
            disabled={isSubmitting || (mode === 'excel' && (!parseResult || parseResult.validRows.length === 0 || parseResult.errors.length > 0))}
            className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Đang thêm học sinh...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Thêm học sinh &amp; Sinh VietQR</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
