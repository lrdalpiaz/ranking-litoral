const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Tournament = require('../models/Tournament');
const Match = require('../models/Match');
const { requireAdmin } = require('../middleware/auth');
const CLASSES = require('../models/classes');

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

router.post('/create', requireAdmin, async (req, res) => {
    let createdId = null;
    try {
        const { name, startDate } = req.body;
        const tournament = await Tournament.create({ name, startDate });
        createdId = tournament._id;
        const allMatches = [];

        for (const cls of CLASSES) {
            const count = parseInt(req.body[`groupsCount_${cls}`]) || 0;
            
            for (let g = 1; g <= count; g++) {
                let emailsArr = req.body[`players_${cls}_${g}`];

                if (emailsArr) {
                    if (!Array.isArray(emailsArr)) emailsArr = [emailsArr];

                    // BUSCA POR E-MAIL (Muito mais seguro)
                    const playersData = await User.find({ email: { $in: emailsArr } });

                    // Gera as rodadas enviando os objetos completos
                    const matches = generateSchedule(playersData, startDate); 
                    
                    for (const m of matches) {
                        allMatches.push({
                            tournamentId: tournament._id,
                            className: cls,
                            groupNumber: g,
                            player1Id: m.player1,
                            player2Id: m.player2,
                            round: m.round,
                            deadline: m.deadline,
                            played: false
                        });
                    }
                }
            }
        }
        // Grava todas as partidas de uma vez; se algo falhar, o torneio criado acima é removido (nada fica pela metade)
        await Match.insertMany(allMatches);
        res.status(200).json({ success: true });
    } catch (err) {
        if (createdId) {
            await Match.deleteMany({ tournamentId: createdId }).catch(() => {});
            await Tournament.deleteOne({ _id: createdId }).catch(() => {});
        }
        console.error('Erro ao criar torneio:', err);
        res.status(400).json({ success: false, error: 'Não foi possível criar o torneio. Verifique os dados.' });
    }
});

// Abre o formulário de criação do campeonato
router.get('/new', requireAdmin, async (req, res) => {
    try {
        // Busca todos os jogadores cadastrados na collection 'user'
        const players = await User.find().select('name nickname email').sort({ name: 1 }).lean();
        res.render('create-tournament', { players });
    } catch (err) {
        res.status(500).send("Erro ao carregar jogadores.");
    }
});

module.exports = router;