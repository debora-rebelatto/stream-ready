import React from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useDashboardController } from '../controllers/useDashboardController';
import {
  Navbar,
  Hero,
  OnboardingCallout,
  RecommendedBanner,
  TopThreeMoviesCard,
  SearchSection,
  FeaturePollCard,
  CustomListPills,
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
    currentTab,
    customLists,
    activeCustomListId,
    setActiveCustomListId,
    isWatchlistLoading,
    isCheckingAll,
    recheckAll,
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
    topMovies,
    isAddingTopMovieId,
    handleQuickAddTopMovie,
    userMovieIdSet,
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
        {topMovies && topMovies.length > 0 && (
          <div className="mb-6">
            <TopThreeMoviesCard
              movies={topMovies}
              onAddMovie={handleQuickAddTopMovie}
              userMovieIds={userMovieIdSet}
              isAddingId={isAddingTopMovieId}
              isAdmin={user?.isAdmin}
            />
          </div>
        )}
        <SearchSection />
        {!isBetaNoticeVisible && (
          <FeaturePollCard
            watchlistCount={items.length}
            userEmail={user?.email}
            isBetaNoticeVisible={isBetaNoticeVisible}
          />
        )}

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
          currentTab={currentTab}
          stats={stats}
          onTabChange={handleTabChange}
          isCheckingAll={isCheckingAll}
          onRecheckAll={recheckAll}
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
          currentTab={currentTab}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={clearFilters}
          onDeleteRequest={handleDeleteRequest}
          currentPage={currentPage}
          totalPages={totalPages}
          itemsPerPage={itemsPerPage}
          onPageChange={handlePageChange}
          onItemsPerPageChange={setItemsPerPage}
        />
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
