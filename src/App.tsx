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

export default function App() {
  // Check if current URL path is a parent payment link (e.g. /pay/8H3K92)
  const [parentToken, setParentToken] = useState<string | null>(null);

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

  // Fetch initial data
  useEffect(() => {
    if (!parentToken) {
      fetchAdminData();
    }
  }, [parentToken]);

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

  const handleBackFromParent = () => {
    window.history.pushState({}, '', '/');
    setParentToken(null);
    fetchAdminData();
  };

  // If in Parent Mode (via URL /pay/:token)
  if (parentToken) {
    return (
      <ParentPaymentView
        token={parentToken}
        onBackToAdmin={handleBackFromParent}
      />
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

