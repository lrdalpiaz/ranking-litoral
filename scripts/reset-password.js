// Gera uma senha temporária aleatória para um usuário e grava o hash.
//   node scripts/reset-password.js email@dominio.com
// Entregue a senha ao jogador e peça para trocá-la em "Meus Dados".
require('dotenv').config();
const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/User');

(async () => {
  const email = (process.argv[2] || '').toLowerCase().trim();
  if (!email) throw new Error('Uso: node scripts/reset-password.js <email>');
  if (!process.env.MONGODB_URI) throw new Error('Defina MONGODB_URI.');

  await mongoose.connect(process.env.MONGODB_URI);
  const user = await User.findOne({ email }).select('+password');
  if (!user) throw new Error(`Usuário não encontrado: ${email}`);

  const tempPassword = crypto.randomBytes(9).toString('base64url');
  user.password = tempPassword;
  await user.save();

  console.log(`Senha temporária de ${email}: ${tempPassword}`);
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
