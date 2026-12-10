const express = require('express');
const User = require('../models/User');
const { registrationLimiter } = require('../middleware/rateLimits');
const { requireAdmin } = require('../middleware/auth');
const { api, ok, createError } = require('../lib/http');
const { validate } = require('../lib/validate');
const schemas = require('../lib/schemas');
const router = express.Router();

// Formulário público de cadastro
router.get('/', (req, res) => {
  res.render('registration', { title: 'Cadastre-se no Circuito' });
});

// API: cria o cadastro (fica pendente até o admin aprovar)
router.post('/submit', api, registrationLimiter, validate({ body: schemas.registration }), async (req, res) => {
  const { fullName, nickname, email, phone, password } = req.valid.body;

  if (await User.exists({ email })) {
    throw createError(400, 'Este usuário já existe! O e-mail informado já está cadastrado.');
  }

  // Apelido é opcional: sem ele, o nome de exibição é o primeiro nome
  await User.create({
    name: nickname || fullName.split(/\s+/)[0],
    fullName,
    nickname,
    email,
    phone,
    password, // o hook pre('save') do model grava o hash bcrypt
    role: 'player',
    status: 'pending',
  });

  ok(res, { message: 'Cadastro realizado com sucesso! Aguarde a aprovação do administrador para fazer login.' });
});

// Tela de novos cadastros (admin)
router.get('/admin/users/pending', requireAdmin, async (req, res) => {
  const pendingUsers = await User.find({ status: 'pending' }).sort({ creationDate: -1 }).lean();
  res.render('pending_users', { title: 'Aprovar Novos Usuários', pendingUsers });
});

// API: aceita ou recusa um cadastro
router.post('/admin/user-moderation', api, requireAdmin, validate({ body: schemas.userModeration }), async (req, res) => {
  const { userId, action } = req.valid.body;
  const updated = await User.findByIdAndUpdate(userId, { $set: { status: action === 'approve' ? 'active' : 'rejected' } });
  if (!updated) throw createError(404, 'Usuário não encontrado.');
  ok(res, { message: action === 'approve' ? 'Usuário aceito na plataforma!' : 'Cadastro recusado com sucesso.' });
});

module.exports = router;
