// Valida partes da requisição com schemas zod (lib/schemas.js).
//   router.post('/x', validate({ body: schemas.algo, params: schemas.idParam }), handler)
// Dados válidos ficam em req.valid.body / req.valid.params (já convertidos e limpos).
// Inválido → erro 400 com a primeira mensagem e o detalhe por campo (formato padrão de lib/http.js).
const { createError } = require('./http');

function issueDetails(error) {
  const details = {};
  for (const issue of error.issues) {
    const field = issue.path.join('.') || '_';
    if (!details[field]) details[field] = issue.message;
  }
  return details;
}

function validationError(error) {
  return createError(400, error.issues[0]?.message || 'Dados inválidos.', { details: issueDetails(error) });
}

function validate(schemas) {
  return (req, _res, next) => {
    req.valid = req.valid || {};
    for (const part of ['params', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (!result.success) return next(validationError(result.error));
      req.valid[part] = result.data;
    }
    next();
  };
}

module.exports = { validate, validationError };
