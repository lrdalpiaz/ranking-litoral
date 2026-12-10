const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../lib/schemas');

test('cadastro: limpa e-mail, exige campos e recusa 123456', () => {
  const ok = s.registration.safeParse({ fullName: ' Ana Teste ', email: ' ANA@X.COM ', phone: '(51) 99999-0001', password: 'senha-boa' });
  assert.equal(ok.success, true);
  assert.equal(ok.data.email, 'ana@x.com');
  assert.equal(ok.data.fullName, 'Ana Teste');
  assert.equal(ok.data.nickname, '');

  const bad = s.registration.safeParse({ fullName: 'A', email: 'x', phone: '1', password: '123456' });
  assert.deepEqual(bad.error.issues.map((i) => i.path[0]).sort(), ['email', 'fullName', 'password', 'phone']);
});

test('filtros da URL: só valores válidos passam', () => {
  assert.equal(s.queryFilters.class.safeParse('B').success, true);
  assert.equal(s.queryFilters.class.safeParse('Z').success, false);
  assert.equal(s.queryFilters.tournamentId.safeParse("');alert(1);//").success, false);
  assert.equal(s.queryFilters.group.safeParse('2').data, 2);
  assert.equal(s.queryFilters.group.safeParse('0').success, false);
});

test('substituição exige atletas diferentes', () => {
  const id = (c) => c.repeat(24);
  const r = s.substitutePlayer.safeParse({ tournamentId: id('a'), className: 'A', oldPlayerId: id('b'), newPlayerId: id('b') });
  assert.equal(r.success, false);
  assert.equal(r.error.issues[0].message, 'Selecione um substituto diferente do jogador atual.');
});

test('nova temporada: agrupa jogadores por classe/grupo e valida contagem', () => {
  const r = s.tournamentCreate.safeParse({
    name: 'Verão', startDate: '2027-01-04',
    groupsCount_A: '2', players_A_1: ['a@x.com', 'b@x.com'], players_A_2: 'c@x.com', groupsCount_B: '0',
  });
  assert.deepEqual(r.data.groups, [
    { className: 'A', groupNumber: 1, emails: ['a@x.com', 'b@x.com'] },
    { className: 'A', groupNumber: 2, emails: ['c@x.com'] },
  ]);
  assert.equal(s.tournamentCreate.safeParse({ name: 'X', startDate: '2027-01-04', groupsCount_C: '9' }).success, false);
});

test('chave de playoffs: vagas no formato grupo-posição ou melhor 3º', () => {
  const base = { tournamentId: 'a'.repeat(24), class: 'A', q1_p1: '1-1', q1_p2: '2-2', q2_p1: '2-1', q2_p2: '1-2', q3_p1: '101', q3_p2: '102', q4_p1: '3-1', q4_p2: '4-1' };
  assert.equal(s.bracketSetup.safeParse(base).success, true);
  assert.equal(s.bracketSetup.safeParse({ ...base, q4_p2: '' }).success, false);
});
