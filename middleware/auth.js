// Middlewares de autorização. Use nas rotas em vez de checar a sessão manualmente.
// Chamadas de API recebem JSON no formato padrão; navegação é levada ao login.
const { wantsJson, createError } = require('../lib/http');

function deny(req, res, next, status, message) {
  if (wantsJson(req)) return next(createError(status, message));
  return res.redirect('/login');
}

function requireLogin(req, res, next) {
  if (req.session && req.session.userId) return next();
  return deny(req, res, next, 401, 'Faça login para continuar.');
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.userId && req.session.role === 'admin') return next();
  return deny(req, res, next, 403, 'Acesso restrito ao administrador.');
}

module.exports = { requireLogin, requireAdmin };
