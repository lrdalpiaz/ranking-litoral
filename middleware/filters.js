// Filtros de URL (?tournamentId=&class=&group=) validados, em req.filters.
//
// No Express 5, req.query é recalculado a cada leitura: apagar ou trocar valores nele não tem
// efeito. Por isso as rotas leem SEMPRE req.filters, nunca req.query.
// - Evita XSS refletido (ex.: ?tournamentId=');alert(1);// renderizado na página)
// - Evita injeção de operadores do Mongo (ex.: ?class[$ne]=A)
// Valor inválido é descartado; a rota usa o padrão quando o filtro falta.
const { queryFilters } = require('../lib/schemas');

module.exports = function filters(req, _res, next) {
  const query = req.query || {};
  const out = {};
  for (const [key, schema] of Object.entries(queryFilters)) {
    const value = query[key];
    if (typeof value !== 'string') continue;
    const result = schema.safeParse(value);
    if (result.success) out[key] = result.data;
  }
  req.filters = out;
  next();
};
