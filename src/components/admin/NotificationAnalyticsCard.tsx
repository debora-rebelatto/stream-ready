import React from 'react';
import { Bell, Mail, MessageSquare, Send } from 'lucide-react';
import type { ServiceAdoptionMetrics } from '../../models';

interface NotificationAnalyticsCardProps {
  notifications: NonNullable<ServiceAdoptionMetrics['notifications']>;
}

function calcCtrPercent(clicked: number, sent: number): number {
  return sent > 0 ? Math.min(100, Math.round((clicked / sent) * 100)) : 0;
}

export const NotificationAnalyticsCard: React.FC<NotificationAnalyticsCardProps> = ({
  notifications,
}) => {
  const overallCtr = calcCtrPercent(notifications.clickedTotal, notifications.sentTotal);

  const channels = [
    {
      id: 'email',
      label: 'Email (SMTP)',
      icon: <Mail size={16} className="text-purple-300" aria-hidden="true" />,
      barClass: 'bg-purple-500',
      accentText: 'text-purple-300',
      users: notifications.emailUsers,
      sent: notifications.sentEmail,
      clicked: notifications.clickedEmail,
    },
    {
      id: 'telegram',
      label: 'Telegram Bot',
      icon: <Send size={16} className="text-sky-300" aria-hidden="true" />,
      barClass: 'bg-sky-500',
      accentText: 'text-sky-300',
      users: notifications.telegramUsers,
      sent: notifications.sentTelegram,
      clicked: notifications.clickedTelegram,
    },
    {
      id: 'discord',
      label: 'Discord Webhook',
      icon: <MessageSquare size={16} className="text-indigo-300" aria-hidden="true" />,
      barClass: 'bg-indigo-500',
      accentText: 'text-indigo-300',
      users: notifications.discordUsers,
      sent: notifications.sentDiscord,
      clicked: notifications.clickedDiscord,
    },
  ];

  return (
    <section className="bg-[#0e1015] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-500/12 text-emerald-300 shrink-0">
            <Bell size={18} aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] tracking-[-0.01em]">
              Automated Notifications &amp; Email Analytics
            </h3>
            <p className="text-xs text-[#9e9b93]">
              Channel adoption, release alerts dispatched, and watchlist click-through engagement
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
          <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
            Active Users:{' '}
            <strong className="text-emerald-300 font-semibold">
              {notifications.enabledUsers} ({notifications.enabledPercent}%)
            </strong>
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
            Total Sent:{' '}
            <strong className="text-[#f4f1ea] font-semibold">{notifications.sentTotal}</strong>
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
            Clicks:{' '}
            <strong className="text-purple-300 font-semibold">{notifications.clickedTotal}</strong>
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
            CTR: <strong className="text-[#f4f1ea] font-semibold">{overallCtr}%</strong>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
        {channels.map((ch, idx) => {
          const ctr = calcCtrPercent(ch.clicked, ch.sent);
          const deliveryShare = calcCtrPercent(ch.sent, notifications.sentTotal);
          const padClass =
            idx === 0
              ? 'pb-4 md:pb-0 md:pr-6'
              : idx === 1
                ? 'py-4 md:py-0 md:px-6'
                : 'pt-4 md:pt-0 md:pl-6';

          return (
            <div key={ch.id} className={`${padClass} space-y-3.5 tabular-nums`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {ch.icon}
                  <span className="text-xs sm:text-sm font-semibold text-[#f4f1ea]">
                    {ch.label}
                  </span>
                </div>
                <span className={`text-xs font-mono font-semibold ${ch.accentText}`}>
                  {ctr}% CTR
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="px-3 py-2.5 rounded-xl bg-white/[0.03]">
                  <div className="text-base sm:text-lg font-bold text-[#f4f1ea]">{ch.users}</div>
                  <div className="text-[11px] text-[#9e9b93]">Users</div>
                </div>
                <div className="px-3 py-2.5 rounded-xl bg-white/[0.03]">
                  <div className="text-base sm:text-lg font-bold text-emerald-300">{ch.sent}</div>
                  <div className="text-[11px] text-[#9e9b93]">Sent</div>
                </div>
                <div className="px-3 py-2.5 rounded-xl bg-white/[0.03]">
                  <div className="text-base sm:text-lg font-bold text-purple-300">{ch.clicked}</div>
                  <div className="text-[11px] text-[#9e9b93]">Clicks</div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#9e9b93]">
                  <span>Share of alerts sent</span>
                  <span className="font-mono text-[#d6d3cb]">{deliveryShare}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className={`${ch.barClass} h-full rounded-full transition-[width] duration-200`}
                    style={{ width: `${deliveryShare}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
