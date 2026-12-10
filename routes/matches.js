var express = require('express');
var router = express.Router();
const Match = require('../models/Match');
const { PLAYER_PUBLIC_FIELDS } = require('../models/fields');
const User = require('../models/User');
const Tournament = require('../models/Tournament');
const { calculateStanding } = require('../public/javascripts/rankingLogic');
const ScoreRules = require('../public/javascripts/scoreRules');
const { requireAdmin } = require('../middleware/auth');

router.get('/pending', async (req, res) => {
    try {
        const { tournamentId, class: qClass, group: qGroup } = req.query;
        
        // 1. Busca todos os torneios para o filtro
        const tournaments = await Tournament.find().sort({ startDate: -1 });
        
        // 2. Define o Torneio padrão (o mais recente) se nenhum for selecionado
        const selectedTournament = tournamentId || (tournaments[0] ? tournaments[0]._id.toString() : null);
        const selectedClass = qClass || 'A';
        const selectedGroup = qGroup || '1';

        let query= {}; // Ou remova para ver todos, como fizemos antes
        if (selectedTournament) query.tournamentId = selectedTournament;
        if (selectedClass) query.className = selectedClass;
        if (selectedGroup) query.groupNumber = parseInt(selectedGroup);

        // Busca os dados do administrador logado na sessão
        let adminUser = null;
        if (req.session.userId) {
            adminUser = await User.findById(req.session.userId).lean();
        }
        const matches = await Match.find(query)
            .populate('player1Id', PLAYER_PUBLIC_FIELDS) // 👈 Traz os dados de e-mail, apelido e telefone do Player 1
            .populate('player2Id', PLAYER_PUBLIC_FIELDS)
            .sort({ round: 1, className: 1, groupNumber: 1 })
            .lean()
            .exec();
        res.render('pending_matches', { 
            matches, 
            tournaments,
            selectedTournament,
            selectedClass, 
            selectedGroup,
            adminUser
        });
    } catch (err) {
        res.status(500).send("Erro ao filtrar jogos.");
    }
});

router.get('/admin/export-week/:round', async (req, res) => {
        try {
        if (!req.session.userId || req.session.role !== 'admin') {
            return res.status(403).json({ success: false, error: 'Não autorizado.' });
        }

        const roundNumber = parseInt(req.params.round);
        const { tournamentId } = req.query; // 👈 CAPTURA O TORNEIO ATIVO DA BARRA DE FILTROS
        if (!tournamentId) {
            return res.status(400).json({ success: false, error: 'Tournament ID é obrigatório.' });
        }

        // CORREÇÃO CRUCIAL: Filtra por Semana, Torneio E garante que é Fase de Grupos
        const matches = await Match.find({
            round: roundNumber,
            tournamentId: tournamentId,
            isPlayoff: false // 👈 Evita misturar jogos de mata-mata aqui
        })
        .populate('player1Id', PLAYER_PUBLIC_FIELDS) // 👈 Traz os dados de e-mail, apelido e telefone do Player 1
        .populate('player2Id', PLAYER_PUBLIC_FIELDS)
        .sort({ className: 1, groupNumber: 1, player1: 1 })
        .lean();

        // Agrupa os confrontos por Classe dentro de um objeto mapeado
        const bulletinData = {};

        matches.forEach(match => {
            const className = `Classe ${match.className}`;
            if (!bulletinData[className]) {
                bulletinData[className] = [];
            }

            // Texto do placar no boletim: sets (2 X 0, 1 X 2), WO ou jogo não realizado
            let scoreText = "X";
            if (match.played) {
                const o = ScoreRules.matchOutcome(match);
                if (o.result === 'not_played') scoreText = "(não realizado)";
                else if (o.walkover) scoreText = `${o.sets.p1} X ${o.sets.p2} (WO)`;
                else if (o.counted) scoreText = `${o.sets.p1} X ${o.sets.p2}`;
            }

            bulletinData[className].push({
                p1: match.player1Id ? match.player1Id.name : '?',
                p2: match.player2Id ? match.player2Id.name : '?',
                score: scoreText
            });
        });

        res.json({ success: true, bulletin: bulletinData });
    } catch (err) {
        console.error('Erro ao exportar semana:', err);
        res.status(500).json({ success: false, error: 'Erro interno ao gerar o boletim.' });
    }
});

router.get('/filter', async (req, res) => {
    try {
        const { tournamentId, class: qClass, group: qGroup } = req.query;
        let query = { 
            tournamentId, 
            className: qClass, 
            groupNumber: parseInt(qGroup) 
        };
        
        // const matches = await Match.find(query).sort({ round: 1 });
        const matches = await Match.find(query)
            .populate('player1Id', PLAYER_PUBLIC_FIELDS) // 👈 Traz os dados de e-mail, apelido e telefone do Player 1
            .populate('player2Id', PLAYER_PUBLIC_FIELDS)
            .sort({ round: 1, className: 1, groupNumber: 1 })
            .lean()
            .exec();
        // Retornamos os dados e o usuário logado para controle de permissão no front
        res.json({ 
            matches, 
            user: req.session.userEmail ? { email: req.session.userEmail, phone: req.session.phone, role: req.session.role } : null
        });
    } catch (err) {
        console.error('Erro ao filtrar jogos:', err);
        res.status(500).json({ error: 'Erro interno ao filtrar jogos.' });
    }
});

// Abre o formulário de placar para um jogo específico
router.get('/score/:id', requireAdmin, async (req, res) => {
    try {
        const match = await Match.findById(req.params.id)
                .populate('player1Id', PLAYER_PUBLIC_FIELDS) // 👈 Traz os dados de e-mail, apelido e telefone do Player 1
                .populate('player2Id', PLAYER_PUBLIC_FIELDS)
                .lean();
        if (!match) return res.status(404).send("Match not found");

        res.render('update-match', { match });
    } catch (err) {
        res.status(500).send("Error loading match data.");
    }
});

// Lança, altera ou zera o placar de uma partida (somente admin).
// Aceita formulário (tela /matches/score/:id) ou JSON (edição inline na agenda).
// Campos: outcome = 'normal' | 'wo_p1' | 'wo_p2' | 'not_played' | 'reset', s1p1..s3p2
router.post('/update/:id', requireAdmin, async (req, res) => {
    const wantsJson = req.is('application/json');
    const backUrl = (m) => m.isPlayoff
        ? `/playoffs/matches?tournamentId=${m.tournamentId}&class=${m.className}`
        : `/matches/pending?tournamentId=${m.tournamentId}&class=${m.className}&group=${m.groupNumber || 1}`;

    const fail = async (status, message, match) => {
        if (wantsJson) return res.status(status).json({ success: false, error: message });
        if (!match) return res.status(status).send(message);
        const populated = await Match.findById(match._id)
            .populate('player1Id', PLAYER_PUBLIC_FIELDS)
            .populate('player2Id', PLAYER_PUBLIC_FIELDS)
            .lean();
        return res.status(status).render('update-match', { match: populated, error: message, submitted: req.body });
    };

    try {
        const match = await Match.findById(req.params.id);
        if (!match) return fail(404, 'Partida não encontrada.');

        const body = req.body || {};
        const blank = ['s1p1', 's1p2', 's2p1', 's2p2'].every((k) => body[k] === '' || body[k] === undefined);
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
            return wantsJson ? res.json({ success: true, match: match.toObject() }) : res.redirect(backUrl(match));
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

        return wantsJson ? res.json({ success: true, match: match.toObject() }) : res.redirect(backUrl(match));
    } catch (err) {
        console.error('Erro ao salvar placar:', err);
        return fail(500, 'Erro interno ao atualizar os resultados.');
    }
});


router.get('/ranking', async (req, res) => {
    try {
        // 1. Busca todas as temporadas para preencher o seletor
        const tournaments = await Tournament.find().sort({ startDate: -1 }).lean();
        
        // Se não houver torneio na URL, pega o mais recente como padrão
        const selectedTournament = req.query.tournamentId || (tournaments.length > 0 ? tournaments[0]._id.toString() : null);

        // 2. Busca apenas as partidas vinculadas ao torneio selecionado (sempre com .lean())
        const allMatches = await Match.find({ tournamentId: selectedTournament })
            .populate('player1Id', PLAYER_PUBLIC_FIELDS) // 👈 Traz os dados de e-mail, apelido e telefone do Player 1
            .populate('player2Id', PLAYER_PUBLIC_FIELDS)
            .lean();
        const tournamentData = {};

        // 3. Organiza as partidas por Classe e depois por Grupo
        allMatches.forEach(m => {
            // Ignora partidas que não possuem classe ou grupo definidos no banco
            if (!m.className || !m.groupNumber) return;

            if (!tournamentData[m.className]) tournamentData[m.className] = {};
            if (!tournamentData[m.className][m.groupNumber]) {
                tournamentData[m.className][m.groupNumber] = [];
            }
            tournamentData[m.className][m.groupNumber].push(m);
        });

        // 4. Processa o Ranking para cada Grupo individualmente
        for (let cls in tournamentData) {
            for (let grp in tournamentData[cls]) {
                const matchesOfGroup = tournamentData[cls][grp];
                
                // Extrai atletas únicos filtrando valores nulos, vazios ou folgas (BYE)
                const playersInGroup = [...new Set(
                    matchesOfGroup.flatMap(m => [m.player1Id, m.player2Id])
                )].filter(name => name && name !== "BYE" && name !== "FOLGA");
                
                // Executa o motor de cálculo apenas se houver jogadores no grupo
                if (playersInGroup.length > 0) {
                    tournamentData[cls][grp] = calculateStanding(playersInGroup, matchesOfGroup);
                } else {
                    tournamentData[cls][grp] = [];
                }
            }
        }

        // 5. Garante que as classes padrão existam no objeto para o Pug não dar erro de loop
        ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach(cls => {
            if (!tournamentData[cls]) tournamentData[cls] = {};
        });

        // 6. Envia todas as variáveis para o Pug
        res.render('ranking', { 
            tournamentData, 
            tournaments, 
            selectedTournament 
        });
    } catch (err) {
        console.error("Erro no processamento do Ranking:", err);
        res.status(500).send("Erro interno ao processar a tabela de classificação.");
    }
});

module.exports = router;
