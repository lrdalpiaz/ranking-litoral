// Valida os filtros que chegam pela URL antes de qualquer rota usá-los.
// - Evita XSS refletido (ex.: ?tournamentId=');alert(1);// renderizado em atributos/scripts)
// - Evita injeção de operadores do Mongo (ex.: ?class[$ne]=A vira objeto com o parser do Express)
// Valores inválidos são simplesmente descartados; as rotas já usam um padrão quando o filtro falta.
const RULES = {
  tournamentId: /^[a-f0-9]{24}$/i,
  class: /^[A-H]$/,
  group: /^\d{1,3}$/,
};

module.exports = function sanitizeQuery(req, _res, next) {
  for (const [key, pattern] of Object.entries(RULES)) {
    if (key in req.query) {
      const value = req.query[key];
      if (typeof value !== 'string' || !pattern.test(value)) delete req.query[key];
    }
  }
  next();
};
