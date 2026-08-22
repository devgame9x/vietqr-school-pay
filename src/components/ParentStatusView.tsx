import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ShieldCheck,
  Eye,
  Search,
  Users,
} from 'lucide-react';
import { PublicStatusListResult, PublicStatusStudent } from '../types';
import { formatVND } from '../utils/vietqr';

interface Props {
  token: string;
}

type StatusKind = 'DA_NOP_DU' | 'NOP_THIEU' | 'CHUA_NOP' | 'NOP_THUA';

const STATUS_META: Record<StatusKind, { label: string; badge: string; dot: string }> = {
  DA_NOP_DU: {
    label: 'Đã nộp đủ',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  NOP_THIEU: {
    label: 'Nộp thiếu',
    badge: 'bg-rose-50 text-rose-800 border-rose-200',
    dot: 'bg-rose-500',
  },
  CHUA_NOP: {
    label: 'Chưa nộp',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
  },
  NOP_THUA: {
    label: 'Nộp thừa',
    badge: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    dot: 'bg-indigo-500',
  },
};

const effectiveStatus = (s: PublicStatusStudent): StatusKind => s.reconciliation_status;

// Màn hình danh sách trạng thái đóng tiền của cả đợt thu cho phụ huynh —
// CHỈ XEM, không có bất kỳ thao tác chỉnh sửa nào.
export const ParentStatusView: React.FC<Props> = ({ token }) => {
  const [data, setData] = useState<PublicStatusListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    let cancelled = false;

    const fetchStatus = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch(`/api/public/status/${token}`);
        const json = await res.json();
        if (cancelled) return;

        if (!res.ok || !json.success) {
          setError(json.message || 'Không tải được danh sách trạng thái. Vui lòng thử lại sau.');
          return;
        }

        setData(json as PublicStatusListResult);
      } catch {
        if (!cancelled) setError('Không thể kết nối đến máy chủ. Vui lòng thử lại sau.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchStatus();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const stats = useMemo(() => {
    const list = data?.students || [];
    const count = (kind: StatusKind) => list.filter((s) => effectiveStatus(s) === kind).length;
    return {
      total: list.length,
      paidFull: count('DA_NOP_DU'),
      underpaid: count('NOP_THIEU'),
      unpaid: count('CHUA_NOP'),
      overpaid: count('NOP_THUA'),
    };
  }, [data]);

  const filteredStudents = useMemo(() => {
    const list = data?.students || [];
    const q = filter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.student_name.toLowerCase().includes(q) || s.student_code.toLowerCase().includes(q)
    );
  }, [data, filter]);

  if (loading) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 shadow-sm text-center">
        <div className="w-10 h-10 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <h3 className="text-sm font-semibold text-slate-800">Đang tải danh sách trạng thái...</h3>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 shadow-sm text-center">
        <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <AlertCircle className="w-7 h-7" />
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          {error || 'Không tải được danh sách trạng thái.'}
        </p>
      </div>
    );
  }

  const collectionClosed = data.collection.status === 'closed';

  return (
    <div className="space-y-4 animate-fadeIn">
      {/* Tổng hợp nhanh */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-8 h-8 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center">
            <Eye className="w-4.5 h-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Trạng Thái Đóng Tiền Của Đợt Thu</h3>
            <p className="text-[11px] text-slate-500">
              {data.collection.name} • {stats.total} học sinh
            </p>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
            <span className="text-base font-black text-emerald-700">{stats.paidFull}</span>
            <p className="text-[10px] font-semibold text-emerald-800 mt-0.5">Đã nộp đủ</p>
          </div>
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-center">
            <span className="text-base font-black text-rose-700">{stats.underpaid}</span>
            <p className="text-[10px] font-semibold text-rose-800 mt-0.5">Nộp thiếu</p>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-center">
            <span className="text-base font-black text-amber-700">{stats.unpaid}</span>
            <p className="text-[10px] font-semibold text-amber-800 mt-0.5">Chưa nộp</p>
          </div>
          <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-center">
            <span className="text-base font-black text-indigo-700">{stats.overpaid}</span>
            <p className="text-[10px] font-semibold text-indigo-800 mt-0.5">Nộp thừa</p>
          </div>
        </div>
      </div>

      {/* Lọc nhanh trong danh sách (không phải tra cứu — chỉ lọc hiển thị phía trình duyệt) */}
      {data.students.length > 0 && (
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Lọc nhanh theo tên hoặc mã học sinh..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-2xl shadow-xs focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none transition-all placeholder:text-slate-400"
          />
        </div>
      )}

      {/* Danh sách học sinh */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {filteredStudents.length === 0 ? (
          <div className="p-8 text-center">
            <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-500">
              {data.students.length === 0
                ? 'Đợt thu này chưa có học sinh nào.'
                : 'Không tìm thấy học sinh khớp với từ khóa lọc.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredStudents.map((s) => {
              const meta = STATUS_META[effectiveStatus(s)];
              return (
                <li key={s.student_code} className="flex items-center gap-3 px-4 py-3">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dot}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 truncate">{s.student_name}</p>
                    <p className="text-[11px] text-slate-400 font-mono">{s.student_code}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-bold ${meta.badge}`}>
                      {meta.label}
                    </span>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Đã nộp <span className="font-semibold text-slate-700">{formatVND(s.paid_amount)}</span>
                      {s.missing_amount > 0 && (
                        <>
                          {' '}• Thiếu <span className="font-semibold text-rose-600">{formatVND(s.missing_amount)}</span>
                        </>
                      )}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {collectionClosed && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Đợt thu này đã kết thúc — đây là trạng thái cuối cùng được nhà trường ghi nhận.
          </p>
        </div>
      )}

      {/* Ghi chú chỉ xem */}
      <div className="flex items-start gap-2 p-3 rounded-xl bg-sky-50/60 border border-sky-100 text-[11px] text-slate-600 leading-relaxed">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-sky-600" />
        <p>
          Danh sách chỉ mang tính tra cứu, được cập nhật khi nhà trường đối soát sao kê ngân hàng.
          Nếu bạn vừa chuyển khoản, vui lòng chờ trường hợp kê. Mọi sai khác vui lòng liên hệ giáo
          viên chủ nhiệm — phụ huynh không thể tự chỉnh sửa thông tin này.
        </p>
      </div>
    </div>
  );
};
