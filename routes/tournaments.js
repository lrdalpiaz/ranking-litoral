const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Tournament = require('../models/Tournament');
const Match = require('../models/Match');
const { requireAdmin } = require('../middleware/auth');
const { api, ok, createError } = require('../lib/http');
const { validate } = require('../lib/validate');
const schemas = require('../lib/schemas');

function generateSchedule(players, startDate) {
    const schedule = [];
    let playerList = [...players];
    
    // Adiciona um objeto "Folga" se for ímpar
    if (playerList.length % 2 !== 0) {
        playerList.push({ name: "BYE", email: "bye@null.com" });
    }

    const numPlayers = playerList.length;
    const numRounds = numPlayers - 1;
    const half = numPlayers / 2;

    for (let round = 1; round <= numRounds; round++) {
        // startDate vem como 'AAAA-MM-DD' (meia-noite UTC). Somar dias em UTC e exibir em UTC
        // (formatDate) garante a data certa no Brasil, sem "voltar" um dia.
        const roundDate = new Date(startDate);
        roundDate.setUTCDate(roundDate.getUTCDate() + (round * 7));

        for (let i = 0; i < half; i++) {
            const p1 = playerList[i];
            const p2 = playerList[numPlayers - 1 - i];

            // Só cria a partida se nenhum dos dois for a folga (BYE)
            if (p1.name !== "BYE" && p2.name !== "BYE") {
                schedule.push({
                    player1: p1, // Agora é o objeto completo do User
                    player2: p2, // Agora é o objeto completo do User
                    round: round,
                    deadline: roundDate
                });
            }
        }
        playerList.splice(1, 0, playerList.pop());
    }
    return schedule;
}

// API: cria a temporada com os grupos e gera as rodadas (todos contra todos)
router.post('/create', api, requireAdmin, validate({ body: schemas.tournamentCreate }), async (req, res) => {
    const { name, startDate, groups } = req.valid.body;
    if (!groups.length) throw createError(400, 'Defina pelo menos um grupo com jogadores.');

    const tournament = await Tournament.create({ name, startDate });
    try {
        const allMatches = [];
        for (const { className, groupNumber, emails } of groups) {
            const playersData = await User.find({ email: { $in: emails } });
            for (const m of generateSchedule(playersData, startDate)) {
                allMatches.push({
                    tournamentId: tournament._id,
                    className,
                    groupNumber,
                    player1Id: m.player1,
                    player2Id: m.player2,
                    round: m.round,
                    deadline: m.deadline,
                    played: false
                });
            }
        }
        // Grava todas as partidas de uma vez; se algo falhar, o torneio criado acima é removido (nada fica pela metade)
        await Match.insertMany(allMatches);
    } catch (err) {
        await Match.deleteMany({ tournamentId: tournament._id }).catch(() => {});
        await Tournament.deleteOne({ _id: tournament._id }).catch(() => {});
        console.error('Erro ao criar torneio:', err);
        throw createError(400, 'Não foi possível criar o torneio. Verifique os dados.');
    }
    ok(res, { tournamentId: tournament._id.toString() });
});

// Formulário de criação da temporada (admin)
router.get('/new', requireAdmin, async (req, res) => {
    const players = await User.find().select('name nickname email').sort({ name: 1 }).lean();
    res.render('create-tournament', { players });
});

module.exports = router;
