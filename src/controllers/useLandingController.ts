import React, { useState, useEffect } from 'react';
import { systemService } from '../services';
import { trackEvent } from '../utils';
import { useToast } from '../context/useAppContext';

export interface UseLandingControllerProps {
  onOpenLogin?: () => void;
  onOpenInstallGuide?: () => void;
  onOpenQrModal?: () => void;
}

export const LANDING_FAQS = [
  {
    q: 'Why do I need to connect my Stremio account here?',
    a: "Stremio's addon protocol is strictly read-only inside the video player — addons cannot provide search bars or add movies from inside Stremio. Connecting your account on this website installs the addon to your cloud profile so movies you queue here sync automatically across all your devices.",
  },
  {
    q: 'Does it work on Smart TVs (Samsung, LG, Android TV, Fire TV)?',
    a: 'Yes. Because the addon is installed directly onto your official Stremio cloud account, your ready catalog appears automatically on Samsung Tizen, LG webOS, Android TV, Google TV, Fire TV, desktop, and mobile.',
  },
  {
    q: 'Can I require 4K UHD or Dolby Atmos before getting alerted?',
    a: 'Yes. In Settings you can set a global target (1080p Full HD or 4K Ultra HD) and audio preference (Any, 5.1+, or Dolby Atmos), or override quality per movie. Alerts via Telegram, Email, or Discord only fire once your threshold is met.',
  },
  {
    q: 'Do I need Real-Debrid or Torrentio?',
    a: 'Good Quality Tracker works natively with community scrapers like Torrentio and detects verified releases whether you use Real-Debrid, AllDebrid, Premiumize, Torbox, or standard P2P streams.',
  },
  {
    q: 'Is this free and safe for my Stremio account?',
    a: 'Yes — 100% free and open source. We never see or store your Stremio password, and session tokens are encrypted at rest with AES-256-GCM.',
  },
];

export function useLandingController({
  onOpenLogin: propsOnOpenLogin,
  onOpenInstallGuide: propsOnOpenInstallGuide,
  onOpenQrModal: propsOnOpenQrModal,
}: UseLandingControllerProps = {}) {
  const { showToast } = useToast();
  const [manifestUrl, setManifestUrl] = useState('');
  const [installUrl, setInstallUrl] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isInstallGuideOpen, setIsInstallGuideOpen] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);

  const handleOpenLogin = propsOnOpenLogin || (() => setIsLoginOpen(true));
  const handleOpenInstallGuide = propsOnOpenInstallGuide || (() => setIsInstallGuideOpen(true));
  const handleOpenQrModal = propsOnOpenQrModal || (() => setIsQrModalOpen(true));

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const source = searchParams.get('source');
    const context = searchParams.get('context') || 'stremio_tv';

    if (source === 'stremio_tv_qr' || source === 'stremio_configure') {
      setIsLoginOpen(true);

      if (source === 'stremio_tv_qr') {
        trackEvent('qr_landing_viewed', {
          source,
          context,
        });
        showToast(
          'Welcome from Stremio TV! Connect your Stremio account to sync movies to your TV.',
          'info'
        );
      } else {
        trackEvent('stremio_configure_opened', {
          source,
          context,
        });
        showToast(
          'Welcome from Stremio! Connect your Stremio account to configure the addon.',
          'info'
        );
      }
    }
  }, [showToast]);

  useEffect(() => {
    systemService
      .getInfo()
      .then((info) => {
        setManifestUrl(info.manifestUrl);
        setInstallUrl(info.stremioInstallUrl);
      })
      .catch(() => {
        const origin = window.location.origin;
        setManifestUrl(`${origin}/manifest.json`);
        setInstallUrl(`stremio://${window.location.host}/manifest.json`);
      });
  }, []);

  const handleCopy = () => {
    if (!manifestUrl) return;
    trackEvent('addon_manifest_copied', { location: 'landing_page' });
    navigator.clipboard
      .writeText(manifestUrl)
      .then(() =>
        showToast('Manifest link copied! Paste into Stremio Addons search bar.', 'success')
      )
      .catch(() => window.prompt('Copy addon link:', manifestUrl));
  };

  const handleInstallClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (handleOpenInstallGuide) {
      handleOpenInstallGuide();
      return;
    }
    if (installUrl) {
      trackEvent('addon_install_clicked', { location: 'landing_page' });
      showToast(
        'Reminder: After installing in Stremio, use the search bar on this site to add movies!',
        'info'
      );
      window.location.href = installUrl;
    }
  };

  return {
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
    faqs: LANDING_FAQS,
  };
}
