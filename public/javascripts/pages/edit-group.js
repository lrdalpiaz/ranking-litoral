// Substituição de atletas nos grupos (admin)
(function () {
  const root = document.getElementById('substitution-page');
  if (!root) return;
  const { tournament, cls } = root.dataset;

  const form = document.getElementById('substitutionForm');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const oldPlayerId = document.getElementById('oldPlayerSelect').value;
    const newPlayerId = document.getElementById('newPlayerSelect').value;
    if (oldPlayerId === newPlayerId) {
      showToast('Selecione atletas diferentes: o substituto não pode ser o próprio jogador.', 'error');
      return;
    }
    if (!confirm('Atenção! Esta ação troca o jogador antigo pelo novo em todas as partidas PENDENTES desta classe. Deseja prosseguir?')) return;

    const restore = busy(form.querySelector('[type="submit"]'), 'Substituindo…');
    try {
      const { message } = await api('/group/admin/substitute-player', {
        method: 'POST',
        body: { tournamentId: tournament, className: cls, oldPlayerId, newPlayerId },
      });
      flashNext(message);
      location.reload(); // recarrega para atualizar as listas
    } catch (err) {
      showToast('Erro ao substituir: ' + err.message, 'error');
      restore();
    }
  });
})();
