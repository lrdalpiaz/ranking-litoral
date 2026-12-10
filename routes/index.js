const express = require('express');
const User = require('../models/User');
const { loginLimiter } = require('../middleware/rateLimits');
const router = express.Router();

router.get('/login', (req, res) => {
  res.render('login');
});

// Logout por POST (um link/imagem de outro site não consegue deslogar o usuário)
router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.redirect('/matches/pending');
  });
});

// Links antigos para /logout apenas levam à página inicial, sem deslogar
router.get('/logout', (req, res) => res.redirect('/matches/pending'));

// Senha padrão antiga (usada pelo seed). Contas que ainda a usam precisam de redefinição pelo admin.
const LEGACY_DEFAULT_PASSWORD = '123456';

router.post('/login', loginLimiter, async (req, res) => {
  const genericError = 'E-mail ou senha incorretos.';
  try {
      const { email, password } = req.body;
      if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
          return res.status(400).render('login', { error: genericError });
      }

      const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');

      // Mesma mensagem para "não existe" e "senha errada" (não revela quais e-mails estão cadastrados)
      if (!user || password === LEGACY_DEFAULT_PASSWORD || !(await user.verifyPassword(password))) {
          return res.status(401).render('login', { error: genericError });
      }

      // Status só é revelado depois de a senha estar correta
      if (user.status === 'pending') {
          return res.status(403).render('login', { error: 'Sua conta está aguardando a aprovação do administrador do Litoral Tour.' });
      }
      if (user.status === 'rejected') {
          return res.status(403).render('login', { error: 'Seu pedido de cadastro foi recusado pela administração.' });
      }

      if (process.env.NODE_ENV === 'production' && !req.secure) {
          // Diagnóstico: em produção a requisição deveria chegar como HTTPS pelo proxy
          console.warn(`Login sem HTTPS reconhecido: protocol=${req.protocol} x-forwarded-proto=${req.get('x-forwarded-proto') || '-'} host=${req.get('host')}`);
      }

      // Gera um novo ID de sessão no login (evita session fixation)
      req.session.regenerate((err) => {
          if (err) {
              console.error('Erro ao regenerar sessão:', err);
              return res.status(500).render('login', { error: 'Erro interno. Tente novamente.' });
          }
          req.session.userId = user._id;
          req.session.userEmail = user.email;
          req.session.userName = user.name;
          req.session.role = user.role || 'player';
          req.session.phone = user.phone;
          req.session.save((saveErr) => {
              if (saveErr) {
                  console.error('Erro ao salvar sessão:', saveErr);
                  return res.status(500).render('login', { error: 'Erro interno ao iniciar a sessão. Tente novamente.' });
              }
              res.redirect('/matches/pending');
          });
      });
  } catch (err) {
      console.error('Erro no login:', err.message);
      res.status(500).render('login', { error: 'Erro interno. Tente novamente.' });
  }
});

/* GET home page. */
router.get('/', function(req, res, next) {
  res.redirect('/matches/pending');
});

module.exports = router;
