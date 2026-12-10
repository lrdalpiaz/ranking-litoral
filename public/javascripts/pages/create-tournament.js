// Nova temporada (admin): grupos por classe com busca de jogadores (Tom Select)
(function () {
  const form = document.getElementById('tournament-form');
  if (!form) return;
  const allPlayers = JSON.parse(document.getElementById('players-data').textContent || '[]');
  const optionsHtml = allPlayers
    .map((p) => `<option value="${escapeHtml(p.email)}">${escapeHtml(p.name)} (${escapeHtml(p.email)})</option>`)
    .join('');

  function updateGroups(cls, count) {
    const container = document.getElementById(`groups-container-${cls}`);
    container.innerHTML = '';
    if (!count) {
      container.innerHTML = '<div class="col-12 text-muted small">Nenhum grupo definido.</div>';
      return;
    }
    for (let i = 1; i <= count; i++) {
      const groupDiv = document.createElement('div');
      groupDiv.className = 'col-md-6 mb-4';
      const selectId = `select-${cls}-${i}`;
      groupDiv.innerHTML = `
        <label class="fw-bold small mb-1" for="${selectId}">Grupo ${i}</label>
        <select id="${selectId}" name="players_${cls}_${i}" multiple placeholder="Busque pelo nome...">${optionsHtml}</select>`;
      container.appendChild(groupDiv);
      // eslint-disable-next-line no-new
      new TomSelect(`#${selectId}`, {
        plugins: ['remove_button'],
        maxItems: 12,
        persist: false,
        create: false,
        allowEmptyOption: true,
        onItemAdd() { this.setTextboxValue(''); this.refreshOptions(); }, // limpa a busca após escolher
      });
    }
  }

  form.addEventListener('change', (e) => {
    const input = e.target.closest('[data-groups-count]');
    if (!input) return;
    const count = Math.max(0, Math.min(8, parseInt(input.value, 10) || 0));
    updateGroups(input.dataset.groupsCount, count);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    // Converte o formulário em objeto (campos repetidos viram lista)
    const data = {};
    new FormData(form).forEach((value, key) => {
      if (!(key in data)) { data[key] = value; return; }
      if (!Array.isArray(data[key])) data[key] = [data[key]];
      data[key].push(value);
    });
    const restore = busy(document.getElementById('btnGenerate'), 'Processando…');
    try {
      await api('/tournaments/create', { method: 'POST', body: data });
      flashNext('Temporada criada!');
      window.location.href = '/matches/pending';
    } catch (err) {
      showToast(err.message, 'error');
      restore();
    }
  });
})();
