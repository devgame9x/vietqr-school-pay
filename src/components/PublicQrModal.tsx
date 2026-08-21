import React, { useState } from 'react';
import { X, Copy, Check, ExternalLink, QrCode, Download } from 'lucide-react';
import { Collection } from '../types';
import { downloadImage } from '../utils/download';

interface Props {
  collection: Collection;
  isOpen: boolean;
  onClose: () => void;
}

export const PublicQrModal: React.FC<Props> = ({ collection, isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);

  if (!isOpen) return null;

  const publicUrl = `${window.location.origin}/pay/${collection.public_token}`;
  // Generate QR code for the URL itself using standard QR API
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=350x350&data=${encodeURIComponent(publicUrl)}&margin=15`;

  const handleCopy = () => {
    navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadQr = async () => {
    try {
      setDownloadingQr(true);
      await downloadImage(qrUrl, `QR_CongKhai_${collection.code}.png`);
    } catch (error) {
      console.error('Không thể tải ảnh QR:', error);
      window.alert('Không thể tải ảnh QR. Vui lòng thử lại.');
    } finally {
      setDownloadingQr(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-base">Link & Mã QR Đợt Thu</h3>
              <p className="text-xs text-slate-500">{collection.name}</p>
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
        <div className="p-6 text-center">
          <p className="text-xs text-slate-600 mb-4 text-left bg-emerald-50 text-emerald-800 p-3 rounded-xl border border-emerald-200">
            <strong>Gửi 1 link duy nhất cho toàn bộ phụ huynh.</strong> Phụ huynh mở link, chỉ cần nhập đúng Mã học sinh (ví dụ: <code className="bg-white px-1.5 py-0.5 rounded font-mono text-emerald-900 font-bold">HS001</code>) là xem được đúng khoản thu và quét mã VietQR.
          </p>

          {/* QR Code Container */}
          <div className="bg-white p-3 rounded-xl border-2 border-dashed border-slate-200 inline-block shadow-sm mb-4">
            <img
              src={qrUrl}
              alt={`QR Link ${collection.name}`}
              className="w-52 h-52 object-contain mx-auto rounded-lg"
              referrerPolicy="no-referrer"
            />
            <p className="text-[11px] font-medium text-slate-400 mt-2">Quét mã để mở trang nộp tiền</p>
          </div>

          {/* Public Link Box */}
          <div className="mb-4 text-left">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Đường link công khai phụ huynh:
            </label>
            <div className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-xl">
              <input
                type="text"
                readOnly
                value={publicUrl}
                className="bg-transparent text-xs text-slate-800 font-mono flex-1 outline-none select-all"
              />
              <button
                onClick={handleCopy}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 ${
                  copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                }`}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Đã sao chép' : 'Sao chép'}
              </button>
            </div>
          </div>

          {/* Action buttons */}
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <a
              href={`/pay/${collection.public_token}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
            >
              <ExternalLink className="w-4 h-4 text-slate-500" />
              Mở thử nghiệm
            </a>
            <button
              onClick={handleDownloadQr}
              disabled={downloadingQr}
              className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
            >
              <Download className="w-4 h-4" />
              {downloadingQr ? 'Đang tải...' : 'Tải ảnh QR'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
