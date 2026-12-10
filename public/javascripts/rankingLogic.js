// Classificação de um grupo. Usado no servidor (ranking, playoffs) e no navegador (simulador).
// Jogadores são identificados pelo _id (o e-mail pode mudar no perfil).
// Critérios: pontos -> (empate entre 2) confronto direto -> vitórias -> saldo de sets
//            -> pontos no mini-campeonato entre os empatados -> saldo de games.
(function (root) {
  const ScoreRules = typeof module !== 'undefined' && module.exports
    ? require('./scoreRules')
    : root.ScoreRules;

  const idOf = (p) => (p && typeof p === 'object' ? String(p._id || p.id || '') : String(p || ''));

  const calculateStanding = (players, matches) => {
    const stats = {};
    players.forEach((p) => {
      const id = idOf(p);
      if (!id || stats[id]) return;
      stats[id] = { id, name: p.name, nickname: p.nickname, email: p.email, points: 0, matches: 0, wins: 0, sWon: 0, sLost: 0, gFav: 0, gAg: 0 };
    });

    // Só partidas com resultado válido entram na conta (0x0 / WO duplo e jogos pendentes ficam de fora)
    const decided = [];
    matches.forEach((m) => {
      const p1 = idOf(m.player1Id), p2 = idOf(m.player2Id);
      if (!stats[p1] || !stats[p2]) return;
      const o = ScoreRules.matchOutcome(m);
      if (!o.counted) return;
      decided.push({ p1, p2, o });

      const a = stats[p1], b = stats[p2];
      a.matches++; b.matches++;
      a.points += o.points.p1; b.points += o.points.p2;
      a.sWon += o.sets.p1; a.sLost += o.sets.p2;
      b.sWon += o.sets.p2; b.sLost += o.sets.p1;
      a.gFav += o.games.p1; a.gAg += o.games.p2;
      b.gFav += o.games.p2; b.gAg += o.games.p1;
      (o.winner === 'p1' ? a : b).wins++;
    });

    const all = Object.values(stats);

    const miniLeaguePoints = (playerId, tiedIds) => decided.reduce((sum, d) => {
      if (!tiedIds.includes(d.p1) || !tiedIds.includes(d.p2)) return sum;
      if (d.p1 === playerId) return sum + d.o.points.p1;
      if (d.p2 === playerId) return sum + d.o.points.p2;
      return sum;
    }, 0);

    return all.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;

      const tiedIds = all.filter((p) => p.points === a.points).map((p) => p.id);

      // Empate entre exatamente 2: confronto direto
      if (tiedIds.length === 2) {
        const h2h = decided.find((d) => tiedIds.includes(d.p1) && tiedIds.includes(d.p2));
        if (h2h) {
          const winnerId = h2h.o.winner === 'p1' ? h2h.p1 : h2h.p2;
          return winnerId === a.id ? -1 : 1;
        }
      }

      if (b.wins !== a.wins) return b.wins - a.wins;
      const setDiff = (b.sWon - b.sLost) - (a.sWon - a.sLost);
      if (setDiff !== 0) return setDiff;

      const mini = miniLeaguePoints(b.id, tiedIds) - miniLeaguePoints(a.id, tiedIds);
      if (mini !== 0) return mini;

      return (b.gFav - b.gAg) - (a.gFav - a.gAg);
    });
  };

  // Ordena atletas de grupos diferentes (ex.: melhores 3º colocados), sem confronto direto
  const compareAcrossGroups = (a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    const setDiff = (b.sWon - b.sLost) - (a.sWon - a.sLost);
    if (setDiff !== 0) return setDiff;
    return (b.gFav - b.gAg) - (a.gFav - a.gAg);
  };

  const api = { calculateStanding, compareAcrossGroups };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis);
