import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  ArrowRight,
  Download,
  Printer,
  Search,
  RefreshCw,
  History,
  Trash2,
  Sparkles,
  ArrowLeft,
  QrCode,
  FileCheck2,
  Layers
} from 'lucide-react';
import { Collection, Reconciliation, BankStatementColumnMapping, Student } from '../types';
import {
  inspectBankStatementExcel,
  downloadSampleReconciliation2ColExcel,
  exportReconciliationSummaryExcel,
  BankStatementPreview
} from '../utils/excel';
import { formatVND } from '../utils/vietqr';
import { StudentQrModal } from './StudentQrModal';

interface Props {
  collection: Collection;
  isOpen: boolean;
  onClose: () => void;
  onReconciliationCompleted: () => void;
}

export const ReconciliationModal: React.FC<Props> = ({
  collection,
  isOpen,
  onClose,
  onReconciliationCompleted,
}) => {
  // Tabs: 'upload' (default & primary) | 'history'
  const [activeTab, setActiveTab] = useState<'upload' | 'history'>('upload');

  // File upload state
  const [fileStep, setFileStep] = useState<'upload' | 'mapping'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<BankStatementPreview | null>(null);
  const [columnMapping, setColumnMapping] = useState<BankStatementColumnMapping>({
    dateCol: '',
    descCol: '',
    amountCol: '',
    senderCol: '',
  });

  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Result state
  const [reconciliation, setReconciliation] = useState<Reconciliation | null>(null);
  const [isViewingResult, setIsViewingResult] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DA_NOP' | 'NOP_THIEU' | 'CHUA_NOP' | 'UNIDENTIFIED'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudentForQr, setSelectedStudentForQr] = useState<Student | null>(null);

  // History state
  const [historyList, setHistoryList] = useState<Reconciliation[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      fetchHistory();
    }
  }, [isOpen]);

  const fetchHistory = async () => {
    try {
      setLoadingHistory(true);
      const res = await fetch(`/api/collections/${collection.id}/reconciliations`);
      const data = await res.json();
      setHistoryList(data || []);
    } catch (err) {
      console.error('Error fetching history:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  if (!isOpen) return null;

  // =========================================================================
  // HANDLERS FOR FILE UPLOAD & RECONCILIATION
  // =========================================================================

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    try {
      setErrorMessage(null);
      setFile(selectedFile);
      const buffer = await selectedFile.arrayBuffer();
      const preview = inspectBankStatementExcel(buffer);
      setPreviewData(preview);
      setColumnMapping(preview.suggestedMapping);
      setFileStep('mapping');
    } catch (err: any) {
      setErrorMessage(err.message || 'Lỗi khi đọc file Excel đối soát.');
    }
  };

  const handleRunFileReconciliation = async () => {
    if (!file || !previewData || !columnMapping.descCol || !columnMapping.amountCol) {
      setErrorMessage('Vui lòng chọn đầy đủ Cột nội dung và Cột số tiền.');
      return;
    }

    try {
      setIsProcessing(true);
      setErrorMessage(null);

      const rawRows = previewData.rawRows;
      const headers = previewData.headers;

      const dateIdx = columnMapping.dateCol ? headers.indexOf(columnMapping.dateCol) : -1;
      const descIdx = headers.indexOf(columnMapping.descCol);
      const amountIdx = headers.indexOf(columnMapping.amountCol);
      const senderIdx = columnMapping.senderCol ? headers.indexOf(columnMapping.senderCol) : -1;

      const raw_transactions: any[] = [];
      for (let r = 1; r < rawRows.length; r++) {
        const row = rawRows[r];
        if (!row || row.length === 0) continue;
        const desc = descIdx !== -1 ? String(row[descIdx] || '').trim() : '';
        const amountVal = amountIdx !== -1 ? row[amountIdx] : 0;
        const date = dateIdx !== -1 ? String(row[dateIdx] || '').trim() : '';
        const sender = senderIdx !== -1 ? String(row[senderIdx] || '').trim() : '';

        if (!desc && !amountVal) continue;

        raw_transactions.push({
          date,
          content: desc,
          amount: amountVal,
          sender_name: sender,
        });
      }

      if (raw_transactions.length === 0) {
        throw new Error('Không tìm thấy dòng giao dịch nào trong file.');
      }

      const res = await fetch(`/api/collections/${collection.id}/reconcile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file_name: file.name,
          raw_transactions,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Lỗi khi đối soát giao dịch ngân hàng.');
      }

      setReconciliation(data.reconciliation);
      setIsViewingResult(true);
      setStatusFilter('ALL');
      onReconciliationCompleted();
      fetchHistory();
    } catch (err: any) {
      setErrorMessage(err.message || 'Lỗi trong quá trình đối soát.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSelectHistorySession = (rec: Reconciliation) => {
    setReconciliation(rec);
    setIsViewingResult(true);
    setStatusFilter('ALL');
  };

  const handleExportExcel = () => {
    if (!reconciliation) return;
    exportReconciliationSummaryExcel(reconciliation, collection);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDeleteStudentInRec = async (studentId: string) => {
    if (!window.confirm('Bạn có chắc muốn xóa học sinh này khỏi danh sách thu?')) return;
    try {
      const res = await fetch(`/api/collections/${collection.id}/students/${studentId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        if (reconciliation) {
          const updatedItems = (reconciliation.items || []).filter(i => i.student.id !== studentId);
          setReconciliation({
            ...reconciliation,
            total_students: updatedItems.length,
            items: updatedItems,
          });
        }
        onReconciliationCompleted();
      }
    } catch (err: any) {
      console.error('[Reconciliation] Failed to delete student:', err);
      alert('Không thể xóa học sinh. Vui lòng thử lại.');
    }
  };

  // Filter items
  const items = reconciliation?.items || [];
  const unidentifiedLines = reconciliation?.unidentified_lines || [];

  const paidStudentsCount = items.filter(
    i => (i.status === 'DA_NOP_DU' || i.status === 'NOP_THUA') || (i.student.is_paid)
  ).length;

  const underpaidStudentsCount = items.filter(
    i => i.status === 'NOP_THIEU' || (!i.student.is_paid && (i.paid_amount || 0) > 0)
  ).length;

  const unpaidStudentsCount = items.filter(
    i => i.status === 'CHUA_NOP' || (!i.student.is_paid && (i.paid_amount || 0) === 0)
  ).length;

  const filteredItems = items.filter(item => {
    const s = item.student;
    const isPaid = (item.status === 'DA_NOP_DU' || item.status === 'NOP_THUA') || s.is_paid;
    const isUnderpaid = item.status === 'NOP_THIEU' || (!s.is_paid && (item.paid_amount || 0) > 0);
    const isUnpaid = item.status === 'CHUA_NOP' || (!s.is_paid && (item.paid_amount || 0) === 0);

    if (statusFilter === 'DA_NOP' && !isPaid) return false;
    if (statusFilter === 'NOP_THIEU' && !isUnderpaid) return false;
    if (statusFilter === 'CHUA_NOP' && !isUnpaid) return false;

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchName = s.student_name.toLowerCase().includes(term);
      const matchCode = s.student_code.toLowerCase().includes(term);
      const matchPayment = s.payment_content.toLowerCase().includes(term);
      const matchPCode = s.payment_code.toLowerCase().includes(term);
      return matchName || matchCode || matchPayment || matchPCode;
    }
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
      <div className="bg-white w-full max-w-6xl max-h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Tổng Kết &amp; Đối Soát Trạng Thái Nộp Tiền
                </h2>
                <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-indigo-100 text-indigo-800">
                  {collection.code}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Đợt thu: <strong>{collection.name}</strong> • STK:{' '}
                <span className="font-mono">{collection.bank_account}</span> ({collection.bank_name})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        {!isViewingResult && (
          <div className="flex items-center gap-2 px-6 pt-3 bg-white border-b border-slate-200 overflow-x-auto">
            <button
              onClick={() => setActiveTab('upload')}
              className={`pb-2.5 px-3 text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'upload'
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Upload className="w-4 h-4" />
              <span>📁 Tải lên file Excel đối soát (2 cột)</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-bold">
                Chuẩn hóa
              </span>
            </button>

            <button
              onClick={() => setActiveTab('history')}
              className={`pb-2.5 px-3 text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === 'history'
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <History className="w-4 h-4" />
              <span>🕒 Lịch sử đối soát ({historyList.length})</span>
            </button>
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/50">
          {errorMessage && (
            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* ========================================================================= */}
          {/* VIEW 1: EXCEL FILE UPLOAD (2 COLUMNS)                                     */}
          {/* ========================================================================= */}
          {!isViewingResult && activeTab === 'upload' && (
            <div className="max-w-3xl mx-auto space-y-5">
              {/* Header card with simple workflow */}
              <div className="bg-gradient-to-r from-indigo-900 to-slate-900 p-5 rounded-2xl text-white shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold flex items-center gap-2 text-indigo-200 uppercase tracking-wider">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      ĐỐI SOÁT QUA FILE EXCEL (2 CỘT)
                    </h3>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Tải lên file Excel gồm 2 cột: <strong>Nội dung chuyển khoản</strong> và <strong>Số tiền</strong>.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => downloadSampleReconciliation2ColExcel(collection.code)}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-xs transition-all cursor-pointer shrink-0"
                    title="Tải file Excel mẫu 2 cột"
                  >
                    <Download className="w-3.5 h-3.5 text-white" />
                    <span>Tải file Excel mẫu (2 cột)</span>
                  </button>
                </div>

                {/* Info feature box */}
                <div className="mt-4 pt-3 border-t border-slate-700/80 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-200">
                  <div className="flex items-center gap-2 bg-slate-800/70 p-2.5 rounded-xl border border-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span><strong>Tự động nhận diện</strong> 2 cột: Nội dung &amp; Số tiền</span>
                  </div>
                  <div className="flex items-center gap-2 bg-slate-800/70 p-2.5 rounded-xl border border-slate-700">
                    <Layers className="w-4 h-4 text-indigo-300 shrink-0" />
                    <span><strong>Tự động cộng dồn</strong> nếu 1 nội dung chuyển nhiều lần</span>
                  </div>
                </div>
              </div>

              {fileStep === 'upload' && (
                <div className="space-y-4">
                  {/* Upload Box */}
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-indigo-300 hover:border-indigo-600 bg-white hover:bg-indigo-50/40 rounded-2xl p-8 sm:p-10 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-3 shadow-xs"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx, .xls, .csv"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md">
                      <Upload className="w-7 h-7" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-800">
                        Bấm vào đây để chọn file Excel (.xlsx, .xls, .csv)
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Hỗ trợ file Excel 2 cột hoặc file sao kê ngân hàng (Vietcombank, MBBank, Techcombank, VPBank, ACB, BIDV...)
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-semibold rounded-full border border-indigo-200 mt-1">
                      <span>Ví dụ cột: [Nội dung chuyển khoản] &amp; [Số tiền]</span>
                    </div>
                  </div>

                  {/* Sample download card */}
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-xl">
                        <FileSpreadsheet className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-slate-800">Chưa có file mẫu chuẩn?</h4>
                        <p className="text-[11px] text-slate-500">
                          Tải file Excel mẫu 2 cột có sẵn ví dụ chuyển khoản nhiều lần để thử nghiệm đối soát.
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => downloadSampleReconciliation2ColExcel(collection.code)}
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Tải file Excel mẫu</span>
                    </button>
                  </div>
                </div>
              )}

              {fileStep === 'mapping' && previewData && (
                <div className="space-y-4">
                  {/* File preview summary card */}
                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <FileCheck2 className="w-5 h-5 text-indigo-600" />
                        <div>
                          <h4 className="text-xs font-bold text-slate-900">
                            Đã tải file: <span className="font-mono text-indigo-700">{file?.name}</span>
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            Tìm thấy <strong>{previewData.totalRows} dòng</strong> giao dịch trong file
                          </p>
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          setFileStep('upload');
                          setFile(null);
                          setPreviewData(null);
                        }}
                        className="text-xs text-indigo-600 hover:text-indigo-800 font-bold hover:underline cursor-pointer"
                      >
                        Chọn file khác
                      </button>
                    </div>

                    {/* Column selectors */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Cột 1: NỘI DUNG CHUYỂN KHOẢN <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={columnMapping.descCol}
                          onChange={(e) => setColumnMapping({ ...columnMapping, descCol: e.target.value })}
                          className="w-full text-xs p-2.5 bg-slate-50 border border-indigo-400 rounded-xl outline-none focus:border-indigo-600 font-bold text-indigo-950"
                        >
                          <option value="">-- Chọn cột nội dung --</option>
                          {previewData.headers.map(h => (
                            <option key={h} value={h}>{h}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Cột 2: SỐ TIỀN <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={columnMapping.amountCol}
                          onChange={(e) => setColumnMapping({ ...columnMapping, amountCol: e.target.value })}
                          className="w-full text-xs p-2.5 bg-slate-50 border border-indigo-400 rounded-xl outline-none focus:border-indigo-600 font-bold text-indigo-950"
                        >
                          <option value="">-- Chọn cột số tiền --</option>
                          {previewData.headers.map(h => (
                            <option key={h} value={h}>{h}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Preview Table */}
                    <div>
                      <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wide mb-1.5">
                        Xem trước dữ liệu trích xuất ({Math.min(previewData.sampleRows.length, 5)} dòng đầu):
                      </p>
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                            <tr>
                              <th className="p-2.5 text-center w-10">#</th>
                              <th className="p-2.5">Nội dung ({columnMapping.descCol || 'Cột nội dung'})</th>
                              <th className="p-2.5 text-right">Số tiền ({columnMapping.amountCol || 'Cột số tiền'})</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono">
                            {previewData.sampleRows.slice(0, 5).map((row, idx) => {
                              const desc = row[columnMapping.descCol] || '';
                              const amount = row[columnMapping.amountCol] || 0;
                              return (
                                <tr key={idx} className="hover:bg-slate-50">
                                  <td className="p-2 text-center text-slate-400">{idx + 1}</td>
                                  <td className="p-2 text-slate-900 font-semibold">{String(desc)}</td>
                                  <td className="p-2 text-right text-emerald-700 font-bold">
                                    {typeof amount === 'number' ? formatVND(amount) : String(amount)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-900 flex items-start gap-2">
                      <Layers className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                      <div>
                        <strong>Cơ chế tự động cộng dồn:</strong> Nếu 1 học sinh chuyển khoản nhiều lần (nhiều dòng trong file có cùng mã học sinh/nội dung), hệ thống sẽ tự động cộng dồn tất cả các giao dịch này thành tổng số tiền đã nộp.
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-between pt-2">
                    <button
                      onClick={() => {
                        setFileStep('upload');
                        setFile(null);
                        setPreviewData(null);
                      }}
                      className="px-4 py-2.5 border border-slate-300 text-slate-700 text-xs font-bold rounded-xl hover:bg-slate-100"
                    >
                      Chọn lại file
                    </button>

                    <button
                      onClick={handleRunFileReconciliation}
                      disabled={isProcessing}
                      className="px-8 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-bold rounded-xl shadow-md flex items-center gap-2 transition-all cursor-pointer"
                    >
                      {isProcessing ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                      )}
                      <span>{isProcessing ? 'Đang đọc & tổng hợp...' : 'TIẾN HÀNH ĐỐI SOÁT'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* VIEW 2: RECONCILIATION HISTORY                                            */}
          {/* ========================================================================= */}
          {!isViewingResult && activeTab === 'history' && (
            <div className="max-w-4xl mx-auto space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Lịch Sử Các Phiên Đối Soát</h3>
                  <p className="text-xs text-slate-500">Xem lại kết quả của các lần đối soát trước</p>
                </div>
                <button
                  onClick={fetchHistory}
                  className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs font-bold rounded-xl hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
                  <span>Làm mới</span>
                </button>
              </div>

              {historyList.length === 0 ? (
                <div className="bg-white rounded-2xl p-12 text-center border border-slate-200">
                  <div className="w-12 h-12 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto mb-3">
                    <History className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-800">Chưa có phiên đối soát nào</h4>
                  <p className="text-xs text-slate-500 mt-1">
                    Hãy tải lên file Excel gồm 2 cột Nội dung chuyển khoản và Số tiền để thực hiện đối soát.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {historyList.map((rec) => {
                    return (
                      <div
                        key={rec.id}
                        onClick={() => handleSelectHistorySession(rec)}
                        className="bg-white p-4 rounded-xl border border-slate-200 hover:border-indigo-300 hover:shadow-xs transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700">
                            <FileSpreadsheet className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-xs font-bold text-slate-900">
                                {rec.file_name || 'File đối soát Excel'}
                              </h4>
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-mono">
                                {new Date(rec.uploaded_at).toLocaleString('vi-VN')}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-xs text-slate-600 mt-1 flex-wrap">
                              <span>Sĩ số: <strong>{rec.total_students}</strong></span>
                              <span className="text-emerald-700 font-bold">🟢 Đã nộp đủ: {rec.paid_full_count}</span>
                              {rec.underpaid_count ? (
                                <span className="text-amber-700 font-bold">🟡 Nộp thiếu: {rec.underpaid_count}</span>
                              ) : null}
                              <span className="text-rose-700 font-bold">🔴 Chưa nộp: {rec.unpaid_count}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectHistorySession(rec);
                            }}
                            className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <span>Xem chi tiết</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* VIEW 3: RECONCILIATION RESULT DASHBOARD                                   */}
          {/* ========================================================================= */}
          {isViewingResult && reconciliation && (
            <div className="space-y-6">
              {/* Back to editing banner & Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setIsViewingResult(false);
                      setFileStep('upload');
                      setActiveTab('upload');
                    }}
                    className="px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 border border-indigo-200 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Tải file khác / Đối soát lại</span>
                  </button>
                  <span className="text-xs text-slate-500 hidden sm:inline">
                    File: <strong className="font-mono">{reconciliation.file_name}</strong>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleExportExcel}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                    title="Xuất file Excel tổng kết 6 cột sau khi đối soát"
                  >
                    <Download className="w-3.5 h-3.5 text-white" />
                    <span>XUẤT EXCEL TỔNG KẾT</span>
                  </button>

                  <button
                    onClick={handlePrint}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">In kết quả</span>
                  </button>
                </div>
              </div>

              {/* KẾT QUẢ ĐỐI SOÁT - Metric summary box */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                  <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    KẾT QUẢ ĐỐI SOÁT
                  </h3>
                  <span className="text-xs text-slate-500 font-mono">
                    Tổng giao dịch đã nạp: <strong>{reconciliation.total_transactions}</strong> dòng
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {/* Total Expected Items */}
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    <p className="text-[11px] font-bold text-slate-500">Tổng số khoản thu</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">{reconciliation.total_students}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">Sĩ số danh sách</p>
                  </div>

                  {/* Identified (Paid Full / Overpaid) */}
                  <div
                    onClick={() => setStatusFilter('DA_NOP')}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                      statusFilter === 'DA_NOP'
                        ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-400'
                        : 'bg-white border-slate-200 hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold text-emerald-800">🟢 Đã nộp đủ</p>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    </div>
                    <p className="text-2xl font-black text-emerald-700 mt-1">
                      {paidStudentsCount}
                    </p>
                    <p className="text-[10px] text-emerald-600 mt-0.5">
                      {((paidStudentsCount / (reconciliation.total_students || 1)) * 100).toFixed(0)}% hoàn thành
                    </p>
                  </div>

                  {/* Underpaid */}
                  <div
                    onClick={() => setStatusFilter('NOP_THIEU')}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                      statusFilter === 'NOP_THIEU'
                        ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-400'
                        : 'bg-white border-slate-200 hover:border-amber-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold text-amber-800">🟡 Nộp thiếu</p>
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                    </div>
                    <p className="text-2xl font-black text-amber-700 mt-1">
                      {underpaidStudentsCount}
                    </p>
                    <p className="text-[10px] text-amber-600 mt-0.5">Cần nhắc đóng thêm</p>
                  </div>

                  {/* Unpaid */}
                  <div
                    onClick={() => setStatusFilter('CHUA_NOP')}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                      statusFilter === 'CHUA_NOP'
                        ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-400'
                        : 'bg-white border-slate-200 hover:border-rose-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold text-rose-800">🔴 Chưa nộp</p>
                      <Clock className="w-4 h-4 text-rose-600" />
                    </div>
                    <p className="text-2xl font-black text-rose-700 mt-1">
                      {unpaidStudentsCount}
                    </p>
                    <p className="text-[10px] text-rose-600 mt-0.5">Cần nhắc nhở</p>
                  </div>
                </div>
              </div>

              {/* Table Controls & Filter Tabs */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/70">
                  {/* Status Tabs */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                    <button
                      onClick={() => setStatusFilter('ALL')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        statusFilter === 'ALL'
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Tất cả ({items.length})
                    </button>

                    <button
                      onClick={() => setStatusFilter('DA_NOP')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        statusFilter === 'DA_NOP'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white border border-slate-200 text-emerald-800 hover:bg-emerald-50'
                      }`}
                    >
                      🟢 Đã nộp ({paidStudentsCount})
                    </button>

                    <button
                      onClick={() => setStatusFilter('NOP_THIEU')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        statusFilter === 'NOP_THIEU'
                          ? 'bg-amber-600 text-white'
                          : 'bg-white border border-slate-200 text-amber-800 hover:bg-amber-50'
                      }`}
                    >
                      🟡 Nộp thiếu ({underpaidStudentsCount})
                    </button>

                    <button
                      onClick={() => setStatusFilter('CHUA_NOP')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        statusFilter === 'CHUA_NOP'
                          ? 'bg-rose-600 text-white'
                          : 'bg-white border border-slate-200 text-rose-800 hover:bg-rose-50'
                      }`}
                    >
                      🔴 Chưa nộp ({unpaidStudentsCount})
                    </button>

                    {unidentifiedLines.length > 0 && (
                      <button
                        onClick={() => setStatusFilter('UNIDENTIFIED')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          statusFilter === 'UNIDENTIFIED'
                            ? 'bg-purple-600 text-white'
                            : 'bg-white border border-slate-200 text-purple-800 hover:bg-purple-50'
                        }`}
                      >
                        ⚠️ Không xác định ({unidentifiedLines.length})
                      </button>
                    )}
                  </div>

                  {/* Search Box */}
                  {statusFilter !== 'UNIDENTIFIED' && (
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Tìm theo tên, mã HS, nội dung..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-indigo-600 w-full sm:w-64"
                      />
                    </div>
                  )}
                </div>

                {/* TABLE 1: RESULT TABLE FOR STUDENTS */}
                {statusFilter !== 'UNIDENTIFIED' ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 uppercase text-[11px] tracking-wider">
                        <tr>
                          <th className="p-3 text-center w-12">STT</th>
                          <th className="p-3">HỌC SINH</th>
                          <th className="p-3">MÃ HỌC SINH</th>
                          <th className="p-3">MÃ THU TIỀN</th>
                          <th className="p-3 text-right">PHẢI NỘP</th>
                          <th className="p-3 text-right">ĐÃ NỘP</th>
                          <th className="p-3">NỘI DUNG CHUYỂN KHOẢN</th>
                          <th className="p-3 text-center">VIETQR LINK</th>
                          <th className="p-3 text-center">TRẠNG THÁI ĐỐI SOÁT</th>
                          <th className="p-3 text-center w-16">THAO TÁC</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-800">
                        {filteredItems.length === 0 ? (
                          <tr>
                            <td colSpan={10} className="p-8 text-center text-slate-500 text-xs">
                              Không tìm thấy học sinh nào phù hợp bộ lọc.
                            </td>
                          </tr>
                        ) : (
                          filteredItems.map((item, idx) => {
                            const s = item.student;
                            const status = item.status || (s.is_paid ? 'DA_NOP_DU' : 'CHUA_NOP');
                            const paid = item.paid_amount !== undefined ? item.paid_amount : (s.paid_amount !== undefined ? s.paid_amount : (s.is_paid ? s.amount : 0));
                            const expected = item.expected_amount || s.amount;
                            const matchedTxs = item.matched_transactions || [];

                            return (
                              <tr
                                key={s.id}
                                className={`hover:bg-slate-50 transition-colors ${
                                  status === 'DA_NOP_DU' || status === 'NOP_THUA' ? 'bg-emerald-50/20' : ''
                                }`}
                              >
                                <td className="p-3 text-center text-slate-400 font-mono">{idx + 1}</td>
                                <td className="p-3">
                                  <div className="font-semibold text-slate-900">{s.student_name}</div>
                                  {matchedTxs.length > 1 && (
                                    <div className="text-[10px] text-indigo-600 font-mono mt-0.5 flex items-center gap-1">
                                      <Layers className="w-3 h-3" />
                                      <span>Đã cộng dồn {matchedTxs.length} lần chuyển ({matchedTxs.map(t => formatVND(t.amount)).join(' + ')})</span>
                                    </div>
                                  )}
                                </td>
                                <td className="p-3 font-mono font-bold text-indigo-700">
                                  <button
                                    onClick={() => setSelectedStudentForQr(s)}
                                    className="hover:underline cursor-pointer text-indigo-700 font-bold text-left"
                                    title="Xem thông tin thanh toán học sinh"
                                  >
                                    {s.student_code}
                                  </button>
                                </td>
                                <td className="p-3 font-mono text-slate-700 font-semibold">
                                  {s.payment_code}
                                </td>
                                <td className="p-3 text-right font-mono font-bold text-slate-900">
                                  {formatVND(expected)}
                                </td>
                                <td className="p-3 text-right font-mono font-bold">
                                  <span className={paid > 0 ? (paid >= expected ? 'text-emerald-700' : 'text-amber-700') : 'text-slate-500'}>
                                    {formatVND(paid)}
                                  </span>
                                </td>
                                <td className="p-3">
                                  <span className="inline-block px-2.5 py-1 rounded font-mono font-bold text-[11px] bg-amber-50 text-amber-900 border border-amber-200 shadow-2xs">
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
                                  <span
                                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${
                                      status === 'DA_NOP_DU'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : status === 'NOP_THIEU'
                                        ? 'bg-amber-100 text-amber-900'
                                        : status === 'NOP_THUA'
                                        ? 'bg-orange-100 text-orange-900'
                                        : 'bg-rose-100 text-rose-800'
                                    }`}
                                  >
                                    {status === 'DA_NOP_DU' && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                                    {status === 'NOP_THIEU' && <AlertTriangle className="w-3 h-3 text-amber-600" />}
                                    {status === 'NOP_THUA' && <AlertCircle className="w-3 h-3 text-orange-600" />}
                                    {status === 'CHUA_NOP' && <Clock className="w-3 h-3 text-rose-600" />}
                                    {status === 'DA_NOP_DU'
                                      ? 'Đã nộp đủ'
                                      : status === 'NOP_THIEU'
                                      ? `Nộp thiếu ${(expected - paid).toLocaleString('vi-VN')} VNĐ`
                                      : status === 'NOP_THUA'
                                      ? `Nộp thừa ${(paid - expected).toLocaleString('vi-VN')} VNĐ`
                                      : 'Chưa nộp'}
                                  </span>
                                </td>
                                <td className="p-3 text-center">
                                  <button
                                    onClick={() => handleDeleteStudentInRec(s.id)}
                                    className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 px-2 py-1 rounded-lg hover:bg-rose-50 transition-colors text-xs font-semibold cursor-pointer"
                                    title="Xóa học sinh này"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                    <span>Xóa</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  /* TABLE 2: UNIDENTIFIED TRANSACTIONS TABLE */
                  <div className="p-4 space-y-4">
                    <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-xl text-xs text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <strong className="block mb-0.5">GIAO DỊCH KHÔNG XÁC ĐỊNH</strong>
                        Các dòng giao dịch dưới đây không chứa bất kỳ Mã học sinh - Mã khoản thu nào hợp lệ trong đợt thu này. Hệ thống KHÔNG tự động gán cho học sinh.
                      </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 uppercase text-[11px]">
                          <tr>
                            <th className="p-3 text-center w-12">STT</th>
                            <th className="p-3">Nội dung giao dịch từ file Excel</th>
                            <th className="p-3 text-right">Trạng thái</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {unidentifiedLines.length === 0 ? (
                            <tr>
                              <td colSpan={3} className="p-6 text-center text-slate-500">
                                Không có giao dịch không xác định nào.
                              </td>
                            </tr>
                          ) : (
                            unidentifiedLines.map((line, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="p-3 text-center text-slate-400 font-mono">{idx + 1}</td>
                                <td className="p-3 font-mono font-medium text-slate-800">
                                  {line}
                                </td>
                                <td className="p-3 text-right">
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                                    Không xác định
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom Actions */}
              <div className="flex items-center justify-between pt-2">
                <button
                  onClick={() => {
                    setIsViewingResult(false);
                    setFileStep('upload');
                    setActiveTab('upload');
                  }}
                  className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-bold rounded-xl hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Tải file Excel khác / Đối soát lại</span>
                </button>

                <button
                  onClick={onClose}
                  className="px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl shadow-md cursor-pointer"
                >
                  Hoàn tất &amp; Đóng
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Student QR Modal */}
      {selectedStudentForQr && (
        <StudentQrModal
          student={selectedStudentForQr}
          collection={collection}
          isOpen={!!selectedStudentForQr}
          onClose={() => setSelectedStudentForQr(null)}
        />
      )}
    </div>
  );
};
