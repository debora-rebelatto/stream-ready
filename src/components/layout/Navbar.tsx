import React, { useState, useEffect } from 'react';
import { useAuth, useToast } from '../../context/useAppContext';
import { systemService } from '../../services';
import { trackEvent } from '../../utils';
import {
  Settings,
  Copy,
  LogIn,
  LogOut,
  Menu,
  X,
  Play,
  MessageSquare,
  Folder,
  QrCode,
  Shield,
} from 'lucide-react';
import { GitHubSponsorButton, Button, Spinner } from '../common';

export interface NavbarProps {
  onOpenSettings?: () => void;
  onOpenAdmin?: () => void;
  onOpenLogin?: () => void;
  onOpenInstallGuide?: () => void;
  onOpenLists?: () => void;
  onOpenDeleteAccount?: () => void;
  onOpenQrModal?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenSettings,
  onOpenAdmin,
  onOpenLogin,
  onOpenInstallGuide,
  onOpenLists,
  onOpenQrModal,
}) => {
  const { user, logout, isLoading: isAuthLoading } = useAuth();
  const { showToast } = useToast();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [manifestUrl, setManifestUrl] = useState('');
  const [installUrl, setInstallUrl] = useState('');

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
  }, [user]);

  const handleCopy = () => {
    if (!manifestUrl) return;
    trackEvent('addon_manifest_copied', { location: 'navbar' });
    navigator.clipboard
      .writeText(manifestUrl)
      .then(() => {
        if (!user) {
          showToast(
            'Manifest copied! Note: Connect your Stremio account to enable movie tracking and sync.',
            'info'
          );
        } else {
          showToast('Manifest link copied! Paste into Stremio Addons search bar.', 'success');
        }
      })
      .catch(() => window.prompt('Copy addon link:', manifestUrl));
  };

  const handleInstallClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (onOpenInstallGuide) {
      onOpenInstallGuide();
      return;
    }
    if (installUrl) {
      trackEvent('addon_install_clicked', { location: 'navbar' });
      showToast(
        'Reminder: After installing in Stremio, use the search bar on this site to add movies!',
        'info'
      );
      window.location.href = installUrl;
    }
  };

  return (
    <header className="sticky top-0 z-50 bg-[#08090c]/88 backdrop-blur-md border-b border-white/[0.08]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-4">
        {/* Brand */}
        <div className="flex items-center gap-2.5 shrink-0">
          <img
            src="/icon.png"
            alt="Stremio Watchlist"
            width={32}
            height={32}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg ring-1 ring-white/10 object-contain select-none"
          />
          <div className="flex items-center gap-2">
            <span className="text-sm sm:text-base font-semibold tracking-[-0.02em] text-[#f4f1ea] whitespace-nowrap">
              Stremio Watchlist
            </span>
            <span className="px-1.5 py-0.5 rounded font-mono-tech text-[10px] font-medium text-[#9e9b93] bg-white/[0.04] border border-white/10">
              v1.0
            </span>
          </div>
        </div>

        {/* Mobile toggle */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="md:hidden p-2 rounded-lg bg-white/[0.04] border border-white/10 text-[#a8a49c] hover:text-[#f4f1ea] active:scale-[0.96] transition-[transform,color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
          aria-label="Toggle menu"
          aria-expanded={mobileMenuOpen}
        >
          {mobileMenuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        </button>

        {/* Desktop Actions */}
        <div className="hidden md:flex items-center gap-2">
          {/* Install & Copy Addon Pill */}
          <div className="flex items-center h-8 bg-[#101218] border border-white/10 rounded-lg overflow-hidden">
            <a
              href={installUrl || '#'}
              onClick={handleInstallClick}
              className="inline-flex items-center gap-1.5 h-full px-3 text-xs font-medium text-[#f4f1ea] hover:bg-white/[0.05] active:scale-[0.97] transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-400/80"
            >
              <Play size={11} fill="currentColor" aria-hidden="true" className="text-purple-400" />
              <span>Install in App</span>
            </a>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center h-full px-2.5 border-l border-white/10 text-[#9e9b93] hover:text-[#f4f1ea] hover:bg-white/[0.05] active:scale-[0.96] transition-[transform,color,background-color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70"
              title="Copy manifest link"
              aria-label="Copy manifest link"
            >
              <Copy size={13} aria-hidden="true" />
            </button>
          </div>

          {/* User Custom Lists */}
          {user && onOpenLists && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 bg-transparent hover:bg-white/[0.06] text-[#a8a49c] hover:text-[#f4f1ea] border-white/10"
              onClick={onOpenLists}
              icon={<Folder size={13} className="text-[#9e9b93]" />}
              title="Manage custom lists"
            >
              Lists
            </Button>
          )}

          {/* Consistent Utility Icon Group */}
          <div className="flex items-center gap-1">
            {onOpenQrModal && (
              <Button
                variant="ghost"
                size="sm"
                isIconOnly
                className="h-8 w-8 text-[#9e9b93] hover:text-[#f4f1ea] hover:bg-white/[0.06]"
                onClick={onOpenQrModal}
                icon={<QrCode size={15} />}
                title="Scan QR Code for Mobile & TV"
                aria-label="Scan QR Code for Mobile & TV"
              />
            )}

            {onOpenSettings && (
              <Button
                variant="ghost"
                size="sm"
                isIconOnly
                className="h-8 w-8 text-[#9e9b93] hover:text-[#f4f1ea] hover:bg-white/[0.06]"
                onClick={onOpenSettings}
                icon={<Settings size={15} />}
                title="Settings & Notifications"
                aria-label="Settings & Notifications"
              />
            )}

            <a
              href="https://tally.so/r/dbazxA"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent('feedback_link_clicked', { location: 'navbar' })}
              className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-[#9e9b93] hover:text-[#f4f1ea] hover:bg-white/[0.06] active:scale-[0.96] transition-[transform,color,background-color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
              title="Send Feedback"
              aria-label="Send Feedback"
            >
              <MessageSquare size={15} aria-hidden="true" />
            </a>

            {user?.isAdmin && onOpenAdmin && (
              <Button
                variant="ghost"
                size="sm"
                isIconOnly
                className="h-8 w-8 text-amber-300/90 hover:text-amber-200 hover:bg-amber-500/10"
                onClick={onOpenAdmin}
                icon={<Shield size={15} />}
                title="Admin Analytics Dashboard"
                aria-label="Admin Analytics Dashboard"
              />
            )}
          </div>

          {/* GitHub Sponsors Button (wide screens only) */}
          <div className="hidden xl:flex items-center shrink-0">
            <GitHubSponsorButton
              size="sm"
              className="h-8 min-h-8 rounded-lg bg-transparent hover:bg-white/[0.06] text-[#9e9b93] hover:text-[#f4f1ea] border-white/10 hover:border-white/20 shadow-none hover:scale-100 active:scale-100"
            />
          </div>

          <div className="h-4 w-px bg-white/10 mx-0.5" />

          {/* Auth State */}
          {isAuthLoading ? (
            <div className="flex items-center gap-2 h-8 bg-[#101218] border border-white/10 px-2.5 rounded-lg text-xs text-[#9e9b93]">
              <Spinner size="xs" variant="white" label="Checking session…" />
            </div>
          ) : user ? (
            <div className="flex items-center gap-1.5 h-8 bg-[#101218] border border-white/10 pl-2.5 pr-1 rounded-lg text-xs">
              <span
                className="text-[#f4f1ea] max-w-32.5 truncate text-[11px] font-medium"
                title={user.email}
              >
                {user.email}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  logout();
                }}
                className="p-1 text-[#9e9b93] hover:text-rose-400 hover:bg-rose-500/10 rounded transition-colors cursor-pointer ml-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
                title="Sign Out"
                aria-label="Sign Out"
              >
                <LogOut size={13} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenLogin}
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 rounded-lg bg-[#f4f1ea] hover:bg-white text-[#08090c] text-xs font-semibold active:scale-[0.97] motion-reduce:active:scale-100 transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#08090c]"
            >
              <LogIn size={13} aria-hidden="true" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-white/10 p-3.5 bg-[#0a0c10] space-y-2.5 animate-in fade-in duration-150">
          {/* User Profile / Login row */}
          {user ? (
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#101218] border border-white/10">
              <div className="flex items-center gap-2 truncate max-w-42.5">
                <span className="text-xs text-[#f4f1ea] truncate font-medium">{user.email}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setMobileMenuOpen(false);
                    logout();
                  }}
                  className="text-xs font-medium text-[#9e9b93] hover:text-[#f4f1ea] px-2 py-1 rounded hover:bg-white/5 transition-colors cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onOpenLogin?.();
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-semibold rounded-xl bg-[#f4f1ea] hover:bg-white text-[#08090c] active:scale-[0.98] transition-[transform,background-color] duration-150 cursor-pointer"
            >
              <LogIn size={14} aria-hidden="true" />
              <span>Sign in with Stremio</span>
            </button>
          )}

          {/* Install Button */}
          <a
            href={installUrl || '#'}
            onClick={(e) => {
              handleInstallClick(e);
              setMobileMenuOpen(false);
            }}
            className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-medium rounded-xl bg-[#101218] hover:bg-white/[0.06] text-[#f4f1ea] border border-white/12 transition-colors"
          >
            <Play size={12} fill="currentColor" aria-hidden="true" className="text-purple-400" />
            <span>Install in App</span>
          </a>

          {/* 2-Column Action Grid for Secondary Items */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                handleCopy();
                setMobileMenuOpen(false);
              }}
              className="flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-xl bg-[#101218] text-[#d6d3cb] border border-white/10"
            >
              <Copy size={13} aria-hidden="true" />
              <span>Copy Link</span>
            </button>

            {onOpenQrModal && (
              <button
                type="button"
                onClick={() => {
                  onOpenQrModal();
                  setMobileMenuOpen(false);
                }}
                className="flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-xl bg-[#101218] text-[#d6d3cb] border border-white/10"
              >
                <QrCode size={13} aria-hidden="true" className="text-emerald-400" />
                <span>QR Code</span>
              </button>
            )}

            {user && onOpenLists && (
              <button
                type="button"
                onClick={() => {
                  onOpenLists();
                  setMobileMenuOpen(false);
                }}
                className="flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-xl bg-[#101218] text-[#f4f1ea] border border-white/10"
              >
                <Folder size={13} aria-hidden="true" className="text-amber-300" />
                <span>Your Lists</span>
              </button>
            )}

            {user?.isAdmin && onOpenAdmin && (
              <button
                type="button"
                onClick={() => {
                  onOpenAdmin();
                  setMobileMenuOpen(false);
                }}
                className="flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-xl bg-amber-500/10 text-amber-200 border border-amber-400/25"
              >
                <Shield size={13} aria-hidden="true" className="text-amber-300" />
                <span>Admin Analytics</span>
              </button>
            )}

            {onOpenSettings && (
              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  setMobileMenuOpen(false);
                }}
                className="flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-xl bg-[#101218] text-[#d6d3cb] border border-white/10"
              >
                <Settings size={13} aria-hidden="true" />
                <span>Guide &amp; Backup</span>
              </button>
            )}

            <a
              href="https://tally.so/r/dbazxA"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-xl bg-[#101218] text-[#d6d3cb] border border-white/10"
            >
              <MessageSquare size={13} aria-hidden="true" />
              <span>Feedback</span>
            </a>
          </div>

          {/* GitHub Sponsor row */}
          <div className="pt-2 flex flex-col items-center justify-center p-3 rounded-xl bg-white/[0.02] border border-white/10 text-center">
            <span className="text-[11px] text-[#9e9b93] font-medium mb-2">
              Support this project on GitHub
            </span>
            <GitHubSponsorButton size="md" />
          </div>
        </div>
      )}
    </header>
  );
};
