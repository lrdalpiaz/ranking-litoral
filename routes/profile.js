const express = require('express');
const User = require('../models/User');
const { passwordChangeLimiter } = require('../middleware/rateLimits');
const { requireLogin } = require('../middleware/auth');
const { api, ok, createError } = require('../lib/http');
const { validate } = require('../lib/validate');
const schemas = require('../lib/schemas');
const router = express.Router();

// Página "Meus dados"
router.get('/', requireLogin, async (req, res) => {
  const user = await User.findById(req.session.userId).lean();
  if (!user) throw createError(404, 'Usuário não localizado no sistema.');
  res.render('profile', { title: 'Meus Dados', user });
});

// API: atualiza nome, apelido, celular e e-mail
router.post('/update-profile', api, requireLogin, validate({ body: schemas.profileUpdate }), async (req, res) => {
  const { fullName, nickname, email, phone } = req.valid.body;

  // E-mail é o login: não pode pertencer a outra conta
  const emailTaken = await User.exists({ email, _id: { $ne: req.session.userId } });
  if (emailTaken) throw createError(400, 'Este e-mail já está em uso por outra conta.');

  await User.findByIdAndUpdate(req.session.userId, { $set: { fullName, nickname, email, phone } });
  req.session.userEmail = email; // mantém a sessão coerente com o novo e-mail
  ok(res, { message: 'Seus dados foram atualizados com sucesso!' });
});

// API: troca de senha (confere a senha atual)
router.post('/change-password', api, passwordChangeLimiter, requireLogin, validate({ body: schemas.passwordChange }), async (req, res) => {
  const { currentPassword, newPassword } = req.valid.body;

  // Busca o usuário com o hash (por padrão não é carregado) para conferir a senha antiga
  const user = await User.findById(req.session.userId).select('+password');
  if (!user || !(await user.verifyPassword(currentPassword))) {
    throw createError(400, 'A senha atual informada está incorreta.');
  }

  user.password = newPassword; // o hook pre('save') do model gera o hash bcrypt
  await user.save();
  ok(res, { message: 'Senha alterada com sucesso!' });
});

module.exports = router;
