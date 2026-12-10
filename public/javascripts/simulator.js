// Dados do grupo vêm do <script type="application/json"> da página (a CSP não permite script embutido)
window.initialMatches = JSON.parse((document.getElementById('sim-data') || {}).textContent || '[]');
// Jogadores únicos do grupo (pelo _id)
window.players = [...new Map(window.initialMatches
  .flatMap((m) => [m.player1Id, m.player2Id])
  .filter((p) => p && typeof p === 'object')
  .map((p) => [String(p._id), p])).values()];

window.addEventListener('DOMContentLoaded', () => {
  const resetBtn = document.querySelector('[data-reset-simulation]');
  if (resetBtn) resetBtn.addEventListener('click', resetSimulation);

  document.querySelectorAll('.sim-input').forEach(input => {
    input.addEventListener('input', (e) => {
      const idx = e.target.getAttribute('data-match');
      checkTiebreakLock(idx);
      updateSimulation();
    });
  });

  initialMatches.forEach((_, idx) => checkTiebreakLock(idx));
  updateSimulation();
});

function checkTiebreakLock(idx) {
  try {
    const s1p1 = parseInt(document.querySelector(`[data-match="${idx}"][data-set="1"][data-player="p1"]`)?.value) || 0;
    const s1p2 = parseInt(document.querySelector(`[data-match="${idx}"][data-set="1"][data-player="p2"]`)?.value) || 0;
    const s2p1 = parseInt(document.querySelector(`[data-match="${idx}"][data-set="2"][data-player="p1"]`)?.value) || 0;
    const s2p2 = parseInt(document.querySelector(`[data-match="${idx}"][data-set="2"][data-player="p2"]`)?.value) || 0;
    
    const tbInputs = document.querySelectorAll(`[data-match="${idx}"][data-set="3"]`);
    const p1WinsTwo = (s1p1 > s1p2 && s2p1 > s2p2);
    const p2WinsTwo = (s1p2 > s1p1 && s2p2 > s2p1);

    if (p1WinsTwo || p2WinsTwo) {
      tbInputs.forEach(input => { input.value = ''; input.disabled = true; });
    } else if (!initialMatches[idx].played) {
      tbInputs.forEach(input => { input.disabled = false; });
    }
  } catch (err) {
    console.error("Erro no checkTiebreak:", err);
  }
}

function updateSimulation() {
  if (!players || !players.length) return;

  try {
    // MAPEAMENTO: Garante o formato aninhado (match.set1.p1) esperado pelo calculateStanding
    const simulatedMatches = initialMatches.map((m, i) => {
      // Se o jogo já foi jogado na realidade, retornamos a estrutura original do banco intacta
      if (m.played) {
        return {
          player1Id: m.player1Id,
          player2Id: m.player2Id,
          className: m.className,
          groupNumber: m.groupNumber,
          played: true,
          result: m.result, // WO / não realizado seguem as mesmas regras do servidor
          set1: { p1: parseInt(m.set1?.p1) || 0, p2: parseInt(m.set1?.p2) || 0 },
          set2: { p1: parseInt(m.set2?.p1) || 0, p2: parseInt(m.set2?.p2) || 0 },
          set3: { p1: parseInt(m.set3?.p1) || 0, p2: parseInt(m.set3?.p2) || 0 }
        };
      }

      // Se o jogo está pendente, capturamos os inputs da tela e montamos a estrutura aninhada
      const s1p1In = document.querySelector(`[data-match="${i}"][data-set="1"][data-player="p1"]`);
      const s1p2In = document.querySelector(`[data-match="${i}"][data-set="1"][data-player="p2"]`);
      const s2p1In = document.querySelector(`[data-match="${i}"][data-set="2"][data-player="p1"]`);
      const s2p2In = document.querySelector(`[data-match="${i}"][data-set="2"][data-player="p2"]`);
      const s3p1In = document.querySelector(`[data-match="${i}"][data-set="3"][data-player="p1"]`);
      const s3p2In = document.querySelector(`[data-match="${i}"][data-set="3"][data-player="p2"]`);

      return {
        player1Id: m.player1Id,
        player2Id: m.player2Id,
        className: m.className,
        groupNumber: m.groupNumber,
        set1: {
          p1: s1p1In && s1p1In.value !== '' ? parseInt(s1p1In.value) : 0,
          p2: s1p2In && s1p2In.value !== '' ? parseInt(s1p2In.value) : 0
        },
        set2: {
          p1: s2p1In && s2p1In.value !== '' ? parseInt(s2p1In.value) : 0,
          p2: s2p2In && s2p2In.value !== '' ? parseInt(s2p2In.value) : 0
        },
        set3: {
          p1: s3p1In && s3p1In.value !== '' ? parseInt(s3p1In.value) : 0,
          p2: s3p2In && s3p2In.value !== '' ? parseInt(s3p2In.value) : 0
        }
      };
    });

    // Executa o cálculo com a estrutura aninhada unificada
    const sorted = calculateStanding(players, simulatedMatches);
    
    const tbody = document.querySelector('#sim-table tbody');
    if (!tbody) return;

    const signed = (n) => `${n > 0 ? '+' : ''}${n}`;
    const tone = (n) => (n > 0 ? 'text-success fw-bold' : (n < 0 ? 'text-danger' : 'text-muted'));
    tbody.innerHTML = sorted.map((p, idx) => {
      const sd = p.sWon - p.sLost;
      const gd = p.gFav - p.gAg;
      return `
      <tr class="${idx < 2 ? 'in-zone' : ''}">
        <td class="text-center"><span class="pos">${idx + 1}</span></td>
        <td class="fw-semibold"><a class="player-link" href="/atleta/${encodeURIComponent(p.id)}">${escapeHtml(p.name)}</a></td>
        <td class="text-center pts">${p.points}</td>
        <td class="text-center">${p.wins}</td>
        <td class="text-center text-muted">${p.matches}</td>
        <td class="text-center col-detail ${tone(sd)}">${signed(sd)}</td>
        <td class="text-center col-detail ${tone(gd)}">${signed(gd)}</td>
      </tr>`;
    }).join('');

  } catch (err) {
    console.error("Erro interno na renderização do simulador:", err);
  }
}

function resetSimulation() {
  document.querySelectorAll('.sim-input:not(:disabled)').forEach(input => input.value = '');
  initialMatches.forEach((_, idx) => checkTiebreakLock(idx));
  updateSimulation();
}
