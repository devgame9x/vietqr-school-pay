import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  QrCode,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileSpreadsheet
} from 'lucide-react';
import { Student, Collection } from '../types';
import { formatVND } from '../utils/vietqr';
import { StudentQrModal } from './StudentQrModal';
import * as XLSX from 'xlsx';

interface EnrichedStudent extends Student {
  collection_name?: string;
  collection_code?: string;
  bank_name?: string;
  bank_account?: string;
  account_name?: string;
}

interface Props {
  collections: Collection[];
}

export const AllStudentsView: React.FC<Props> = ({ collections }) => {
  const [students, setStudents] = useState<EnrichedStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [selectedStudentForQr, setSelectedStudentForQr] = useState<Student | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    fetchStudents();
  }, [selectedCollectionId]);

  const fetchStudents = async () => {
    try {
      setLoading(true);
      const url =
        selectedCollectionId === 'all'
          ? '/api/students'
          : `/api/students?collection_id=${selectedCollectionId}`;
      const res = await fetch(url);
      const data = await res.json();
      setStudents(data || []);
    } catch (err) {
      console.error('Error fetching students:', err);
    } finally {
      setLoading(false);
    }
  };

  const filtered = students.filter((s) => {
    const matchesSearch =
      s.student_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.student_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.payment_content.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus =
      statusFilter === 'all'
        ? true
        : statusFilter === 'paid'
        ? s.is_paid
        : !s.is_paid;

    return matchesSearch && matchesStatus;
  });

  const handleExportAll = () => {
    if (filtered.length === 0) {
      setActionError('Không có dữ liệu học sinh để xuất Excel.');
      return;
    }
    setActionError(null);

    const exportRows = filtered.map((s, idx) => ({
      STT: idx + 1,
      'Tên học sinh': s.student_name,
      'Mã học sinh': s.student_code,
      'Mã thu tiền': s.payment_code,
      'Số tiền (VNĐ)': s.amount,
      'Nội dung chuyển khoản': s.payment_content,
      'Đợt thu': s.collection_name || '',
      'VietQR Quick Link': s.vietqr_link,
      'Trạng thái': s.is_paid ? 'Đã nộp' : 'Chưa nộp',
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    worksheet['!cols'] = [
      { wch: 6 },
      { wch: 24 },
      { wch: 14 },
      { wch: 14 },
      { wch: 18 },
      { wch: 22 },
      { wch: 30 },
      { wch: 50 },
      { wch: 14 },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'HocSinhVietQR');
    XLSX.writeFile(workbook, `Tong_Hop_Hoc_Sinh_${new Date().toISOString().slice(0, 10)}.xlsx`);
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
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Danh Sách Toàn Bộ Học Sinh</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tra cứu thông tin học sinh, mã VietQR cá nhân và trạng thái nộp tiền trên toàn hệ thống
          </p>
        </div>

        <button
          onClick={handleExportAll}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Xuất danh sách Excel</span>
        </button>
      </div>

      {/* Filter and Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-500">Đợt thu:</span>
            <select
              value={selectedCollectionId}
              onChange={(e) => setSelectedCollectionId(e.target.value)}
              className="text-xs bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 font-medium outline-none focus:border-indigo-600"
            >
              <option value="all">Tất cả đợt thu ({collections.length})</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} - {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all ${
                statusFilter === 'all' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Tất cả
            </button>
            <button
              onClick={() => setStatusFilter('paid')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all ${
                statusFilter === 'paid' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Đã nộp
            </button>
            <button
              onClick={() => setStatusFilter('unpaid')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all ${
                statusFilter === 'unpaid' ? 'bg-white text-slate-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Chưa nộp
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Tìm theo tên học sinh, mã HS, nội dung CK..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-xl outline-none focus:bg-white focus:border-indigo-600 w-full md:w-72"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
          <span className="text-xs font-bold text-slate-800">
            Hiển thị {filtered.length} học sinh
          </span>
          <span className="text-xs font-bold text-rose-600 font-mono">
            Tổng tiền: {formatVND(filtered.reduce((sum, s) => sum + s.amount, 0))}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100/70 text-slate-600 border-b border-slate-200 font-bold uppercase text-[11px] tracking-wider">
              <tr>
                <th className="p-3 text-center w-12">STT</th>
                <th className="p-3">Tên học sinh</th>
                <th className="p-3">Mã học sinh</th>
                <th className="p-3">Mã thu</th>
                <th className="p-3">Đợt thu</th>
                <th className="p-3 text-right">Số tiền</th>
                <th className="p-3">Nội dung CK</th>
                <th className="p-3 text-center">VietQR Link</th>
                <th className="p-3 text-center">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    Đang tải danh sách học sinh...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    Không tìm thấy học sinh nào.
                  </td>
                </tr>
              ) : (
                filtered.map((s, idx) => (
                  <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-3 text-center text-slate-400 font-mono">{idx + 1}</td>
                    <td className="p-3 font-semibold text-slate-900">{s.student_name}</td>
                    <td className="p-3 font-mono font-bold text-indigo-700">{s.student_code}</td>
                    <td className="p-3 font-mono text-slate-600">{s.payment_code}</td>
                    <td className="p-3 text-slate-600 max-w-[180px] truncate" title={s.collection_name}>
                      {s.collection_name}
                    </td>
                    <td className="p-3 text-right font-bold text-rose-600 font-mono">
                      {formatVND(s.amount)}
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-1 bg-amber-50 border border-amber-200 text-amber-900 rounded font-mono font-bold text-[11px]">
                        {s.payment_content}
                      </span>
                    </td>
                    <td className="p-3 text-center">
                      <button
                        onClick={() => setSelectedStudentForQr(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold rounded-lg transition-colors text-xs"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Mã QR
                      </button>
                    </td>
                    <td className="p-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                          s.is_paid
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {s.is_paid ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <Clock className="w-3 h-3 text-slate-400" />}
                        {s.is_paid ? 'Đã nộp' : 'Chưa nộp'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <StudentQrModal
        student={selectedStudentForQr}
        collection={null}
        isOpen={!!selectedStudentForQr}
        onClose={() => setSelectedStudentForQr(null)}
      />
    </div>
  );
};
