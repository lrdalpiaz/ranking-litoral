const test = require('node:test');
const assert = require('node:assert');
const { buildAthleteProfile, groupQueries } = require('../lib/athleteStats');

const P = (id, name) => ({ _id: id, name });
const ANA = P('a', 'Ana'), BIA = P('b', 'Bia'), CAU = P('c', 'Cau');
const T1 = { _id: 't1', name: 'Temporada 1', startDate: new Date('2025-01-01') };
const T2 = { _id: 't2', name: 'Temporada 2', startDate: new Date('2025-06-01') };
const M = (t, cls, p1, p2, s1, s2, s3, extra = {}) => ({
  _id: `${t}-${p1.name}-${p2.name}-${extra.playoffStage || extra.round || 1}`,
  tournamentId: t, className: cls, groupNumber: 1, round: 1, played: true, result: 'normal',
  player1Id: p1, player2Id: p2,
  set1: { p1: s1[0], p2: s1[1] }, set2: { p1: s2[0], p2: s2[1] }, set3: { p1: s3 ? s3[0] : 0, p2: s3 ? s3[1] : 0 },
  ...extra,
});

test('totais, aproveitamento, confrontos e posição no grupo', () => {
  const g1 = [
    M('t1', 'C', ANA, BIA, [6, 3], [6, 4]),                            // Ana vence 2-0
    M('t1', 'C', CAU, ANA, [6, 4], [3, 6], [10, 7], { round: 2 }),     // Ana perde no tie-breakão
    M('t1', 'C', BIA, CAU, [6, 0], [6, 0], null, { round: 3 }),
  ];
  const t2 = [
    M('t2', 'B', BIA, ANA, [0, 6], [0, 6], null, { result: 'wo' }),     // WO a favor de Ana
    { ...M('t2', 'B', ANA, CAU, [0, 0], [0, 0], null, { round: 2 }), played: false, result: null },
  ];
  const playerMatches = [...g1.filter((m) => m.player1Id === ANA || m.player2Id === ANA), ...t2];
  const p = buildAthleteProfile({ playerId: 'a', tournaments: [T1, T2], playerMatches, groupMatches: [...g1, ...t2] });

  assert.deepStrictEqual(
    { played: p.totals.played, wins: p.totals.wins, losses: p.totals.losses, pending: p.totals.pending, woWins: p.totals.woWins, tbLosses: p.totals.tbLosses },
    { played: 3, wins: 2, losses: 1, pending: 1, woWins: 1, tbLosses: 1 },
  );
  assert.strictEqual(p.totals.winRate, 67);

  // Mais recente primeiro; temporada 1: Ana 4 pts (3+1), Bia 3, Cau 2
  assert.deepStrictEqual(p.seasons.map((s) => s.name), ['Temporada 2', 'Temporada 1']);
  assert.strictEqual(p.seasons[1].position, 1);
  assert.strictEqual(p.seasons[1].groupSize, 3);

  // Subiu da C para a B
  assert.deepStrictEqual(p.classPath.map((c) => [c.className, c.move]), [['C', null], ['B', 'up']]);
  assert.strictEqual(p.currentClass, 'B');

  // Placar do ponto de vista da Ana (ela era player2 contra a Cau)
  const loss = p.seasons[1].matches.find((m) => m.status === 'loss');
  assert.deepStrictEqual(loss.score, [[4, 6], [6, 3], [7, 10]]);

  const vsBia = p.headToHead.find((h) => h.opponent.id === 'b');
  assert.deepStrictEqual([vsBia.wins, vsBia.losses], [2, 0]);
});

test('playoffs: campeão conta título; grupos só de partidas de grupo', () => {
  const final = M('t1', 'A', ANA, BIA, [6, 2], [6, 2], null, { isPlayoff: true, playoffStage: 'final', groupNumber: null });
  const p = buildAthleteProfile({ playerId: 'a', tournaments: [T1], playerMatches: [final], groupMatches: [] });
  assert.strictEqual(p.seasons[0].playoff.label, 'Campeão');
  assert.strictEqual(p.totals.titles, 1);
  assert.deepStrictEqual(groupQueries([final]), []);
});
