import React from 'react';
import {
  LayoutDashboard,
  Layers,
  Users,
  Settings,
  Plus,
  School,
  ExternalLink,
  Download,
  QrCode,
  LogOut
} from 'lucide-react';
import { downloadSampleExcelTemplate } from '../utils/excel';
import { AdminUser } from '../types';

export type AdminTab = 'dashboard' | 'collections' | 'students' | 'settings';

interface Props {
  currentTab: AdminTab;
  onTabChange: (tab: AdminTab) => void;
  onOpenCreate: () => void;
  onSwitchToParentDemo: () => void;
  adminUser: AdminUser | null;
  onLogout: () => void;
  children: React.ReactNode;
}

export const AdminLayout: React.FC<Props> = ({
  currentTab,
  onTabChange,
  onOpenCreate,
  onSwitchToParentDemo,
  adminUser,
  onLogout,
  children,
}) => {
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'collections', label: 'Đợt thu', icon: Layers },
    { id: 'students', label: 'Học sinh', icon: Users },
    { id: 'settings', label: 'Cài đặt', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-slate-900 text-white flex flex-col shrink-0 border-r border-slate-800">
        {/* Brand */}
        <div className="p-5 border-b border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-500 text-white flex items-center justify-center shadow-xs">
            <School className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white">VietQR School Pay</h1>
            <p className="text-[11px] text-slate-400">Quản lý thu phí &amp; VietQR</p>
          </div>
        </div>

        {/* Quick Action Button */}
        <div className="p-4 border-b border-slate-800">
          <button
            onClick={onOpenCreate}
            className="w-full py-2.5 px-3 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
          >
            <Plus className="w-4 h-4" />
            <span>+ Tạo đợt thu mới</span>
          </button>
        </div>

        {/* Navigation Items */}
        <nav className="p-3 space-y-1 flex-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id as AdminTab)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-indigo-400' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Sidebar Box */}
        <div className="p-4 border-t border-slate-800 space-y-2">
          <button
            onClick={downloadSampleExcelTemplate}
            className="w-full py-2 px-3 bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white rounded-xl text-xs font-medium transition-colors flex items-center gap-2"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Tải file Excel mẫu</span>
          </button>

          <button
            onClick={onSwitchToParentDemo}
            className="w-full py-2 px-3 bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white rounded-xl text-xs font-medium transition-colors flex items-center justify-between"
          >
            <div className="flex items-center gap-2">
              <QrCode className="w-3.5 h-3.5 text-indigo-400" />
              <span>Thử trang Phụ huynh</span>
            </div>
            <ExternalLink className="w-3 h-3 text-slate-400" />
          </button>

          {/* Người dùng đang đăng nhập */}
          {adminUser && (
            <div className="flex items-center gap-2.5 px-3 py-2.5 bg-slate-800/60 rounded-xl">
              {adminUser.avatar_url ? (
                <img
                  src={adminUser.avatar_url}
                  alt={adminUser.email}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-indigo-500 text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {(adminUser.display_name || adminUser.email).charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">
                  {adminUser.display_name || 'Quản trị viên'}
                </p>
                <p className="text-[11px] text-slate-400 truncate">{adminUser.email}</p>
              </div>
            </div>
          )}

          <button
            onClick={onLogout}
            className="w-full py-2 px-3 bg-slate-800/80 hover:bg-red-500/20 text-slate-300 hover:text-red-300 rounded-xl text-xs font-medium transition-colors flex items-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* Top Navbar */}
        <header className="bg-white border-b border-slate-200 sticky top-0 z-20 shadow-2xs px-6 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Khu vực:</span>
            <span className="px-2.5 py-0.5 bg-slate-100 text-slate-800 rounded-md text-xs font-bold font-mono">
              Quản Trị Viên (Admin)
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onSwitchToParentDemo}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-xl border border-indigo-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Xem Demo Phụ huynh</span>
            </button>
          </div>
        </header>

        {/* View content */}
        <div className="p-6 md:p-8 flex-1 max-w-7xl w-full mx-auto">{children}</div>
      </main>
    </div>
  );
};
