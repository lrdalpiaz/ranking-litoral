const express = require('express');
const User = require('../models/User');
const Tournament = require('../models/Tournament');
const Match = require('../models/Match');
const { requireAdmin } = require('../middleware/auth');
const { api, ok, createError } = require('../lib/http');
const { validate } = require('../lib/validate');
const schemas = require('../lib/schemas');
const router = express.Router();

// Tela de substituição de atletas (admin)
router.get('/admin/edit', requireAdmin, async (req, res) => {
    // Todos os torneios, para o filtro do topo
    const tournaments = await Tournament.find().sort({ startDate: -1 }).lean();

    const selectedTournament = req.filters.tournamentId || (tournaments[0] ? tournaments[0]._id.toString() : '');
    const selectedClass = req.filters.class || 'A';

    // Jogadores ativos, para o dropdown de substitutos
    const allPlayers = await User.find({ status: 'active' }).sort({ name: 1 }).lean();

    // Quem já tem partidas neste torneio e classe (atletas escalados hoje)
    const matches = selectedTournament
        ? await Match.find({ tournamentId: selectedTournament, className: selectedClass }).lean()
        : [];
    const uniquePlayerIds = new Set();
    matches.forEach(m => {
        if (m.player1Id) uniquePlayerIds.add(m.player1Id.toString());
        if (m.player2Id) uniquePlayerIds.add(m.player2Id.toString());
    });
    const currentPlayers = allPlayers.filter(p => uniquePlayerIds.has(p._id.toString()));

    res.render('edit_group', {
        title: 'Editar Grupos e Substituições',
        tournaments,
        selectedTournament,
        selectedClass,
        currentPlayers,
        allPlayers
    });
});

// API: troca o atleta em todas as partidas PENDENTES dele naquela classe do torneio
router.post('/admin/substitute-player', api, requireAdmin, validate({ body: schemas.substitutePlayer }), async (req, res) => {
    const { tournamentId, className, oldPlayerId, newPlayerId } = req.valid.body;

    // O substituto não pode já estar escalado nesta classe do torneio
    // (senão ficaria com jogos contra si mesmo ou em dois grupos).
    const alreadyPlaying = await Match.exists({
        tournamentId, className,
        $or: [{ player1Id: newPlayerId }, { player2Id: newPlayerId }],
    });
    if (alreadyPlaying) throw createError(400, 'O substituto já joga nesta classe do torneio. Escolha outro atleta.');

    const substitute = await User.exists({ _id: newPlayerId, status: 'active' });
    if (!substitute) throw createError(400, 'Substituto não encontrado ou inativo.');

    const updateP1 = await Match.updateMany(
        { tournamentId, className, player1Id: oldPlayerId, played: false },
        { $set: { player1Id: newPlayerId } }
    );
    const updateP2 = await Match.updateMany(
        { tournamentId, className, player2Id: oldPlayerId, played: false },
        { $set: { player2Id: newPlayerId } }
    );
    const total = (updateP1.modifiedCount || 0) + (updateP2.modifiedCount || 0);

    ok(res, { message: `Substituição concluída! Total de ${total} partidas pendentes alteradas com sucesso.` });
});

module.exports = router;
