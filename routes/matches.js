const express = require('express');
const router = express.Router();
const Match = require('../models/Match');
const { PLAYER_PUBLIC_FIELDS } = require('../models/fields');
const User = require('../models/User');
const Tournament = require('../models/Tournament');
const { calculateStanding } = require('../public/javascripts/rankingLogic');
const ScoreRules = require('../public/javascripts/scoreRules');
const { requireAdmin } = require('../middleware/auth');
const { api, ok, createError, wantsJson } = require('../lib/http');
const { validate, validationError } = require('../lib/validate');
const schemas = require('../lib/schemas');
const CLASSES = require('../models/classes');

// Agenda (pública). Filtros: ?tournamentId=&class=&group=
router.get('/pending', async (req, res) => {
    const tournaments = await Tournament.find().sort({ startDate: -1 }).lean();
    const selectedTournament = req.filters.tournamentId || (tournaments[0] ? tournaments[0]._id.toString() : null);
    const selectedClass = req.filters.class || 'A';
    const selectedGroup = String(req.filters.group || 1);

    // Telefone do admin logado (para o boletim semanal pelo WhatsApp)
    const adminUser = req.session.userId ? await User.findById(req.session.userId).lean() : null;

    const matches = selectedTournament
        ? await Match.find({ tournamentId: selectedTournament, className: selectedClass, groupNumber: Number(selectedGroup) })
            .populate('player1Id', PLAYER_PUBLIC_FIELDS)
            .populate('player2Id', PLAYER_PUBLIC_FIELDS)
            .sort({ round: 1, className: 1, groupNumber: 1 })
            .lean()
        : [];

    res.render('pending_matches', { matches, tournaments, selectedTournament, selectedClass, selectedGroup, adminUser });
});

// API (admin): jogos de uma semana, agrupados por classe, para o boletim do WhatsApp
router.get('/admin/export-week/:round', api, requireAdmin, validate({ params: schemas.exportWeek }), async (req, res) => {
    const { round } = req.valid.params;
    const { tournamentId } = req.filters;
    if (!tournamentId) throw createError(400, 'Informe a temporada.');

    // Só fase de grupos (não mistura jogos de mata-mata)
    const matches = await Match.find({ round, tournamentId, isPlayoff: { $ne: true } })
        .populate('player1Id', PLAYER_PUBLIC_FIELDS)
        .populate('player2Id', PLAYER_PUBLIC_FIELDS)
        .sort({ className: 1, groupNumber: 1 })
        .lean();

    const bulletin = {};
    matches.forEach(match => {
        const className = `Classe ${match.className}`;
        if (!bulletin[className]) bulletin[className] = [];

        // Texto do placar no boletim: sets (2 X 0, 1 X 2), WO ou jogo não realizado
        let score = 'X';
        if (match.played) {
            const o = ScoreRules.matchOutcome(match);
            if (o.result === 'not_played') score = '(não realizado)';
            else if (o.walkover) score = `${o.sets.p1} X ${o.sets.p2} (WO)`;
            else if (o.counted) score = `${o.sets.p1} X ${o.sets.p2}`;
        }
        bulletin[className].push({
            p1: match.player1Id ? match.player1Id.name : '?',
            p2: match.player2Id ? match.player2Id.name : '?',
            score
        });
    });

    ok(res, { bulletin });
});

// API: jogos de um grupo (troca de filtro na agenda, sem recarregar a página)
router.get('/filter', api, async (req, res) => {
    const { tournamentId, class: className, group } = req.filters;
    if (!tournamentId || !className || !group) throw createError(400, 'Informe temporada, classe e grupo.');

    const matches = await Match.find({ tournamentId, className, groupNumber: group })
        .populate('player1Id', PLAYER_PUBLIC_FIELDS)
        .populate('player2Id', PLAYER_PUBLIC_FIELDS)
        .sort({ round: 1 })
        .lean();
    ok(res, { matches });
});

// Formulário de placar de um jogo (admin)
router.get('/score/:id', requireAdmin, validate({ params: schemas.idParam }), async (req, res) => {
    const match = await Match.findById(req.valid.params.id)
        .populate('player1Id', PLAYER_PUBLIC_FIELDS)
        .populate('player2Id', PLAYER_PUBLIC_FIELDS)
        .lean();
    if (!match) throw createError(404, 'Partida não encontrada.');
    res.render('update-match', { match });
});

// Lança, altera ou zera o placar de uma partida (somente admin).
// Aceita formulário (tela /matches/score/:id, responde com página) ou JSON (edição inline na agenda,
// responde no formato padrão da API). Campos: outcome = 'normal' | 'wo_p1' | 'wo_p2' | 'not_played' | 'reset', s1p1..s3p2
router.post('/update/:id', (req, res, next) => { if (req.is('application/json')) req.api = true; next(); },
  requireAdmin, validate({ params: schemas.idParam }), async (req, res) => {
    const backUrl = (m) => m.isPlayoff
        ? `/playoffs/matches?tournamentId=${m.tournamentId}&class=${m.className}`
        : `/matches/pending?tournamentId=${m.tournamentId}&class=${m.className}&group=${m.groupNumber || 1}`;

    // Erro de placar: na API vira JSON; no formulário, a mesma tela com a mensagem e o que foi digitado
    const fail = async (status, message, match) => {
        if (wantsJson(req) || !match) throw createError(status, message);
        const populated = await Match.findById(match._id)
            .populate('player1Id', PLAYER_PUBLIC_FIELDS)
            .populate('player2Id', PLAYER_PUBLIC_FIELDS)
            .lean();
        return res.status(status).render('update-match', { match: populated, error: message, submitted: req.body });
    };

    const match = await Match.findById(req.valid.params.id);
    if (!match) return fail(404, 'Partida não encontrada.');

    const parsed = schemas.matchUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
        if (wantsJson(req)) throw validationError(parsed.error);
        return fail(400, parsed.error.issues[0].message, match);
    }
    const body = parsed.data;
    const blank = ['s1p1', 's1p2', 's2p1', 's2p2'].every((k) => body[k] === '' || body[k] === undefined || body[k] === null);
    const isReset = body.action === 'reset' || body.outcome === 'reset' || (!body.outcome && blank);

    // Playoff: jogo seguinte da chave (para onde vai o vencedor)
    const nextMatch = match.isPlayoff && match.nextPlayoffKey
        ? await Match.findOne({ tournamentId: match.tournamentId, className: match.className, playoffKey: match.nextPlayoffKey, isPlayoff: true })
        : null;
    const nextSlot = match.nextPlayoffSlot === 'player1' ? 'player1Id' : 'player2Id';

    // Zerar: volta a partida para "pendente".
    // Em playoff só é permitido se a fase seguinte ainda não foi disputada (e a vaga dela é esvaziada).
    if (isReset) {
        if (nextMatch && nextMatch.played) {
            return fail(409, `Zere antes o resultado do jogo ${nextMatch.playoffKey}, que já foi disputado.`, match);
        }
        if (nextMatch && match.played) await Match.updateOne({ _id: nextMatch._id }, { $set: { [nextSlot]: null } });
        match.set1 = { p1: null, p2: null };
        match.set2 = { p1: null, p2: null };
        match.set3 = { p1: null, p2: null };
        match.result = null;
        match.played = false;
        await match.save();
        return wantsJson(req) ? ok(res, { match: match.toObject() }) : res.redirect(backUrl(match));
    }

    const validation = ScoreRules.validateResult(body, { isPlayoff: match.isPlayoff });
    if (!validation.ok) return fail(400, validation.error, match);

    const { result, set1, set2, set3 } = validation.value;

    // Playoff: o vencedor avança para o próximo jogo da chave
    let nextUpdate = null;
    if (match.isPlayoff) {
        if (!match.player1Id || !match.player2Id) {
            return fail(400, 'Os dois atletas precisam estar definidos antes de lançar o resultado.', match);
        }
        if (nextMatch) {
            const outcome = ScoreRules.matchOutcome({ played: true, result, set1, set2, set3 });
            const winnerId = outcome.winner === 'p1' ? match.player1Id : match.player2Id;
            const current = nextMatch[nextSlot] ? String(nextMatch[nextSlot]) : null;
            if (nextMatch.played && current !== String(winnerId)) {
                return fail(409, `Não é possível mudar o vencedor: o jogo ${nextMatch.playoffKey} já foi disputado. Zere antes o resultado dele.`, match);
            }
            nextUpdate = { id: nextMatch._id, set: { [nextSlot]: winnerId } };
        }
    }

    match.set1 = set1;
    match.set2 = set2;
    match.set3 = set3;
    match.result = result;
    match.played = true;
    await match.save();

    if (nextUpdate) await Match.updateOne({ _id: nextUpdate.id }, { $set: nextUpdate.set });

    return wantsJson(req) ? ok(res, { match: match.toObject() }) : res.redirect(backUrl(match));
});

// Classificação oficial (pública)
router.get('/ranking', async (req, res) => {
    const tournaments = await Tournament.find().sort({ startDate: -1 }).lean();
    // Sem torneio na URL: o mais recente
    const selectedTournament = req.filters.tournamentId || (tournaments.length > 0 ? tournaments[0]._id.toString() : null);

    const allMatches = selectedTournament
        ? await Match.find({ tournamentId: selectedTournament })
            .populate('player1Id', PLAYER_PUBLIC_FIELDS)
            .populate('player2Id', PLAYER_PUBLIC_FIELDS)
            .lean()
        : [];

    // Partidas por classe e grupo (ignora as sem classe/grupo, como as de playoff)
    const tournamentData = {};
    allMatches.forEach(m => {
        if (!m.className || !m.groupNumber) return;
        if (!tournamentData[m.className]) tournamentData[m.className] = {};
        if (!tournamentData[m.className][m.groupNumber]) tournamentData[m.className][m.groupNumber] = [];
        tournamentData[m.className][m.groupNumber].push(m);
    });

    // Classificação de cada grupo
    for (const cls in tournamentData) {
        for (const grp in tournamentData[cls]) {
            const matchesOfGroup = tournamentData[cls][grp];
            // Atletas únicos, sem vagas vazias ou folgas (BYE)
            const playersInGroup = [...new Set(matchesOfGroup.flatMap(m => [m.player1Id, m.player2Id]))]
                .filter(p => p && p !== 'BYE' && p !== 'FOLGA');
            tournamentData[cls][grp] = playersInGroup.length > 0 ? calculateStanding(playersInGroup, matchesOfGroup) : [];
        }
    }

    // Todas as classes existem no objeto (a view percorre todas)
    CLASSES.forEach(cls => { if (!tournamentData[cls]) tournamentData[cls] = {}; });

    res.render('ranking', { tournamentData, tournaments, selectedTournament });
});

module.exports = router;
