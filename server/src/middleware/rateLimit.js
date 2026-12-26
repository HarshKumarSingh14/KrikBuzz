function createUserRateLimiter({ windowMs = 10000, maxRequests = 5 } = {}) {
  const hitsByUser = new Map();

  return (req, res, next) => {
    const userId = req.user && req.user.id ? String(req.user.id) : req.ip;
    const now = Date.now();
    const cutoff = now - windowMs;

    const existing = hitsByUser.get(userId) || [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      const oldestTs = recent[0];
      const retryAfterMs = Math.max(100, oldestTs + windowMs - now);
      const retryAfterSeconds = Math.ceil(retryAfterMs / 1000);

      hitsByUser.set(userId, recent);
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        error: `Rate limit exceeded: maximum ${maxRequests} messages per ${Math.round(
          windowMs / 1000
        )} seconds`,
        retryAfterSeconds,
      });
    }

    recent.push(now);
    hitsByUser.set(userId, recent);
    return next();
  };
}

module.exports = {
  createUserRateLimiter,
};
