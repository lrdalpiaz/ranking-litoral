var express = require('express');
const User = require('../models/User');
const { loginLimiter } = require('../middleware/rateLimits');
var router = express.Router();

router.get('/login', (req, res) => {
  res.render('login');
});

router.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/matches/pending');
});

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
          req.session.save(() => res.redirect('/matches/pending'));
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
