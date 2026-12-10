import React, { useState } from 'react';
import { Lock, KeyRound, ShieldAlert, ArrowLeft } from 'lucide-react';
import { Button, Input } from '../common';

export interface AdminUnlockCardProps {
  requiresPassphrase: boolean;
  requiresTotp: boolean;
  isVerifying: boolean;
  error: string | null;
  onVerify: (payload: { secret?: string; totpCode?: string }) => Promise<boolean>;
  onBack?: () => void;
}

export const AdminUnlockCard: React.FC<AdminUnlockCardProps> = ({
  requiresPassphrase,
  requiresTotp,
  isVerifying,
  error,
  onVerify,
  onBack,
}) => {
  const [secret, setSecret] = useState('');
  const [totpCode, setTotpCode] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onVerify({
      ...(requiresPassphrase ? { secret } : {}),
      ...(requiresTotp ? { totpCode } : {}),
    });
    if (ok) {
      setSecret('');
      setTotpCode('');
    }
  };

  const notConfigured = !requiresPassphrase && !requiresTotp;

  return (
    <div className="max-w-md mx-auto mt-10 bg-[#0e1015] border border-white/10 rounded-2xl p-6 shadow-xl space-y-5">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/25 text-amber-300 shrink-0">
          <Lock size={20} aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-[#f4f1ea]">Admin Security Verification</h2>
          <p className="text-xs text-[#9e9b93]">
            Step-up verification is required to unlock platform analytics.
          </p>
        </div>
      </div>

      {notConfigured ? (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 flex items-start gap-2.5">
          <ShieldAlert size={16} className="shrink-0 mt-0.5 text-amber-300" />
          <span>
            Admin step-up verification is not configured on the server. Set{' '}
            <code className="font-mono">ADMIN_SECRET_KEY</code> and/or{' '}
            <code className="font-mono">ADMIN_TOTP_SECRET</code> in server environment variables.
          </span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {requiresPassphrase && (
            <div className="space-y-1.5">
              <label
                htmlFor="admin-secret-input"
                className="block text-xs font-medium text-[#d6d3cb]"
              >
                Admin Security Passphrase
              </label>
              <Input
                id="admin-secret-input"
                type="password"
                autoComplete="current-password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="Enter admin passphrase"
                leftIcon={<KeyRound size={15} />}
                required
              />
            </div>
          )}

          {requiresTotp && (
            <div className="space-y-1.5">
              <label
                htmlFor="admin-totp-input"
                className="block text-xs font-medium text-[#d6d3cb]"
              >
                Authenticator Code (6-digit TOTP)
              </label>
              <Input
                id="admin-totp-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                required
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            {onBack && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onBack}
                icon={<ArrowLeft size={14} />}
                className="text-[#9e9b93] hover:text-[#f4f1ea]"
              >
                Back
              </Button>
            )}
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isVerifying}
              icon={<Lock size={14} />}
            >
              Unlock Admin Dashboard
            </Button>
          </div>
        </form>
      )}
    </div>
  );
};
