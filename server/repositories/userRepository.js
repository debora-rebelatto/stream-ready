const db = require('../../lib/db');

const userRepository = {
  ensureLoaded: (force = false) => db.ensureLoaded(force),
  ensureUserLoaded: (identifier, options) => db.ensureUserLoaded(identifier, options),
  refreshUser: (userId) => db.refreshUserFromSupabase(userId),
  ensureCronLoaded: () => db.ensureCronLoaded(),
  isSupabaseConfigured: () => db.isSupabaseConfigured(),
  resolveUser: (authKey, getUserInfoFn) => db.resolveUser(authKey, getUserInfoFn),
  findUser: (identifier) => db.findUser(identifier),
  findUserBucket: (identifier) => db.findUserBucket(identifier),
  getAllUsers: () => db.getAllUsers(),
  deleteUser: (identifier) => db.deleteUser(identifier),
  getSettings: (userId) => db.getSettings(userId),
  getRawNotificationSettings: (userId) => db.getRawNotificationSettings(userId),
  updateSettings: (settings, userId) => db.updateSettings(settings, userId),
};

module.exports = { userRepository };
