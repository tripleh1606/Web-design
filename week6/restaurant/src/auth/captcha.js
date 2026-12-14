const { createRecaptchaV2Verifier } = require('./recaptcha-v2');
const { resolveAuthConfig } = require('./config');

function createRecaptchaVerifier(config = process.env, fetchImpl = globalThis.fetch) {
  const resolved = config.appBaseUrl ? config : resolveAuthConfig({}, config);
  let hostname = '';
  try { hostname = new URL(resolved.appBaseUrl).hostname; } catch {}
  const verifier = createRecaptchaV2Verifier({
    siteKey: resolved.recaptchaSiteKey || '', secretKey: resolved.recaptchaSecretKey || '',
    expectedHostname: hostname, fetchImpl
  });
  const loginVerifier = resolved.loginRecaptchaSiteKey ? createRecaptchaV2Verifier({
    siteKey: resolved.loginRecaptchaSiteKey, secretKey: resolved.loginRecaptchaSecretKey,
    expectedHostname: hostname, fetchImpl
  }) : verifier;
  return {
    siteKey: verifier.siteKey, isConfigured: verifier.isConfigured,
    async verify(token, purpose) {
      // The server selects the key pair. A shared v2 pair cannot attest the form.
      if (purpose === 'login') return loginVerifier.verify(token);
      if (purpose === 'register') return verifier.verify(token);
      return { ok: false, reason: 'invalid' };
    }
  };
}
module.exports = { createRecaptchaVerifier };
