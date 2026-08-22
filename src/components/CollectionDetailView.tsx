import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Download,
  Share2,
  Copy,
  Check,
  ExternalLink,
  QrCode,
  Search,
  CheckCircle2,
  Clock,
  Trash2,
  RefreshCw,
  Building2,
  CreditCard,
  User,
  UserPlus,
  Pencil,
  AlertTriangle,
  Lock,
  Unlock,
  FileSpreadsheet,
  AlertCircle
} from 'lucide-react';
import { Collection, Student } from '../types';
import { exportReconciliationSummaryExcel } from '../utils/excel';
import { formatVND } from '../utils/vietqr';
import { PublicQrModal } from './PublicQrModal';
import { StudentQrModal } from './StudentQrModal';
import { ReconciliationModal } from './ReconciliationModal';
import { AddStudentsModal } from './AddStudentsModal';
import { EditStudentModal } from './EditStudentModal';
import { RecordPaymentModal } from './RecordPaymentModal';

interface Props {
  collectionId: string;
  onBack: () => void;
  initialOpenReconcile?: boolean;
}

export const CollectionDetailView: React.FC<Props> = ({
  collectionId,
  onBack,
  initialOpenReconcile = false,
}) => {
  const [collection, setCollection] = useState<Collection | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DA_NOP_DU' | 'NOP_THIEU' | 'CHUA_NOP' | 'NOP_THUA'>('ALL');
  const [copiedLink, setCopiedLink] = useState(false);

  // Action error banner (replaces alert() calls)
  const [actionError, setActionError] = useState<string | null>(null);

  // Modals
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [selectedStudentForQr, setSelectedStudentForQr] = useState<Student | null>(null);
  const [isRegeneratingToken, setIsRegeneratingToken] = useState(false);
  const [isReconciliationModalOpen, setIsReconciliationModalOpen] = useState(initialOpenReconcile);
  const [isAddStudentsOpen, setIsAddStudentsOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [recordingStudent, setRecordingStudent] = useState<Student | null>(null);

  const fetchCollectionDetails = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/collections/${collectionId}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Không tìm thấy đợt thu.');
      }

      setCollection(data.collection);
      setStudents(data.students || []);
    } catch (err: any) {
      setError(err.message || 'Lỗi khi tải chi tiết đợt thu.');
    } finally {
      setLoading(false);
    }
  }, [collectionId]);

  useEffect(() => {
    fetchCollectionDetails();
  }, [fetchCollectionDetails]);

  const handleToggleStatus = async () => {
    if (!collection) return;
    setActionError(null);
    const newStatus = collection.status === 'active' ? 'closed' : 'active';
    try {
      const res = await fetch(`/api/collections/${collection.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setCollection(data.collection);
      } else {
        setActionError(data.error || 'Không thể cập nhật trạng thái đợt thu.');
      }
    } catch (err) {
      setActionError('Không thể cập nhật trạng thái đợt thu. Lỗi mạng.');
    }
  };

  const handleRegenerateToken = async () => {
    if (!collection) return;
    if (!confirm('Bạn có chắc muốn đổi mã Link công khai mới? Link cũ đã gửi cho phụ huynh sẽ hết hiệu lực.')) {
      return;
    }

    try {
      setIsRegeneratingToken(true);
      setActionError(null);
      const res = await fetch(`/api/collections/${collection.id}/regenerate-token`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        setCollection(data.collection);
      } else {
        setActionError(data.error || 'Không thể tạo mã link mới.');
      }
    } catch (err) {
      setActionError('Không thể tạo mã link mới. Lỗi mạng.');
    } finally {
      setIsRegeneratingToken(false);
    }
  };

  const handleDeleteStudent = async (studentId: string) => {
    if (!collection) return;
    if (!confirm('Bạn có chắc muốn xóa học sinh này khỏi danh sách đợt thu?')) return;

    try {
      setActionError(null);
      const res = await fetch(`/api/collections/${collection.id}/students/${studentId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        setStudents(prev => prev.filter(s => s.id !== studentId));
      } else {
        setActionError(data.error || 'Không thể xóa học sinh.');
      }
    } catch (err) {
      setActionError('Không thể xóa học sinh. Lỗi mạng.');
    }
  };

  const handleExportExcel = () => {
    if (!collection || students.length === 0) {
      setActionError('Chưa có danh sách học sinh để xuất Excel.');
      return;
    }
    setActionError(null);
    exportReconciliationSummaryExcel(students, collection);
  };

  const handleDeleteCollection = async () => {
    if (!collection) return;
    if (!confirm(`Bạn có chắc muốn XÓA đợt thu "${collection.name}"?\nToàn bộ học sinh, giao dịch và phiên đối soát thuộc đợt thu này sẽ bị xóa vĩnh viễn. Hành động không thể hoàn tác.`)) {
      return;
    }
    try {
      setActionError(null);
      const res = await fetch(`/api/collections/${collection.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        onBack();
      } else {
        const data = await res.json().catch(() => null);
        setActionError(data?.error || 'Không thể xóa đợt thu.');
      }
    } catch (err) {
      setActionError('Không thể xóa đợt thu. Lỗi mạng.');
    }
  };

  const handleCopyPublicLink = () => {
    if (!collection) return;
    const publicUrl = `${window.location.origin}/pay/${collection.public_token}`;
    navigator.clipboard.writeText(publicUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  if (loading) {
    return (
      <div className="p-8 text-center">
        <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs text-slate-500">Đang tải dữ liệu đợt thu...</p>
      </div>
    );
  }

  if (error || !collection) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm text-rose-600 font-semibold mb-4">{error || 'Không tìm thấy đợt thu'}</p>
        <button
          onClick={onBack}
          className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold"
        >
          Quay lại danh sách
        </button>
      </div>
    );
  }

  const publicUrl = `${window.location.origin}/pay/${collection.public_token}`;
  const totalAmount = students.reduce((sum, s) => sum + (s.amount || 0), 0);
  const totalPaidAmount = students.reduce((sum, s) => sum + (s.paid_amount || (s.is_paid ? s.amount : 0)), 0);
  const paidCount = students.filter(s => s.reconciliation_status === 'DA_NOP_DU' || s.is_paid).length;
  const underpaidCount = students.filter(s => s.reconciliation_status === 'NOP_THIEU').length;
  const unpaidCount = students.filter(s => (!s.reconciliation_status || s.reconciliation_status === 'CHUA_NOP') && !s.is_paid).length;
  const overpaidCount = students.filter(s => s.reconciliation_status === 'NOP_THUA').length;

  const normalizedSearchTerm = searchTerm.toLowerCase().trim();

  const filteredStudents = students.filter(s => {
    const studentName = String(s.student_name || '').toLowerCase();
    const studentCode = String(s.student_code || '').toLowerCase();
    const paymentContent = String(s.payment_content || '').toLowerCase();
    const matchSearch =
      studentName.includes(normalizedSearchTerm) ||
      studentCode.includes(normalizedSearchTerm) ||
      paymentContent.includes(normalizedSearchTerm);

    if (!matchSearch) return false;

    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'DA_NOP_DU') return s.reconciliation_status === 'DA_NOP_DU' || s.is_paid;
    if (statusFilter === 'NOP_THIEU') return s.reconciliation_status === 'NOP_THIEU';
    if (statusFilter === 'CHUA_NOP') return (!s.reconciliation_status || s.reconciliation_status === 'CHUA_NOP') && !s.is_paid;
    if (statusFilter === 'NOP_THUA') return s.reconciliation_status === 'NOP_THUA';
    return true;
  });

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
      {/* Top Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 transition-colors"
            title="Quay lại danh sách"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{collection.name}</h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  collection.status === 'active'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {collection.status === 'active' ? 'Đang hoạt động' : 'Đã đóng'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Mã đợt: <span className="font-mono font-bold text-indigo-700">{collection.code}</span> • Ngày tạo:{' '}
              {new Date(collection.created_at).toLocaleDateString('vi-VN')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Nút TỔNG KẾT */}
          <button
            onClick={() => setIsReconciliationModalOpen(true)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-md transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
            title="Tổng kết và đối soát trạng thái nộp tiền"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-300" />
            <span>TỔNG KẾT</span>
          </button>

          <button
            onClick={handleToggleStatus}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 ${
              collection.status === 'active'
                ? 'border-amber-300 text-amber-800 hover:bg-amber-50'
                : 'border-emerald-300 text-emerald-800 hover:bg-emerald-50'
            }`}
          >
            {collection.status === 'active' ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            {collection.status === 'active' ? 'Tạm đóng link' : 'Mở lại đợt thu'}
          </button>

          <button
            onClick={handleExportExcel}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Tải Excel
          </button>

          <button
            onClick={handleDeleteCollection}
            className="px-3 py-2 rounded-xl text-xs font-semibold border border-rose-300 text-rose-700 hover:bg-rose-50 transition-all flex items-center gap-1.5 cursor-pointer"
            title="Xóa vĩnh viễn đợt thu này"
          >
            <Trash2 className="w-4 h-4" />
            Xóa đợt thu
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* PUBLIC PAYMENT LINK BANNER (TẠO MÃ HÀNG LOẠT / LINK PHỤ HUYNH) */}
      {/* ========================================================================= */}
      <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-slate-900 rounded-2xl p-6 text-white shadow-md relative overflow-hidden">
        <div className="absolute -right-12 -bottom-12 w-48 h-48 bg-indigo-500/10 rounded-full blur-2xl" />

        <div className="relative z-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/30 text-indigo-200 text-xs font-bold uppercase tracking-wider border border-indigo-400/30">
                <Share2 className="w-3.5 h-3.5" />
                Link Công Khai Cho Phụ Huynh (Tạo Mã Hàng Loạt)
              </span>
              <h2 className="text-lg font-bold text-white mt-2">
                Gửi 1 link duy nhất vào nhóm Zalo / Phụ huynh
              </h2>
              <p className="text-xs text-indigo-200/90 mt-1 max-w-xl">
                Phụ huynh chỉ cần mở link này, nhập đúng <strong>Mã học sinh</strong> của con mình là xem được chính xác số tiền và mã VietQR tương ứng.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsQrModalOpen(true)}
                className="px-3.5 py-2.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-xl backdrop-blur-xs border border-white/20 transition-all flex items-center gap-1.5"
              >
                <QrCode className="w-4 h-4" />
                Xem QR Link
              </button>
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-xl backdrop-blur-xs border border-white/20 transition-all flex items-center gap-1.5"
              >
                <ExternalLink className="w-4 h-4" />
                Mở thử nghiệm
              </a>
            </div>
          </div>

          {/* Link box with Copy */}
          <div className="flex flex-col sm:flex-row items-stretch gap-2 bg-slate-900/60 p-2 rounded-xl border border-white/15">
            <div className="flex-1 px-3 py-2 text-xs font-mono text-indigo-200 select-all truncate bg-transparent">
              {publicUrl}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleCopyPublicLink}
                className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                  copiedLink
                    ? 'bg-emerald-500 text-white'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                }`}
              >
                {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedLink ? 'Đã sao chép link' : 'Sao chép link'}
              </button>

              <button
                onClick={handleRegenerateToken}
                disabled={isRegeneratingToken}
                title="Đổi mã link mới"
                className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${isRegeneratingToken ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Info & Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Bank Receiving Info */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold mb-1">
            <Building2 className="w-4 h-4 text-indigo-600" />
            <span>Tài khoản nhận tiền VietQR</span>
          </div>
          <p className="text-xs font-bold text-slate-800">{collection.bank_name}</p>
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-xs">
            <span className="text-slate-500 font-mono">STK: <strong>{collection.bank_account}</strong></span>
            <span className="font-bold uppercase text-indigo-950 text-[11px]">{collection.account_name}</span>
          </div>
        </div>

        {/* Student metrics */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold mb-1">
            <User className="w-4 h-4 text-indigo-600" />
            <span>Sĩ số &amp; Tiến độ nộp</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900">{students.length}</span>
            <span className="text-xs text-slate-500">học sinh</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-emerald-700 font-bold">Đã nộp: {paidCount}</span>
            <span className="text-rose-600 font-bold">Chưa nộp: {unpaidCount}</span>
          </div>
        </div>

        {/* Total Expected Revenue */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold mb-1">
            <CreditCard className="w-4 h-4 text-indigo-600" />
            <span>Tổng số tiền phải thu</span>
          </div>
          <div className="text-xl font-black text-slate-900 font-mono">
            {formatVND(totalAmount)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
            Hạn thu: {new Date(collection.end_date).toLocaleDateString('vi-VN')}
          </div>
        </div>

        {/* Total Collected Revenue */}
        <div className="bg-white p-4 rounded-xl border border-emerald-200 bg-emerald-50/20 shadow-2xs">
          <div className="flex items-center gap-2 text-emerald-800 text-xs font-semibold mb-1">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Thực thu qua sao kê</span>
          </div>
          <div className="text-xl font-black text-emerald-700 font-mono">
            {formatVND(totalPaidAmount)}
          </div>
          <div className="mt-2 pt-2 border-t border-emerald-200/60 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Còn thiếu:</span>
            <span className="font-mono font-bold text-rose-600">{formatVND(Math.max(0, totalAmount - totalPaidAmount))}</span>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* RESULTS TABLE (DANH SÁCH HỌC SINH & VIETQR QUICK LINK & TRẠNG THÁI ĐỐI SOÁT) */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Table Toolbar & Status Tabs */}
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/60">
          {/* Status Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                statusFilter === 'ALL'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              Tất cả ({students.length})
            </button>

            <button
              onClick={() => setStatusFilter('DA_NOP_DU')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                statusFilter === 'DA_NOP_DU'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white border border-slate-200 text-emerald-800 hover:bg-emerald-50'
              }`}
            >
              🟢 Đã nộp đủ ({paidCount})
            </button>

            {underpaidCount > 0 && (
              <button
                onClick={() => setStatusFilter('NOP_THIEU')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  statusFilter === 'NOP_THIEU'
                    ? 'bg-amber-600 text-white'
                    : 'bg-white border border-slate-200 text-amber-800 hover:bg-amber-50'
                }`}
              >
                🟡 Nộp thiếu ({underpaidCount})
              </button>
            )}

            <button
              onClick={() => setStatusFilter('CHUA_NOP')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                statusFilter === 'CHUA_NOP'
                  ? 'bg-rose-600 text-white'
                  : 'bg-white border border-slate-200 text-rose-800 hover:bg-rose-50'
              }`}
            >
              🔴 Chưa nộp ({unpaidCount})
            </button>

            {overpaidCount > 0 && (
              <button
                onClick={() => setStatusFilter('NOP_THUA')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  statusFilter === 'NOP_THUA'
                    ? 'bg-orange-600 text-white'
                    : 'bg-white border border-slate-200 text-orange-800 hover:bg-orange-50'
                }`}
              >
                🟠 Nộp thừa ({overpaidCount})
              </button>
            )}
          </div>

          {/* Search & Actions */}
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Tìm tên, mã HS, nội dung CK..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-indigo-600 w-52 sm:w-60"
              />
            </div>

            <button
              onClick={() => setIsAddStudentsOpen(true)}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Thêm học sinh vào đợt thu này (mã học sinh chỉ cần unique trong đợt thu)"
            >
              <UserPlus className="w-3.5 h-3.5" />
              THÊM HỌC SINH
            </button>

            <button
              onClick={handleExportExcel}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Xuất file Excel tổng kết 6 cột sau đối soát"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-white" />
              XUẤT EXCEL TỔNG KẾT
            </button>
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200 font-bold uppercase text-[11px] tracking-wider">
              <tr>
                <th className="p-3 text-center w-12">STT</th>
                <th className="p-3">TÊN HỌC SINH</th>
                <th className="p-3">MÃ HỌC SINH</th>
                <th className="p-3">MÃ THU TIỀN</th>
                <th className="p-3 text-right">PHẢI NỘP</th>
                <th className="p-3 text-right">ĐÃ NỘP</th>
                <th className="p-3">NỘI DUNG CHUYỂN KHOẢN</th>
                <th className="p-3 text-center">VIETQR LINK</th>
                <th className="p-3 text-center">TRẠNG THÁI ĐỐI SOÁT</th>
                <th className="p-3 text-center w-32">THAO TÁC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-400">
                    Không tìm thấy học sinh nào phù hợp với bộ lọc.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((s, idx) => {
                  const status = s.reconciliation_status || (s.is_paid ? 'DA_NOP_DU' : 'CHUA_NOP');
                  const paid = s.paid_amount !== undefined ? s.paid_amount : (s.is_paid ? s.amount : 0);
                  // Chỉ học sinh CHƯA NỘP (không đã nộp đủ/thiếu/thừa) mới được sửa thông tin
                  const canEdit =
                    (!s.reconciliation_status || s.reconciliation_status === 'CHUA_NOP') &&
                    !s.is_paid &&
                    !(Number(s.paid_amount || 0) > 0);

                  return (
                    <tr key={s.id} className="hover:bg-indigo-50/30 transition-colors">
                      <td className="p-3 text-center text-slate-400 font-mono">{idx + 1}</td>
                      <td className="p-3 font-semibold text-slate-900">{s.student_name}</td>
                      <td className="p-3 font-mono font-bold text-indigo-700">
                        <button
                          onClick={() => setSelectedStudentForQr(s)}
                          className="hover:underline cursor-pointer text-indigo-700 font-bold text-left"
                          title="Xem thông tin thanh toán học sinh"
                        >
                          {s.student_code}
                        </button>
                      </td>
                      <td className="p-3 font-mono text-slate-700 font-semibold">{s.payment_code}</td>
                      <td className="p-3 text-right font-bold text-slate-900 font-mono">
                        {formatVND(s.amount)}
                      </td>
                      <td className="p-3 text-right font-bold font-mono">
                        <span className={paid > 0 ? (paid >= s.amount ? 'text-emerald-700' : 'text-amber-700') : 'text-slate-500'}>
                          {formatVND(paid)}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="inline-block px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-900 rounded font-mono font-bold text-[11px] shadow-2xs">
                          {s.payment_content}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => setSelectedStudentForQr(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold rounded-lg transition-colors text-xs cursor-pointer shadow-2xs"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          Xem QR
                        </button>
                      </td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => setRecordingStudent(s)}
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                            status === 'DA_NOP_DU'
                              ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              : status === 'NOP_THIEU'
                              ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                              : status === 'NOP_THUA'
                              ? 'bg-orange-100 text-orange-900 hover:bg-orange-200'
                              : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                          }`}
                          title="Bấm để ghi nhận số tiền đã nộp"
                        >
                          {status === 'DA_NOP_DU' && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                          {status === 'NOP_THIEU' && <AlertTriangle className="w-3 h-3 text-amber-600" />}
                          {status === 'NOP_THUA' && <AlertCircle className="w-3 h-3 text-orange-600" />}
                          {status === 'CHUA_NOP' && <Clock className="w-3 h-3 text-rose-600" />}
                          {status === 'DA_NOP_DU'
                            ? 'Đã nộp đủ'
                            : status === 'NOP_THIEU'
                            ? `Nộp thiếu ${formatVND(s.missing_amount || 0)}`
                            : status === 'NOP_THUA'
                            ? `Nộp thừa ${formatVND(s.overpaid_amount || 0)}`
                            : 'Chưa nộp'}
                        </button>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {canEdit ? (
                            <button
                              onClick={() => setEditingStudent(s)}
                              className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 px-2 py-1 rounded-lg hover:bg-indigo-50 transition-colors text-xs font-semibold cursor-pointer"
                              title="Sửa thông tin học sinh (chỉ cho học sinh chưa nộp)"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Sửa</span>
                            </button>
                          ) : (
                            <button
                              disabled
                              className="inline-flex items-center gap-1 text-slate-300 px-2 py-1 rounded-lg text-xs font-semibold cursor-not-allowed"
                              title="Học sinh đã nộp tiền nên không được sửa thông tin"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Sửa</span>
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteStudent(s.id)}
                            className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 px-2 py-1 rounded-lg hover:bg-rose-50 transition-colors text-xs font-semibold cursor-pointer"
                            title="Xóa học sinh này"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      <PublicQrModal
        collection={collection}
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
      />

      <StudentQrModal
        student={selectedStudentForQr}
        collection={collection}
        isOpen={!!selectedStudentForQr}
        onClose={() => setSelectedStudentForQr(null)}
      />

      {collection && (
        <ReconciliationModal
          collection={collection}
          isOpen={isReconciliationModalOpen}
          onClose={() => setIsReconciliationModalOpen(false)}
          onReconciliationCompleted={() => fetchCollectionDetails()}
        />
      )}

      <AddStudentsModal
        collection={collection}
        existingStudents={students}
        isOpen={isAddStudentsOpen}
        onClose={() => setIsAddStudentsOpen(false)}
        onAdded={() => fetchCollectionDetails()}
      />

      <EditStudentModal
        collection={collection}
        student={editingStudent}
        isOpen={!!editingStudent}
        onClose={() => setEditingStudent(null)}
        onSaved={() => fetchCollectionDetails()}
      />

      <RecordPaymentModal
        student={recordingStudent}
        isOpen={!!recordingStudent}
        onClose={() => setRecordingStudent(null)}
        onSaved={(updated) =>
          setStudents(prev => prev.map(s => (s.id === updated.id ? { ...s, ...updated } : s)))
        }
      />
    </div>
  );
};
