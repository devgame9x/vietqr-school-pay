import React, { useState } from 'react';
import {
  Layers,
  Plus,
  Search,
  ExternalLink,
  QrCode,
  ArrowRight,
  Trash2,
  Lock,
  Unlock,
  Building2,
  Calendar,
  AlertCircle,
  FileSpreadsheet
} from 'lucide-react';
import { Collection } from '../types';
import { formatVND } from '../utils/vietqr';
import { exportEnrichedExcel } from '../utils/excel';

interface Props {
  collections: Collection[];
  onOpenCreate: () => void;
  onSelectCollection: (id: string) => void;
  onShowPublicQr: (collection: Collection) => void;
  onOpenReconciliation: (collection: Collection) => void;
  onRefresh: () => void;
}

export const CollectionsView: React.FC<Props> = ({
  collections,
  onOpenCreate,
  onSelectCollection,
  onShowPublicQr,
  onOpenReconciliation,
  onRefresh,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'closed'>('all');
  const [actionError, setActionError] = useState<string | null>(null);

  const filtered = collections.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.bank_account.includes(searchTerm);

    const matchesStatus =
      statusFilter === 'all' ? true : c.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const handleToggleStatus = async (col: Collection, e: React.MouseEvent) => {
    e.stopPropagation();
    setActionError(null);
    const newStatus = col.status === 'active' ? 'closed' : 'active';
    try {
      const res = await fetch(`/api/collections/${col.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        onRefresh();
      } else {
        const data = await res.json().catch(() => null);
        setActionError(data?.error || 'Không thể đổi trạng thái đợt thu.');
      }
    } catch (err) {
      setActionError('Không thể đổi trạng thái đợt thu. Lỗi mạng.');
    }
  };

  const handleDelete = async (col: Collection, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm(`Bạn có chắc muốn xóa đợt thu "${col.name}" cùng tất cả học sinh trong đợt này?`)) {
      return;
    }
    setActionError(null);
    try {
      const res = await fetch(`/api/collections/${col.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        onRefresh();
      } else {
        const data = await res.json().catch(() => null);
        setActionError(data?.error || 'Không thể xóa đợt thu.');
      }
    } catch (err) {
      setActionError('Không thể xóa đợt thu. Lỗi mạng.');
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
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
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Quản Lý Các Đợt Thu Học Phí</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Danh sách tất cả các đợt thu, liên kết công khai VietQR và trạng thái nhận tiền
          </p>
        </div>

        <button
          onClick={onOpenCreate}
          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-2 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>+ Tạo đợt thu mới</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
              statusFilter === 'all'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tất cả ({collections.length})
          </button>
          <button
            onClick={() => setStatusFilter('active')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
              statusFilter === 'active'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đang mở ({collections.filter((c) => c.status === 'active').length})
          </button>
          <button
            onClick={() => setStatusFilter('closed')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
              statusFilter === 'closed'
                ? 'bg-white text-slate-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đã đóng ({collections.filter((c) => c.status === 'closed').length})
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Tìm theo tên, mã đợt, STK..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl outline-none focus:bg-white focus:border-indigo-600 w-full sm:w-72"
          />
        </div>
      </div>

      {/* Grid of Collections */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200">
          <div className="w-12 h-12 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto mb-3">
            <Layers className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-800">Không tìm thấy đợt thu nào</h3>
          <p className="text-xs text-slate-500 mt-1">Thử đổi bộ lọc hoặc tạo đợt thu mới.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((col) => {
            const publicUrl = `${window.location.origin}/pay/${col.public_token}`;
            return (
              <div
                key={col.id}
                onClick={() => onSelectCollection(col.id)}
                className="bg-white rounded-2xl p-5 border border-slate-200 hover:border-indigo-300 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group"
              >
                <div>
                  {/* Top Bar */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 bg-indigo-50 border border-indigo-200 text-indigo-700 font-mono font-bold text-xs rounded-lg">
                        {col.code}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          col.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {col.status === 'active' ? 'Đang mở' : 'Đã đóng'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={(e) => handleToggleStatus(col, e)}
                        title={col.status === 'active' ? 'Tạm đóng link' : 'Mở lại đợt thu'}
                        className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
                      >
                        {col.status === 'active' ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                      </button>
                      <button
                        onClick={(e) => handleDelete(col, e)}
                        title="Xóa đợt thu"
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Title */}
                  <h3 className="font-bold text-slate-900 text-base group-hover:text-indigo-600 transition-colors mb-2">
                    {col.name}
                  </h3>

                  {/* Financial & Student Stats */}
                  <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs mb-3">
                    <div>
                      <span className="text-slate-400 block text-[11px]">Sĩ số học sinh:</span>
                      <span className="font-bold text-slate-800 text-sm">
                        {col.total_students || 0} HS
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Tổng số tiền thu:</span>
                      <span className="font-bold text-rose-600 text-sm font-mono">
                        {formatVND(col.total_amount || 0)}
                      </span>
                    </div>
                  </div>

                  {/* Bank info */}
                  <div className="text-xs text-slate-500 space-y-1 mb-3">
                    <div className="flex items-center gap-1.5 truncate">
                      <Building2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span>{col.bank_code} - {col.bank_account} ({col.account_name})</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Hạn: {new Date(col.end_date).toLocaleDateString('vi-VN')}</span>
                    </div>
                  </div>
                </div>

                {/* Bottom Action Footer */}
                <div
                  className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => onShowPublicQr(col)}
                      className="text-xs font-semibold text-slate-700 hover:text-indigo-600 flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 transition-colors"
                    >
                      <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                      Mã QR
                    </button>

                    <a
                      href={publicUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-slate-700 hover:text-indigo-600 flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                      Phụ huynh
                    </a>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => onOpenReconciliation(col)}
                      className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
                      title="Đối soát sao kê ngân hàng"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Tổng kết</span>
                    </button>

                    <button
                      onClick={() => onSelectCollection(col.id)}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
                    >
                      <span>Chi tiết</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
