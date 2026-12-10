import React from 'react';
import { Shield, Palette, Lock } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { useDashboardController } from '../controllers/useDashboardController';
import {
  Button,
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
  AdminKpiGrid,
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
          <div className="mb-6 space-y-4">
            <div className="p-4 rounded-2xl bg-[#0e1015] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-400/25 text-amber-300 shrink-0">
                  <Shield size={18} aria-hidden="true" />
                </div>
                <div>
                  <span className="text-xs font-semibold text-[#f4f1ea] block">
                    Admin Analytics &amp; Service Adoption
                  </span>
                  <span className="text-[11px] text-[#9e9b93]">
                    Track conversion funnels, active retention, and platform health.
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigate({ to: '/design-system' });
                  }}
                  icon={<Palette size={14} className="text-[#9e9b93]" />}
                  className="w-full sm:w-auto font-medium bg-transparent hover:bg-white/[0.06] border-white/12 text-[#d6d3cb] hover:text-[#f4f1ea]"
                >
                  Design System
                </Button>
                <button
                  type="button"
                  onClick={handleOpenAdmin}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#f4f1ea] hover:bg-white text-[#08090c] text-xs font-semibold active:scale-[0.97] transition-[transform,background-color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <Shield size={13} aria-hidden="true" />
                  <span>Open Admin Dashboard</span>
                </button>
              </div>
            </div>

            {isAdminUnlocked ? (
              adminKpis && <AdminKpiGrid kpis={adminKpis} />
            ) : (
              <div className="p-4 rounded-2xl bg-[#0e1015] border border-amber-400/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-400/25 text-amber-300 shrink-0">
                    <Lock size={16} aria-hidden="true" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-[#f4f1ea] block">
                      Unlock Admin Analytics
                    </span>
                    <span className="text-[11px] text-[#9e9b93]">
                      Verify your admin passphrase or authenticator code to display live KPIs here.
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleOpenAdmin}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 text-xs font-semibold transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <Lock size={13} aria-hidden="true" />
                  <span>Unlock Admin Analytics</span>
                </button>
              </div>
            )}
          </div>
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
