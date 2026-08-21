import { BankInfo } from '../types';

export const VIETNAMESE_BANKS: BankInfo[] = [
  { code: 'Vietcombank', bin: '970436', shortName: 'VCB', name: 'Ngân hàng TMCP Ngoại Thương Việt Nam' },
  { code: 'VietinBank', bin: '970415', shortName: 'CTG', name: 'Ngân hàng TMCP Công Thương Việt Nam' },
  { code: 'BIDV', bin: '970418', shortName: 'BIDV', name: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam' },
  { code: 'Agribank', bin: '970405', shortName: 'VBA', name: 'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam' },
  { code: 'MBBank', bin: '970422', shortName: 'MB', name: 'Ngân hàng TMCP Quân Đội' },
  { code: 'Techcombank', bin: '970407', shortName: 'TCB', name: 'Ngân hàng TMCP Kỹ thương Việt Nam' },
  { code: 'ACB', bin: '970416', shortName: 'ACB', name: 'Ngân hàng TMCP Á Châu' },
  { code: 'VPBank', bin: '970432', shortName: 'VPB', name: 'Ngân hàng TMCP Việt Nam Thịnh Vượng' },
  { code: 'HDBank', bin: '970437', shortName: 'HDB', name: 'Ngân hàng TMCP Phát triển TP.HCM' },
  { code: 'Sacombank', bin: '970403', shortName: 'STB', name: 'Ngân hàng TMCP Sài Gòn Thương Tín' },
  { code: 'DongA', bin: '970406', shortName: 'DOB', name: 'Ngân hàng TMCP Đông Á' },
  { code: 'VIB', bin: '970441', shortName: 'VIB', name: 'Ngân hàng TMCP Quốc tế Việt Nam' },
  { code: 'TPBank', bin: '970423', shortName: 'TPB', name: 'Ngân hàng TMCP Tiên Phong' },
  { code: 'SeABank', bin: '970440', shortName: 'SSB', name: 'Ngân hàng TMCP Đông Nam Á' },
  { code: 'OCB', bin: '970448', shortName: 'OCB', name: 'Ngân hàng TMCP Phương Đông' },
  { code: 'SHB', bin: '970443', shortName: 'SHB', name: 'Ngân hàng TMCP Sài Gòn - Hà Nội' },
  { code: 'PVcomBank', bin: '970412', shortName: 'PCB', name: 'Ngân hàng TMCP Đại Chúng Việt Nam' },
  { code: 'NCB', bin: '970419', shortName: 'NVB', name: 'Ngân hàng TMCP Quốc Dân' },
  { code: 'MSB', bin: '970426', shortName: 'MSB', name: 'Ngân hàng TMCP Hàng Hải Việt Nam' },
  { code: 'LPBank', bin: '970449', shortName: 'LPB', name: 'Ngân hàng TMCP Bưu Điện Liên Việt' },
  { code: 'VietBank', bin: '970454', shortName: 'VBB', name: 'Ngân hàng TMCP Việt Á' },
  { code: 'PGBank', bin: '970430', shortName: 'PGB', name: 'Ngân hàng TMCP Xăng dầu Petrolimex' },
  { code: 'BaoVietBank', bin: '970438', shortName: 'BVB', name: 'Ngân hàng TMCP Bảo Việt' },
  { code: 'Eximbank', bin: '970431', shortName: 'EIB', name: 'Ngân hàng TMCP Xuất Nhập khẩu Việt Nam' },
  { code: 'VCCB', bin: '970458', shortName: 'VCC', name: 'Ngân hàng Hợp tác xã Việt Nam' },
  { code: 'SCB', bin: '970429', shortName: 'SCB', name: 'Ngân hàng TMCP Sài Gòn' },
  { code: 'KienlongBank', bin: '970452', shortName: 'KLB', name: 'Ngân hàng TMCP Kiên Long' },
  { code: 'VietCapitalBank', bin: '970457', shortName: 'VCB', name: 'Ngân hàng TMCP Bản Việt' },
  { code: 'VRB', bin: '970421', shortName: 'VRB', name: 'Ngân hàng Liên doanh Việt - Nga' },
  { code: 'CIMB', bin: '422589', shortName: 'CIMB', name: 'Ngân hàng CIMB Việt Nam' },
  { code: 'UOVB', bin: '737066', shortName: 'UOB', name: 'Ngân hàng UOB Việt Nam' },
  { code: 'Citibank', bin: '369401', shortName: 'CITI', name: 'Ngân hàng Citibank Việt Nam' },
  { code: 'HSBC', bin: '458761', shortName: 'HSBC', name: 'Ngân hàng HSBC Việt Nam' },
  { code: 'StandardChartered', bin: '911101', shortName: 'SC', name: 'Ngân hàng Standard Chartered Việt Nam' },
  { code: 'ANZ', bin: '369402', shortName: 'ANZ', name: 'Ngân hàng ANZ Việt Nam' },
  { code: 'WooriBank', bin: '902508', shortName: 'WRB', name: 'Ngân hàng Woori Việt Nam' },
  { code: 'KEB', bin: '905088', shortName: 'KEB', name: 'Ngân hàng KEB Hana Việt Nam' },
  { code: 'IBK', bin: '905106', shortName: 'IBK', name: 'Ngân hàng Công nghiệp Việt Nam' },
  { code: 'ShinhanBank', bin: '905099', shortName: 'SHB', name: 'Ngân hàng Shinhan Việt Nam' },
];

export function findBank(identifier: string): BankInfo | undefined {
  const cleanId = String(identifier || '').trim().toUpperCase();
  if (!cleanId) return undefined;
  return (
    VIETNAMESE_BANKS.find(b => b.code.toUpperCase() === cleanId) ||
    VIETNAMESE_BANKS.find(b => b.shortName.toUpperCase() === cleanId) ||
    VIETNAMESE_BANKS.find(b => b.bin === cleanId) ||
    VIETNAMESE_BANKS.find(b => b.name.toUpperCase().includes(cleanId))
  );
}
