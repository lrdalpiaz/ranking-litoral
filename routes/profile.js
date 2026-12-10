const express = require('express');
const User = require('../models/User');
const { passwordChangeLimiter } = require('../middleware/rateLimits');
const router = express.Router();

router.get('/', async (req, res) => {
    try {
        // TRICK DE SEGURANÇA: Se não houver ID na sessão, barra o acesso
        if (!req.session || !req.session.userId) {
            return res.redirect('/login'); // Redireciona para o seu endpoint de login
        }

        // Busca os dados oficiais e mais recentes do usuário conectado
        const user = await User.findById(req.session.userId).lean();
        if (!user) {
            return res.status(404).send("Usuário não localizado no sistema.");
        }

        // Renderiza a página passando os dados do próprio usuário
        res.render('profile', { 
            title: 'Meus Dados', 
            user: user 
        });
    } catch (err) {
        console.error(err);
        res.status(500).send("Erro ao carregar o perfil.");
    }
});

// -------------------------------------------------------------------------
// ROTA A: ATUALIZAÇÃO DOS DADOS PESSOAIS (Nome, Apelido, Celular, E-mail)
// -------------------------------------------------------------------------
router.post('/update-profile', async (req, res) => {
    try {
        if (!req.session || !req.session.userId) {
            return res.status(401).json({ success: false, error: 'Sessão expirada. Faça login novamente.' });
        }

        const { fullName, nickname, email, phone } = req.body;

        // VALIDAÇÕES OBRIGATÓRIAS
        if (!fullName || fullName.trim().length < 3) {
            return res.status(400).json({ success: false, error: 'O nome completo é obrigatório.' });
        }
        if (!email || !email.includes('@')) {
            return res.status(400).json({ success: false, error: 'Um e-mail válido é obrigatório.' });
        }
        if (!phone || phone.length < 14) {
            return res.status(400).json({ success: false, error: 'O telefone informado é inválido.' });
        }

        // E-mail é o login: não pode pertencer a outra conta
        const newEmail = email.trim().toLowerCase();
        const emailTaken = await User.exists({ email: newEmail, _id: { $ne: req.session.userId } });
        if (emailTaken) {
            return res.status(400).json({ success: false, error: 'Este e-mail já está em uso por outra conta.' });
        }

        // Atualiza os dados na coleção de Usuários
        await User.findByIdAndUpdate(req.session.userId, {
            $set: {
                fullName: fullName.trim(),
                nickname: nickname ? nickname.trim() : "",
                email: newEmail,
                phone: phone.trim()
            }
        });

        req.session.userEmail = newEmail; // mantém a sessão coerente com o novo e-mail
        res.json({ success: true, message: 'Seus dados foram atualizados com sucesso!' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, error: 'Erro interno ao atualizar os dados.' });
    }
});

// -------------------------------------------------------------------------
// ROTA B: ALTERAÇÃO SEGURA DE SENHA
// -------------------------------------------------------------------------
router.post('/change-password', passwordChangeLimiter, async (req, res) => {
    try {
        if (!req.session || !req.session.userId) {
            return res.status(401).json({ success: false, error: 'Não autorizado.' });
        }

        const { currentPassword, newPassword } = req.body;

        if (!currentPassword || !newPassword) {
            return res.status(400).json({ success: false, error: 'Preencha todos os campos de senha.' });
        }
        if (newPassword.length < 6) {
            return res.status(400).json({ success: false, error: 'A nova senha deve ter no mínimo 6 caracteres.' });
        }

        if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
            return res.status(400).json({ success: false, error: 'Dados inválidos.' });
        }
        if (newPassword === '123456') {
            return res.status(400).json({ success: false, error: 'Escolha uma senha diferente da senha padrão.' });
        }

        // Busca o usuário (incluindo o hash, que por padrão não é carregado) para conferir a senha antiga
        const user = await User.findById(req.session.userId).select('+password');
        if (!user || !(await user.verifyPassword(currentPassword))) {
            return res.status(400).json({ success: false, error: 'A senha atual informada está incorreta.' });
        }

        // O hook pre('save') do model gera o hash bcrypt
        user.password = newPassword;
        await user.save();

        res.json({ success: true, message: 'Senha alterada com sucesso!' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, error: 'Erro interno ao alterar a senha.' });
    }
});

module.exports = router;
