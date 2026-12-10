// Tela "Meus dados": dados pessoais e troca de senha
(function () {
  const profileForm = document.getElementById('profileForm');
  const passwordForm = document.getElementById('passwordForm');
  if (!profileForm || !passwordForm) return;
  const value = (id) => document.getElementById(id).value;
  wirePhoneMask(document.getElementById('phone'));

  profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const restore = busy(profileForm.querySelector('[type="submit"]'), 'Salvando…');
    try {
      const { message } = await api('/profile/update-profile', {
        method: 'POST',
        body: { fullName: value('fullName'), nickname: value('nickname'), phone: value('phone'), email: value('email') },
      });
      flashNext(message);
      location.reload();
    } catch (err) {
      showToast(err.message, 'error');
      restore();
    }
  });

  passwordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const restore = busy(passwordForm.querySelector('[type="submit"]'), 'Salvando…');
    try {
      const { message } = await api('/profile/change-password', {
        method: 'POST',
        body: { currentPassword: value('currentPassword'), newPassword: value('newPassword') },
      });
      showToast(message);
      passwordForm.reset();
    } catch (err) {
      showToast('Erro ao mudar senha: ' + err.message, 'error');
    } finally {
      restore();
    }
  });
})();
