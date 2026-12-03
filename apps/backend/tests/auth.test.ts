import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, signAuthToken, verifyAuthToken } from '../src/auth.js';

test('hashPassword and verifyPassword validate scrypt hashes safely', () => {
  const hash = hashPassword('MySecretPass123!');
  assert.ok(hash.includes(':'));
  assert.equal(verifyPassword('MySecretPass123!', hash), true);
  assert.equal(verifyPassword('WrongPassword', hash), false);
  assert.equal(verifyPassword('MySecretPass123!', 'malformed'), false);
});

test('signAuthToken and verifyAuthToken round-trip parent & child claims', async () => {
  const token = await signAuthToken({
    sub: 'user-1',
    familyId: 'fam-1',
    role: 'child',
    deviceId: 'dev-1',
    name: 'Aarav Phone',
  });
  const decoded = await verifyAuthToken(token);
  assert.equal(decoded.sub, 'user-1');
  assert.equal(decoded.familyId, 'fam-1');
  assert.equal(decoded.role, 'child');
  assert.equal(decoded.deviceId, 'dev-1');
});
