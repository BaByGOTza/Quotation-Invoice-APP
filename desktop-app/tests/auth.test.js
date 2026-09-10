const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PasswordManager } = require('../src/core/auth');

function createManager() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'quotation-auth-'));
  const filePath = path.join(directory, 'password.json');
  const safeStorage = {
    encryptString: value => Buffer.from(value, 'utf8'),
    decryptString: value => Buffer.from(value).toString('utf8')
  };
  return { manager: new PasswordManager({ filePath, safeStorage }), directory };
}

test('reports when no application password has been configured', () => {
  const { manager } = createManager();

  assert.equal(manager.isConfigured(), false);
  assert.equal(manager.verifyPassword('anything'), false);
});

test('stores and verifies the configured application password', () => {
  const { manager } = createManager();

  manager.setPassword('secret-123');

  assert.equal(manager.isConfigured(), true);
  assert.equal(manager.verifyPassword('secret-123'), true);
  assert.equal(manager.verifyPassword('wrong-password'), false);
});

test('rejects a password change when the current password is wrong', () => {
  const { manager } = createManager();
  manager.setPassword('secret-123');

  assert.throws(() => manager.changePassword('wrong-password', 'new-secret'), /รหัสผ่านเดิมไม่ถูกต้อง/);
  assert.equal(manager.verifyPassword('secret-123'), true);
});

test('resets the password with a one-time recovery code', () => {
  const { manager } = createManager();
  manager.setPassword('secret-123');

  const code = manager.createRecoveryCode({ now: 1000, randomBytes: () => Buffer.from([0, 0, 0, 42]) });

  assert.equal(manager.resetWithRecoveryCode(code, 'new-secret', 1000), true);
  assert.equal(manager.verifyPassword('new-secret'), true);
  assert.equal(manager.resetWithRecoveryCode(code, 'another-secret', 1000), false);
});

test('rejects an expired recovery code', () => {
  const { manager } = createManager();
  manager.setPassword('secret-123');

  const code = manager.createRecoveryCode({ now: 1000, randomBytes: () => Buffer.from([0, 0, 0, 42]) });

  assert.equal(manager.resetWithRecoveryCode(code, 'new-secret', 1000 + 10 * 60 * 1000 + 1), false);
  assert.equal(manager.verifyPassword('secret-123'), true);
});
