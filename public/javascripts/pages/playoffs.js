// Chave de playoffs: botão do admin que preenche as vagas com os classificados
(function () {
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-sync-playoffs]');
    if (!btn) return;
    if (!confirm('Confirmar cálculo automático da Fase de Grupos e preenchimento dos atletas das Quartas de Final?')) return;
    const restore = busy(btn, 'Atualizando…');
    try {
      const { message } = await api(`/playoffs/lock-groups/${encodeURIComponent(btn.dataset.syncPlayoffs)}`, { method: 'POST' });
      flashNext(message);
      window.location.reload();
    } catch (err) {
      showToast('Erro: ' + err.message, 'error');
      restore();
    }
  });
})();
