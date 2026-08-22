import React, { useEffect, useState } from 'react';
import { X, AlertCircle, Pencil, Save } from 'lucide-react';
import { Collection, Student } from '../types';
import { generateTransferContent, formatVND, validateTransferContentLength } from '../utils/vietqr';

interface Props {
  collection: Collection;
  student: Student | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export const EditStudentModal: React.FC<Props> = ({ collection, student, isOpen, onClose, onSaved }) => {
  const [studentName, setStudentName] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [paymentCode, setPaymentCode] = useState('');
  const [amount, setAmount] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (student && isOpen) {
      setStudentName(student.student_name || '');
      setStudentCode(student.student_code || '');
      setPaymentCode(student.payment_code || '');
      setAmount(String(student.amount || ''));
      setSubmitError(null);
    }
  }, [student, isOpen]);

  if (!isOpen || !student) return null;

  const previewContent =
    studentCode && paymentCode ? generateTransferContent(studentCode, paymentCode) : '';

  const handleSubmit = async () => {
    const name = studentName.trim();
    const code = studentCode.trim().toUpperCase();
    const payCode = paymentCode.trim().toUpperCase();
    const parsedAmount = Number(amount.replace(/[.,\s]/g, ''));

    if (!name || !code || !payCode) {
      setSubmitError('Tên học sinh, mã học sinh và mã thu tiền không được để trống.');
      return;
    }
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setSubmitError('Số tiền không hợp lệ. Phải là số lớn hơn 0.');
      return;
    }
    const content = generateTransferContent(code, payCode);
    const validation = validateTransferContentLength(content);
    if (!validation.isValid) {
      setSubmitError(`Nội dung chuyển khoản "${content}" quá dài (${validation.length}/${validation.max} ký tự).`);
      return;
    }

    try {
      setIsSubmitting(true);
      setSubmitError(null);
      const res = await fetch(`/api/collections/${collection.id}/students/${student.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ student_name: name, student_code: code, payment_code: payCode, amount: parsedAmount }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Có lỗi xảy ra khi sửa học sinh.');
      }
      onSaved();
      onClose();
    } catch (err: any) {
      setSubmitError(err.message || 'Lỗi kết nối máy chủ.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Pencil className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Sửa Thông Tin Học Sinh</h2>
              <p className="text-xs text-slate-500">Chỉ được sửa học sinh chưa nộp tiền</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-2 rounded-xl hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {submitError && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Tên học sinh <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-indigo-600 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Mã học sinh <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={studentCode}
              onChange={(e) => setStudentCode(e.target.value.toUpperCase())}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-indigo-600 outline-none uppercase"
            />
            <p className="text-[11px] text-slate-400 mt-1">Mã chỉ cần không trùng với học sinh khác trong đợt thu này.</p>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Mã thu tiền <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              placeholder={collection.code}
              value={paymentCode}
              onChange={(e) => setPaymentCode(e.target.value.toUpperCase())}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-indigo-600 outline-none uppercase"
            />
            <p className="text-[11px] text-slate-400 mt-1">Không bắt buộc trùng mã đợt thu — nhập mã thu tùy ý.</p>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Số tiền phải nộp (VNĐ) <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,\s]/g, ''))}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-right text-slate-900 focus:bg-white focus:border-indigo-600 outline-none"
            />
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs">
            {previewContent && (
              <div className="flex justify-between">
                <span className="text-slate-500">Nội dung CK mới</span>
                <span className="font-mono font-bold text-amber-800">{previewContent}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-500">Số tiền mới</span>
              <span className="font-mono font-bold text-rose-600">
                {formatVND(Number(amount.replace(/[.,\s]/g, '')) || 0)}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-200">
              Lưu sẽ tự sinh lại nội dung chuyển khoản và mã VietQR theo thông tin mới.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-xl hover:bg-slate-200 transition-colors"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Đang lưu...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Lưu thay đổi</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
