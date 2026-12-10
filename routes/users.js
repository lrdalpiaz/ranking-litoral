const express = require('express');
const User = require('../models/User');
const { requireAdmin } = require('../middleware/auth');
const router = express.Router();

// Listagens de usuários: somente admin, e nunca com senha
router.get('/usuarios', requireAdmin, async (req, res) => {
try {
    // Busca todos os usuários do MongoDB Atlas
    const listaUsuarios = await User.find().select('name nickname email phone role status').lean();
    
    // Renderiza o arquivo 'usuarios.pug' enviando os dados
    res.render('users', { 
      titulo: 'Lista de Usuários', 
      users: listaUsuarios 
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Erro ao buscar usuários.");
  }
});

/* GET users listing. */
router.get('/', requireAdmin, async (req, res) => {
  try {
    const usuarios = await User.find().select('name nickname email phone role status').lean();
    res.json(usuarios);
  } catch (error) {
    res.status(500).send("Erro ao buscar dados.");
  }
});

module.exports = router;
