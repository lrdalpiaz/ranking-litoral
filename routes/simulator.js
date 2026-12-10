const express = require('express');
const router = express.Router();
const Match = require('../models/Match');
const { PLAYER_PUBLIC_FIELDS } = require('../models/fields');
const Tournament = require('../models/Tournament');

// Simulador de resultados (público)
router.get('/', async (req, res) => {
    const tournaments = await Tournament.find().sort({ startDate: -1 }).lean();
    const selectedTournament = req.filters.tournamentId || (tournaments.length > 0 ? tournaments[0]._id.toString() : null);
    const selectedClass = req.filters.class || 'A';

    // Todos os jogos da classe, para saber quais grupos existem
    const classMatches = selectedTournament
        ? await Match.find({ tournamentId: selectedTournament, className: selectedClass })
            .populate('player1Id', PLAYER_PUBLIC_FIELDS)
            .populate('player2Id', PLAYER_PUBLIC_FIELDS)
            .lean()
        : [];
    const groups = [...new Set(classMatches.map(m => m.groupNumber))].filter(Boolean).sort((a, b) => a - b);

    // Sem grupo na URL: o primeiro grupo existente desta classe
    const selectedGroup = String(req.filters.group || groups[0] || 1);
    const matches = classMatches.filter(m => m.groupNumber === Number(selectedGroup));

    res.render('simulator', { matches, tournaments, groups, selectedTournament, selectedClass, selectedGroup });
});

module.exports = router;
