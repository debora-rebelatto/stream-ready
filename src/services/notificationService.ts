import { api } from '../utils';
import type { NotificationChannel, NotificationPreferences } from '../models';

export const notificationService = {
  getStatus: () => api.getNotificationStatus(),
  saveSettings: (settings: Partial<NotificationPreferences>) =>
    api.saveNotificationSettings(settings),
  sendTest: (channel: NotificationChannel) => api.testNotification(channel),
  createTelegramLink: () => api.createTelegramLink(),
  unlinkTelegram: () => api.unlinkTelegram(),
};
