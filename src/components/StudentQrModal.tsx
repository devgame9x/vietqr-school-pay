import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Copy, Check, Download, QrCode } from 'lucide-react';
import { Student, Collection } from '../types';
import { formatVND } from '../utils/vietqr';
import { downloadImage } from '../utils/download';

interface Props {
  student: Student | null;
  collection: Collection | null;
  isOpen: boolean;
  onClose: () => void;
}

export const StudentQrModal: React.FC<Props> = ({ student, collection, isOpen, onClose }) => {
  const [copiedContent, setCopiedContent] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);

  if (!isOpen || !student) return null;

  const handleCopyContent = () => {
    navigator.clipboard.writeText(student.payment_content);
    setCopiedContent(true);
    setTimeout(() => setCopiedContent(false), 2000);
  };

  const handleDownloadQr = async () => {
    try {
      setDownloadingQr(true);
      await downloadImage(student.vietqr_link, `VietQR_${student.student_code}.png`);
    } catch (error) {
      console.error('Không thể tải ảnh QR:', error);
      window.alert('Không thể tải ảnh QR. Vui lòng thử lại.');
    } finally {
      setDownloadingQr(false);
    }
  };

  const modal = (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">{student.student_name}</h3>
              <p className="text-[11px] font-mono text-indigo-600 font-semibold">{student.student_code}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 text-center">
          {/* VietQR Image */}
          <div className="bg-white p-3 rounded-2xl border-2 border-slate-200 inline-block shadow-sm mb-4">
            <img
              src={student.vietqr_link}
              alt={`VietQR ${student.student_name}`}
              className="w-56 h-auto max-w-full mx-auto rounded-xl"
              referrerPolicy="no-referrer"
            />
          </div>

          <div className="text-left bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs space-y-2 mb-4">
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Số tiền:</span>
              <span className="font-bold text-rose-600 text-sm">{formatVND(student.amount)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Nội dung CK:</span>
              <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900">
                <span>{student.payment_content}</span>
                <button
                  onClick={handleCopyContent}
                  title="Sao chép nội dung"
                  className="text-slate-400 hover:text-indigo-600 p-1 rounded"
                >
                  {copiedContent ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            {collection && (
              <>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Ngân hàng:</span>
                  <span className="font-semibold text-slate-800">{collection.bank_name}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">STK nhận:</span>
                  <span className="font-mono font-bold text-slate-800">{collection.bank_account}</span>
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleDownloadQr}
              disabled={downloadingQr}
              className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadingQr ? 'Đang tải...' : 'Tải ảnh QR'}
            </button>
            <button
              onClick={onClose}
              className="py-2 px-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 transition-colors"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modal;

  return createPortal(modal, document.body);
};
