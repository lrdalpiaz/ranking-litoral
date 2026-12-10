const express = require('express');
const { requireAdmin } = require('../middleware/auth');
const { api, ok } = require('../lib/http');
const { validate, validationError } = require('../lib/validate');
const schemas = require('../lib/schemas');
const router = express.Router();
const Match = require('../models/Match');
const { PLAYER_PUBLIC_FIELDS } = require('../models/fields');
const User = require('../models/User');
const Tournament = require('../models/Tournament');
const { calculateStanding, compareAcrossGroups } = require('../public/javascripts/rankingLogic');

// API: preenche as vagas dos playoffs com os classificados da fase de grupos
router.post('/lock-groups/:tournamentId', api, requireAdmin, validate({ params: schemas.tournamentParam }), async (req, res) => {
    const { tournamentId } = req.valid.params;

    // Todos os jogos do torneio, para calcular as classificações reais
    const allMatches = await Match.find({ tournamentId })
        .populate('player1Id', PLAYER_PUBLIC_FIELDS)
        .populate('player2Id', PLAYER_PUBLIC_FIELDS)
        .lean();
    // Jogos de playoff ainda não disputados
    const playoffMatches = await Match.find({ tournamentId, isPlayoff: true, played: false })
        .populate('player1Id', PLAYER_PUBLIC_FIELDS)
        .populate('player2Id', PLAYER_PUBLIC_FIELDS);

    // Para cada vaga configurada, descobre quem é o dono pela classificação
    for (const pm of playoffMatches) {
        const src1 = pm.player1Source;
        if (src1 && src1.class) {
            const p1 = await getPlayerFromStanding(allMatches, src1.class, src1.groupNumber, src1.position);
            if (p1) pm.player1Id = p1.player;
        }
        const src2 = pm.player2Source;
        if (src2 && src2.class) {
            const p2 = await getPlayerFromStanding(allMatches, src2.class, src2.groupNumber, src2.position);
            if (p2) pm.player2Id = p2.player;
        }
        await pm.save();
    }

    ok(res, { message: 'Playoffs atualizados com os atletas classificados!' });
});

// Função auxiliar que calcula o grupo e extrai o jogador da posição desejada
async function getPlayerFromStanding(allMatches, className, groupNumber, position) {
    // CASO ESPECIAL: Repescagem de Melhores 3ºs Colocados Gerais (Códigos 101 e 102)
    if (position === 101 || position === 102) {
        // 1. Descobre quantos grupos existem nesta classe
        const classMatches = allMatches.filter(m => m.className === className);
        const groupNumbers = [...new Set(classMatches.map(m => m.groupNumber))];
        
        let allThirdPlacePlayers = [];

        // 2. Calcula a tabela de cada grupo e captura exclusivamente quem ficou em 3º lugar
        groupNumbers.forEach(grpNum => {
            const groupMatches = classMatches.filter(m => m.groupNumber === grpNum);
            const playersInGroup = [...new Set(groupMatches.flatMap(m => [m.player1Id, m.player2Id]))].filter(Boolean);
            const standing = calculateStanding(playersInGroup, groupMatches);
            
            // Se o grupo tiver pelo menos 3 jogadores, captura o 3º colocado (index 2)
            if (standing && standing[2]) {
                allThirdPlacePlayers.push(standing[2]);
            }
        });

        // 3. Ordena todos os terceiros colocados do torneio usando as mesmas regras oficiais
        // (Pontos -> Vitórias -> Saldo de Sets -> Saldo de Games)
        allThirdPlacePlayers.sort(compareAcrossGroups);

        // 4. Extrai o melhor (index 0 para código 101) ou o segundo melhor (index 1 para código 102)
        const targetIndex = position === 101 ? 0 : 1;
        const athlete = allThirdPlacePlayers[targetIndex];

        if (athlete) {
            const user = await User.findById(athlete.id).lean();
            return {player: user};
        }
        return null;
    }

    // CASO REGULAR: Busca o 1º, 2º ou 3º fixo de um grupo específico (Lógica que você já tem)
    const groupMatches = allMatches.filter(m => m.className === className && m.groupNumber === groupNumber);
    const playersInGroup = [...new Set(groupMatches.flatMap(m => [m.player1Id, m.player2Id]))].filter(Boolean);
    const standing = calculateStanding(playersInGroup, groupMatches);
    
    const athlete = standing[position - 1];
    if (athlete) {
        const user = await User.findById(athlete.id).lean();
        return {player: user};
    }
    return null;
}


// Tela de montagem da chave (admin)
router.get('/admin', requireAdmin, async (req, res) => {
    const selectedTournament = req.filters.tournamentId;
    const selectedClass = req.filters.class || 'A';
    if (!selectedTournament) return res.redirect('/playoffs/matches');

    // Partidas da fase de grupos, para saber quais grupos existem
    const classMatches = await Match.find({
        tournamentId: selectedTournament,
        className: selectedClass,
        isPlayoff: { $ne: true }
    }).lean();

    const activeGroups = [...new Set(
        classMatches.map(m => parseInt(m.groupNumber)).filter(g => !isNaN(g) && g > 0)
    )].sort((a, b) => a - b);

    // Torneio novo ainda sem partidas: oferece os grupos 1 a 3
    if (activeGroups.length === 0) activeGroups.push(1, 2, 3);

    res.render('admin_playoffs', { selectedTournament, selectedClass, activeGroups });
});

// Formulário da chave: cria as quartas (com a regra de cada vaga), semifinais e final.
// Vaga = "grupo-posição" (ex.: 2-1 = 1º do grupo 2) ou 101/102 (melhores 3º colocados).
router.post('/setup-bracket', requireAdmin, async (req, res) => {
    const parsed = schemas.bracketSetup.safeParse(req.body ?? {});
    if (!parsed.success) throw validationError(parsed.error);
    const body = parsed.data;
    const tournamentId = body.tournamentId;
    const className = body.class;

    const slot = (raw) => {
        if (raw.includes('-')) {
            const [g, p] = raw.split('-').map(Number);
            return { groupNumber: g, position: p };
        }
        return { groupNumber: 0, position: Number(raw) };
    };

    // Limpa a chave antiga deste torneio/classe para não duplicar
    await Match.deleteMany({ tournamentId, className, isPlayoff: true });

    const quarters = [
        { key: 'Q1', next: 'S1', slot: 'player1', p1: body.q1_p1, p2: body.q1_p2 },
        { key: 'Q2', next: 'S1', slot: 'player2', p1: body.q2_p1, p2: body.q2_p2 },
        { key: 'Q3', next: 'S2', slot: 'player1', p1: body.q3_p1, p2: body.q3_p2 },
        { key: 'Q4', next: 'S2', slot: 'player2', p1: body.q4_p1, p2: body.q4_p2 }
    ];
    for (const q of quarters) {
        await Match.create({
            tournamentId, className, isPlayoff: true, playoffStage: 'quartas',
            playoffKey: q.key, nextPlayoffKey: q.next, nextPlayoffSlot: q.slot, played: false,
            player1Source: { class: className, ...slot(q.p1) },
            player2Source: { class: className, ...slot(q.p2) },
        });
    }

    // Semifinais e final, vazias até os vencedores avançarem
    await Match.create({ tournamentId, className, isPlayoff: true, playoffStage: 'semifinal', playoffKey: 'S1', nextPlayoffKey: 'F1', nextPlayoffSlot: 'player1', played: false });
    await Match.create({ tournamentId, className, isPlayoff: true, playoffStage: 'semifinal', playoffKey: 'S2', nextPlayoffKey: 'F1', nextPlayoffSlot: 'player2', played: false });
    await Match.create({ tournamentId, className, isPlayoff: true, playoffStage: 'final', playoffKey: 'F1', played: false });

    res.redirect(`/playoffs/matches?tournamentId=${tournamentId}&class=${className}`);
});

// Chave de playoffs (pública)
router.get('/matches', async (req, res) => {
    const tournaments = await Tournament.find().sort({ startDate: -1 }).lean();
    const selectedTournament = req.filters.tournamentId || (tournaments.length > 0 ? tournaments[0]._id.toString() : null);
    const selectedClass = req.filters.class || 'A';

    const playoffMatches = selectedTournament
        ? await Match.find({ tournamentId: selectedTournament, className: selectedClass, isPlayoff: true })
            .populate('player1Id', PLAYER_PUBLIC_FIELDS)
            .populate('player2Id', PLAYER_PUBLIC_FIELDS)
            .lean()
        : [];

    const stages = {
        quartas: playoffMatches.filter(m => m.playoffStage === 'quartas'),
        semifinal: playoffMatches.filter(m => m.playoffStage === 'semifinal'),
        final: playoffMatches.filter(m => m.playoffStage === 'final')
    };

    res.render('playoffs', { stages, tournaments, selectedTournament, selectedClass });
});

module.exports = router;
