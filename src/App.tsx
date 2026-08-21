import React, { useState, useEffect } from 'react';
import { Collection, DashboardStats } from './types';
import { AdminLayout, AdminTab } from './components/AdminLayout';
import { DashboardView } from './components/DashboardView';
import { CollectionsView } from './components/CollectionsView';
import { CollectionDetailView } from './components/CollectionDetailView';
import { AllStudentsView } from './components/AllStudentsView';
import { SettingsView } from './components/SettingsView';
import { CreateCollectionModal } from './components/CreateCollectionModal';
import { PublicQrModal } from './components/PublicQrModal';
import { ParentPaymentView } from './components/ParentPaymentView';
import { ReconciliationModal } from './components/ReconciliationModal';

const ADMIN_UNLOCK_STORAGE_KEY = 'vietqr-admin-unlocked';
const configuredAdminPassword = import.meta.env.VITE_ADMIN_PASSWORD?.trim() ?? '';
const requiresAdminPassword = configuredAdminPassword.length > 0;

const getAdminUnlockMarker = (password: string) => {
  let hash = 5381;
  for (let i = 0; i < password.length; i += 1) {
    hash = (hash * 33) ^ password.charCodeAt(i);
  }
  return `v1:${(hash >>> 0).toString(36)}`;
};

const isAdminSessionUnlocked = () => {
  if (!requiresAdminPassword) {
    return true;
  }

  return (
    window.sessionStorage.getItem(ADMIN_UNLOCK_STORAGE_KEY) ===
    getAdminUnlockMarker(configuredAdminPassword)
  );
};

export default function App() {
  // Check if current URL path is a parent payment link (e.g. /pay/8H3K92)
  const [parentToken, setParentToken] = useState<string | null>(null);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(() => isAdminSessionUnlocked());
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [adminPasswordError, setAdminPasswordError] = useState('');

  // Admin states
  const [currentTab, setCurrentTab] = useState<AdminTab>('dashboard');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [publicQrCollection, setPublicQrCollection] = useState<Collection | null>(null);
  const [reconcileCollection, setReconcileCollection] = useState<Collection | null>(null);

  // Detect URL on mount and handle pushState/popstate
  useEffect(() => {
    const handleUrlChange = () => {
      const path = window.location.pathname;
      if (path.startsWith('/pay/')) {
        const token = path.replace('/pay/', '').split('/')[0];
        if (token) {
          setParentToken(token);
          return;
        }
      }
      setParentToken(null);
    };

    handleUrlChange();
    window.addEventListener('popstate', handleUrlChange);
    return () => window.removeEventListener('popstate', handleUrlChange);
  }, []);

  useEffect(() => {
    setIsAdminUnlocked(isAdminSessionUnlocked());
  }, []);

  // Fetch initial data
  useEffect(() => {
    if (!parentToken && isAdminUnlocked) {
      fetchAdminData();
    }
  }, [parentToken, isAdminUnlocked]);

  const fetchAdminData = async () => {
    try {
      setLoading(true);
      const [colRes, statsRes] = await Promise.all([
        fetch('/api/collections'),
        fetch('/api/stats'),
      ]);

      if (colRes.ok) {
        const colData = await colRes.json();
        setCollections(colData);
      }

      if (statsRes.ok) {
        const statsData = await statsRes.json();
        setStats(statsData);
      }
    } catch (err) {
      console.error('Error loading admin data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSuccess = (newCollectionId: string) => {
    setIsCreateOpen(false);
    fetchAdminData();
    setSelectedCollectionId(newCollectionId);
  };

  const handleSelectCollection = (id: string) => {
    setSelectedCollectionId(id);
  };

  const handleBackToCollections = () => {
    setSelectedCollectionId(null);
    fetchAdminData();
  };

  const handleTabChange = (tab: AdminTab) => {
    setSelectedCollectionId(null);
    setCurrentTab(tab);
  };

  const handleOpenParentDemo = () => {
    // Find active collection or fallback
    const targetToken =
      collections.find((c) => c.status === 'active')?.public_token ||
      collections[0]?.public_token ||
      '8H3K92';
    
    window.history.pushState({}, '', `/pay/${targetToken}`);
    setParentToken(targetToken);
  };

  const handleAdminUnlock = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (adminPasswordInput === configuredAdminPassword) {
      window.sessionStorage.setItem(
        ADMIN_UNLOCK_STORAGE_KEY,
        getAdminUnlockMarker(configuredAdminPassword),
      );
      setIsAdminUnlocked(true);
      setAdminPasswordError('');
      setAdminPasswordInput('');
      return;
    }

    setAdminPasswordError('Sai mật khẩu.');
  };

  // If in Parent Mode (via URL /pay/:token)
  if (parentToken) {
    return (
      <ParentPaymentView token={parentToken} />
    );
  }

  if (!isAdminUnlocked) {
    return (
      <div className="min-h-screen bg-slate-100 px-4 py-10">
        <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-md items-center">
          <div className="w-full rounded-3xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/60 animate-fadeIn">
            <div className="mb-6">
              <p className="text-sm font-semibold uppercase tracking-[0.22em] text-slate-500">
                Khu vực quản trị
              </p>
              <h1 className="mt-3 text-2xl font-black text-slate-900">
                Nhập mật khẩu để vào trang quản trị
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Lớp khóa tạm thời này chỉ áp dụng cho giao diện admin. Các link thanh toán phụ huynh vẫn hoạt động bình thường.
              </p>
            </div>

            <form className="space-y-4" onSubmit={handleAdminUnlock}>
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">Mật khẩu</span>
                <input
                  type="password"
                  value={adminPasswordInput}
                  onChange={(event) => {
                    setAdminPasswordInput(event.target.value);
                    if (adminPasswordError) {
                      setAdminPasswordError('');
                    }
                  }}
                  autoFocus
                  className={`w-full rounded-2xl border bg-white px-4 py-3 text-slate-900 outline-none transition ${
                    adminPasswordError
                      ? 'border-red-300 ring-4 ring-red-100'
                      : 'border-slate-200 focus:border-slate-400 focus:ring-4 focus:ring-slate-200'
                  }`}
                  placeholder="Nhập mật khẩu quản trị"
                />
              </label>

              {adminPasswordError && (
                <p className="text-sm font-medium text-red-600 animate-shake">{adminPasswordError}</p>
              )}

              <button
                type="submit"
                className="w-full rounded-2xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-800"
              >
                Mở khóa
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // Otherwise render Admin Interface
  return (
    <AdminLayout
      currentTab={currentTab}
      onTabChange={handleTabChange}
      onOpenCreate={() => setIsCreateOpen(true)}
      onSwitchToParentDemo={handleOpenParentDemo}
    >
      {selectedCollectionId ? (
        <CollectionDetailView
          collectionId={selectedCollectionId}
          onBack={handleBackToCollections}
        />
      ) : (
        <>
          {currentTab === 'dashboard' && (
            <DashboardView
              stats={stats}
              collections={collections}
              onOpenCreate={() => setIsCreateOpen(true)}
              onSelectCollection={handleSelectCollection}
              onShowPublicQr={(col) => setPublicQrCollection(col)}
              onOpenReconciliation={(col) => setReconcileCollection(col)}
            />
          )}

          {currentTab === 'collections' && (
            <CollectionsView
              collections={collections}
              onOpenCreate={() => setIsCreateOpen(true)}
              onSelectCollection={handleSelectCollection}
              onShowPublicQr={(col) => setPublicQrCollection(col)}
              onOpenReconciliation={(col) => setReconcileCollection(col)}
              onRefresh={fetchAdminData}
            />
          )}

          {currentTab === 'students' && (
            <AllStudentsView collections={collections} />
          )}

          {currentTab === 'settings' && (
            <SettingsView onResetDemo={fetchAdminData} />
          )}
        </>
      )}

      {/* Modals */}
      <CreateCollectionModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={handleCreateSuccess}
      />

      {publicQrCollection && (
        <PublicQrModal
          collection={publicQrCollection}
          isOpen={!!publicQrCollection}
          onClose={() => setPublicQrCollection(null)}
        />
      )}

      {reconcileCollection && (
        <ReconciliationModal
          collection={reconcileCollection}
          isOpen={!!reconcileCollection}
          onClose={() => setReconcileCollection(null)}
          onReconciliationCompleted={fetchAdminData}
        />
      )}
    </AdminLayout>
  );
}

