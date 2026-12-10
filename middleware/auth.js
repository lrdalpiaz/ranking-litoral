// Middlewares de autorização. Use nas rotas em vez de checar a sessão manualmente.

const wantsJson = (req) =>
  req.xhr || req.method !== 'GET' || (req.get('accept') || '').includes('application/json');

function requireLogin(req, res, next) {
  if (req.session && req.session.userId) return next();
  if (wantsJson(req)) return res.status(401).json({ success: false, error: 'Faça login para continuar.' });
  return res.redirect('/login');
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.userId && req.session.role === 'admin') return next();
  if (wantsJson(req)) return res.status(403).json({ success: false, error: 'Acesso restrito ao administrador.' });
  return res.redirect('/login');
}

module.exports = { requireLogin, requireAdmin };
