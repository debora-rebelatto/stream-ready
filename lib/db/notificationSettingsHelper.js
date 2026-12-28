const DEFAULT_NOTIFICATION_SETTINGS = {
  notificationsEnabled: false,
  telegramChatId: null,
  telegramNotificationsEnabled: false,
  emailNotificationsEnabled: false,
  notificationEmail: null,
};

function formatPublicNotificationSettings(settings = {}) {
  return {
    notificationsEnabled: Boolean(settings.notificationsEnabled),
    telegramNotificationsEnabled: Boolean(settings.telegramNotificationsEnabled),
    telegramChatId: settings.telegramChatId ? String(settings.telegramChatId) : null,
    emailNotificationsEnabled: Boolean(settings.emailNotificationsEnabled),
    notificationEmail: settings.notificationEmail ? String(settings.notificationEmail) : null,
  };
}

function sanitizeNotificationSettingsPatch(patch = {}) {
  const clean = {};

  if (patch.notificationsEnabled !== undefined) {
    clean.notificationsEnabled = Boolean(patch.notificationsEnabled);
  }
  if (patch.telegramNotificationsEnabled !== undefined) {
    clean.telegramNotificationsEnabled = Boolean(patch.telegramNotificationsEnabled);
  }
  if (patch.emailNotificationsEnabled !== undefined) {
    clean.emailNotificationsEnabled = Boolean(patch.emailNotificationsEnabled);
  }

  if (patch.telegramChatId !== undefined) {
    if (patch.telegramChatId === null || patch.telegramChatId === '') {
      clean.telegramChatId = null;
    } else if (typeof patch.telegramChatId === 'string' || typeof patch.telegramChatId === 'number') {
      clean.telegramChatId = String(patch.telegramChatId).trim();
    }
  }

  if (patch.notificationEmail !== undefined) {
    if (patch.notificationEmail === null || patch.notificationEmail === '') {
      clean.notificationEmail = null;
    } else if (typeof patch.notificationEmail === 'string') {
      clean.notificationEmail = patch.notificationEmail.trim().toLowerCase();
    }
  }

  return clean;
}

function mapNotificationSettingsToRow(settings = {}) {
  return {
    notifications_enabled: Boolean(settings.notificationsEnabled),
    telegram_chat_id: settings.telegramChatId ? String(settings.telegramChatId) : null,
    telegram_notifications_enabled: Boolean(settings.telegramNotificationsEnabled),
    email_notifications_enabled: Boolean(settings.emailNotificationsEnabled),
    notification_email: settings.notificationEmail ? String(settings.notificationEmail) : null,
  };
}

function mapRowToNotificationSettings(row = {}) {
  return {
    notificationsEnabled: Boolean(row.notifications_enabled),
    telegramChatId: row.telegram_chat_id ? String(row.telegram_chat_id) : null,
    telegramNotificationsEnabled: Boolean(row.telegram_notifications_enabled),
    emailNotificationsEnabled: Boolean(row.email_notifications_enabled),
    notificationEmail: row.notification_email ? String(row.notification_email) : null,
  };
}

module.exports = {
  DEFAULT_NOTIFICATION_SETTINGS,
  formatPublicNotificationSettings,
  sanitizeNotificationSettingsPatch,
  mapNotificationSettingsToRow,
  mapRowToNotificationSettings,
};
