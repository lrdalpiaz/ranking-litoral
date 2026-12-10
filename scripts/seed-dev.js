// Popula um banco LOCAL com dados de teste: 1 admin, 8 jogadores e uma temporada
// com a Classe A (2 grupos de 4), algumas partidas já com placar.
//
//   npm run seed:dev
//
// Recusa rodar contra bancos que não sejam locais, e APAGA os dados do banco local antes de inserir.
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const Tournament = require('../models/Tournament');
const Match = require('../models/Match');

const uri = process.env.MONGODB_URI || '';
const isLocal = /^mongodb:\/\/(localhost|127\.0\.0\.1|\[::1\]|mongo)(:\d+)?\//.test(uri);

const ADMIN_EMAIL = process.env.DEV_ADMIN_EMAIL || 'admin@local.test';
const ADMIN_PASSWORD = process.env.DEV_ADMIN_PASSWORD;
const PLAYER_PASSWORD = process.env.DEV_PLAYER_PASSWORD;

const PLAYERS = [
  'Ana Teste', 'Bruno Teste', 'Carla Teste', 'Diego Teste',
  'Elisa Teste', 'Fabio Teste', 'Gabi Teste', 'Hugo Teste',
];

function roundRobin(players) {
  const list = [...players];
  if (list.length % 2) list.push(null);
  const rounds = [];
  for (let r = 0; r < list.length - 1; r++) {
    const pairs = [];
    for (let i = 0; i < list.length / 2; i++) {
      const a = list[i], b = list[list.length - 1 - i];
      if (a && b) pairs.push([a, b]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop());
  }
  return rounds;
}

(async () => {
  if (!isLocal) throw new Error(`Recusado: MONGODB_URI não é um banco local (${uri.split('@').pop()}).`);
  if (!ADMIN_PASSWORD || !PLAYER_PASSWORD) throw new Error('Defina DEV_ADMIN_PASSWORD e DEV_PLAYER_PASSWORD no .env.');

  await mongoose.connect(uri);
  await Promise.all([User.deleteMany({}), Tournament.deleteMany({}), Match.deleteMany({})]);

  await User.create({
    name: 'Admin', fullName: 'Administrador Local', email: ADMIN_EMAIL,
    phone: '(51) 99999-0000', role: 'admin', status: 'active', password: ADMIN_PASSWORD,
  });

  const players = [];
  for (const [i, fullName] of PLAYERS.entries()) {
    const first = fullName.split(' ')[0];
    players.push(await User.create({
      name: first, nickname: first, fullName,
      email: `${first.toLowerCase()}@local.test`,
      phone: `(51) 99999-00${String(i + 1).padStart(2, '0')}`,
      status: 'active', password: PLAYER_PASSWORD,
    }));
  }
  // Um cadastro pendente para testar a tela de aprovação
  await User.create({
    name: 'Pendente', fullName: 'Jogador Pendente', email: 'pendente@local.test',
    phone: '(51) 99999-0099', status: 'pending', password: PLAYER_PASSWORD,
  });

  const startDate = new Date();
  const tournament = await Tournament.create({ name: 'Temporada Local de Testes', startDate });

  const sampleScores = [
    { set1: { p1: 6, p2: 3 }, set2: { p1: 6, p2: 4 }, set3: { p1: 0, p2: 0 } },
    { set1: { p1: 4, p2: 6 }, set2: { p1: 6, p2: 3 }, set3: { p1: 10, p2: 7 } },
  ];

  const groups = [players.slice(0, 4), players.slice(4, 8)];
  const matches = [];
  groups.forEach((groupPlayers, gi) => {
    roundRobin(groupPlayers).forEach((pairs, ri) => {
      const deadline = new Date(startDate);
      deadline.setDate(deadline.getDate() + (ri + 1) * 7);
      pairs.forEach(([p1, p2], pi) => {
        const played = ri === 0; // 1ª rodada já jogada
        matches.push({
          tournamentId: tournament._id, className: 'A', groupNumber: gi + 1,
          player1Id: p1._id, player2Id: p2._id, round: ri + 1, deadline, played,
          ...(played ? sampleScores[pi % sampleScores.length] : {}),
        });
      });
    });
  });
  await Match.insertMany(matches);

  console.log(`✅ Seed local concluído: ${players.length} jogadores, ${matches.length} partidas.`);
  console.log(`   Admin: ${ADMIN_EMAIL} (senha em DEV_ADMIN_PASSWORD no .env)`);
  console.log(`   Jogadores: ana@local.test ... hugo@local.test (senha em DEV_PLAYER_PASSWORD)`);
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error('❌', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
