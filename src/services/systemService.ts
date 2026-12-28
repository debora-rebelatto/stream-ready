import { api } from '../utils';
import type { AppSettings } from '../models';

export const systemService = {
  getInfo: () => api.getInfo(),
  getSettings: () => api.getSettings(),
  saveSettings: (settings: Partial<AppSettings>) => api.saveSettings(settings),
};
