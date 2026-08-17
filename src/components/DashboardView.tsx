import React from 'react';
import {
  Layers,
  Users,
  CreditCard,
  Plus,
  Download,
  ExternalLink,
  QrCode,
  ArrowRight,
  TrendingUp,
  CheckCircle2,
  FileSpreadsheet,
  School,
  Clock,
  AlertCircle
} from 'lucide-react';
import { Collection, DashboardStats } from '../types';
import { formatVND } from '../utils/vietqr';
import { downloadSampleExcelTemplate, downloadSampleBankStatementExcel } from '../utils/excel';

interface Props {
  stats: DashboardStats | null;
  collections: Collection[];
  onOpenCreate: () => void;
  onSelectCollection: (id: string) => void;
  onShowPublicQr: (collection: Collection) => void;
  onOpenReconciliation: (collection: Collection) => void;
}

export const DashboardView: React.FC<Props> = ({
  stats,
  collections,
  onOpenCreate,
  onSelectCollection,
  onShowPublicQr,
  onOpenReconciliation,
}) => {
  const activeCollections = collections.filter((c) => c.status === 'active');

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Banner & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-indigo-600 text-xs font-bold uppercase tracking-wider mb-1">
            <School className="w-4 h-4" />
            <span>Hệ Thống Thu Phí &amp; Đối Soát VietQR Học Sinh</span>
          </div>
          <h1 className="text-xl font-black text-slate-900">Bảng Quản Trị &amp; Tổng Hợp Các Khoản Thu</h1>
          <p className="text-xs text-slate-500 mt-1 max-w-xl">
            Tự động sinh mã VietQR Quick Link chuẩn cho từng học sinh, cung cấp link công khai cho phụ huynh và đối soát tự động với sao kê ngân hàng.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <button
            onClick={downloadSampleExcelTemplate}
            className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
            title="Tải mẫu Excel danh sách học sinh"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            Mẫu HS Excel
          </button>

          <button
            onClick={downloadSampleBankStatementExcel}
            className="px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer border border-emerald-200"
            title="Tải mẫu file sao kê ngân hàng để test đối soát"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            Mẫu Sao Kê Test
          </button>

          <button
            onClick={onOpenCreate}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-2 cursor-pointer active:scale-[0.99]"
          >
            <Plus className="w-4 h-4" />
            <span>+ Tạo đợt thu mới</span>
          </button>
        </div>
      </div>

      {/* 6 Summary Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {/* Total Collections */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Tổng đợt thu</span>
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-black text-slate-900">{stats?.totalCollections || 0}</div>
          <p className="text-[10px] text-slate-400 mt-0.5">Khởi tạo trong hệ thống</p>
        </div>

        {/* Active Collections */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Đang mở</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-black text-emerald-600">{stats?.activeCollections || 0}</div>
          <p className="text-[10px] text-emerald-700/80 mt-0.5">Đang nhận thanh toán</p>
        </div>

        {/* Total Students */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Tổng học sinh</span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-black text-slate-900">{stats?.totalStudents || 0}</div>
          <p className="text-[10px] text-slate-400 mt-0.5">Học sinh được giao thu</p>
        </div>

        {/* Total Expected Revenue */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Phải thu</span>
            <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="text-sm font-black text-slate-900 font-mono truncate">
            {formatVND(stats?.totalAmount || 0)}
          </div>
          <p className="text-[10px] text-slate-400 mt-0.5">Kế hoạch cần thu</p>
        </div>

        {/* Total Collected */}
        <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Đã thu</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-sm font-black text-emerald-700 font-mono truncate">
            {formatVND(stats?.totalCollected || 0)}
          </div>
          <p className="text-[10px] text-emerald-600 mt-0.5">Đã khớp ngân hàng</p>
        </div>

        {/* Total Missing */}
        <div className="bg-white p-4 rounded-2xl border border-rose-200 bg-rose-50/20 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-800">Chưa thu</span>
            <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-sm font-black text-rose-600 font-mono truncate">
            {formatVND(stats?.totalMissing || 0)}
          </div>
          <p className="text-[10px] text-rose-600 mt-0.5">Cần tiếp tục đôn đốc</p>
        </div>
      </div>

      {/* Main Collections Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Danh Sách Các Đợt Thu &amp; Trạng Thái Đối Soát</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Theo dõi tiến độ nộp tiền, xem link phụ huynh và thực hiện đối soát tự động từ sao kê
            </p>
          </div>
          <span className="px-3 py-1 bg-indigo-50 text-indigo-800 rounded-full text-xs font-bold self-start sm:self-center">
            {collections.length} đợt thu
          </span>
        </div>

        {collections.length === 0 ? (
          <div className="p-8 text-center">
            <div className="w-12 h-12 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto mb-3">
              <Layers className="w-6 h-6" />
            </div>
            <p className="text-xs text-slate-500 font-medium">Chưa có đợt thu nào.</p>
            <button
              onClick={onOpenCreate}
              className="mt-3 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-all inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Tạo đợt thu đầu tiên
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100/70 text-slate-600 border-b border-slate-200 font-bold uppercase text-[11px]">
                <tr>
                  <th className="p-3.5">Đợt thu</th>
                  <th className="p-3.5">Thời gian</th>
                  <th className="p-3.5 text-center">Số HS</th>
                  <th className="p-3.5 text-right">Phải thu</th>
                  <th className="p-3.5 text-right">Đã thu</th>
                  <th className="p-3.5 text-right">Chưa thu</th>
                  <th className="p-3.5 text-center">Trạng thái</th>
                  <th className="p-3.5 text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {collections.map((col) => {
                  const publicUrl = `${window.location.origin}/pay/${col.public_token}`;
                  const isClosed = col.status === 'closed';
                  const expected = col.total_amount || 0;
                  const collected = col.total_collected !== undefined ? col.total_collected : (col.paid_students ? col.paid_students * (expected / (col.total_students || 1)) : 0);
                  const missing = col.total_missing !== undefined ? col.total_missing : Math.max(0, expected - collected);

                  return (
                    <tr key={col.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Đợt thu */}
                      <td className="p-3.5">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 bg-indigo-50 border border-indigo-200 text-indigo-700 font-mono font-bold text-xs rounded">
                              {col.code}
                            </span>
                            <span
                              onClick={() => onSelectCollection(col.id)}
                              className="font-bold text-slate-900 hover:text-indigo-600 cursor-pointer text-xs transition-colors"
                            >
                              {col.name}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 font-mono">
                            STK: {col.bank_account} ({col.bank_code})
                          </p>
                        </div>
                      </td>

                      {/* Thời gian */}
                      <td className="p-3.5 text-slate-600">
                        <div>
                          <span>{new Date(col.start_date).toLocaleDateString('vi-VN')}</span>
                          <span className="text-slate-400 mx-1">→</span>
                          <span>{new Date(col.end_date).toLocaleDateString('vi-VN')}</span>
                        </div>
                      </td>

                      {/* Số HS */}
                      <td className="p-3.5 text-center font-bold text-slate-900">
                        {col.total_students || 0}
                      </td>

                      {/* Phải thu */}
                      <td className="p-3.5 text-right font-mono font-bold text-slate-800">
                        {formatVND(expected)}
                      </td>

                      {/* Đã thu */}
                      <td className="p-3.5 text-right font-mono font-bold text-emerald-600">
                        {formatVND(collected)}
                      </td>

                      {/* Chưa thu */}
                      <td className="p-3.5 text-right font-mono font-bold text-rose-600">
                        {formatVND(missing)}
                      </td>

                      {/* Trạng thái */}
                      <td className="p-3.5 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            isClosed
                              ? 'bg-slate-100 text-slate-600'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {isClosed ? 'Đã đóng' : 'Đang mở'}
                        </span>
                      </td>

                      {/* Thao tác */}
                      <td className="p-3.5 text-center">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          {/* Xem */}
                          <button
                            onClick={() => onSelectCollection(col.id)}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
                            title="Xem chi tiết danh sách học sinh"
                          >
                            Xem
                          </button>

                          {/* QR Link Thanh toán */}
                          <button
                            onClick={() => onShowPublicQr(col)}
                            className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-bold transition-colors flex items-center gap-1"
                            title="Lấy link thanh toán cho phụ huynh"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>Link</span>
                          </button>

                          {/* Nút TỔNG KẾT (Reconcile) */}
                          <button
                            onClick={() => onOpenReconciliation(col)}
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
                            title="Bấm để tải file sao kê và đối soát tự động"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-300" />
                            <span>TỔNG KẾT</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quick Guide Card */}
      <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-5 text-xs text-amber-900">
        <h4 className="font-bold text-amber-950 text-sm mb-2 flex items-center gap-1.5">
          <TrendingUp className="w-4 h-4 text-amber-700" />
          Quy trình hoạt động &amp; Đối soát ngân hàng 4 bước:
        </h4>
        <ol className="space-y-1.5 pl-5 list-decimal text-amber-900 font-medium">
          <li><strong>Tạo đợt thu &amp; Upload Excel:</strong> Điền thông tin STK ngân hàng và tải lên danh sách học sinh. Hệ thống tự động kiểm tra lỗi trùng mã, sai số tiền.</li>
          <li><strong>Tự động sinh VietQR:</strong> Hệ thống ghép cú pháp chuẩn <code>[MãHS]-[MãThu]</code> và tạo VietQR Quick Link độc lập cho từng học sinh.</li>
          <li><strong>Gửi 1 Public Link duy nhất:</strong> Thầy cô chỉ cần copy 1 đường link (hoặc mã QR) gửi vào nhóm Zalo phụ huynh. Phụ huynh nhập mã học sinh để quét mã QR chuyển khoản.</li>
          <li><strong>TỔNG KẾT &amp; Đối soát tự động:</strong> Tải file sao kê từ App Ngân hàng (VCB, MB, TCB...) lên hệ thống. Hệ thống tự động quét nội dung chuyển khoản, phân loại 🟢 Đã nộp đủ, 🟡 Nộp thiếu, 🔴 Chưa nộp, 🟠 Nộp thừa và xuất báo cáo Excel/PDF hoàn chỉnh!</li>
        </ol>
      </div>
    </div>
  );
};

