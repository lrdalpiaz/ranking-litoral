// Agenda de jogos: monta os cards (no carregamento e ao filtrar), edição inline do placar
// e exportação do boletim semanal. Depende de escape.js (escapeHtml) e scoreRules.js (ScoreRules).
(function () {
  const root = document.getElementById('main-container');
  const list = document.getElementById('matches-list-container');
  if (!root || !list) return;

  const state = {
    matches: new Map(),
    isAdmin: root.dataset.admin === '1',
    adminPhone: root.dataset.adminPhone || '',
    tournamentId: root.dataset.tournament || '',
  };

  const esc = (v) => escapeHtml(v == null ? '' : String(v));
  const playerName = (p, fallback) => (p && p.name) || fallback;
  const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '');

  function whatsappLink(player) {
    if (!player || !player.phone) return '';
    const phone = String(player.phone).replace(/\D/g, '');
    if (!phone) return '';
    const who = player.nickname || player.name || '';
    const text = encodeURIComponent(`Olá ${who}, sou seu adversário no Ranking do tênis. Vamos agendar nosso jogo?`);
    return `<a class="icon-whatsapp" href="https://wa.me/55${phone}?text=${text}" target="_blank" rel="noopener"
              title="Chamar ${esc(who)} no WhatsApp" aria-label="Chamar ${esc(who)} no WhatsApp"><i class="bi bi-whatsapp" aria-hidden="true"></i></a>`;
  }

  // Situação do jogo para o card: classe de cor, rótulo e células de cada jogador
  function view(match) {
    if (!match.played) return { status: 'pending', label: 'Pendente', winner: null, cells: [[], []] };
    const o = ScoreRules.matchOutcome(match);
    if (o.result === 'not_played') return { status: 'not-played', label: 'Não realizado', winner: null, cells: [[], []] };
    if (o.walkover) {
      const woCell = '<span class="set-cell wo">WO</span>';
      return { status: 'wo', label: 'WO', winner: o.winner, cells: o.winner === 'p1' ? [[woCell], []] : [[], [woCell]] };
    }
    if (!o.counted) return { status: 'done', label: 'Finalizado', winner: null, cells: [[], []] };
    const cells = [[], []];
    const sets = [match.set1, match.set2];
    if (o.superTiebreak) sets.push(match.set3);
    sets.forEach((set, i) => {
      const a = Number(set && set.p1) || 0;
      const b = Number(set && set.p2) || 0;
      const tb = i === 2 ? ' tb' : '';
      cells[0].push(`<span class="set-cell${tb}${a > b ? ' won' : ''}">${a}</span>`);
      cells[1].push(`<span class="set-cell${tb}${b > a ? ' won' : ''}">${b}</span>`);
    });
    return { status: 'done', label: 'Finalizado', winner: o.winner, cells };
  }

  // Nome do jogador com link para a página do atleta
  function nameHtml(player, fallback) {
    const name = esc(playerName(player, fallback));
    const id = player && typeof player === 'object' && player._id;
    return id ? `<a class="player-link" href="/atleta/${encodeURIComponent(id)}">${name}</a>` : name;
  }

  function lineHtml(player, fallback, cells, isWinner) {
    return `
      <div class="match-line${isWinner ? ' winner' : ''}">
        <span class="player">${nameHtml(player, fallback)}${isWinner ? '<i class="bi bi-check-circle-fill winner-mark" aria-label="vencedor"></i>' : ''}${whatsappLink(player)}</span>
        <span class="set-cells">${cells.join('')}</span>
      </div>`;
  }

  function cardHtml(match) {
    const v = view(match);
    const action = state.isAdmin
      ? `<button type="button" class="btn btn-sm ${match.played ? 'btn-outline-secondary' : 'btn-success'}" data-action="edit" data-id="${match._id}"
                 aria-label="${match.played ? 'Alterar resultado' : 'Lançar resultado'}">
           <i class="bi ${match.played ? 'bi-pencil-square' : 'bi-plus-lg'}" aria-hidden="true"></i>
           <span class="d-none d-sm-inline ms-1">${match.played ? 'Alterar' : 'Lançar'}</span>
         </button>`
      : '';
    return `
      <article class="match-card status-${v.status}" id="match-${match._id}">
        <div class="match-lines">
          ${lineHtml(match.player1Id, 'Jogador 1', v.cells[0], v.winner === 'p1')}
          ${lineHtml(match.player2Id, 'Jogador 2', v.cells[1], v.winner === 'p2')}
        </div>
        <div class="match-side">
          <span class="match-status">${v.label}</span>
          ${action}
        </div>
      </article>`;
  }

  function weekHeaderHtml(match) {
    const deadline = fmtDate(match.deadline);
    const exportBtn = state.isAdmin
      ? `<span class="btn-export-whatsapp icon-whatsapp" role="button" tabindex="0" data-action="export" data-round="${match.round}"
               data-deadline="${esc(deadline)}" title="Enviar boletim da semana pelo WhatsApp" aria-label="Enviar boletim da semana pelo WhatsApp">
           <i class="bi bi-whatsapp" aria-hidden="true"></i></span>`
      : '';
    return `
      <div class="week-header">
        <h3 class="week-title">Semana ${Number(match.round) || ''}</h3>
        <span class="week-deadline"><i class="bi bi-calendar3 me-1" aria-hidden="true"></i>até ${esc(deadline)}</span>
        ${exportBtn}
      </div>`;
  }

  function render(matches) {
    state.matches = new Map(matches.map((m) => [String(m._id), m]));
    if (!matches.length) {
      list.innerHTML = emptyStateHtml();
      return;
    }
    let round = null;
    let html = '';
    for (const m of matches) {
      if (m.round !== round) { round = m.round; html += weekHeaderHtml(m); }
      html += cardHtml(m);
    }
    list.innerHTML = html;
  }

  function emptyStateHtml() {
    return `
      <div class="empty-state">
        <i class="bi bi-calendar-x" aria-hidden="true"></i>
        <p class="empty-title">Nenhum jogo na Classe ${esc(root.dataset.class)}, Grupo ${esc(root.dataset.group)}</p>
        <p class="empty-hint">Escolha outra classe ou grupo nos filtros acima.</p>
      </div>`;
  }

  function showLoading() {
    list.setAttribute('aria-busy', 'true');
    const card = '<div class="skeleton-card" aria-hidden="true"><div class="sk-line"></div><div class="sk-line short"></div></div>';
    list.innerHTML = `<div class="skeleton-week" aria-hidden="true"></div>${card.repeat(3)}<span class="visually-hidden">Carregando jogos…</span>`;
  }

  function showLoadError(retry) {
    list.innerHTML = `
      <div class="empty-state">
        <i class="bi bi-wifi-off" aria-hidden="true"></i>
        <p class="empty-title">Não foi possível carregar os jogos</p>
        <p class="empty-hint">Verifique a conexão e tente de novo.</p>
        <button type="button" class="btn btn-sm btn-outline-success mt-1" data-retry>Tentar de novo</button>
      </div>`;
    list.querySelector('[data-retry]').addEventListener('click', retry);
  }

  function replaceCard(id) {
    const el = document.getElementById(`match-${id}`);
    if (el) el.outerHTML = cardHtml(state.matches.get(id));
  }

  // ---------- Edição inline ----------
  function currentOutcome(match) {
    if (!match.played) return 'normal';
    const o = ScoreRules.matchOutcome(match);
    if (o.result === 'not_played') return 'not_played';
    return o.walkover ? `wo_${o.winner}` : 'normal';
  }

  function openEditor(id) {
    const match = state.matches.get(id);
    const card = document.getElementById(`match-${id}`);
    if (!match || !card || card.querySelector('.match-editor')) return;
    const outcome = currentOutcome(match);
    const n1 = playerName(match.player1Id, 'Jogador 1');
    const n2 = playerName(match.player2Id, 'Jogador 2');
    const val = (set, p) => (match.played && outcome === 'normal' && match[set] && match[set][p] ? match[set][p] : '');
    const input = (set, p, tb) =>
      `<input type="number" inputmode="numeric" min="0" ${tb ? '' : 'max="7"'} class="${tb ? 'tb' : ''}" data-field="s${set}${p}"
              aria-label="${set === 3 ? 'Tie-breakão' : 'Set ' + set} — ${esc(p === 'p1' ? n1 : n2)}" value="${val('set' + set, p)}">`;
    const opt = (value, label) => `<option value="${value}" ${outcome === value ? 'selected' : ''}>${esc(label)}</option>`;

    card.insertAdjacentHTML('beforeend', `
      <div class="match-editor">
        <select class="form-select form-select-sm mb-3" data-field="outcome" aria-label="Tipo de resultado">
          ${opt('normal', 'Placar do jogo')}
          ${opt('wo_p1', 'WO — vitória de ' + n1)}
          ${opt('wo_p2', 'WO — vitória de ' + n2)}
          ${opt('not_played', 'Não realizado / WO duplo (0x0)')}
        </select>
        <div class="score-grid compact" data-sets>
          <span></span><span class="grid-head">Set 1</span><span class="grid-head">Set 2</span><span class="grid-head tb">Tie-br.</span>
          <span class="grid-player">${esc(n1)}</span>${input(1, 'p1')}${input(2, 'p1')}${input(3, 'p1', true)}
          <span class="grid-player">${esc(n2)}</span>${input(1, 'p2')}${input(2, 'p2')}${input(3, 'p2', true)}
        </div>
        <div class="small text-danger mt-2" data-error role="alert"></div>
        <div class="d-flex gap-2 mt-2">
          <button type="button" class="btn btn-sm btn-success flex-grow-1" data-action="save" data-id="${id}"><i class="bi bi-check-lg me-1" aria-hidden="true"></i>Salvar</button>
          <button type="button" class="btn btn-sm btn-outline-secondary flex-grow-1" data-action="cancel" data-id="${id}">Cancelar</button>
        </div>
      </div>`);
    const editor = card.querySelector('.match-editor');
    card.classList.add('editing');
    editor.querySelector('[data-field="outcome"]').addEventListener('change', () => syncOutcome(editor));
    wireAutoAdvance(editor);
    syncOutcome(editor);
    const first = editor.querySelector('input:not([disabled])');
    if (first) first.focus();
  }

  function syncOutcome(editor) {
    const isScore = editor.querySelector('[data-field="outcome"]').value === 'normal';
    editor.querySelectorAll('[data-sets] input').forEach((i) => { i.disabled = !isScore; });
    editor.querySelector('[data-sets]').classList.toggle('is-disabled', !isScore);
  }

  async function save(id) {
    const card = document.getElementById(`match-${id}`);
    const editor = card.querySelector('.match-editor');
    const field = (k) => editor.querySelector(`[data-field="${k}"]`).value;
    const data = {
      outcome: field('outcome'),
      s1p1: field('s1p1'), s1p2: field('s1p2'),
      s2p1: field('s2p1'), s2p2: field('s2p2'),
      s3p1: field('s3p1'), s3p2: field('s3p2'),
    };
    const errorEl = editor.querySelector('[data-error]');
    const check = ScoreRules.validateResult(data); // o servidor valida de novo
    if (!check.ok) { errorEl.textContent = check.error; return; }
    const saveBtn = editor.querySelector('[data-action="save"]');
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Salvando…';
    const restoreBtn = () => { saveBtn.disabled = false; saveBtn.innerHTML = '<i class="bi bi-check-lg me-1" aria-hidden="true"></i>Salvar'; };
    try {
      const res = await fetch(`/matches/update/${id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) { errorEl.textContent = result.error || 'Erro ao salvar.'; restoreBtn(); return; }
      const match = state.matches.get(id);
      const saved = result.match;
      Object.assign(match, { set1: saved.set1, set2: saved.set2, set3: saved.set3, result: saved.result, played: saved.played });
      replaceCard(id);
      const updated = document.getElementById(`match-${id}`);
      if (updated) updated.classList.add('just-saved');
      showToast(`Resultado salvo: ${playerName(match.player1Id, 'Jogador 1')} x ${playerName(match.player2Id, 'Jogador 2')}`);
    } catch (err) {
      errorEl.textContent = 'Erro de comunicação ao salvar.';
      restoreBtn();
    }
  }

  // ---------- Filtros ----------
  async function filterMatches(newClass, newGroup) {
    const cls = newClass || root.dataset.class;
    const grp = newGroup || root.dataset.group;
    updateFilterButtons(cls, grp);
    showLoading();
    try {
      const res = await fetch(`/matches/filter?tournamentId=${encodeURIComponent(state.tournamentId)}&class=${encodeURIComponent(cls)}&group=${encodeURIComponent(grp)}`);
      const data = await res.json();
      if (!res.ok || !data.matches) throw new Error(data.error || 'Falha ao carregar');
      root.dataset.class = cls;
      root.dataset.group = grp;
      render(data.matches);
      const url = `/matches/pending?tournamentId=${state.tournamentId}&class=${cls}&group=${grp}`;
      window.history.pushState({ path: url }, '', url);
    } catch (err) {
      console.error('Erro ao filtrar:', err);
      showLoadError(() => filterMatches(cls, grp));
    } finally {
      list.removeAttribute('aria-busy');
    }
  }

  function updateFilterButtons(cls, grp) {
    document.querySelectorAll('.filter-btn-class').forEach((btn) => {
      const on = btn.dataset.class === cls;
      btn.classList.toggle('btn-success', on);
      btn.classList.toggle('btn-outline-success', !on);
      btn.classList.toggle('fw-bold', on);
      btn.setAttribute('aria-pressed', on);
    });
    document.querySelectorAll('.filter-btn-group').forEach((btn) => {
      const on = btn.dataset.group == grp;
      btn.classList.toggle('btn-dark', on);
      btn.classList.toggle('btn-outline-dark', !on);
      btn.classList.toggle('fw-bold', on);
      btn.setAttribute('aria-pressed', on);
    });
  }

  // ---------- Boletim semanal ----------
  async function exportWeeklyBulletin(el) {
    if (!state.adminPhone) {
      showToast('Cadastre um telefone no seu perfil de administrador para enviar o boletim.', 'error');
      return;
    }
    try {
      const res = await fetch(`/matches/admin/export-week/${encodeURIComponent(el.dataset.round)}?tournamentId=${encodeURIComponent(state.tournamentId)}`);
      const result = await res.json();
      if (!result.success) { showToast('Erro ao buscar jogos: ' + result.error, 'error'); return; }
      const bulletin = result.bulletin;
      if (Object.keys(bulletin).length === 0) { showToast('Nenhum jogo nesta semana para enviar.', 'info'); return; }
      let text = `Jogos até ${el.dataset.deadline}:\n`;
      for (const [className, matches] of Object.entries(bulletin)) {
        text += `\n*${className}*\n`;
        matches.forEach((m) => { text += `${m.p1} ${m.score} ${m.p2}\n`; });
      }
      window.open(`https://wa.me/55${state.adminPhone}?text=${encodeURIComponent(text)}`, '_blank');
    } catch (err) {
      console.error(err);
      showToast('Erro de comunicação ao gerar o boletim.', 'error');
    }
  }

  // ---------- Eventos ----------
  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === 'edit') openEditor(id);
    else if (btn.dataset.action === 'save') save(id);
    else if (btn.dataset.action === 'cancel') replaceCard(id);
    else if (btn.dataset.action === 'export') exportWeeklyBulletin(btn);
  });
  list.addEventListener('keydown', (e) => {
    const btn = e.target.closest('[data-action="export"]');
    if (btn && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); exportWeeklyBulletin(btn); }
  });
  document.querySelectorAll('.filter-btn-class').forEach((b) => b.addEventListener('click', () => filterMatches(b.dataset.class, null)));
  document.querySelectorAll('.filter-btn-group').forEach((b) => b.addEventListener('click', () => filterMatches(null, b.dataset.group)));

  // Carga inicial com os jogos enviados pelo servidor
  const initial = document.getElementById('matches-data');
  render(initial ? JSON.parse(initial.textContent) : []);

  window.filterMatches = filterMatches;
})();
