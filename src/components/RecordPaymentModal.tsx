import React, { useEffect, useState } from 'react';
import { X, AlertCircle, Wallet, CheckCircle2, AlertTriangle, Clock, Save } from 'lucide-react';
import { Student } from '../types';
import { formatVND } from '../utils/vietqr';

interface Props {
  student: Student | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: (student: Student) => void;
}

type DerivedStatus = 'CHUA_NOP' | 'NOP_THIEU' | 'DA_NOP_DU' | 'NOP_THUA';

function deriveStatus(paid: number, required: number): DerivedStatus {
  if (paid <= 0) return 'CHUA_NOP';
  if (paid < required) return 'NOP_THIEU';
  if (paid === required) return 'DA_NOP_DU';
  return 'NOP_THUA';
}

export const RecordPaymentModal: React.FC<Props> = ({ student, isOpen, onClose, onSaved }) => {
  const [paidInput, setPaidInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (student && isOpen) {
      setPaidInput(String(student.paid_amount || 0));
      setSubmitError(null);
    }
  }, [student, isOpen]);

  if (!isOpen || !student) return null;

  const required = Number(student.amount) || 0;
  const paid = Math.max(0, Number(paidInput.replace(/[.,\s]/g, '')) || 0);
  const status = deriveStatus(paid, required);

  const statusDisplay: Record<DerivedStatus, { label: string; className: string; icon: React.ReactNode }> = {
    CHUA_NOP: {
      label: 'Chưa nộp',
      className: 'bg-rose-100 text-rose-800',
      icon: <Clock className="w-4 h-4 text-rose-600" />,
    },
    NOP_THIEU: {
      label: `Nộp thiếu ${formatVND(required - paid)}`,
      className: 'bg-amber-100 text-amber-900',
      icon: <AlertTriangle className="w-4 h-4 text-amber-600" />,
    },
    DA_NOP_DU: {
      label: 'Đã nộp đủ',
      className: 'bg-emerald-100 text-emerald-800',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-600" />,
    },
    NOP_THUA: {
      label: `Nộp thừa ${formatVND(paid - required)}`,
      className: 'bg-orange-100 text-orange-900',
      icon: <AlertCircle className="w-4 h-4 text-orange-600" />,
    },
  };
  const display = statusDisplay[status];

  const handleSave = async () => {
    if (isNaN(paid) || paid < 0) {
      setSubmitError('Số tiền đã nộp không hợp lệ.');
      return;
    }
    try {
      setIsSubmitting(true);
      setSubmitError(null);
      const res = await fetch(`/api/collections/${student.collection_id}/students/${student.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paid_amount: paid }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.student) {
        throw new Error(data.error || 'Có lỗi xảy ra khi ghi nhận số tiền.');
      }
      onSaved(data.student);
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
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Ghi Nhận Số Tiền Đã Nộp</h2>
              <p className="text-xs text-slate-500">
                {student.student_name} • Mã <span className="font-mono font-bold text-indigo-700">{student.student_code}</span>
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

        {/* Body */}
        <div className="p-6 space-y-4">
          {submitError && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
            <span className="text-slate-500 font-semibold">Số tiền phải nộp</span>
            <span className="font-mono font-black text-slate-900">{formatVND(required)}</span>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Số tiền đã nộp (VNĐ)
            </label>
            <input
              type="text"
              autoFocus
              value={paidInput}
              onChange={(e) => setPaidInput(e.target.value.replace(/[^0-9.,\s]/g, ''))}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-bold text-right text-slate-900 focus:bg-white focus:border-indigo-600 outline-none"
            />
            <div className="flex items-center gap-2 mt-2">
              <button
                type="button"
                onClick={() => setPaidInput(String(required))}
                className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 rounded-lg text-[11px] font-bold transition-colors"
              >
                Đã nộp đủ ({formatVND(required)})
              </button>
              <button
                type="button"
                onClick={() => setPaidInput('0')}
                className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-800 rounded-lg text-[11px] font-bold transition-colors"
              >
                Bỏ ghi nhận (0 đ)
              </button>
            </div>
          </div>

          {/* Trạng thái suy ra */}
          <div className={`p-3.5 rounded-xl border border-slate-200 flex items-center justify-between ${display.className}`}>
            <div className="flex items-center gap-2 font-bold">
              {display.icon}
              <span>Trạng thái sau khi lưu</span>
            </div>
            <span className="font-black">{display.label}</span>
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
            onClick={handleSave}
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
                <span>Lưu ghi nhận</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
