import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatFirebaseAuthError,
  isJsonResponse,
  resolveFirebaseConfig,
} from './firebaseErrors';

const BUNDLED = {
  apiKey: 'demo-key',
  authDomain: 'demo.firebaseapp.com',
  projectId: 'demo-project',
  appId: '1:123:web:abc',
};

test('resolveFirebaseConfig uses bundled config and applies env overrides', () => {
  const res1 = resolveFirebaseConfig(BUNDLED, {});
  assert.equal(res1.error, null);
  assert.equal(res1.config?.projectId, 'demo-project');

  const res2 = resolveFirebaseConfig(BUNDLED, {
    VITE_FIREBASE_PROJECT_ID: 'custom-proj',
    VITE_FIREBASE_AUTH_DOMAIN: 'custom-proj.firebaseapp.com',
  });
  assert.equal(res2.error, null);
  assert.equal(res2.config?.projectId, 'custom-proj');
  assert.equal(res2.config?.authDomain, 'custom-proj.firebaseapp.com');
  assert.equal(res2.config?.apiKey, 'demo-key');
});

test('resolveFirebaseConfig reports missing required fields without crashing', () => {
  const res = resolveFirebaseConfig({ projectId: 'only-id' }, {});
  assert.equal(res.config, null);
  assert.ok(res.error?.includes('apiKey'));
  assert.ok(res.error?.includes('authDomain'));
  assert.ok(res.error?.includes('appId'));
});

test('formatFirebaseAuthError explains unauthorized-domain with exact hostname and console link', () => {
  const formatted = formatFirebaseAuthError(
    { code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' },
    'my-school.github.io',
    'gen-lang-client-0605715237',
  );
  assert.equal(formatted.code, 'auth/unauthorized-domain');
  assert.equal(formatted.unauthorizedHostname, 'my-school.github.io');
  assert.ok(formatted.message.includes('my-school.github.io'));
  assert.ok(formatted.message.includes('Authorized domains'));
  assert.ok(formatted.consoleUrl?.includes('gen-lang-client-0605715237'));
});

test('formatFirebaseAuthError maps popup, provider, and config errors clearly', () => {
  assert.ok(
    formatFirebaseAuthError({ code: 'auth/popup-blocked' }, 'localhost').message.includes(
      'blocked',
    ),
  );
  assert.ok(
    formatFirebaseAuthError({ code: 'auth/operation-not-allowed' }, 'localhost').message.includes(
      'disabled',
    ),
  );
  assert.ok(
    formatFirebaseAuthError({ code: 'auth/invalid-api-key' }, 'localhost').message.includes(
      'API key',
    ),
  );
  assert.equal(
    formatFirebaseAuthError(new Error('Missing token'), 'localhost').message,
    'Google sign-in failed: Missing token',
  );
});

test('isJsonResponse identifies JSON vs HTML static fallback responses', () => {
  assert.equal(isJsonResponse('application/json; charset=utf-8'), true);
  assert.equal(isJsonResponse('text/html; charset=utf-8'), false);
  assert.equal(isJsonResponse(null), false);
});
