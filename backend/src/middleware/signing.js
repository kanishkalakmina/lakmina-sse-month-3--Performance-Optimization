const crypto = require('crypto');

// Replaces bcrypt(cost=12) which was ~250 ms per request and saturated the
// event loop. HMAC-SHA256 is constant-time for these payload sizes and
// completes in well under a millisecond. Header contract is preserved.
const SECRET = process.env.SIGNING_SECRET || 'dev-signing-secret';

module.exports = function signing(req, res, next) {
  const payload = `${req.method}:${req.path}:${Date.now()}`;
  const signature = crypto
    .createHmac('sha256', SECRET)
    .update(payload)
    .digest('base64')
    .slice(0, 24);
  res.setHeader('X-Request-Signature', signature);
  next();
};
