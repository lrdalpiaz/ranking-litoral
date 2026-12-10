// Tela de cadastro público
(function () {
  const form = document.getElementById('registerForm');
  if (!form) return;
  const value = (id) => document.getElementById(id).value;
  wirePhoneMask(document.getElementById('phone'));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const restore = busy(form.querySelector('[type="submit"]'), 'Enviando…');
    try {
      const { message } = await api('/registration/submit', {
        method: 'POST',
        body: { fullName: value('fullName'), nickname: value('nickname'), phone: value('phone'), email: value('email'), password: value('password') },
      });
      flashNext(message);
      window.location.href = '/login';
    } catch (err) {
      showToast(err.message, 'error');
      restore();
    }
  });
})();
