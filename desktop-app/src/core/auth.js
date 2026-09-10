const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MIN_PASSWORD_LENGTH = 4;
const RECOVERY_CODE_TTL_MS = 10 * 60 * 1000;

class PasswordManager {
  constructor({ filePath, safeStorage, fileSystem = fs, recoveryFilePath = `${filePath}.recovery` }) {
    this.filePath = filePath;
    this.safeStorage = safeStorage;
    this.fileSystem = fileSystem;
    this.recoveryFilePath = recoveryFilePath;
  }

  isConfigured() {
    return this.fileSystem.existsSync(this.filePath);
  }

  setPassword(password) {
    this.validatePassword(password);
    this.fileSystem.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const encrypted = this.safeStorage.encryptString(password);
    this.fileSystem.writeFileSync(this.filePath, JSON.stringify({ version: 1, password: encrypted }), { mode: 0o600 });
  }

  verifyPassword(password) {
    if (!this.isConfigured()) return false;
    try {
      const stored = JSON.parse(this.fileSystem.readFileSync(this.filePath, 'utf8'));
      return this.safeStorage.decryptString(Buffer.from(stored.password.data)) === password;
    } catch {
      return false;
    }
  }

  changePassword(currentPassword, nextPassword) {
    if (!this.verifyPassword(currentPassword)) throw new Error('รหัสผ่านเดิมไม่ถูกต้อง');
    this.setPassword(nextPassword);
  }

  createRecoveryCode({ now = Date.now(), randomBytes = crypto.randomBytes } = {}) {
    if (!this.isConfigured()) throw new Error('ยังไม่ได้ตั้งรหัสผ่าน');
    const code = String(randomBytes(4).readUInt32BE(0) % 100000000).padStart(8, '0');
    this.fileSystem.writeFileSync(this.recoveryFilePath, JSON.stringify({
      hash: this.hashRecoveryCode(code),
      expiresAt: now + RECOVERY_CODE_TTL_MS
    }), { mode: 0o600 });
    return code;
  }

  resetWithRecoveryCode(code, nextPassword, now = Date.now()) {
    if (!this.fileSystem.existsSync(this.recoveryFilePath)) return false;
    try {
      const recovery = JSON.parse(this.fileSystem.readFileSync(this.recoveryFilePath, 'utf8'));
      const valid = recovery.expiresAt >= now && recovery.hash === this.hashRecoveryCode(code);
      if (!valid) return false;
      this.setPassword(nextPassword);
      this.fileSystem.rmSync(this.recoveryFilePath, { force: true });
      return true;
    } catch {
      return false;
    }
  }

  hashRecoveryCode(code) {
    return crypto.createHash('sha256').update(String(code)).digest('hex');
  }

  validatePassword(password) {
    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`);
    }
  }
}

module.exports = { PasswordManager, MIN_PASSWORD_LENGTH, RECOVERY_CODE_TTL_MS };
