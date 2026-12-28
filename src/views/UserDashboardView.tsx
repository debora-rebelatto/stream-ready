import React from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useDashboardController } from '../controllers/useDashboardController';
import {
  Navbar,
  Hero,
  OnboardingCallout,
  RecommendedBanner,
  SearchSection,
  FeaturePollCard,
  CustomListPills,
  DashboardModeSwitcher,
  DashboardFilterToolbar,
  WatchlistGrid,
  Footer,
  ManageListsModal,
  DeleteMovieModal,
  DeleteAccountModal,
  InstallGuideModal,
  QrCodeModal,
  FirstTimeSetupModal,
  NotificationsAnnouncementModal,
  AdminDashboardBanner,
} from '../components';
import { SettingsPageView } from './SettingsPageView';
import { AdminDashboardView } from './AdminDashboardView';

export const UserDashboardView: React.FC = () => {
  const navigate = useNavigate();
  const {
    user,
    items,
    stats,
    activeTab,
    activeStats,
    popularStats,
    dashboardMode,
    handleSwitchDashboardMode,
    isLoadingPopular,
    addingPopularIds,
    handleQuickAddPopular,
    handleTogglePopularList,
    customLists,
    activeCustomListId,
    setActiveCustomListId,
    isWatchlistLoading,
    isInstallGuideOpen,
    setIsInstallGuideOpen,
    currentView,
    handleOpenSettings,
    handleBackFromSettings,
    handleOpenAdmin,
    handleBackFromAdmin,
    isManageListsOpen,
    setIsManageListsOpen,
    isQrModalOpen,
    setIsQrModalOpen,
    manageListsTab,
    setManageListsTab,
    manifestInfo,
    currentPage,
    itemsPerPage,
    setItemsPerPage,
    totalPages,
    paginatedItems,
    handlePageChange,
    listTopRef,
    isBetaNoticeVisible,
    setIsBetaNoticeVisible,
    movieToDelete,
    setMovieToDelete,
    isDeletingMovie,
    handleDeleteRequest,
    handleConfirmDelete,
    isDeleteAccountOpen,
    setIsDeleteAccountOpen,
    isDeletingAccount,
    handleConfirmDeleteAccount,
    filters,
    updateFilter,
    handleTabChange,
    sorted,
    hasActiveFilters,
    clearFilters,
    activeList,
    adminKpis,
    isAdminUnlocked,
    isSetupWizardOpen,
    setupWizardMode,
    handleOpenSetupWizardReview,
    handleCloseSetupWizard,
    handleSetupWizardComplete,
    isNotificationsAnnouncementOpen,
    handleDismissNotificationsAnnouncement,
    handleOpenNotificationsSettings,
    settingsInitialTab,
  } = useDashboardController();

  const setupWizard = (
    <FirstTimeSetupModal
      isOpen={isSetupWizardOpen}
      mode={setupWizardMode}
      manifestUrl={manifestInfo.manifestUrl}
      installUrl={manifestInfo.stremioInstallUrl}
      onClose={handleCloseSetupWizard}
      onCompleted={handleSetupWizardComplete}
    />
  );

  if (currentView === 'admin') {
    return <AdminDashboardView onBack={handleBackFromAdmin} />;
  }

  if (currentView === 'settings') {
    return (
      <>
        <SettingsPageView
          onBack={handleBackFromSettings}
          onOpenDeleteAccount={() => setIsDeleteAccountOpen(true)}
          onOpenInstallGuide={() => setIsInstallGuideOpen(true)}
          onOpenQrModal={() => setIsQrModalOpen(true)}
          onOpenSetupWizard={handleOpenSetupWizardReview}
          initialTab={settingsInitialTab}
          manifestUrl={manifestInfo.manifestUrl}
          installUrl={manifestInfo.stremioInstallUrl}
        />
        {setupWizard}
        <InstallGuideModal
          isOpen={isInstallGuideOpen}
          onClose={() => setIsInstallGuideOpen(false)}
          onOpenLogin={() => {}}
          onOpenQrModal={() => setIsQrModalOpen(true)}
          installUrl={manifestInfo.stremioInstallUrl}
          manifestUrl={manifestInfo.manifestUrl}
        />
        <DeleteAccountModal
          isOpen={isDeleteAccountOpen}
          userEmail={user?.email}
          onConfirm={handleConfirmDeleteAccount}
          onClose={() => setIsDeleteAccountOpen(false)}
          isDeleting={isDeletingAccount}
        />
        <QrCodeModal
          isOpen={isQrModalOpen}
          onClose={() => setIsQrModalOpen(false)}
          manifestUrl={manifestInfo.manifestUrl}
          installUrl={manifestInfo.stremioInstallUrl}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#08090c] text-[#f4f1ea]">
      <Navbar
        onOpenSettings={handleOpenSettings}
        onOpenAdmin={handleOpenAdmin}
        onOpenInstallGuide={() => setIsInstallGuideOpen(true)}
        onOpenLists={() => setIsManageListsOpen(true)}
        onOpenDeleteAccount={() => setIsDeleteAccountOpen(true)}
        onOpenQrModal={() => setIsQrModalOpen(true)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {user?.isAdmin && (
          <AdminDashboardBanner
            isUnlocked={isAdminUnlocked}
            kpis={adminKpis}
            onOpenAdmin={handleOpenAdmin}
            onOpenDesignSystem={() => {
              navigate({ to: '/design-system' });
            }}
          />
        )}
        <Hero onOpenSettings={handleOpenSettings} onDismiss={() => setIsBetaNoticeVisible(false)} />
        {!isSetupWizardOpen && <OnboardingCallout />}
        <RecommendedBanner />
        <SearchSection />
        {!isBetaNoticeVisible && (
          <FeaturePollCard
            watchlistCount={items.length}
            userEmail={user?.email}
            isBetaNoticeVisible={isBetaNoticeVisible}
          />
        )}

        <DashboardModeSwitcher
          mode={dashboardMode}
          onModeChange={handleSwitchDashboardMode}
          popularReadyCount={popularStats.ready}
          popularTotalCount={popularStats.total}
          watchlistTotalCount={stats.total}
          watchlistReadyCount={stats.ready}
          onOpenLists={() => {
            setManageListsTab('custom');
            setIsManageListsOpen(true);
          }}
        />

        {dashboardMode === 'popular' ? (
          <>
            <DashboardFilterToolbar
              listTopRef={listTopRef}
              mode="popular"
              currentTab={activeTab}
              stats={activeStats}
              onTabChange={handleTabChange}
              filters={filters}
              onFilterChange={updateFilter}
              hasActiveFilters={hasActiveFilters}
              onClearFilters={clearFilters}
              totalCount={sorted.length}
            />

            <WatchlistGrid
              isLoading={isLoadingPopular}
              itemsCount={popularStats.total}
              sortedCount={sorted.length}
              paginatedItems={paginatedItems}
              currentTab={activeTab}
              cardMode="popular"
              addingIds={addingPopularIds}
              onQuickAdd={handleQuickAddPopular}
              onToggleListOverride={handleTogglePopularList}
              onOpenWatchlist={() => handleSwitchDashboardMode('watchlist')}
              onOpenManageLists={() => {
                setManageListsTab('custom');
                setIsManageListsOpen(true);
              }}
              hasActiveFilters={hasActiveFilters}
              onClearFilters={clearFilters}
              onDeleteRequest={handleDeleteRequest}
              currentPage={currentPage}
              totalPages={totalPages}
              itemsPerPage={itemsPerPage}
              onPageChange={handlePageChange}
              onItemsPerPageChange={setItemsPerPage}
            />
          </>
        ) : (
          <>
            <CustomListPills
              items={items}
              customLists={customLists}
              activeCustomListId={activeCustomListId}
              setActiveCustomListId={setActiveCustomListId}
              activeList={activeList}
              filteredCount={sorted.length}
              onOpenStandardLists={() => {
                setManageListsTab('standard');
                setIsManageListsOpen(true);
              }}
              onOpenCustomLists={() => {
                setManageListsTab('custom');
                setIsManageListsOpen(true);
              }}
            />

            <DashboardFilterToolbar
              listTopRef={listTopRef}
              mode="watchlist"
              currentTab={activeTab}
              stats={activeStats}
              onTabChange={handleTabChange}
              filters={filters}
              onFilterChange={updateFilter}
              hasActiveFilters={hasActiveFilters}
              onClearFilters={clearFilters}
              totalCount={sorted.length}
            />

            <WatchlistGrid
              isLoading={isWatchlistLoading}
              itemsCount={items.length}
              sortedCount={sorted.length}
              paginatedItems={paginatedItems}
              currentTab={activeTab}
              cardMode="watchlist"
              onOpenManageLists={() => {
                setManageListsTab('custom');
                setIsManageListsOpen(true);
              }}
              hasActiveFilters={hasActiveFilters}
              onClearFilters={clearFilters}
              onDeleteRequest={handleDeleteRequest}
              currentPage={currentPage}
              totalPages={totalPages}
              itemsPerPage={itemsPerPage}
              onPageChange={handlePageChange}
              onItemsPerPageChange={setItemsPerPage}
            />
          </>
        )}
      </main>

      <InstallGuideModal
        isOpen={isInstallGuideOpen}
        onClose={() => setIsInstallGuideOpen(false)}
        onOpenLogin={() => {}}
        onOpenQrModal={() => setIsQrModalOpen(true)}
        installUrl={manifestInfo.stremioInstallUrl}
        manifestUrl={manifestInfo.manifestUrl}
      />
      <ManageListsModal
        isOpen={isManageListsOpen}
        onClose={() => setIsManageListsOpen(false)}
        initialTab={manageListsTab}
      />
      <DeleteMovieModal
        isOpen={!!movieToDelete}
        movieName={movieToDelete?.name || ''}
        moviePoster={movieToDelete?.poster}
        movieYear={movieToDelete?.year}
        onConfirm={handleConfirmDelete}
        onClose={() => setMovieToDelete(null)}
        isDeleting={isDeletingMovie}
      />
      <DeleteAccountModal
        isOpen={isDeleteAccountOpen}
        userEmail={user?.email}
        onConfirm={handleConfirmDeleteAccount}
        onClose={() => setIsDeleteAccountOpen(false)}
        isDeleting={isDeletingAccount}
      />
      <QrCodeModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        manifestUrl={manifestInfo.manifestUrl}
        installUrl={manifestInfo.stremioInstallUrl}
      />

      {setupWizard}

      <NotificationsAnnouncementModal
        isOpen={isNotificationsAnnouncementOpen}
        onClose={handleDismissNotificationsAnnouncement}
        onConfigureNow={handleOpenNotificationsSettings}
      />

      <Footer />
    </div>
  );
};
