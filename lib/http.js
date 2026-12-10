// Padrão de respostas do site
//
// - Navegação (links, formulários comuns): sempre uma PÁGINA. Erros mostram a página de erro.
// - Chamadas feitas pelo JavaScript das telas (fetch): sempre JSON, no mesmo formato:
//     sucesso → { success: true, ...dados }
//     erro    → { success: false, error: 'mensagem para o usuário', details?: { campo: 'mensagem' } }
//
// Rotas de API usam o middleware `api` (marca a requisição); o tratador de erros do app.js
// decide o formato com wantsJson(). No navegador, use window.api() (public/javascripts/ui.js).
const createError = require('http-errors');

function api(req, _res, next) {
  req.api = true;
  next();
}

function wantsJson(req) {
  return Boolean(req.api)
    || Boolean(req.is('application/json'))
    || req.accepts(['html', 'json']) === 'json';
}

// res.json padronizado para sucesso
function ok(res, data = {}) {
  return res.json({ success: true, ...data });
}

module.exports = { api, wantsJson, ok, createError };
