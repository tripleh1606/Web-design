const { createSecretKey, randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { asyncRoute, fail } = require('./response');

const issuer = 'soucha-week7';
const audience = 'soucha-week7-api';
const algorithm = 'HS256';
const lifetimeSeconds = 60;

function createAccessTokens(secret, prisma) {
  if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(secret)) {
    throw new Error('JWT_ACCESS_SECRET must be 32 random bytes encoded as base64url.');
  }
  const bytes = Buffer.from(secret, 'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== secret) {
    throw new Error('JWT_ACCESS_SECRET must be 32 random bytes encoded as base64url.');
  }
  const key = createSecretKey(bytes);

  function issue(userId) {
    return jwt.sign({}, key, {
      algorithm, issuer, audience, subject: String(userId), jwtid: randomUUID(), expiresIn: lifetimeSeconds
    });
  }

  const requireAccessToken = asyncRoute(async (req, res, next) => {
    const authorization = req.get('Authorization') || '';
    function reject(expired = false) {
      res.set('WWW-Authenticate', authorization ? 'Bearer realm="soucha-week7", error="invalid_token"' : 'Bearer realm="soucha-week7"');
      return expired
        ? fail(res, 401, 'TOKEN_EXPIRED', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')
        : fail(res, 401, 'UNAUTHENTICATED', 'Vui lòng đăng nhập để tiếp tục.');
    }
    const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(authorization);
    if (!match || match[1].length > 2048) return reject();
    let claims;
    try {
      claims = jwt.verify(match[1], key, { algorithms: [algorithm], issuer, audience, maxAge: lifetimeSeconds });
    } catch (error) {
      return reject(error instanceof jwt.TokenExpiredError);
    }
    if (!Number.isSafeInteger(claims.exp) || typeof claims.sub !== 'string' ||
        !/^[1-9]\d{0,9}$/.test(claims.sub) || Number(claims.sub) > 2147483647) return reject();

    // Account state can change after issuance. Only the database supplies the role.
    const user = await prisma.user.findUnique({
      where: { id: Number(claims.sub) },
      select: { id: true, status: true, emailVerifiedAt: true, role: true }
    });
    if (user?.status !== 'active' || !user.emailVerifiedAt) return reject();
    req.auth = { userId: user.id, role: user.role };
    return next();
  });

  return { issue, requireAccessToken, lifetimeSeconds };
}

module.exports = { createAccessTokens };
