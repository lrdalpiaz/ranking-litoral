var express = require('express');
var router = express.Router();
const Match = require('../models/Match');
const { PLAYER_PUBLIC_FIELDS } = require('../models/fields');
const User = require('../models/User');
const Tournament = require('../models/Tournament');
const { calculateStanding } = require('../public/javascripts/rankingLogic');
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

            let scoreText = "X";

            if (match.played) {
                let setsP1 = 0;
                let setsP2 = 0;

                if ((match.set1.p1 || 0) > (match.set1.p2 || 0)) setsP1++;
                else if ((match.set1.p2 || 0) > (match.set1.p1 || 0)) setsP2++;

                if ((match.set2.p1 || 0) > (match.set2.p2 || 0)) setsP1++;
                else if ((match.set2.p2 || 0) > (match.set2.p1 || 0)) setsP2++;

                if (match.set3 && ((match.set3.p1 || 0) > 0 || (match.set3.p2 || 0) > 0)) {
                    if ((match.set3.p1 || 0) > (match.set3.p2 || 0)) setsP1++;
                    else if ((match.set3.p2 || 0) > (match.set3.p1 || 0)) setsP2++;
                }

                scoreText = `${setsP1} X ${setsP2}`;
            }

            bulletinData[className].push({
                p1: match.player1Id.name,
                p2: match.player2Id.name,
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

// Somente admin pode lançar/alterar/zerar placares (antes a rota não checava nada)
router.post('/update/:id', requireAdmin, async (req, res) => {
    try {
        const matchId = req.params.id;
        
        // DETECTOR DE RESET: Se os campos principais vierem em branco do formulário
        const isReset = req.body.s1p1 === "" && req.body.s1p2 === "" && req.body.s2p1 === "" && req.body.s2p2 === "";

        if (isReset) {
            // 1. Busca os dados atuais da partida para avaliar as travas de segurança
            const currentMatch = await Match.findById(matchId);
            if (!currentMatch) return res.status(404).send("Partida não encontrada.");

            // 🛑 TRAVA DE SEGURANÇA BLOQUEANTE: Se for Playoff (mata-mata), impede terminantemente o reset automático
            if (currentMatch.isPlayoff) {
                return res.status(400).send(`
                    <script>
                        alert("⚠️ Bloqueado: Partidas de Playoff (Mata-Mata) não podem ser resetadas automaticamente para evitar a quebra do chaveamento das próximas fases.");
                        window.location.href = document.referrer;
                    </script>
                `);
            }

            // 2. Executa o Reset (Apenas para Fase de Grupos) limpando os sets e voltando para "não jogada"
            await Match.findByIdAndUpdate(matchId, {
                set1: { p1: null, p2: null },
                set2: { p1: null, p2: null },
                set3: { p1: null, p2: null },
                played: false
            });

            // 3. Redirecionamento inteligente do Reset para a fase de grupos
            const urlParams = new URLSearchParams(req.headers.referer ? new URL(req.headers.referer).search : "");
            const activeGroup = urlParams.get('group') || currentMatch.groupNumber || "1";
            return res.redirect(`/matches/pending?tournamentId=${currentMatch.tournamentId}&class=${currentMatch.className}&group=${activeGroup}`);
        }
        // 1. Captura os dados do formulário (converta para número para não dar NaN)
        const s1p1 = parseInt(req.body.s1p1) || 0;
        const s1p2 = parseInt(req.body.s1p2) || 0;
        const s2p1 = parseInt(req.body.s2p1) || 0;
        const s2p2 = parseInt(req.body.s2p2) || 0;
        const s3p1 = parseInt(req.body.s3p1) || 0;
        const s3p2 = parseInt(req.body.s3p2) || 0;

        // 2. Atualiza a partida atual no banco de dados
        const match = await Match.findByIdAndUpdate(matchId, {
            set1: { p1: s1p1, p2: s1p2 },
            set2: { p1: s2p1, p2: s2p2 },
            set3: { p1: s3p1, p2: s3p2 },
            played: true
        }, { new: true });

        if (!match) return res.status(404).send("Partida não encontrada.");

        // =====================================================================
        // MOTOR DE AVANÇO AUTOMÁTICO (EFEITO DOMINÓ DOS PLAYOFFS)
        // =====================================================================
        if (match.isPlayoff && match.nextPlayoffKey) {
            // Lógica oficial de tênis para descobrir o vencedor da partida
            const setsP1 = (s1p1 > s1p2 ? 1 : 0) + (s2p1 > s2p2 ? 1 : 0);
            const setsP2 = (s1p2 > s1p1 ? 1 : 0) + (s2p2 > s2p1 ? 1 : 0);
            
            let winnerId;

            // Verifica vitória direta por 2-0 ou decisão por Super Tie-break no 3º set
            if (setsP1 === 2 || (setsP1 === 1 && setsP2 === 1 && s3p1 > s3p2)) {
                // winnerName = match.player1Id.name;
                // winnerEmail = match.player1Id.email;
                winnerId = match.player1Id;
            } else {
                // winnerName = match.player2Id.name;
                // winnerEmail = match.player2.email;
                winnerId = match.player2Id;
            }

            // Prepara a query dinâmica para injetar no slot correto (player1 ou player2) da próxima fase
            const updateNextStageQuery = {};
            if (match.nextPlayoffSlot === 'player1') {
                // updateNextStageQuery.player1 = winnerName;
                // updateNextStageQuery.player1Email = winnerEmail;
                updateNextStageQuery.player1Id = winnerId;
            } else {
                // updateNextStageQuery.player2 = winnerName;
                // updateNextStageQuery.player2Email = winnerEmail;
                updateNextStageQuery.player2Id = winnerId;
            }

            // Atualiza o próximo jogo da árvore (Ex: se completou Q1, atualiza S1)
            await Match.updateOne({
                tournamentId: match.tournamentId,
                className: match.className,
                playoffKey: match.nextPlayoffKey,
                isPlayoff: true
            }, updateNextStageQuery);
        }

        // =====================================================================
        // REDIRECIONAMENTO INTELIGENTE (FIM DO JSON NA TELA)
        // =====================================================================
        if (match.isPlayoff) {
            // Se for jogo de mata-mata, volta para a tela de chaves mantendo os filtros acesos
            return res.redirect(`/playoffs/matches?tournamentId=${match.tournamentId}&class=${match.className}`);
        } else {
            // Se for jogo da fase de grupos comum, volta para a agenda padrão do torneio
            const urlParams = new URLSearchParams(req.headers.referer ? new URL(req.headers.referer).search : "");
            const activeGroup = urlParams.get('group') || match.groupNumber || "1";
            return res.redirect(`/matches/pending?tournamentId=${match.tournamentId}&class=${match.className}&group=${activeGroup}`);
        }

    } catch (err) {
        console.error("Erro ao salvar placar:", err);
        res.status(500).send("Erro interno ao atualizar os resultados.");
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
