// Proteção contra CSRF: requisições que alteram dados (POST/PUT/PATCH/DELETE) só são aceitas
// se vierem do próprio site. Navegadores modernos sempre enviam o cabeçalho Origin nesses casos;
// quando ele falta, usamos o Referer. Somado ao cookie SameSite=Lax, impede que outro site
// dispare ações (lançar placar, aprovar usuário...) usando a sessão do admin.
const { createError } = require('../lib/http');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function hostOf(url) {
  try { return new URL(url).host; } catch { return null; }
}

module.exports = function originCheck(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const expectedHost = req.get('x-forwarded-host') && req.app.get('trust proxy')
    ? req.get('x-forwarded-host')
    : req.get('host');
  const source = req.get('origin') || req.get('referer');

  if (source && hostOf(source) === expectedHost) return next();

  console.warn(`Bloqueado (origem inválida): ${req.method} ${req.originalUrl} origin=${source || '-'}`);
  return next(createError(403, 'Requisição bloqueada: origem inválida.'));
};
