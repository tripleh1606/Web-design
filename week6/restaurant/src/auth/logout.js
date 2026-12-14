const express = require('express');

// Uses the same persistent session, CSRF and cookie helpers as login.
function createLogoutRouter({
  prisma, requireLogin, requireCsrf, clearSessionCookie, authConfig
} = {}) {
  if (typeof prisma?.session?.deleteMany !== 'function'
    || [requireLogin, requireCsrf, clearSessionCookie].some((fn) => typeof fn !== 'function')
    || !authConfig) {
    throw new TypeError('Logout requires the persistent session store and shared login/CSRF/cookie helpers.');
  }

  const router = express.Router();
  const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
  const privateResponse = (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  };
  router.get('/logout/confirm', privateResponse, requireLogin, (req, res) => {
    res.render('auth/logout', {
      title: 'Đăng xuất',
      email: req.auth.user.email,
      csrfToken: res.locals.csrfToken
    });
  });

  router.post('/logout', privateResponse, requireLogin, requireCsrf, asyncRoute(async (req, res) => {
    const session = req.auth?.session;
    const user = req.auth?.user;
    if (!user || session?.userId !== user.id || !/^[0-9a-f]{64}$/.test(session?.sidHash || '')) {
      throw new Error('Authenticated logout session is missing or inconsistent.');
    }

    // Restrict deletion to this exact session; never revoke all user sessions.
    // Await the store before clearing the cookie or sending a success redirect.
    await prisma.session.deleteMany({ where: { sidHash: session.sidHash, userId: user.id } });
    clearSessionCookie(res, authConfig);
    return res.redirect(303, '/login');
  }));
  return router;
}

module.exports = { createLogoutRouter };
