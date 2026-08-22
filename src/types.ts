export interface BankInfo {
  code: string; // e.g. "MB", "VCB", "TCB"
  bin: string;  // e.g. "970422"
  shortName: string; // e.g. "MBBank"
  name: string; // e.g. "Ngân hàng TMCP Quân Đội"
  logo?: string;
}

export type CollectionStatus = 'active' | 'closed';

export interface Collection {
  id: string;
  name: string;
  code: string;
  start_date: string;
  end_date: string;
  status: CollectionStatus;
  bank_code: string;
  bank_name: string;
  bank_bin?: string;
  bank_account: string;
  account_name: string;
  public_token: string;
  description?: string;
  created_at: string;
  total_students?: number;
  total_amount?: number;
  paid_students?: number;
  total_collected?: number;
  total_missing?: number;
  last_reconciliation_id?: string;
  last_reconciliation_date?: string;
}

export interface Student {
  id: string;
  collection_id: string;
  student_name: string;
  student_code: string;
  payment_code: string;
  amount: number;
  payment_content: string;
  vietqr_link: string;
  created_at: string;
  is_paid?: boolean;
  paid_at?: string;
  // Reconciliation status fields computed from transactions
  reconciliation_status?: 'DA_NOP_DU' | 'NOP_THIEU' | 'CHUA_NOP' | 'NOP_THUA';
  paid_amount?: number;
  missing_amount?: number;
  overpaid_amount?: number;
  matched_transactions?: BankTransaction[];
}

export interface ExcelImportRow {
  student_name: string;
  student_code: string;
  payment_code: string;
  amount: number;
  row_number?: number;
}

export interface ExcelValidationError {
  row: number;
  field: string;
  message: string;
}

export interface ExcelParseResult {
  validRows: ExcelImportRow[];
  errors: ExcelValidationError[];
  totalRows: number;
}

export interface BankTransaction {
  id: string;
  reconciliation_id?: string;
  collection_id: string;
  transaction_date: string;
  description: string;
  amount: number;
  sender_name?: string;
  raw_data?: any;
  created_at: string;
  matched_student_id?: string;
  matched_student_name?: string;
  matched_student_code?: string;
  is_manual_match?: boolean;
  is_suspicious?: boolean;
  suspicious_reason?: string;
}

export type MatchType = 'exact' | 'partial' | 'overpaid' | 'manual';

export interface PaymentMatch {
  id: string;
  reconciliation_id: string;
  student_id: string;
  transaction_id: string;
  matched_amount: number;
  match_type: MatchType;
  created_at: string;
}

export interface ReconciliationResultItem {
  student: Student;
  status: 'DA_NOP_DU' | 'NOP_THIEU' | 'CHUA_NOP' | 'NOP_THUA';
  expected_amount: number;
  paid_amount: number;
  missing_amount: number;
  overpaid_amount: number;
  occurrences_count?: number;
  matched_lines?: string[];
  matched_transactions: BankTransaction[];
}

export interface Reconciliation {
  id: string;
  collection_id: string;
  file_name: string;
  method?: 'paste' | 'file';
  uploaded_at: string;
  total_transactions: number;
  matched_transactions_count: number;
  unmatched_transactions_count: number;
  suspicious_transactions_count: number;
  total_expected: number;
  total_collected: number;
  total_missing: number;
  total_students: number;
  paid_full_count: number;
  underpaid_count: number;
  unpaid_count: number;
  overpaid_count: number;
  status: 'completed';
  pasted_lines_count?: number;
  unidentified_lines?: string[];
  raw_text?: string;
  items?: ReconciliationResultItem[];
  unmatched_transactions?: BankTransaction[];
  suspicious_transactions?: BankTransaction[];
}

export interface BankStatementColumnMapping {
  dateCol: string;
  descCol: string;
  amountCol: string;
  senderCol?: string;
}

export interface PublicCollectionInfo {
  name: string;
  code: string;
  status: CollectionStatus;
  start_date: string;
  end_date: string;
  public_token: string;
  description?: string;
}

export interface PublicStudentLookupResult {
  collection: {
    name: string;
    code: string;
    status: CollectionStatus;
    bank_code: string;
    bank_name: string;
    bank_account: string;
    account_name: string;
  };
  student: {
    student_name: string;
    student_code: string;
    payment_code: string;
    amount: number;
    payment_content: string;
    vietqr_link: string;
  };
}

// Danh sách trạng thái đóng tiền của cả đợt thu (endpoint GET /api/public/status/:token — chỉ đọc)
export interface PublicStatusStudent {
  student_name: string;
  student_code: string;
  amount: number;
  is_paid: boolean;
  paid_amount: number;
  missing_amount: number;
  overpaid_amount: number;
  reconciliation_status: 'DA_NOP_DU' | 'NOP_THIEU' | 'CHUA_NOP' | 'NOP_THUA';
}

export interface PublicStatusListResult {
  collection: {
    name: string;
    code: string;
    status: CollectionStatus;
    end_date: string;
  };
  students: PublicStatusStudent[];
}

export interface AdminUser {
  email: string;
  display_name: string | null;
  avatar_url: string | null;
}

export interface DashboardStats {
  totalCollections: number;
  activeCollections: number;
  totalStudents: number;
  totalAmount: number;
  totalCollected: number;
  totalMissing: number;
}

