import React from 'react';
import { ArrowRight } from 'lucide-react';
import {
  useLandingController,
  type UseLandingControllerProps,
} from '../controllers/useLandingController';
import {
  Navbar,
  LandingHeroSection,
  FeaturesGridSection,
  HowItWorksSection,
  LandingFaqSection,
  Footer,
  LoginModal,
  InstallGuideModal,
  QrCodeModal,
} from '../components';

export type LandingPageProps = UseLandingControllerProps;

export const LandingPageView: React.FC<LandingPageProps> = (props) => {
  const {
    manifestUrl,
    installUrl,
    openFaq,
    setOpenFaq,
    isLoginOpen,
    setIsLoginOpen,
    isInstallGuideOpen,
    setIsInstallGuideOpen,
    isQrModalOpen,
    setIsQrModalOpen,
    handleOpenLogin,
    handleOpenInstallGuide,
    handleOpenQrModal,
    handleCopy,
    handleInstallClick,
    faqs,
  } = useLandingController(props);

  return (
    <div className="min-h-screen flex flex-col bg-[#08090c] text-[#f4f1ea] overflow-x-clip">
      <Navbar
        onOpenLogin={handleOpenLogin}
        onOpenInstallGuide={handleOpenInstallGuide}
        onOpenQrModal={handleOpenQrModal}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <div className="space-y-20 sm:space-y-28 py-4">
          <LandingHeroSection
            installUrl={installUrl}
            onOpenLogin={handleOpenLogin}
            onInstallClick={handleInstallClick}
            onCopy={handleCopy}
            onOpenQrModal={handleOpenQrModal}
          />

          <HowItWorksSection />
          <FeaturesGridSection />
          <LandingFaqSection faqs={faqs} openFaq={openFaq} setOpenFaq={setOpenFaq} />

          {/* Compact Closing CTA */}
          <section className="max-w-6xl mx-auto px-4 pb-8">
            <div className="rounded-2xl bg-[#0e1015] border border-white/10 p-7 sm:p-11 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="max-w-lg">
                <h2 className="text-2xl sm:text-3xl font-semibold text-[#f4f1ea] tracking-[-0.025em] leading-tight">
                  Save your next movie night for{' '}
                  <span className="font-editorial italic font-normal text-[1.08em]">
                    the real release.
                  </span>
                </h2>
              </div>

              <button
                type="button"
                onClick={handleOpenLogin}
                className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#f4f1ea] hover:bg-white text-[#08090c] font-semibold text-sm active:scale-[0.97] motion-reduce:active:scale-100 transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0e1015]"
              >
                <span>Connect Stremio — Free</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </section>

          <Footer onCopyManifest={handleCopy} onOpenLogin={handleOpenLogin} />
        </div>
      </main>

      <LoginModal isOpen={isLoginOpen} onClose={() => setIsLoginOpen(false)} />
      <InstallGuideModal
        isOpen={isInstallGuideOpen}
        onClose={() => setIsInstallGuideOpen(false)}
        onOpenLogin={handleOpenLogin}
        onOpenQrModal={handleOpenQrModal}
        installUrl={installUrl}
        manifestUrl={manifestUrl}
      />
      <QrCodeModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        manifestUrl={manifestUrl}
        installUrl={installUrl}
      />
    </div>
  );
};
