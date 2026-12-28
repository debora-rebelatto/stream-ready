const { getReleaseMetadata, resolveCanaryCohort } = require('../services/releaseService');

function canaryMiddleware(req, res, next) {
  const release = getReleaseMetadata();
  const cohortInfo = resolveCanaryCohort({
    cookieHeader: req.headers?.cookie || '',
    overrideHeader: req.headers?.['x-canary-override'] || '',
    seed: req.headers?.['x-forwarded-for'] || req.ip || '',
    canaryPercent: release.canaryPercent,
  });

  req.releaseContext = {
    ...release,
    cohort: cohortInfo.cohort,
    isCanary: cohortInfo.isCanary,
    cohortSource: cohortInfo.source,
  };

  res.setHeader('X-Release-Slot', release.slot);
  res.setHeader('X-Release-Version', release.version);
  res.setHeader('X-Canary-Cohort', cohortInfo.cohort);

  if (cohortInfo.shouldSetCookie) {
    const isSecure = process.env.NODE_ENV === 'production';
    const cookieParts = [
      `sw_canary=${cohortInfo.isCanary ? '1' : '0'}`,
      'Path=/',
      'Max-Age=86400',
      'SameSite=Lax',
    ];
    if (isSecure) {
      cookieParts.push('Secure');
    }
    res.append('Set-Cookie', cookieParts.join('; '));
  }

  next();
}

module.exports = { canaryMiddleware };
