import { api, clearAuth } from '../utils';

export const authService = {
  clearAuth,
  getStatus: () => api.getAuthStatus(),
  login: (creds: { email?: string; password?: string; authKey?: string }) => api.login(creds),
  logout: () => api.logout(),
  deleteAccount: () => api.deleteAccount(),
  installToAccount: () => api.installToAccount(),
};
