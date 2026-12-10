const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const BCRYPT_ROUNDS = 12;
const isBcryptHash = (value) => typeof value === 'string' && /^\$2[aby]\$\d{2}\$/.test(value);

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, lowercase: true, trim: true, unique: true },
  // Hash bcrypt. select:false => nunca sai do banco a menos que seja pedido com .select('+password')
  // (isso também impede que o .populate() de partidas exponha a senha).
  password: { type: String, select: false },
  fullName: { type: String, required: true },
  nickname: { type: String, required: false, default: "" },
  phone: { type: String, required: true },
  role: { type: String, enum: ['player', 'admin'], default: 'player' },
  status: {
    type: String,
    enum: ['active', 'pending', 'rejected'],
    default: 'active' // Usuários antigos continuam ativos por padrão
  },
  creationDate: { type: Date, default: Date.now }
}, { collection: 'users' });

// Gera o hash sempre que a senha for definida/alterada via save()
userSchema.pre('save', async function () {
  if (this.isModified('password') && this.password && !isBcryptHash(this.password)) {
    this.password = await bcrypt.hash(this.password, BCRYPT_ROUNDS);
  }
});

// Confere a senha. Aceita senhas legadas em texto puro e já as converte para hash.
// Requer que o documento tenha sido buscado com .select('+password').
userSchema.methods.verifyPassword = async function (candidate) {
  if (!this.password || typeof candidate !== 'string' || candidate.length === 0) return false;

  if (isBcryptHash(this.password)) {
    return bcrypt.compare(candidate, this.password);
  }

  // Legado: senha gravada em texto puro antes da migração
  if (candidate !== this.password) return false;
  // Atribui o hash direto (atribuir o mesmo texto não marcaria o campo como alterado)
  this.password = await bcrypt.hash(candidate, BCRYPT_ROUNDS);
  await this.save();
  return true;
};

// Nunca serializar a senha (res.json, JSON.stringify em views etc.)
const stripPassword = (_doc, ret) => { delete ret.password; return ret; };
userSchema.set('toJSON', { transform: stripPassword });
userSchema.set('toObject', { transform: stripPassword });

userSchema.statics.isBcryptHash = isBcryptHash;

module.exports = mongoose.model('User', userSchema);
