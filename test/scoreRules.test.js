const test = require('node:test');
const assert = require('node:assert/strict');
const { isValidSet, isValidSuperTiebreak, validateResult, matchOutcome } = require('../public/javascripts/scoreRules');

test('sets válidos e inválidos', () => {
  for (const [a, b] of [[6, 0], [6, 4], [4, 6], [7, 5], [7, 6], [6, 7]]) assert.ok(isValidSet(a, b), `${a}-${b}`);
  for (const [a, b] of [[6, 5], [6, 6], [5, 5], [0, 0], [7, 4], [8, 6], [7, 7], [5, 3]]) assert.ok(!isValidSet(a, b), `${a}-${b}`);
});

test('tie-breakão', () => {
  for (const [a, b] of [[10, 0], [10, 8], [8, 10], [11, 9], [12, 10], [15, 13]]) assert.ok(isValidSuperTiebreak(a, b), `${a}-${b}`);
  for (const [a, b] of [[10, 9], [9, 7], [11, 8], [12, 9], [10, 10], [0, 0]]) assert.ok(!isValidSuperTiebreak(a, b), `${a}-${b}`);
});

test('validateResult: placar normal 2x0 e 2x1', () => {
  const r1 = validateResult({ s1p1: '6', s1p2: '3', s2p1: '7', s2p2: '6' });
  assert.ok(r1.ok); assert.deepEqual(r1.value.set3, { p1: 0, p2: 0 });
  const r2 = validateResult({ s1p1: 6, s1p2: 4, s2p1: 3, s2p2: 6, s3p1: 8, s3p2: 10 });
  assert.ok(r2.ok); assert.deepEqual(r2.value.set3, { p1: 8, p2: 10 });
});

test('validateResult: rejeita placares impossíveis', () => {
  assert.ok(!validateResult({ s1p1: 6, s1p2: 6, s2p1: 6, s2p2: 2 }).ok, 'set empatado');
  assert.ok(!validateResult({ s1p1: 6, s1p2: 5, s2p1: 6, s2p2: 2 }).ok, '6-5');
  assert.ok(!validateResult({ s1p1: 6, s1p2: 4, s2p1: 4, s2p2: 6 }).ok, '1-1 sem tie-breakão');
  assert.ok(!validateResult({ s1p1: 6, s1p2: 4, s2p1: 6, s2p2: 2, s3p1: 10, s3p2: 5 }).ok, 'tie-breakão em 2-0');
  assert.ok(!validateResult({ s1p1: -1, s1p2: 6, s2p1: 6, s2p2: 2 }).ok, 'negativo');
  assert.ok(!validateResult({ s1p1: '', s1p2: '', s2p1: 6, s2p2: 2 }).ok, 'set vazio');
});

test('validateResult: WO e não realizado', () => {
  const wo = validateResult({ outcome: 'wo_p2' });
  assert.deepEqual(wo.value, { result: 'wo', set1: { p1: 0, p2: 6 }, set2: { p1: 0, p2: 6 }, set3: { p1: 0, p2: 0 } });
  assert.equal(validateResult({ outcome: 'not_played' }).value.result, 'not_played');
  assert.ok(!validateResult({ outcome: 'not_played' }, { isPlayoff: true }).ok, 'playoff exige vencedor');
  assert.ok(!validateResult({ outcome: 'qualquer' }).ok);
});

test('matchOutcome: pontos', () => {
  const o1 = matchOutcome({ played: true, set1: { p1: 6, p2: 3 }, set2: { p1: 7, p2: 6 } });
  assert.deepEqual([o1.winner, o1.points, o1.sets, o1.games], ['p1', { p1: 3, p2: 0 }, { p1: 2, p2: 0 }, { p1: 13, p2: 9 }]);

  const o2 = matchOutcome({ played: true, set1: { p1: 6, p2: 4 }, set2: { p1: 3, p2: 6 }, set3: { p1: 8, p2: 10 } });
  assert.deepEqual([o2.winner, o2.points, o2.sets, o2.games], ['p2', { p1: 1, p2: 2 }, { p1: 1, p2: 2 }, { p1: 9, p2: 11 }]);

  const wo = matchOutcome({ played: true, result: 'wo', set1: { p1: 6, p2: 0 }, set2: { p1: 6, p2: 0 } });
  assert.deepEqual([wo.winner, wo.points, wo.walkover, wo.games], ['p1', { p1: 3, p2: 0 }, true, { p1: 12, p2: 0 }]);
});

test('matchOutcome: não conta 0x0, pendente nem placar antigo inválido', () => {
  assert.equal(matchOutcome({ played: true, result: 'not_played' }).counted, false);
  assert.equal(matchOutcome({ played: true, set1: { p1: 0, p2: 0 }, set2: { p1: 0, p2: 0 } }).counted, false);
  assert.equal(matchOutcome({ played: false, set1: { p1: 6, p2: 0 }, set2: { p1: 6, p2: 0 } }).counted, false);
  // Bug antigo: set empatado contava como vitória do jogador 2
  assert.equal(matchOutcome({ played: true, set1: { p1: 6, p2: 6 }, set2: { p1: 6, p2: 3 } }).counted, false);
});
