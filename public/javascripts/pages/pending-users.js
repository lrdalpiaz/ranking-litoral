// Moderação de novos cadastros (admin)
(function () {
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-moderate]');
    if (!btn) return;
    const action = btn.dataset.moderate;
    const userId = btn.dataset.userId;
    if (!confirm(`Tem certeza que deseja ${action === 'approve' ? 'ACEITAR' : 'RECUSAR'} este cadastro?`)) return;

    try {
      const { message } = await api('/registration/admin/user-moderation', { method: 'POST', body: { userId, action } });
      showToast(message);
      const card = document.getElementById(`user-card-${userId}`);
      if (!card) return;
      card.classList.add('is-removing');
      setTimeout(() => {
        card.remove();
        // Lista vazia: recarrega para mostrar a mensagem de "nenhum pendente"
        if (!document.querySelector('[id^="user-card-"]')) location.reload();
      }, 300);
    } catch (err) {
      showToast('Erro: ' + err.message, 'error');
    }
  });
})();
