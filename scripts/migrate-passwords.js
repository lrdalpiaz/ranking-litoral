// Converte senhas legadas em texto puro para hash bcrypt.
//
//   node scripts/migrate-passwords.js            -> só mostra o que seria feito (dry run)
//   node scripts/migrate-passwords.js --apply    -> grava os hashes
//
// Contas ainda com a senha padrão "123456" NÃO são convertidas: a senha delas é removida
// (com --apply) e precisam ser redefinidas com scripts/reset-password.js.
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');

const LEGACY_DEFAULT_PASSWORD = '123456';
const apply = process.argv.includes('--apply');

(async () => {
  if (!process.env.MONGODB_URI) throw new Error('Defina MONGODB_URI.');
  await mongoose.connect(process.env.MONGODB_URI);

  const users = await User.find({}).select('+password');
  let hashed = 0, cleared = 0, alreadyOk = 0, empty = 0;

  for (const user of users) {
    if (!user.password) { empty++; continue; }
    if (User.isBcryptHash(user.password)) { alreadyOk++; continue; }

    if (user.password === LEGACY_DEFAULT_PASSWORD) {
      cleared++;
      console.log(`⚠️  senha padrão: ${user.email} (${user.role}) -> precisa de reset`);
      if (apply) await User.updateOne({ _id: user._id }, { $unset: { password: 1 } });
      continue;
    }

    hashed++;
    if (apply) await user.save(); // pre('save') aplica o bcrypt
  }

  console.log(`\n${apply ? 'APLICADO' : 'DRY RUN (use --apply para gravar)'}`);
  console.log(`Convertidas para hash: ${hashed}`);
  console.log(`Senha padrão removida: ${cleared}`);
  console.log(`Já com hash: ${alreadyOk} | Sem senha: ${empty}`);
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error('Erro na migração:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
