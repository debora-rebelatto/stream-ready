const { popularReleasesOperationService } = require('../services');
const { getRequestUser } = require('../utils/requestContext');

async function getPopularReleasesHandler(req, res) {
  try {
    const { userId } = await getRequestUser(req);
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const result = await popularReleasesOperationService.listPopularReleasesForUser({
      userId,
    });
    return res.json(result);
  } catch (err) {
    console.error('[PopularReleases Error]', err);
    return res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
}

function registerPopularReleasesRoutes(app) {
  app.get('/api/popular-releases', getPopularReleasesHandler);
}

module.exports = { registerPopularReleasesRoutes };
