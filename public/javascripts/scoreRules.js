// Regras de placar do circuito (fonte única: servidor, telas e simulador usam este arquivo).
//
// Formato: melhor de 3, com o 3º set substituído por um tie-breakão (super tie-break de 10 pontos).
// - Set válido: 6-0 a 6-4, 7-5 ou 7-6. Não existe set empatado; o tie-break do set NÃO é registrado.
// - Tie-breakão: só quando os sets ficam 1-1. Vence quem chega a 10 com 2 de vantagem
//   (10-0 a 10-8; depois disso, diferença exata de 2: 11-9, 12-10...).
// - Resultados possíveis:
//     'normal'     -> placar jogado
//     'wo'         -> WO simples: quem compareceu vence por 6-0 6-0 (3 pontos; quem faltou, 0)
//     'not_played' -> jogo não realizado / WO duplo: 0x0, ninguém soma pontos nem jogo disputado
// - Pontos: vitória por 2-0 = 3; vitória no tie-breakão = 2, derrota no tie-breakão = 1.
//   O tie-breakão conta como 1 set e como 1 game para o vencedor nos critérios de desempate.
(function (root) {
  const RESULTS = ['normal', 'wo', 'not_played'];

  const toInt = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 ? n : NaN;
  };

  function isValidSet(a, b) {
    if (!Number.isInteger(a) || !Number.isInteger(b)) return false;
    const w = Math.max(a, b), l = Math.min(a, b);
    return (w === 6 && l <= 4) || (w === 7 && (l === 5 || l === 6));
  }

  function isValidSuperTiebreak(a, b) {
    if (!Number.isInteger(a) || !Number.isInteger(b)) return false;
    const w = Math.max(a, b), l = Math.min(a, b);
    if (w < 10) return false;
    return w === 10 ? l <= 8 : w - l === 2;
  }

  const setWinner = (s) => (s.p1 > s.p2 ? 'p1' : 'p2');

  // Valida o que o admin enviou e devolve o placar normalizado para gravar.
  // input: { outcome: 'normal' | 'wo_p1' | 'wo_p2' | 'not_played', s1p1, s1p2, s2p1, s2p2, s3p1, s3p2 }
  function validateResult(input, { isPlayoff = false } = {}) {
    const outcome = input.outcome || 'normal';
    const zero = { p1: 0, p2: 0 };

    if (outcome === 'wo_p1' || outcome === 'wo_p2') {
      const p1Wins = outcome === 'wo_p1';
      const set = p1Wins ? { p1: 6, p2: 0 } : { p1: 0, p2: 6 };
      return { ok: true, value: { result: 'wo', set1: { ...set }, set2: { ...set }, set3: { ...zero } } };
    }

    if (outcome === 'not_played') {
      if (isPlayoff) return { ok: false, error: 'Jogo de playoff precisa ter um vencedor (use WO se alguém não compareceu).' };
      return { ok: true, value: { result: 'not_played', set1: { ...zero }, set2: { ...zero }, set3: { ...zero } } };
    }

    if (outcome !== 'normal') return { ok: false, error: 'Tipo de resultado inválido.' };

    const s1 = { p1: toInt(input.s1p1), p2: toInt(input.s1p2) };
    const s2 = { p1: toInt(input.s2p1), p2: toInt(input.s2p2) };
    const s3 = { p1: toInt(input.s3p1) ?? 0, p2: toInt(input.s3p2) ?? 0 };

    if ([s1.p1, s1.p2, s2.p1, s2.p2, s3.p1, s3.p2].some((v) => Number.isNaN(v))) {
      return { ok: false, error: 'Use apenas números inteiros no placar.' };
    }
    if (!isValidSet(s1.p1, s1.p2)) return { ok: false, error: `1º set inválido (${s1.p1 ?? '-'}x${s1.p2 ?? '-'}). Válidos: 6-0 a 6-4, 7-5 ou 7-6.` };
    if (!isValidSet(s2.p1, s2.p2)) return { ok: false, error: `2º set inválido (${s2.p1 ?? '-'}x${s2.p2 ?? '-'}). Válidos: 6-0 a 6-4, 7-5 ou 7-6.` };

    const splitSets = setWinner(s1) !== setWinner(s2);
    const hasTiebreak = s3.p1 > 0 || s3.p2 > 0;

    if (!splitSets && hasTiebreak) return { ok: false, error: 'Tie-breakão só existe quando os sets ficam 1-1.' };
    if (splitSets && !isValidSuperTiebreak(s3.p1, s3.p2)) {
      return { ok: false, error: `Sets 1-1: informe o tie-breakão (${s3.p1}x${s3.p2} inválido). Vence quem chega a 10 com 2 de vantagem.` };
    }

    return { ok: true, value: { result: 'normal', set1: s1, set2: s2, set3: splitSets ? s3 : { ...zero } } };
  }

  // Interpreta uma partida gravada (inclui dados antigos sem o campo `result`).
  // Retorna quem venceu e quanto cada lado soma na classificação.
  function matchOutcome(m) {
    const num = (v) => (Number.isInteger(Number(v)) ? Number(v) : 0);
    const s1 = { p1: num(m.set1 && m.set1.p1), p2: num(m.set1 && m.set1.p2) };
    const s2 = { p1: num(m.set2 && m.set2.p1), p2: num(m.set2 && m.set2.p2) };
    const s3 = { p1: num(m.set3 && m.set3.p1), p2: num(m.set3 && m.set3.p2) };
    const none = { counted: false, winner: null, result: m.result || null };

    const total = s1.p1 + s1.p2 + s2.p1 + s2.p2;
    const result = m.result || (m.played === false || total === 0 ? 'not_played' : 'normal');
    if (result === 'not_played' || total === 0) return { ...none, result: 'not_played' };

    // Placares antigos inválidos (set empatado, 1-1 sem tie-breakão...) não somam pontos
    if (!isValidSet(s1.p1, s1.p2) || !isValidSet(s2.p1, s2.p2)) return { ...none, result: 'invalid' };

    const sets = { p1: 0, p2: 0 };
    sets[setWinner(s1)]++; sets[setWinner(s2)]++;
    const games = { p1: s1.p1 + s2.p1, p2: s1.p2 + s2.p2 };

    let winner, points, superTiebreak = false;
    if (sets.p1 === 2 || sets.p2 === 2) {
      winner = sets.p1 === 2 ? 'p1' : 'p2';
      points = winner === 'p1' ? { p1: 3, p2: 0 } : { p1: 0, p2: 3 };
    } else {
      if (!isValidSuperTiebreak(s3.p1, s3.p2)) return { ...none, result: 'invalid' };
      superTiebreak = true;
      winner = s3.p1 > s3.p2 ? 'p1' : 'p2';
      sets[winner]++;
      games[winner] += 1; // tie-breakão conta como 1 game para o vencedor
      points = winner === 'p1' ? { p1: 2, p2: 1 } : { p1: 1, p2: 2 };
    }

    return { counted: true, result, winner, points, sets, games, superTiebreak, walkover: result === 'wo' };
  }

  const api = { RESULTS, isValidSet, isValidSuperTiebreak, validateResult, matchOutcome };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ScoreRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
