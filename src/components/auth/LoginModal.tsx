import React, { useEffect, useId, useState } from 'react';
import { useAuth } from '../../context/useAppContext';
import { X, Lock, Key, Mail, ArrowRight } from 'lucide-react';
import { Spinner } from '../common';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ isOpen, onClose }) => {
  const { loginWithCreds, loginWithKey } = useAuth();
  const [tab, setTab] = useState<'creds' | 'key'>('creds');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authKey, setAuthKeyInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const titleId = useId();
  const emailId = useId();
  const passwordId = useId();
  const authKeyId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmitCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLoading(true);
    const res = await loginWithCreds(email, password);
    setIsLoading(false);
    if (res.success) {
      onClose();
    } else {
      setErrorMsg(res.error || 'Authentication failed');
    }
  };

  const handleSubmitKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLoading(true);
    const res = await loginWithKey(authKey.trim());
    setIsLoading(false);
    if (res.success) {
      onClose();
    } else {
      setErrorMsg(res.error || 'Invalid AuthKey');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto overflow-x-hidden">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-[min(28rem,calc(100vw-1.5rem))] sm:max-w-md min-w-0 bg-[#0e1015] text-[#f4f1ea] border border-white/10 rounded-2xl shadow-[0_24px_70px_rgba(0,0,0,0.75)] z-10 my-auto max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-5 pb-4 border-b border-white/[0.08] bg-[#0a0c10] shrink-0">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-lg sm:text-xl font-semibold text-[#f4f1ea] tracking-[-0.02em] leading-tight"
            >
              Sign in with{' '}
              <span className="font-editorial italic font-normal text-[1.12em]">Stremio</span>
            </h2>
            <p className="text-xs text-[#9e9b93] mt-1">
              Connect once to sync verified releases across your Smart TVs &amp; devices.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#9e9b93] hover:text-[#f4f1ea] hover:bg-white/[0.06] active:scale-[0.96] transition-[transform,color,background-color] duration-150 cursor-pointer touch-manipulation min-w-8 min-h-8 shrink-0 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
            aria-label="Close dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto overflow-x-hidden overscroll-contain custom-scrollbar flex-1 min-w-0">
          {/* Tab switch */}
          <div
            role="tablist"
            aria-label="Sign in method"
            className="grid grid-cols-2 gap-1 mb-5 p-1 rounded-xl bg-[#08090c] border border-white/10 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'creds'}
              onClick={() => {
                setTab('creds');
                setErrorMsg('');
              }}
              className={`min-w-0 py-2 px-2.5 text-[11px] sm:text-xs font-medium rounded-lg transition-[background-color,color,border-color] duration-150 cursor-pointer flex items-center justify-center gap-1.5 text-center truncate touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
                tab === 'creds'
                  ? 'bg-[#181b24] text-[#f4f1ea] border border-white/12'
                  : 'text-[#9e9b93] hover:text-[#f4f1ea] border border-transparent'
              }`}
            >
              <Mail size={13} aria-hidden="true" className="shrink-0" />
              <span className="truncate">Email &amp; Password</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'key'}
              onClick={() => {
                setTab('key');
                setErrorMsg('');
              }}
              className={`min-w-0 py-2 px-2.5 text-[11px] sm:text-xs font-medium rounded-lg transition-[background-color,color,border-color] duration-150 cursor-pointer flex items-center justify-center gap-1.5 text-center truncate touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
                tab === 'key'
                  ? 'bg-[#181b24] text-[#f4f1ea] border border-white/12'
                  : 'text-[#9e9b93] hover:text-[#f4f1ea] border border-transparent'
              }`}
            >
              <Key size={13} aria-hidden="true" className="shrink-0" />
              <span className="truncate">Access Key (AuthKey)</span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-400/30 text-xs text-rose-200 break-words"
            >
              {errorMsg}
            </div>
          )}

          {/* Form: Credentials */}
          {tab === 'creds' && (
            <form onSubmit={handleSubmitCreds} className="space-y-4">
              <div>
                <label
                  htmlFor={emailId}
                  className="block text-xs font-medium text-[#d6d3cb] mb-1.5"
                >
                  Stremio Email
                </label>
                <input
                  id={emailId}
                  name="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  inputMode="email"
                  className="w-full bg-[#08090c] border border-white/12 rounded-xl px-3.5 py-2.5 sm:py-2.5 text-base sm:text-sm text-[#f4f1ea] placeholder-[#6b6860] focus:outline-none focus:border-emerald-400/70 focus-visible:ring-2 focus-visible:ring-emerald-400/20 transition-[border-color,box-shadow] duration-150"
                />
              </div>
              <div>
                <label
                  htmlFor={passwordId}
                  className="block text-xs font-medium text-[#d6d3cb] mb-1.5"
                >
                  Stremio Password
                </label>
                <input
                  id={passwordId}
                  name="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  className="w-full bg-[#08090c] border border-white/12 rounded-xl px-3.5 py-2.5 sm:py-2.5 text-base sm:text-sm text-[#f4f1ea] placeholder-[#6b6860] focus:outline-none focus:border-emerald-400/70 focus-visible:ring-2 focus-visible:ring-emerald-400/20 transition-[border-color,box-shadow] duration-150"
                />
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-11 py-3 sm:py-2.5 mt-1 rounded-xl bg-[#f4f1ea] hover:bg-white active:scale-[0.98] disabled:active:scale-100 text-[#08090c] text-sm font-semibold transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer disabled:opacity-50 touch-manipulation flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0e1015]"
              >
                {isLoading ? (
                  <>
                    <Spinner size="sm" variant="dark" decorative />
                    <span>Signing in…</span>
                  </>
                ) : (
                  <>
                    <span>Sign in with Stremio</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Form: AuthKey */}
          {tab === 'key' && (
            <form onSubmit={handleSubmitKey} className="space-y-4">
              <div>
                <label
                  htmlFor={authKeyId}
                  className="block text-xs font-medium text-[#d6d3cb] mb-1.5"
                >
                  AuthKey (Session Key)
                </label>
                <input
                  id={authKeyId}
                  name="authKey"
                  type="text"
                  required
                  value={authKey}
                  onChange={(e) => setAuthKeyInput(e.target.value)}
                  placeholder="Paste your AuthKey…"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full bg-[#08090c] border border-white/12 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-[#f4f1ea] placeholder-[#6b6860] focus:outline-none focus:border-emerald-400/70 focus-visible:ring-2 focus-visible:ring-emerald-400/20 font-mono-tech transition-[border-color,box-shadow] duration-150"
                />
                <div className="text-[11px] text-[#9e9b93] mt-2.5 leading-relaxed bg-[#08090c] p-3 rounded-xl border border-white/[0.08]">
                  <p>
                    Useful if you sign in with Google or Facebook. On{' '}
                    <a
                      href="https://web.stremio.com"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#f4f1ea] underline decoration-white/35 hover:decoration-white font-medium"
                    >
                      web.stremio.com
                    </a>
                    :
                  </p>
                  <p className="mt-1.5">
                    Open the browser console and run:
                    <code className="block mt-1.5 font-mono-tech text-[10px] sm:text-[11px] bg-white/[0.04] px-2.5 py-2 rounded-lg border border-white/10 break-all select-all text-emerald-300">
                      localStorage.getItem(&apos;authKey&apos;)
                    </code>
                  </p>
                </div>
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-11 py-3 sm:py-2.5 mt-1 rounded-xl bg-[#f4f1ea] hover:bg-white active:scale-[0.98] disabled:active:scale-100 text-[#08090c] text-sm font-semibold transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer disabled:opacity-50 touch-manipulation flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0e1015]"
              >
                {isLoading ? (
                  <>
                    <Spinner size="sm" variant="dark" decorative />
                    <span>Validating…</span>
                  </>
                ) : (
                  <>
                    <span>Validate AuthKey</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Registration Helper Link */}
          <div className="mt-4 text-center text-xs text-[#9e9b93]">
            <span>Don&apos;t have a Stremio account yet? </span>
            <a
              href="https://www.stremio.com/register"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#f4f1ea] hover:text-white font-medium underline decoration-white/35 hover:decoration-white"
            >
              Sign up free on Stremio.com
            </a>
          </div>

          {/* Security Notice */}
          <div className="mt-4 pt-4 border-t border-white/[0.08] text-[11px] text-[#8f8b83] leading-relaxed flex items-start gap-2.5">
            <Lock
              aria-hidden="true"
              className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5"
            />
            <span className="min-w-0">
              <strong className="text-[#d6d3cb] font-medium">Encrypted connection:</strong>{' '}
              Authenticates directly with the official Stremio API (
              <code className="font-mono-tech text-[#d6d3cb]">api.strem.io</code>) over TLS.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
