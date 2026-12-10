// Limita tentativas em rotas sensíveis (força bruta de senha e spam de cadastro).
// Contagem em memória: suficiente para uma única instância (Render). Com várias
// instâncias, trocar o store por um compartilhado (Redis/Mongo).
const { rateLimit } = require('express-rate-limit');

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10, // 10 tentativas por IP a cada 15 min
  skipSuccessfulRequests: true, // login bem-sucedido (redirect 302) não conta
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).render('login', {
    error: 'Muitas tentativas de login. Aguarde 15 minutos e tente novamente.',
  }),
});

const jsonLimiter = (limit, windowMs) => rateLimit({
  windowMs,
  limit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' },
});

module.exports = {
  loginLimiter,
  registrationLimiter: jsonLimiter(5, 60 * 60 * 1000), // 5 cadastros por IP/hora
  passwordChangeLimiter: jsonLimiter(10, 15 * 60 * 1000),
};
