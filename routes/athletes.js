const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const User = require('../models/User');
const Match = require('../models/Match');
const Tournament = require('../models/Tournament');
const { buildAthleteProfile, groupQueries } = require('../lib/athleteStats');

// Só nome e apelido: a página é pública, sem contato
const OPPONENT_FIELDS = 'name nickname';

// Atalho do menu: "Meu histórico"
router.get('/me', (req, res) => {
  if (!req.session.userId) return res.redirect('/login');
  res.redirect(`/atleta/${req.session.userId}`);
});

router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return next();

    const athlete = await User.findById(id).select('name nickname status').lean();
    if (!athlete || athlete.status === 'pending' || athlete.status === 'rejected') return next();

    const playerMatches = await Match.find({ $or: [{ player1Id: id }, { player2Id: id }] })
      .populate('player1Id', OPPONENT_FIELDS)
      .populate('player2Id', OPPONENT_FIELDS)
      .lean();

    const groups = groupQueries(playerMatches);
    const groupMatches = groups.length
      ? await Match.find({ $or: groups }).populate('player1Id', OPPONENT_FIELDS).populate('player2Id', OPPONENT_FIELDS).lean()
      : [];
    const tournamentIds = [...new Set(playerMatches.map((m) => String(m.tournamentId)))];
    const tournaments = await Tournament.find({ _id: { $in: tournamentIds } }).lean();

    const profile = buildAthleteProfile({ playerId: id, tournaments, playerMatches, groupMatches });
    const isMe = String(req.session.userId || '') === String(id);
    res.render('athlete', { athlete, profile, isMe });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
