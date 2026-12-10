const express = require('express');
const User = require('../models/User');
const { requireAdmin } = require('../middleware/auth');
const { api, ok } = require('../lib/http');
const router = express.Router();

const LIST_FIELDS = 'name nickname email phone role status';

// Lista de usuários (página, admin). Nunca com senha.
router.get('/usuarios', requireAdmin, async (req, res) => {
  const users = await User.find().select(LIST_FIELDS).lean();
  res.render('users', { titulo: 'Lista de Usuários', users });
});

// API: mesma lista em JSON (admin)
router.get('/', api, requireAdmin, async (req, res) => {
  const users = await User.find().select(LIST_FIELDS).lean();
  ok(res, { users });
});

module.exports = router;
