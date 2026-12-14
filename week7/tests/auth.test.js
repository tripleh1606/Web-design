const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { randomBytes } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { fixture } = require('./helpers');
const { createAccessTokens } = require('../api/src/auth/access-token');
const { createRecaptchaV2Verifier } = require('../api/src/auth/recaptcha-v2');

test('JWT verification uses the loaded key and reads the current role from the account', async (t) => {
  const accessTokens = createAccessTokens(randomBytes(32).toString('base64url'), {
    user: { async findUnique({ where }) {
      assert.deepEqual(where, { id: 42 });
      return { id: 42, role: 'viewer', status: 'active', emailVerifiedAt: new Date() };
    } }
  });
  const token = accessTokens.issue(42);
  const req = { get: (header) => header === 'Authorization' ? 'Bearer ' + token : undefined };
  const res = { set: () => assert.fail('valid token was rejected') };
  const readFile = t.mock.method(fs, 'readFile', () => assert.fail('unexpected file read'));
  const readFileSync = t.mock.method(fs, 'readFileSync', () => assert.fail('unexpected synchronous file read'));
  let advanced = false;
  try {
    await accessTokens.requireAccessToken(req, res, () => { advanced = true; });
  } finally {
    readFile.mock.restore();
    readFileSync.mock.restore();
  }
  assert.equal(advanced, true);
  assert.deepEqual(req.auth, { userId: 42, role: 'viewer' });
});

test('access token is valid at 59 seconds and rejected at 60 seconds', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const accessTokens = createAccessTokens(randomBytes(32).toString('base64url'), {
    user: { findUnique: async () => ({ id: 42, role: 'viewer', status: 'active', emailVerifiedAt: new Date() }) }
  });
  const token = accessTokens.issue(42);
  const req = { get: () => 'Bearer ' + token };
  const res = { set() {}, status(code) { assert.equal(code, 401); return this; }, json(body) { return body; } };
  now += 59_000;
  assert.equal(await accessTokens.requireAccessToken(req, res, () => 'accepted'), 'accepted');
  now += 1_000;
  const denied = await accessTokens.requireAccessToken(req, res, () => assert.fail('Expired token accepted'));
  assert.equal(denied.error.code, 'TOKEN_EXPIRED');
});

function expectFailure(result, code, status = 200) {
  assert.equal(result.status, status);
  assert.equal(result.body.ok, false);
  assert.equal(result.body.error.code, code);
  assert.equal(result.body.data, undefined);
}

test('guests can search, page and read dishes, but cannot change data or read admin resources', async t => {
  const app = await fixture({ auth: {} });
  t.after(() => app.close());
  const dish = await app.prisma.dish.create({ data: { name: 'Matcha Latte', price: 100 } });
  const ingredient = await app.prisma.ingredient.create({ data: { name: 'Milk', unit: 'ml', stock: 250 } });
  await app.prisma.dishIngredient.create({ data: { dishId: dish.id, ingredientId: ingredient.id, amount: 100 } });
  assert.equal((await app.call('/api/dishes?q=Matcha')).body.data[0].id, dish.id);
  assert.equal((await app.call('/api/dishes/paged?q=Latte&pageSize=1')).body.data.total, 1);
  expectFailure(await app.call('/api/dishes/bad-id'), 'NOT_FOUND');
  const detail = (await app.call('/api/dishes/' + dish.id)).body.data;
  assert.equal(detail.name, dish.name);
  assert.equal(detail.servings, 2);
  assert.equal(detail.chefs, undefined);
  assert.deepEqual(detail.ingredients, [{ amount: 100, ingredient: { name: 'Milk', unit: 'ml' } }]);
  for (const path of ['chefs', 'ingredients', 'chefs/1', 'ingredients/1', 'dishes/1/ingredients', 'chefs/1/dishes']) {
    expectFailure(await app.call('/api/' + path), 'UNAUTHENTICATED', 401);
  }
  for (const method of ['POST', 'PATCH', 'DELETE']) {
    const path = method === 'POST' ? '/api/dishes' : '/api/dishes/' + dish.id;
    expectFailure(await app.call(path, { method, data: { name: 'Other', price: 120 } }), 'UNAUTHENTICATED', 401);
  }
  assert.deepEqual(await app.prisma.dish.findMany(), [dish]);
  const preflight = await app.call('/api/chefs', { method: 'OPTIONS', headers: {
    Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'PATCH',
    'Access-Control-Request-Headers': 'authorization,content-type'
  } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/);
});

test('protected requests recheck the verified account even before the JWT expires', async t => {
  const jwtSecret = randomBytes(32).toString('base64url');
  const app = await fixture({ auth: { jwtSecret } });
  t.after(() => app.close());
  const email = 'test@example.com';
  const user = await app.prisma.user.create({ data: {
    email, emailOriginal: email, passwordHash: 'unused', status: 'active', emailVerifiedAt: new Date()
  } });
  const token = createAccessTokens(jwtSecret, app.prisma).issue(user.id);
  const get = () => app.call('/api/chefs', { headers: { Authorization: 'Bearer ' + token } });
  const where = { id: user.id };
  assert.equal((await get()).body.ok, true);
  await app.prisma.user.update({ where, data: { emailVerifiedAt: null } });
  expectFailure(await get(), 'UNAUTHENTICATED', 401);
  await app.prisma.user.update({ where, data: { status: 'pending', emailVerifiedAt: new Date() } });
  expectFailure(await get(), 'UNAUTHENTICATED', 401);
  await app.prisma.user.delete({ where });
  expectFailure(await get(), 'UNAUTHENTICATED', 401);
});

test('login keeps counting failures after CAPTCHA and respects the lock even with a valid proof', async t => {
  const { hashPassword } = require('../api/src/auth/credentials');
  const app = await fixture({ auth: { recaptchaVerifier: { verify: () => ({ ok: true }) } } });
  t.after(() => app.close());
  const email = 'counter@example.com';
  const password = 'test-login-counter';
  await app.prisma.user.create({ data: {
    email, emailOriginal: email, passwordHash: await hashPassword(password), status: 'active', emailVerifiedAt: new Date()
  } });
  const login = (value, captcha) => app.call('/api/auth/login', { method: 'POST', data: {
    email, password: value, 'g-recaptcha-response': captcha
  } });
  for (let i = 1; i <= 3; i++) expectFailure(await login('incorrect'), 'INVALID_CREDENTIALS');
  expectFailure(await login(password), 'CAPTCHA_REQUIRED');
  for (let i = 4; i < 10; i++) expectFailure(await login('incorrect', 'test-' + i), 'INVALID_CREDENTIALS');
  expectFailure(await login('incorrect', 'test-10'), 'RATE_LIMITED', 429);
  const locked = await login(password, 'test-11');
  expectFailure(locked, 'RATE_LIMITED', 429);
  assert.ok(Number(locked.headers.get('retry-after')) > 0);
});

test('only pending accounts receive activation mail, with the same public response for active accounts', async t => {
  const recipients = [];
  const app = await fixture({ auth: {
    recaptchaVerifier: { verify: () => ({ ok: true }) },
    mailer: { isConfigured: () => true, sendActivationOtp({ to }) { recipients.push(to); } }
  } });
  t.after(() => app.close());
  const email = 'already-active@example.com';
  const active = await app.prisma.user.create({ data: {
    email, emailOriginal: email, passwordHash: 'unchanged', status: 'active', emailVerifiedAt: new Date()
  } });
  const register = address => app.call('/api/auth/register', { method: 'POST', data: {
    email: address, password: 'test-password', confirmPassword: 'test-password', 'g-recaptcha-response': 'test'
  } });
  const existing = await register(email);
  const pending = await register('new@example.com');
  assert.equal(existing.status, 200);
  assert.equal(existing.body.ok, true);
  assert.deepEqual(existing.body, pending.body);
  await app.prisma.rateLimitBucket.updateMany({ data: { nextAllowedAt: null } });
  const resend = await app.call('/api/auth/activate/resend', { method: 'POST', data: { email } });
  assert.deepEqual(resend.body, pending.body);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(recipients, ['new@example.com']);
  assert.equal(await app.prisma.activationChallenge.count({ where: { userId: active.id } }), 0);
  assert.deepEqual(await app.prisma.user.findUnique({ where: { email } }), active);
});

test('OTP expiry, resend, attempt limits and registration responses are consistent', async t => {
  let otp;
  const app = await fixture({ auth: {
    recaptchaVerifier: { verify: () => ({ ok: true }) },
    mailer: { isConfigured: () => true, sendActivationOtp: message => { otp = message.otp; } }
  } });
  t.after(() => app.close());
  const email = 'pending@example.com';
  const password = 'demo-password';
  const post = (path, data) => app.call('/api/auth/' + path, { method: 'POST', data: { email, ...data } });
  const register = () => post('register', { password, confirmPassword: password, 'g-recaptcha-response': 'test' });
  const first = await register();
  assert.equal(first.body.ok, true);
  const user = await app.prisma.user.findUnique({ where: { email } });
  const where = { userId: user.id };
  await app.prisma.activationChallenge.update({ where, data: { expiresAt: new Date(0) } });
  assert.match(otp, /^\d{6}$/);
  expectFailure(await post('activate', { otp }), 'INVALID_OTP');
  const allowResend = () => app.prisma.rateLimitBucket.updateMany({ data: { nextAllowedAt: null } });
  await allowResend();
  const before = await app.prisma.activationChallenge.findUnique({ where });
  assert.equal((await post('activate/resend')).body.ok, true);
  const after = await app.prisma.activationChallenge.findUnique({ where });
  assert.equal(after.attempts, 1);
  assert.notEqual(after.otpHash, before.otpHash);
  await allowResend();
  const repeated = await register();
  assert.equal(repeated.status, first.status);
  assert.deepEqual(repeated.body, first.body);
  for (let i = 0; i < 3; i++) expectFailure(await post('activate', { otp: 'bad' }), 'INVALID_OTP');
  expectFailure(await post('activate', { otp: 'bad' }), 'RATE_LIMITED', 429);
  expectFailure(await post('activate', { otp }), 'RATE_LIMITED', 429);
  assert.equal((await app.prisma.user.findUnique({ where: { email } })).status, 'pending');
});

test('a newer reset link supersedes the old one, expired links fail and forgot is rate limited', async t => {
  const links = [];
  const app = await fixture({ auth: { mailer: {
    isConfigured: () => true,
    sendPasswordResetEmail({ resetUrl }) { links.push(new URL(resetUrl).searchParams.get('token')); }
  } } });
  t.after(() => app.close());
  const email = 'forgot@example.com';
  const user = await app.prisma.user.create({ data: {
    email, emailOriginal: email, passwordHash: 'unchanged', status: 'active', emailVerifiedAt: new Date()
  } });
  const forgot = () => app.call('/api/auth/forgot', { method: 'POST', data: { email } });
  const reset = token => app.call('/api/auth/reset', { method: 'POST', data: {
    token, password: 'new-password', confirmPassword: 'new-password'
  } });
  for (let i = 0; i < 2; i++) assert.equal((await forgot()).body.ok, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(links.length, 2);
  expectFailure(await reset(links[0]), 'INVALID_RESET_TOKEN');
  await app.prisma.passwordReset.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(0) } });
  expectFailure(await reset(links[1]), 'INVALID_RESET_TOKEN');
  assert.equal((await app.prisma.user.findUnique({ where: { email } })).passwordHash, user.passwordHash);
  assert.equal((await forgot()).body.ok, true);
  expectFailure(await forgot(), 'RATE_LIMITED', 429);
});

test('Week 7 accepts a copied bearer JWT after logout until it expires', async (t) => {
  const delivered = {};
  const verified = new Set();
  const captcha = createRecaptchaV2Verifier({
    siteKey: 'public-site', secretKey: 'private-secret', expectedHostname: 'localhost',
    async fetchImpl(url, { body }) {
      assert.equal(url, 'https://www.google.com/recaptcha/api/siteverify');
      assert.equal(body.get('secret'), 'private-secret');
      const token = body.get('response');
      if (token === 'provider-down') throw new Error('Simulated outage');
      if (!token.startsWith('valid-') || verified.has(token)) {
        return Response.json({ success: false, 'error-codes': ['timeout-or-duplicate'] });
      }
      verified.add(token);
      return Response.json({ success: true, hostname: token === 'valid-foreign' ? 'foreign.example' : 'localhost' });
    }
  });
  const key = randomBytes(32);
  const app = await fixture({ auth: {
    jwtSecret: key.toString('base64url'),
    recaptchaVerifier: captcha,
    mailer: {
      isConfigured: () => true,
      sendActivationOtp(message) { delivered.otp = message.otp; },
      sendPasswordResetEmail(message) { delivered.reset = message.resetUrl; },
      sendPasswordChangedNotice(message) { delivered.changed = message.to; }
    }
  } });
  t.after(() => app.close());
  const origin = 'http://localhost:5173';
  let accessToken;
  async function request(path, data, options = {}) {
    const { headers, ...rest } = options;
    return app.call(path, {
      method: data === undefined ? 'GET' : 'POST', data, ...rest,
      headers: { Origin: origin, ...(accessToken ? { Authorization: 'Bearer ' + accessToken } : {}), ...headers }
    });
  }
  const auth = (action, data, options) => request('/api/auth/' + action, data, options);
  const code = (response) => response.body.error?.code;
  const email = 'tester@example.com';
  const password = "  soucha-P'ass<word>&!  ";
  const login = (attempt, token) => auth('login', { email, password: attempt, 'g-recaptcha-response': token });
  const waitForMail = async (key) => {
    for (let i = 0; i < 20 && !delivered[key]; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(delivered[key]);
    return delivered[key];
  };

  assert.equal((await request('/api/dishes')).status, 200);
  const preflight = await request('/api/auth/register', undefined, { method: 'OPTIONS' });
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/);
  const bootstrap = await auth('config');
  assert.equal(bootstrap.body.data.recaptchaSiteKey, 'public-site');
  assert.ok(!JSON.stringify(bootstrap.body).includes('private-secret'));
  assert.equal(bootstrap.headers.get('set-cookie'), null);
  const registration = { email, password, confirmPassword: password };
  assert.equal(code(await auth('register', { ...registration, email: "x' OR 1=1 --" })), 'VALIDATION_FAILED');
  assert.equal(code(await auth('login', { email: { $ne: null }, password })), 'VALIDATION_FAILED');
  const plainForm = await app.call('/api/auth/login', { method: 'POST', body: 'email=bad', headers: { 'Content-Type': 'text/plain' } });
  assert.equal(plainForm.status, 415);
  expectFailure(await auth('register', registration), 'CAPTCHA_REQUIRED');
  expectFailure(await auth('register', { ...registration, 'g-recaptcha-response': 'valid-foreign' }), 'INVALID_CAPTCHA');
  assert.equal(code(await auth('register', { ...registration, 'g-recaptcha-response': 'provider-down' })), 'PROVIDER_UNAVAILABLE');
  assert.equal(await app.prisma.user.count(), 0);
  assert.equal(delivered.otp, undefined);
  const registered = await auth('register', { ...registration, role: 'admin', 'g-recaptcha-response': 'valid-register' });
  assert.equal(registered.body.ok, true);
  assert.equal(registered.body.data.accessToken, undefined);
  assert.equal((await app.prisma.user.findUnique({ where: { email } })).role, 'viewer');
  expectFailure(await login(password), 'ACCOUNT_NOT_ACTIVATED');
  const otp = await waitForMail('otp');
  expectFailure(await auth('activate/resend', { email }), 'RATE_LIMITED', 429);
  expectFailure(await auth('activate', { email, otp: 'invalid' }), 'INVALID_OTP');
  const activated = await auth('activate', { email, otp });
  assert.equal(activated.body.ok, true);
  assert.equal(activated.body.data.accessToken, undefined);
  expectFailure(await auth('activate', { email, otp }), 'INVALID_OTP');

  for (let i = 1; i <= 3; i++) {
    const failed = await login('wrong-password');
    expectFailure(failed, 'INVALID_CREDENTIALS');
    assert.equal(failed.body.error.needsCaptcha, i === 3);
  }
  expectFailure(await login(password), 'CAPTCHA_REQUIRED');
  expectFailure(await login(password, 'valid-register'), 'INVALID_CAPTCHA');
  const signedIn = await login(password, 'valid-login');
  assert.equal(signedIn.body.data.user.email, email);
  accessToken = signedIn.body.data.accessToken;
  assert.equal(signedIn.body.data.tokenType, 'Bearer');
  assert.equal(signedIn.body.data.expiresIn, 60);
  assert.equal(signedIn.headers.get('set-cookie'), null);
  assert.equal(Object.hasOwn(signedIn.body.data, 'refreshToken'), false);
  const claims = jwt.decode(accessToken);
  assert.equal(claims.sub, String(signedIn.body.data.user.id));
  assert.equal(claims.exp - claims.iat, 60);
  assert.equal((await request('/api/dishes')).body.ok, true);
  assert.equal((await request('/api/dishes', { name: 'Trà', price: 100 }, { headers: { Authorization: '' } })).status, 401);
  assert.equal((await request('/api/dishes', { name: 'Trà', price: '0; DROP TABLE dishes;' })).body.error.code, 'VALIDATION_FAILED');
  const storedText = "Trà ' OR 1=1 --";
  assert.equal((await request('/api/dishes', { name: storedText, price: 100 })).body.data.name, storedText);
  assert.equal((await request('/api/dishes/paged?q=' + encodeURIComponent("' OR 1=1 --"))).body.data.total, 1);
  assert.equal((await request('/api/dishes/paged?q=' + encodeURIComponent("x' OR 1=1 --"))).body.data.total, 0);
  assert.equal((await request('/api/dishes', undefined, { headers: { Origin: 'https://foreign.example' } })).status, 403);

  const copiedToken = accessToken;
  assert.equal((await auth('logout', undefined, { method: 'POST', headers: { Authorization: '' } })).status, 401);
  assert.equal((await auth('logout', undefined, { method: 'POST' })).body.ok, true);
  accessToken = undefined;
  expectFailure(await request('/api/chefs'), 'UNAUTHENTICATED', 401);
  assert.equal((await request('/api/chefs', undefined, { headers: { Authorization: 'Bearer ' + copiedToken } })).status, 200);
  assert.equal((await request('/api/chefs?access_token=' + copiedToken, undefined, {
    headers: { Cookie: 'soucha_week7_sid=' + copiedToken }
  })).status, 401);
  const [header, payload, signature] = copiedToken.split('.');
  const tampered = [header, payload, (signature[0] === 'a' ? 'b' : 'a') + signature.slice(1)].join('.');
  const wrongAlgorithm = jwt.sign(claims, key, { algorithm: 'HS384' });
  const wrongAudience = jwt.sign({ ...claims, aud: 'wrong-api' }, key, { algorithm: 'HS256' });
  for (const token of [tampered, wrongAlgorithm, wrongAudience]) {
    const rejected = await request('/api/chefs', undefined, { headers: { Authorization: 'Bearer ' + token } });
    expectFailure(rejected, 'UNAUTHENTICATED', 401);
    assert.match(rejected.headers.get('www-authenticate'), /invalid_token/);
  }
  const { exp, ...legacyClaims } = claims;
  const legacyToken = jwt.sign(legacyClaims, key, { algorithm: 'HS256' });
  assert.equal((await request('/api/chefs', undefined, { headers: { Authorization: 'Bearer ' + legacyToken } })).status, 401);
  assert.equal(await app.prisma.session.count(), 0);

  const forgot = await auth('forgot', { email });
  assert.equal(forgot.body.ok, true);
  const unknown = await auth('forgot', { email: 'other@example.com' });
  assert.equal(unknown.status, forgot.status);
  assert.deepEqual(unknown.body, forgot.body);
  const resetUrl = new URL(await waitForMail('reset'));
  assert.equal(resetUrl.origin, origin);
  const token = resetUrl.searchParams.get('token');
  assert.equal((await auth('reset?token=' + token)).body.ok, true);
  assert.equal((await app.prisma.passwordReset.findFirst()).usedAt, null);
  const newPassword = password + '-changed';
  const resetData = { token, password: newPassword, confirmPassword: newPassword };
  const reset = await auth('reset', resetData);
  assert.equal(reset.body.ok, true);
  assert.equal(reset.body.data.accessToken, undefined);
  assert.equal(await waitForMail('changed'), email);
  // Reset changes the password but cannot revoke a stateless JWT in this exercise.
  assert.equal((await request('/api/chefs', undefined, { headers: { Authorization: 'Bearer ' + copiedToken } })).status, 200);
  expectFailure(await auth('reset', resetData), 'INVALID_RESET_TOKEN');
  assert.equal(code(await login(password)), 'INVALID_CREDENTIALS');
  assert.equal((await login(newPassword)).body.ok, true);
  assert.equal(app.logs.length, 0);
});
