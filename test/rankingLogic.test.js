const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateStanding } = require('../public/javascripts/rankingLogic');

const P = (id, name) => ({ _id: id, name, email: `${name.toLowerCase()}@x.test` });
const A = P('a', 'Ana'), B = P('b', 'Bia'), C = P('c', 'Caio'), D = P('d', 'Duda');
const M = (p1, p2, s1, s2, s3, extra = {}) => ({ player1Id: p1, player2Id: p2, played: true,
  set1: { p1: s1[0], p2: s1[1] }, set2: { p1: s2[0], p2: s2[1] }, set3: s3 ? { p1: s3[0], p2: s3[1] } : { p1: 0, p2: 0 }, ...extra });

test('pontua 2x0, 2x1, WO e ignora 0x0', () => {
  const st = calculateStanding([A, B, C, D], [
    M(A, B, [6, 2], [6, 3]),                         // Ana 3
    M(C, D, [6, 4], [4, 6], [10, 7]),                // Caio 2, Duda 1
    M(A, C, [6, 0], [6, 0], null, { result: 'wo' }),  // Ana 3 (WO)
    M(B, D, [0, 0], [0, 0], null, { result: 'not_played' }), // ninguém
  ]);
  const by = Object.fromEntries(st.map((s) => [s.name, s]));
  assert.deepEqual(st.map((s) => s.name), ['Ana', 'Caio', 'Duda', 'Bia']);
  assert.equal(by.Ana.points, 6); assert.equal(by.Ana.matches, 2);
  assert.equal(by.Bia.matches, 1, '0x0 não conta como jogo');
  assert.equal(by.Duda.matches, 1);
  assert.equal(by.Caio.gFav, 10 + 1, 'tie-breakão vale 1 game');
});

test('empate entre 2 decide no confronto direto', () => {
  const st = calculateStanding([A, B, C], [
    M(B, A, [6, 4], [6, 4]),   // Bia vence Ana
    M(A, C, [6, 0], [6, 0]),   // Ana 3
    M(C, B, [6, 0], [6, 0]),   // Caio 3 -> Ana, Bia e Caio com 3
  ]);
  assert.equal(st.length, 3);
  assert.ok(st.every((s) => s.points === 3));
});

test('identifica por ID mesmo com populate repetido e e-mail trocado', () => {
  const A2 = { ...A, email: 'novo@x.test' }; // mesmo _id, outro objeto e outro e-mail
  const st = calculateStanding([A, A2, B], [M(A, B, [6, 1], [6, 1]), M(B, A2, [6, 1], [6, 1])]);
  assert.equal(st.length, 2);
  assert.deepEqual(st.map((s) => s.matches), [2, 2]);
});
