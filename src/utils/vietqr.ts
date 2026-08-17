import { findBank } from '../data/banks';

/**
 * Remove Vietnamese accents and special characters for bank transfer content
 */
export function removeVietnameseAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .toUpperCase();
}

/**
 * Generate standard transfer content = studentCode + "-" + paymentCode
 * Example: HS001-QUYLOP
 */
export function generateTransferContent(studentCode: string, paymentCode: string): string {
  const cleanStudent = removeVietnameseAccents(studentCode.trim());
  const cleanPayment = removeVietnameseAccents(paymentCode.trim());
  return `${cleanStudent}-${cleanPayment}`;
}

/**
 * VietQR standard maximum length for addInfo (nội dung chuyển khoản) is typically 25 - 50 chars depending on NAPAS bank limits.
 * Safe recommended max is 35 characters.
 */
export const MAX_TRANSFER_CONTENT_LENGTH = 35;

export function validateTransferContentLength(content: string): { isValid: boolean; length: number; max: number } {
  const len = content.length;
  return {
    isValid: len <= MAX_TRANSFER_CONTENT_LENGTH,
    length: len,
    max: MAX_TRANSFER_CONTENT_LENGTH,
  };
}

/**
 * Generate dynamic VietQR Quick Link image URL
 * Standard format: https://img.vietqr.io/image/{bank_code}-{bank_account}-{template}.png?amount={amount}&addInfo={addInfo}&accountName={accountName}
 */
export function generateVietQrQuickLink(params: {
  bankCode: string;
  bankAccount: string;
  accountName: string;
  amount: number;
  transferContent: string;
  template?: 'compact2' | 'compact' | 'qr_only' | 'print';
}): string {
  const { bankCode, bankAccount, accountName, amount, transferContent, template = 'compact2' } = params;
  
  // Find bank code or bin
  const bank = findBank(bankCode);
  const bankIdentifier = bank ? bank.code : bankCode;
  
  const cleanAccount = bankAccount.replace(/\s+/g, '');
  const encodedContent = encodeURIComponent(transferContent);
  const encodedName = encodeURIComponent(accountName.toUpperCase());
  const roundedAmount = Math.max(0, Math.round(amount));

  return `https://img.vietqr.io/image/${bankIdentifier}-${cleanAccount}-${template}.png?amount=${roundedAmount}&addInfo=${encodedContent}&accountName=${encodedName}`;
}

/**
 * Format VND Currency: e.g. 200000 -> "200.000 đ" or "200.000 VNĐ"
 */
export function formatVND(amount: number, suffix: string = 'VNĐ'): string {
  if (isNaN(amount)) return `0 ${suffix}`;
  return `${new Intl.NumberFormat('vi-VN').format(amount)} ${suffix}`;
}

/**
 * Generate a clean, human-friendly 6-character public token
 * E.g. "8H3K92"
 */
export function generatePublicToken(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // Exclude similar looking chars 0, 1, I, O
  const array = new Uint32Array(6);
  crypto.getRandomValues(array);
  return Array.from(array, v => chars[v % chars.length]).join('');
}
