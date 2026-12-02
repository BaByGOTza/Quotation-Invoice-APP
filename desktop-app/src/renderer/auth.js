const authScreen = document.getElementById('authScreen');
const appShell = document.querySelector('.shell');
const authForm = document.getElementById('authForm');
const authPassword = document.getElementById('authPassword');
const authConfirmPassword = document.getElementById('authConfirmPassword');
const authConfirmLabel = document.getElementById('authConfirmLabel');
const authIntro = document.getElementById('authIntro');
const authStatus = document.getElementById('authStatus');
const authSubmit = document.getElementById('authSubmit');
const forgotPassword = document.getElementById('forgotPassword');

function showAuthError(message) {
  authStatus.textContent = message;
  authPassword.focus();
}

async function authenticate() {
  const status = await window.quotationApp.getAuthStatus();
  if (status.devMode) {
    authScreen.hidden = true;
    appShell.hidden = false;
    document.dispatchEvent(new Event('app-authenticated'));
    return;
  }
  const isSetup = !status.configured;
  authIntro.textContent = isSetup ? 'ตั้งรหัสผ่านเพื่อป้องกันข้อมูลในแอป' : 'กรอกรหัสผ่านเพื่อเข้าใช้งานแอป';
  authConfirmLabel.hidden = !isSetup;
  authPassword.autocomplete = isSetup ? 'new-password' : 'current-password';
  authSubmit.textContent = isSetup ? 'ตั้งรหัสผ่าน' : 'เข้าสู่แอป';

  forgotPassword.hidden = isSetup;
  authForm.addEventListener('submit', async event => {
    event.preventDefault();
    authStatus.textContent = '';
    const password = authPassword.value;
    if (isSetup && password !== authConfirmPassword.value) {
      showAuthError('รหัสผ่านยืนยันไม่ตรงกัน');
      return;
    }
    try {
      if (isSetup) await window.quotationApp.setupPassword(password);
      else await window.quotationApp.unlockApp(password);
      authScreen.hidden = true;
      appShell.hidden = false;
      document.dispatchEvent(new Event('app-authenticated'));
    } catch (error) {
      showAuthError(error.message || 'ไม่สามารถเข้าสู่แอปได้');
      authPassword.value = '';
      authConfirmPassword.value = '';
    }
  });
  authPassword.focus();
}

function ensureRecoveryModal() {
  if (document.getElementById('recoveryModal')) return;
  document.body.insertAdjacentHTML('beforeend', '<div id="recoveryModal" class="modal password-modal" hidden><div class="modal-backdrop" data-close-recovery></div><section class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="recoveryTitle"><div class="modal-header"><div><span class="eyebrow">ACCOUNT RECOVERY</span><h3 id="recoveryTitle">กู้คืนรหัสผ่าน</h3></div><button id="closeRecovery" class="modal-close" type="button" aria-label="ปิด">×</button></div><p class="modal-help">ระบบจะส่งรหัสกู้คืน 8 หลักไปยังอีเมลที่ตั้งค่าไว้ รหัสมีอายุ 10 นาที</p><button id="requestRecovery" type="button">ส่งรหัสกู้คืนทางอีเมล</button><form id="recoveryForm" hidden><label>รหัสกู้คืน<input id="recoveryCode" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required></label><label>รหัสผ่านใหม่<input id="recoveryPassword" type="password" minlength="4" autocomplete="new-password" required></label><label>ยืนยันรหัสผ่านใหม่<input id="recoveryConfirmation" type="password" minlength="4" autocomplete="new-password" required></label><div class="modal-actions"><button class="button-secondary" id="cancelRecovery" type="button">ยกเลิก</button><button type="submit">ตั้งรหัสผ่านใหม่</button></div></form><p id="recoveryStatus" class="modal-status" role="alert"></p></section></div>');
  const modal = document.getElementById('recoveryModal');
  const close = () => { modal.hidden = true; document.getElementById('recoveryForm').reset(); document.getElementById('recoveryForm').hidden = true; document.getElementById('requestRecovery').disabled = false; document.getElementById('recoveryStatus').textContent = ''; };
  document.getElementById('closeRecovery').addEventListener('click', close);
  document.getElementById('cancelRecovery').addEventListener('click', close);
  modal.addEventListener('click', event => { if (event.target.dataset.closeRecovery !== undefined) close(); });
  document.getElementById('requestRecovery').addEventListener('click', async event => {
    const status = document.getElementById('recoveryStatus');
    event.currentTarget.disabled = true;
    status.textContent = 'กำลังส่งรหัสกู้คืน...';
    try {
      await window.quotationApp.requestPasswordRecovery();
      document.getElementById('recoveryForm').hidden = false;
      status.textContent = 'ส่งรหัสแล้ว กรุณาตรวจสอบอีเมล';
      document.getElementById('recoveryCode').focus();
    } catch (error) {
      event.currentTarget.disabled = false;
      status.textContent = error.message || 'ส่งรหัสกู้คืนไม่สำเร็จ';
    }
  });
  document.getElementById('recoveryForm').addEventListener('submit', async event => {
    event.preventDefault();
    const status = document.getElementById('recoveryStatus');
    const nextPassword = document.getElementById('recoveryPassword').value;
    if (nextPassword !== document.getElementById('recoveryConfirmation').value) { status.textContent = 'รหัสผ่านใหม่ไม่ตรงกัน'; return; }
    try {
      await window.quotationApp.resetPasswordWithRecoveryCode(document.getElementById('recoveryCode').value, nextPassword);
      close();
      authIntro.textContent = 'ตั้งรหัสผ่านใหม่แล้ว กรุณาเข้าสู่แอป';
      authPassword.value = '';
      authPassword.focus();
      authStatus.textContent = 'ตั้งรหัสผ่านใหม่เรียบร้อยแล้ว';
    } catch (error) {
      status.textContent = error.message || 'ตั้งรหัสผ่านใหม่ไม่สำเร็จ';
    }
  });
}

function ensureChangePasswordModal() {
  if (document.getElementById('changePasswordModal')) return;
  document.body.insertAdjacentHTML('beforeend', '<div id="changePasswordModal" class="modal password-modal" hidden><div class="modal-backdrop" data-close-password-modal></div><section class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="changePasswordTitle"><div class="modal-header"><div><span class="eyebrow">SECURITY</span><h3 id="changePasswordTitle">เปลี่ยนรหัสผ่าน</h3></div><button id="closeChangePassword" class="modal-close" type="button" aria-label="ปิด">×</button></div><p class="modal-help">กำหนดรหัสผ่านใหม่อย่างน้อย 4 ตัวอักษร</p><form id="changePasswordForm"><label>รหัสผ่านเดิม<input id="currentPassword" type="password" autocomplete="current-password" required></label><label>รหัสผ่านใหม่<input id="nextPassword" type="password" minlength="4" autocomplete="new-password" required></label><label>ยืนยันรหัสผ่านใหม่<input id="confirmNextPassword" type="password" minlength="4" autocomplete="new-password" required></label><p id="changePasswordStatus" class="modal-status" role="alert"></p><div class="modal-actions"><button id="cancelChangePassword" class="button-secondary" type="button">ยกเลิก</button><button type="submit">บันทึกรหัสผ่าน</button></div></form></section></div>');
  const modal = document.getElementById('changePasswordModal');
  const close = () => { modal.hidden = true; document.getElementById('changePasswordForm').reset(); document.getElementById('changePasswordStatus').textContent = ''; };
  document.getElementById('closeChangePassword').addEventListener('click', close);
  document.getElementById('cancelChangePassword').addEventListener('click', close);
  modal.addEventListener('click', event => { if (event.target.dataset.closePasswordModal !== undefined) close(); });
  document.getElementById('changePasswordForm').addEventListener('submit', async event => {
    event.preventDefault();
    const status = document.getElementById('changePasswordStatus');
    const nextPassword = document.getElementById('nextPassword').value;
    if (nextPassword !== document.getElementById('confirmNextPassword').value) { status.textContent = 'รหัสผ่านใหม่ไม่ตรงกัน'; return; }
    try {
      await window.quotationApp.changePassword(document.getElementById('currentPassword').value, nextPassword);
      close();
      showToast('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว');
    } catch (error) {
      status.textContent = error.message || 'เปลี่ยนรหัสผ่านไม่สำเร็จ';
    }
  });
}

document.getElementById('changePassword').addEventListener('click', () => {
  ensureChangePasswordModal();
  const modal = document.getElementById('changePasswordModal');
  modal.hidden = false;
  document.getElementById('currentPassword').focus();
});

forgotPassword.addEventListener('click', () => {
  ensureRecoveryModal();
  document.getElementById('recoveryModal').hidden = false;
  document.getElementById('requestRecovery').focus();
});

authenticate().catch(error => showAuthError(error.message || 'ไม่สามารถตรวจสอบสถานะรหัสผ่านได้'));
