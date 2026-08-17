import * as XLSX from 'xlsx';
import { ExcelParseResult, ExcelImportRow, ExcelValidationError, Student, Collection } from '../types';
import { generateTransferContent, validateTransferContentLength } from './vietqr';

/**
 * Standard headers required in Excel
 */
export const REQUIRED_HEADERS = [
  'Tên học sinh',
  'Mã học sinh',
  'Mã thu tiền',
  'Tổng số tiền thu'
];

/**
 * Clean and normalize column names for fuzzy header matching
 */
function normalizeHeader(h: string): string {
  if (!h) return '';
  return h
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Download sample Excel template
 */
export function downloadSampleExcelTemplate(): void {
  const sampleData = [
    {
      'Tên học sinh': 'Nguyễn Văn An',
      'Mã học sinh': 'HS001',
      'Mã thu tiền': 'QUYLOP',
      'Tổng số tiền thu': 200000
    },
    {
      'Tên học sinh': 'Trần Thị Bình',
      'Mã học sinh': 'HS002',
      'Mã thu tiền': 'QUYLOP',
      'Tổng số tiền thu': 200000
    },
    {
      'Tên học sinh': 'Lê Văn Cường',
      'Mã học sinh': 'HS003',
      'Mã thu tiền': 'THAMQUAN',
      'Tổng số tiền thu': 500000
    },
    {
      'Tên học sinh': 'Phạm Minh Đức',
      'Mã học sinh': 'HS004',
      'Mã thu tiền': 'QUYLOP',
      'Tổng số tiền thu': 200000
    },
    {
      'Tên học sinh': 'Hoàng Thu Hà',
      'Mã học sinh': 'HS005',
      'Mã thu tiền': 'AOLOP',
      'Tổng số tiền thu': 150000
    }
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleData, { header: REQUIRED_HEADERS });
  
  // Set column widths
  worksheet['!cols'] = [
    { wch: 24 }, // Tên học sinh
    { wch: 16 }, // Mã học sinh
    { wch: 16 }, // Mã thu tiền
    { wch: 20 }, // Tổng số tiền thu
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'DanhSachHocSinh');

  XLSX.writeFile(workbook, 'Mau_Thu_Tien_Hoc_Sinh_VietQR.xlsx');
}

/**
 * Parse an uploaded Excel ArrayBuffer or File
 */
export async function parseExcelData(data: ArrayBuffer | Uint8Array): Promise<ExcelParseResult> {
  const workbook = XLSX.read(data, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  
  if (!sheetName) {
    return {
      validRows: [],
      errors: [{ row: 0, field: 'file', message: 'File Excel không có trang tính (sheet) nào.' }],
      totalRows: 0
    };
  }

  const worksheet = workbook.Sheets[sheetName];
  // Parse rows as raw array of arrays to find header row accurately
  const rawRows: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

  if (!rawRows || rawRows.length === 0) {
    return {
      validRows: [],
      errors: [{ row: 0, field: 'file', message: 'File Excel trống không có dữ liệu.' }],
      totalRows: 0
    };
  }

  // Locate header row index
  let headerRowIdx = -1;
  let nameColIdx = -1;
  let codeColIdx = -1;
  let payCodeColIdx = -1;
  let amountColIdx = -1;

  for (let r = 0; r < Math.min(rawRows.length, 10); r++) {
    const row = rawRows[r];
    if (!Array.isArray(row)) continue;

    for (let c = 0; c < row.length; c++) {
      const cellVal = normalizeHeader(String(row[c] || ''));
      if (cellVal.includes('tenhocsinh') || cellVal === 'hoten' || cellVal === 'tenhs' || cellVal === 'hotenhocsinh') {
        nameColIdx = c;
      } else if (cellVal.includes('mahocsinh') || cellVal === 'mahs' || cellVal === 'studentcode') {
        codeColIdx = c;
      } else if (cellVal.includes('mathutien') || cellVal === 'makhoanthu' || cellVal === 'mapay' || cellVal === 'paymentcode') {
        payCodeColIdx = c;
      } else if (cellVal.includes('tongsotienthu') || cellVal.includes('sotien') || cellVal === 'tienthu' || cellVal === 'amount') {
        amountColIdx = c;
      }
    }

    if (nameColIdx !== -1 && codeColIdx !== -1 && payCodeColIdx !== -1 && amountColIdx !== -1) {
      headerRowIdx = r;
      break;
    }
  }

  const errors: ExcelValidationError[] = [];

  if (headerRowIdx === -1) {
    // Missing required columns
    const missing: string[] = [];
    if (nameColIdx === -1) missing.push('Tên học sinh');
    if (codeColIdx === -1) missing.push('Mã học sinh');
    if (payCodeColIdx === -1) missing.push('Mã thu tiền');
    if (amountColIdx === -1) missing.push('Tổng số tiền thu');

    errors.push({
      row: 1,
      field: 'header',
      message: `File Excel sai cấu trúc hoặc thiếu các cột bắt buộc: ${missing.join(', ')}`
    });

    return {
      validRows: [],
      errors,
      totalRows: 0
    };
  }

  const validRows: ExcelImportRow[] = [];
  const seenStudentCodes = new Map<string, number>(); // student_code -> rowNumber
  let totalDataRows = 0;

  for (let r = headerRowIdx + 1; r < rawRows.length; r++) {
    const row = rawRows[r];
    if (!row || row.length === 0) continue;

    // Check if entire row is empty
    const hasAnyVal = row.some((c: any) => String(c).trim() !== '');
    if (!hasAnyVal) continue;

    totalDataRows++;
    const excelLineNum = r + 1; // 1-indexed for user friendly display (Dòng 2, Dòng 15...)

    const rawName = String(row[nameColIdx] || '').trim();
    const rawCode = String(row[codeColIdx] || '').trim();
    const rawPayCode = String(row[payCodeColIdx] || '').trim();
    const rawAmountVal = row[amountColIdx];

    // Validation checks
    let rowHasError = false;

    // 1. Check student name
    if (!rawName) {
      errors.push({
        row: excelLineNum,
        field: 'student_name',
        message: `Dòng ${excelLineNum}: Thiếu tên học sinh.`
      });
      rowHasError = true;
    }

    // 2. Check student code
    if (!rawCode) {
      errors.push({
        row: excelLineNum,
        field: 'student_code',
        message: `Dòng ${excelLineNum}: Thiếu mã học sinh.`
      });
      rowHasError = true;
    } else {
      // 3. Check duplicate student code
      const upperCode = rawCode.toUpperCase();
      if (seenStudentCodes.has(upperCode)) {
        const previousRow = seenStudentCodes.get(upperCode);
        errors.push({
          row: excelLineNum,
          field: 'student_code',
          message: `Dòng ${excelLineNum}: Mã học sinh "${rawCode}" bị trùng với Dòng ${previousRow}.`
        });
        rowHasError = true;
      } else {
        seenStudentCodes.set(upperCode, excelLineNum);
      }
    }

    // 4. Check payment code
    if (!rawPayCode) {
      errors.push({
        row: excelLineNum,
        field: 'payment_code',
        message: `Dòng ${excelLineNum}: Thiếu mã thu tiền.`
      });
      rowHasError = true;
    }

    // 5. Check Amount
    let parsedAmount = 0;
    if (typeof rawAmountVal === 'number') {
      parsedAmount = rawAmountVal;
    } else {
      const cleanNumStr = String(rawAmountVal || '')
        .replace(/[,.\s₫đVNDvnd]/g, '')
        .trim();
      parsedAmount = Number(cleanNumStr);
    }

    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      errors.push({
        row: excelLineNum,
        field: 'amount',
        message: `Dòng ${excelLineNum}: Số tiền không hợp lệ ("${rawAmountVal || 'Trống'}"). Phải là số lớn hơn 0.`
      });
      rowHasError = true;
    }

    // 6. Check transfer content length
    if (rawCode && rawPayCode) {
      const generatedContent = generateTransferContent(rawCode, rawPayCode);
      const validation = validateTransferContentLength(generatedContent);
      if (!validation.isValid) {
        errors.push({
          row: excelLineNum,
          field: 'payment_content',
          message: `Dòng ${excelLineNum}: Nội dung chuyển khoản "${generatedContent}" quá dài (${validation.length}/${validation.max} ký tự).`
        });
        rowHasError = true;
      }
    }

    if (!rowHasError) {
      validRows.push({
        student_name: rawName,
        student_code: rawCode.toUpperCase(),
        payment_code: rawPayCode.toUpperCase(),
        amount: parsedAmount,
        row_number: excelLineNum
      });
    }
  }

  if (totalDataRows === 0) {
    errors.push({
      row: headerRowIdx + 1,
      field: 'empty',
      message: 'Không tìm thấy dòng dữ liệu học sinh nào sau dòng tiêu đề.'
    });
  }

  return {
    validRows,
    errors,
    totalRows: totalDataRows
  };
}

/**
 * Export enriched Excel file with VietQR links and Payment URL
 */
export function exportEnrichedExcel(students: Student[], collection: Collection, _originUrl?: string): void {
    const exportData = students.map((s, idx) => {
    const status = s.reconciliation_status || (s.is_paid ? 'DA_NOP_DU' : 'CHUA_NOP');
    const paid = s.paid_amount !== undefined ? s.paid_amount : (s.is_paid ? s.amount : 0);

    let statusLabel = 'Chưa nộp';
    if (status === 'DA_NOP_DU') statusLabel = 'Đã nộp đủ';
    else if (status === 'NOP_THIEU') statusLabel = 'Nộp thiếu';
    else if (status === 'NOP_THUA') statusLabel = 'Nộp thừa';

    return {
      'STT': idx + 1,
      'TÊN HỌC SINH': s.student_name,
      'MÃ HỌC SINH': s.student_code,
      'MÃ THU TIỀN': s.payment_code,
      'PHẢI NỘP': s.amount,
      'ĐÃ NỘP': paid,
      'NỘI DUNG CHUYỂN KHOẢN': s.payment_content,
      'VIETQR LINK': s.vietqr_link,
      'TRẠNG THÁI ĐỐI SOÁT': statusLabel,
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(exportData);

  // Set column widths
  worksheet['!cols'] = [
    { wch: 6 },  // STT
    { wch: 24 }, // TÊN HỌC SINH
    { wch: 14 }, // MÃ HỌC SINH
    { wch: 14 }, // MÃ THU TIỀN
    { wch: 18 }, // PHẢI NỘP
    { wch: 18 }, // ĐÃ NỘP
    { wch: 24 }, // NỘI DUNG CHUYỂN KHOẢN
    { wch: 55 }, // VIETQR LINK
    { wch: 22 }, // TRẠNG THÁI ĐỐI SOÁT
  ];

  const workbook = XLSX.utils.book_new();
  const safeSheetName = collection.code.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 30) || 'KetQuaVietQR';
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName);

  const safeFileName = `VietQR_${collection.code}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(workbook, safeFileName);
}

/**
 * Download a standard 2-column Excel file (NỘI DUNG CHUYỂN KHOẢN, SỐ TIỀN) for reconciliation
 * Demonstrates multiple transfers for the same payment content to showcase automatic aggregation!
 */
export function downloadSampleReconciliation2ColExcel(collectionCode?: string): void {
  const code = (collectionCode || 'THAMQUAN').toUpperCase();
  const sampleBankData = [
    {
      'NỘI DUNG CHUYỂN KHOẢN': `HS001-${code}`,
      'SỐ TIỀN': 500000,
    },
    {
      'NỘI DUNG CHUYỂN KHOẢN': `HS002-${code}`,
      'SỐ TIỀN': 500000,
    },
    {
      // Student HS003 transfers in 2 installments (300k + 200k = 500k)
      'NỘI DUNG CHUYỂN KHOẢN': `HS003-${code}`,
      'SỐ TIỀN': 300000,
    },
    {
      'NỘI DUNG CHUYỂN KHOẢN': `HS003-${code}`,
      'SỐ TIỀN': 200000,
    },
    {
      // Student HS004 underpaid (only 100k + 150k = 250k)
      'NỘI DUNG CHUYỂN KHOẢN': `HS004-${code}`,
      'SỐ TIỀN': 100000,
    },
    {
      'NỘI DUNG CHUYỂN KHOẢN': `HS004-${code}`,
      'SỐ TIỀN': 150000,
    },
    {
      // Student HS007 overpaid (700k)
      'NỘI DUNG CHUYỂN KHOẢN': `HS007-${code}`,
      'SỐ TIỀN': 700000,
    },
    {
      // Unidentified transaction (doesn't match any student code)
      'NỘI DUNG CHUYỂN KHOẢN': 'NGUYEN VAN A CHUYEN TIEN',
      'SỐ TIỀN': 500000,
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleBankData);

  // Set number format for amount column B
  for (let r = 1; r <= sampleBankData.length; r++) {
    const cellB = worksheet[XLSX.utils.encode_cell({ r, c: 1 })];
    if (cellB && typeof cellB.v === 'number') {
      cellB.z = '#,##0';
    }
  }

  worksheet['!cols'] = [
    { wch: 32 }, // NỘI DUNG CHUYỂN KHOẢN
    { wch: 20 }, // SỐ TIỀN
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'SaoKe2Cot');
  XLSX.writeFile(workbook, `Mau_Sao_Ke_2_Cot_${code}.xlsx`);
}

/**
 * Backward-compatible alias
 */
export function downloadSampleBankStatementExcel(collectionCode?: string): void {
  downloadSampleReconciliation2ColExcel(collectionCode);
}

export interface BankStatementPreview {
  headers: string[];
  rawRows: any[][];
  suggestedMapping: {
    dateCol?: string;
    descCol: string;
    amountCol: string;
    senderCol?: string;
  };
  sampleRows: Record<string, any>[];
  totalRows: number;
}

/**
 * Preview uploaded bank statement / 2-column Excel file to extract columns and auto-guess mapping
 */
export function inspectBankStatementExcel(data: ArrayBuffer | Uint8Array): BankStatementPreview {
  const workbook = XLSX.read(data, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error('File Excel không có sheet nào.');

  const worksheet = workbook.Sheets[sheetName];
  const rawRows: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

  if (!rawRows || rawRows.length === 0) {
    throw new Error('File Excel trống không có dữ liệu.');
  }

  // Find the header row (typically row with max non-empty cells in the first 10 rows)
  let headerRowIdx = 0;
  let maxColCount = 0;

  for (let r = 0; r < Math.min(rawRows.length, 10); r++) {
    const nonEmpties = (rawRows[r] || []).filter(c => String(c).trim() !== '').length;
    if (nonEmpties > maxColCount) {
      maxColCount = nonEmpties;
      headerRowIdx = r;
    }
  }

  const rawHeaders = (rawRows[headerRowIdx] || []).map((h, i) => String(h || `Cột ${i + 1}`).trim());
  const headers = rawHeaders.filter(h => h !== '');

  // Guess mappings based on header text
  let dateCol = '';
  let descCol = '';
  let amountCol = '';
  let senderCol = '';

  headers.forEach(h => {
    const norm = normalizeHeader(h);
    if (!dateCol && (norm.includes('ngay') || norm.includes('date') || norm.includes('time') || norm.includes('thoigian'))) {
      dateCol = h;
    } else if (!descCol && (norm.includes('noidung') || norm.includes('diengiai') || norm.includes('desc') || norm.includes('content') || norm.includes('detail') || norm.includes('ghichu') || norm.includes('transactiondescription') || norm.includes('transfercontent'))) {
      descCol = h;
    } else if (!amountCol && (norm.includes('sotien') || norm.includes('amount') || norm.includes('credit') || norm.includes('ghico') || norm.includes('phatsinhco') || norm.includes('tienthu') || norm.includes('sotiengd') || norm.includes('sotienchuyen'))) {
      amountCol = h;
    } else if (!senderCol && (norm.includes('nguoichuyen') || norm.includes('sender') || norm.includes('doitac') || norm.includes('nguoinop') || norm.includes('from'))) {
      senderCol = h;
    }
  });

  // If 2 columns provided and not detected, default: Col 1 = Description, Col 2 = Amount
  if (headers.length === 2) {
    if (!descCol) descCol = headers[0];
    if (!amountCol) amountCol = headers[1];
  } else {
    if (!descCol && headers.length > 0) descCol = headers[0];
    if (!amountCol && headers.length > 1) amountCol = headers[1];
  }

  // Build sample preview rows
  const sampleRows: Record<string, any>[] = [];
  for (let r = headerRowIdx + 1; r < Math.min(rawRows.length, headerRowIdx + 8); r++) {
    const row = rawRows[r];
    if (!row || row.length === 0) continue;
    const item: Record<string, any> = {};
    headers.forEach((h, idx) => {
      item[h] = row[idx] !== undefined ? row[idx] : '';
    });
    sampleRows.push(item);
  }

  return {
    headers,
    rawRows,
    suggestedMapping: {
      dateCol: dateCol || '',
      descCol: descCol || (headers[0] || ''),
      amountCol: amountCol || (headers[1] || headers[0] || ''),
      senderCol: senderCol || ''
    },
    sampleRows,
    totalRows: Math.max(0, rawRows.length - (headerRowIdx + 1))
  };
}

/**
 * Calculate reconciliation status string with exact difference amounts:
 * - paid_amount = 0: "Chưa nộp"
 * - 0 < paid_amount < required_amount: "Nộp thiếu X VNĐ"
 * - paid_amount = required_amount: "Đã nộp đủ"
 * - paid_amount > required_amount: "Nộp thừa X VNĐ"
 */
export function getReconciliationStatusLabel(requiredAmount: number, paidAmount: number): string {
  if (paidAmount <= 0) {
    return 'Chưa nộp';
  }
  if (paidAmount === requiredAmount) {
    return 'Đã nộp đủ';
  }
  if (paidAmount < requiredAmount) {
    const diff = requiredAmount - paidAmount;
    return `Nộp thiếu ${diff.toLocaleString('vi-VN')} VNĐ`;
  }
  const diff = paidAmount - requiredAmount;
  return `Nộp thừa ${diff.toLocaleString('vi-VN')} VNĐ`;
}

/**
 * Export summary Excel file after reconciliation with exact 6 columns:
 * 1. HỌC SINH
 * 2. MÃ HỌC SINH
 * 3. PHẢI NỘP
 * 4. ĐÃ NỘP
 * 5. NỘI DUNG CHUYỂN KHOẢN
 * 6. TRẠNG THÁI ĐỐI SOÁT
 */
export function exportReconciliationSummaryExcel(
  dataSource: { items?: any[]; unidentified_lines?: string[] } | Student[] | any,
  collection: Collection
): void {
  let rawList: Array<{
    student_name: string;
    student_code: string;
    required_amount: number;
    paid_amount: number;
    payment_content: string;
  }> = [];

  if (Array.isArray(dataSource)) {
    // Array of Student objects
    rawList = dataSource.map(s => {
      const required = s.amount || 0;
      const paid = s.paid_amount !== undefined ? s.paid_amount : (s.is_paid ? required : 0);
      return {
        student_name: s.student_name,
        student_code: s.student_code,
        required_amount: required,
        paid_amount: paid,
        payment_content: s.payment_content,
      };
    });
  } else if (dataSource && Array.isArray(dataSource.items)) {
    // Reconciliation object with items
    rawList = dataSource.items.map((item: any) => {
      const s = item.student;
      const required = item.expected_amount || s.amount || 0;
      const paid = item.paid_amount !== undefined
        ? item.paid_amount
        : (s.paid_amount !== undefined ? s.paid_amount : (s.is_paid ? required : 0));
      return {
        student_name: s.student_name,
        student_code: s.student_code,
        required_amount: required,
        paid_amount: paid,
        payment_content: s.payment_content,
      };
    });
  }

  const exportData = rawList.map(item => {
    const statusLabel = getReconciliationStatusLabel(item.required_amount, item.paid_amount);
    return {
      'HỌC SINH': item.student_name,
      'MÃ HỌC SINH': item.student_code,
      'PHẢI NỘP': item.required_amount,
      'ĐÃ NỘP': item.paid_amount,
      'NỘI DUNG CHUYỂN KHOẢN': item.payment_content,
      'TRẠNG THÁI ĐỐI SOÁT': statusLabel,
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(exportData);

  // Auto-filter on the data rows (A1:F{totalRows+1})
  if (exportData.length > 0) {
    worksheet['!autofilter'] = { ref: `A1:F${exportData.length + 1}` };
  }

  // Set number formatting for PHẢI NỘP (C) & ĐÃ NỘP (D)
  for (let r = 1; r <= exportData.length; r++) {
    const cellC = worksheet[XLSX.utils.encode_cell({ r, c: 2 })]; // Col C: PHẢI NỘP
    if (cellC && typeof cellC.v === 'number') {
      cellC.z = '#,##0';
    }
    const cellD = worksheet[XLSX.utils.encode_cell({ r, c: 3 })]; // Col D: ĐÃ NỘP
    if (cellD && typeof cellD.v === 'number') {
      cellD.z = '#,##0';
    }
  }

  // Calculate summary metrics
  const totalRequired = exportData.reduce((sum, r) => sum + (r['PHẢI NỘP'] || 0), 0);
  const totalPaid = exportData.reduce((sum, r) => sum + (r['ĐÃ NỘP'] || 0), 0);
  const totalMissing = Math.max(0, totalRequired - totalPaid);

  const paidFullCount = exportData.filter(r => r['TRẠNG THÁI ĐỐI SOÁT'] === 'Đã nộp đủ').length;
  const unpaidCount = exportData.filter(r => r['TRẠNG THÁI ĐỐI SOÁT'] === 'Chưa nộp').length;
  const underpaidCount = exportData.filter(r => (r['TRẠNG THÁI ĐỐI SOÁT'] || '').startsWith('Nộp thiếu')).length;
  const overpaidCount = exportData.filter(r => (r['TRẠNG THÁI ĐỐI SOÁT'] || '').startsWith('Nộp thừa')).length;

  // Append summary area at the bottom
  const summaryStartRow = exportData.length + 3; // 2 blank lines
  const summaryData = [
    ['--- TỔNG KẾT THU TIỀN ---', '', '', '', '', ''],
    ['TỔNG PHẢI NỘP', '', totalRequired, '', '', `${totalRequired.toLocaleString('vi-VN')} VNĐ`],
    ['TỔNG ĐÃ NỘP', '', '', totalPaid, '', `${totalPaid.toLocaleString('vi-VN')} VNĐ`],
    ['TỔNG CÒN THIẾU', '', '', '', '', `${totalMissing.toLocaleString('vi-VN')} VNĐ`],
    ['', '', '', '', '', ''],
    ['--- THỐNG KÊ CHI TIẾT ---', '', '', '', '', ''],
    ['Số học sinh đã nộp đủ', '', '', '', '', `${paidFullCount} học sinh`],
    ['Số học sinh chưa nộp', '', '', '', '', `${unpaidCount} học sinh`],
    ['Số học sinh nộp thiếu', '', '', '', '', `${underpaidCount} học sinh`],
    ['Số học sinh nộp thừa', '', '', '', '', `${overpaidCount} học sinh`],
  ];

  XLSX.utils.sheet_add_aoa(worksheet, summaryData, { origin: `A${summaryStartRow}` });

  // Column widths
  worksheet['!cols'] = [
    { wch: 28 }, // HỌC SINH
    { wch: 16 }, // MÃ HỌC SINH
    { wch: 18 }, // PHẢI NỘP
    { wch: 18 }, // ĐÃ NỘP
    { wch: 26 }, // NỘI DUNG CHUYỂN KHOẢN
    { wch: 30 }, // TRẠNG THÁI ĐỐI SOÁT
  ];

  const workbook = XLSX.utils.book_new();
  const safeSheetName = (collection.code || 'TongKet').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 30) || 'TongKet';
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName);

  // If there are unidentified lines (paste mode), add a secondary sheet
  if (!Array.isArray(dataSource) && dataSource?.unidentified_lines && dataSource.unidentified_lines.length > 0) {
    const unidentData = dataSource.unidentified_lines.map((line: string, idx: number) => ({
      'STT': idx + 1,
      'NỘI DUNG GIAO DỊCH DÁN TỪ NGÂN HÀNG': line,
      'TRẠNG THÁI': 'Không xác định (Không chứa mã học sinh - mã khoản thu nào)'
    }));
    const unidentSheet = XLSX.utils.json_to_sheet(unidentData);
    unidentSheet['!cols'] = [{ wch: 6 }, { wch: 55 }, { wch: 45 }];
    XLSX.utils.book_append_sheet(workbook, unidentSheet, 'GiaoDichKhongXacDinh');
  }

  const cleanCode = (collection.code || 'DANHSACH').replace(/[^a-zA-Z0-9_-]/g, '_');
  const dateStr = new Date().toISOString().slice(0, 10);
  const safeFileName = `Tong_ket_${cleanCode}_${dateStr}.xlsx`;
  XLSX.writeFile(workbook, safeFileName);
}

/**
 * Backward compatibility wrapper
 */
export function exportReconciliationReport(
  reconciliation: any,
  collection: Collection,
  _filterType?: any
): void {
  exportReconciliationSummaryExcel(reconciliation, collection);
}

