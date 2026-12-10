// Monta os dados da página do atleta a partir das partidas já gravadas.
// Não muda nenhuma regra: resultado de cada jogo vem de ScoreRules.matchOutcome e a posição
// no grupo de calculateStanding (as mesmas funções da classificação oficial).
const ScoreRules = require('../public/javascripts/scoreRules');
const { calculateStanding } = require('../public/javascripts/rankingLogic');
const CLASSES = require('../models/classes');

const idOf = (p) => (p && typeof p === 'object' ? String(p._id || p.id || '') : String(p || ''));
const STAGE_LABEL = { quartas: 'Quartas de final', semifinal: 'Semifinal', final: 'Final' };
const STAGE_ORDER = { quartas: 1, semifinal: 2, final: 3 };
const isRealPlayer = (p) => p && p !== 'BYE' && p !== 'FOLGA';
const groupKey = (m) => `${m.tournamentId}|${m.className}|${m.groupNumber}`;

// Partidas de grupo do atleta -> filtros para buscar o grupo inteiro (para calcular a posição)
function groupQueries(playerMatches) {
  const seen = new Map();
  playerMatches.forEach((m) => {
    if (m.isPlayoff || !m.className || !m.groupNumber) return;
    seen.set(groupKey(m), { tournamentId: m.tournamentId, className: m.className, groupNumber: m.groupNumber });
  });
  return [...seen.values()];
}

// Placar do ponto de vista do atleta: [[meus, dele], ...]
function orientedScore(m, side, o) {
  const pick = (s) => (s ? (side === 'p1' ? [Number(s.p1) || 0, Number(s.p2) || 0] : [Number(s.p2) || 0, Number(s.p1) || 0]) : [0, 0]);
  const sets = [pick(m.set1), pick(m.set2)];
  if (o.superTiebreak) sets.push(pick(m.set3));
  return sets;
}

function buildAthleteProfile({ playerId, tournaments, playerMatches, groupMatches }) {
  const pid = String(playerId);
  const tById = new Map(tournaments.map((t) => [String(t._id), t]));
  const tTime = (tid) => {
    const t = tById.get(String(tid));
    if (t && t.startDate) return new Date(t.startDate).getTime();
    return parseInt(String(tid).slice(0, 8), 16) * 1000 || 0; // data de criação embutida no ObjectId
  };

  const totals = { played: 0, wins: 0, losses: 0, sWon: 0, sLost: 0, gFav: 0, gAg: 0, tbWins: 0, tbLosses: 0, woWins: 0, woLosses: 0, notPlayed: 0, pending: 0, titles: 0 };
  const h2h = new Map();
  const seasons = new Map();

  const ordered = [...playerMatches].sort((a, b) => (
    tTime(a.tournamentId) - tTime(b.tournamentId)
    || (a.isPlayoff ? 1 : 0) - (b.isPlayoff ? 1 : 0)
    || (a.isPlayoff ? (STAGE_ORDER[a.playoffStage] || 0) - (STAGE_ORDER[b.playoffStage] || 0) : (a.round || 0) - (b.round || 0))
  ));

  const results = []; // jogos decididos, em ordem cronológica (para "últimos jogos")
  ordered.forEach((m) => {
    const side = idOf(m.player1Id) === pid ? 'p1' : 'p2';
    const opp = side === 'p1' ? m.player2Id : m.player1Id;
    const oppSide = side === 'p1' ? 'p2' : 'p1';
    const o = ScoreRules.matchOutcome(m);
    const tid = String(m.tournamentId);

    let status;
    if (!m.played) status = 'pending';
    else if (o.counted) status = o.winner === side ? 'win' : 'loss';
    else status = o.result === 'invalid' ? 'invalid' : 'not_played';

    const row = {
      id: String(m._id),
      label: m.isPlayoff ? (STAGE_LABEL[m.playoffStage] || 'Playoff') : `Semana ${m.round || '-'}`,
      isPlayoff: !!m.isPlayoff,
      stage: m.playoffStage || null,
      opponent: isRealPlayer(opp) && typeof opp === 'object' ? { id: idOf(opp), name: opp.name } : null,
      status,
      walkover: !!o.walkover,
      superTiebreak: !!o.superTiebreak,
      score: o.counted && !o.walkover ? orientedScore(m, side, o) : null,
    };

    if (!seasons.has(tid)) {
      const t = tById.get(tid);
      seasons.set(tid, { tournamentId: tid, name: t ? t.name : 'Temporada', time: tTime(tid), className: null, groupNumber: null, matches: [], playoff: null });
    }
    const season = seasons.get(tid);
    season.matches.push(row);
    if (!m.isPlayoff && m.className && !season.className) {
      season.className = m.className;
      season.groupNumber = m.groupNumber;
    }
    if (m.isPlayoff) {
      if (!season.className) season.className = m.className;
      const order = STAGE_ORDER[m.playoffStage] || 0;
      if (!season.playoff || order > season.playoff.order) season.playoff = { order, stage: m.playoffStage, status };
      else if (order === season.playoff.order) season.playoff.status = status;
    }

    if (status === 'pending') { totals.pending++; return; }
    if (status === 'not_played') { totals.notPlayed++; return; }
    if (status === 'invalid') return;

    const won = status === 'win';
    totals.played++;
    totals[won ? 'wins' : 'losses']++;
    totals.sWon += o.sets[side]; totals.sLost += o.sets[oppSide];
    totals.gFav += o.games[side]; totals.gAg += o.games[oppSide];
    if (o.superTiebreak) totals[won ? 'tbWins' : 'tbLosses']++;
    if (o.walkover) totals[won ? 'woWins' : 'woLosses']++;
    results.push({ ...row, seasonName: season.name });

    if (row.opponent) {
      const key = row.opponent.id;
      if (!h2h.has(key)) h2h.set(key, { opponent: row.opponent, wins: 0, losses: 0, last: null });
      const rec = h2h.get(key);
      rec[won ? 'wins' : 'losses']++;
      rec.last = { ...row, seasonName: season.name };
    }
  });

  // Posição final no grupo de cada temporada (mesmo cálculo da classificação oficial)
  const byGroup = new Map();
  groupMatches.forEach((m) => {
    if (!m.className || !m.groupNumber) return;
    const k = groupKey(m);
    if (!byGroup.has(k)) byGroup.set(k, []);
    byGroup.get(k).push(m);
  });
  seasons.forEach((s) => {
    if (!s.groupNumber) return;
    const gm = byGroup.get(`${s.tournamentId}|${s.className}|${s.groupNumber}`) || [];
    const players = [...new Set(gm.flatMap((m) => [m.player1Id, m.player2Id]))].filter(isRealPlayer);
    const standing = players.length ? calculateStanding(players, gm) : [];
    const idx = standing.findIndex((p) => p.id === pid);
    if (idx >= 0) {
      s.position = idx + 1;
      s.groupSize = standing.length;
      s.standing = standing[idx];
    }
    s.groupDone = gm.length > 0 && gm.every((m) => m.played);
  });

  // Resultado nos playoffs
  seasons.forEach((s) => {
    if (!s.playoff) return;
    const { stage, status } = s.playoff;
    if (stage === 'final' && status === 'win') { s.playoff.label = 'Campeão'; totals.titles++; }
    else if (stage === 'final' && status === 'loss') s.playoff.label = 'Vice-campeão';
    else s.playoff.label = STAGE_LABEL[stage] || 'Playoffs';
  });

  const seasonList = [...seasons.values()].sort((a, b) => b.time - a.time);

  // Evolução de classe (mais antiga -> mais recente). Classe A é a mais alta.
  const classPath = [...seasonList].reverse().filter((s) => s.className).map((s, i, arr) => {
    const prev = arr[i - 1];
    let move = null;
    if (prev) {
      const d = CLASSES.indexOf(prev.className) - CLASSES.indexOf(s.className);
      move = d > 0 ? 'up' : (d < 0 ? 'down' : 'same');
    }
    return { name: s.name, className: s.className, position: s.position, groupSize: s.groupSize, playoff: s.playoff && s.playoff.label, move };
  });

  totals.winRate = totals.played ? Math.round((totals.wins / totals.played) * 100) : null;

  const headToHead = [...h2h.values()].sort((a, b) => (
    (b.wins + b.losses) - (a.wins + a.losses) || b.wins - a.wins || String(a.opponent.name).localeCompare(String(b.opponent.name), 'pt-BR')
  ));

  return {
    totals,
    recent: results.slice(-5).reverse(),
    seasons: seasonList,
    classPath,
    headToHead,
    currentClass: classPath.length ? classPath[classPath.length - 1].className : null,
  };
}

module.exports = { buildAthleteProfile, groupQueries };
