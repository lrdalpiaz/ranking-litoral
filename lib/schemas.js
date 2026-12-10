// Schemas (zod) do que cada rota aceita. Servem de validação e de documentação.
// Regras de placar NÃO ficam aqui: continuam em public/javascripts/scoreRules.js
// (o schema só confere o formato dos campos; quem decide se o placar é válido é o ScoreRules).
const { z } = require('zod');
const CLASSES = require('../models/classes');

z.config(z.locales.pt());

const LEGACY_DEFAULT_PASSWORD = '123456';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Identificador inválido.');
const classLetter = z.enum(CLASSES, 'Classe inválida.');
const positiveInt = (max) => z.coerce.number().int().min(1).max(max);
const text = (min, max, msg) => z.string(msg).trim().min(min, msg).max(max, `Use no máximo ${max} caracteres.`);
const email = z.string('Um e-mail válido é obrigatório.').trim().toLowerCase().pipe(z.email('Um e-mail válido é obrigatório.'));
const phone = z.string('O telefone informado é inválido.').trim().min(14, 'O telefone informado é inválido.').max(20, 'O telefone informado é inválido.');
const newPassword = z.string('A senha deve ter no mínimo 6 caracteres.')
  .min(6, 'A senha deve ter no mínimo 6 caracteres.')
  .max(200, 'A senha é longa demais.')
  .refine((v) => v !== LEGACY_DEFAULT_PASSWORD, 'Escolha uma senha diferente de 123456.');

// Filtros que chegam pela URL (?tournamentId=&class=&group=). Cada um é validado sozinho:
// valor inválido é descartado e a rota usa o padrão (ver middleware/filters.js).
const queryFilters = {
  tournamentId: objectId,
  class: classLetter,
  group: positiveInt(999),
};

const idParam = z.object({ id: objectId });

const login = z.object({
  email: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1),
});

const profileFields = {
  fullName: text(3, 120, 'O nome completo é obrigatório.'),
  nickname: z.string().trim().max(40, 'Use no máximo 40 caracteres no apelido.').optional().default(''),
  email,
  phone,
};

const profileUpdate = z.object(profileFields);

const registration = z.object({ ...profileFields, password: newPassword });

const passwordChange = z.object({
  currentPassword: z.string('Preencha todos os campos de senha.').min(1, 'Preencha todos os campos de senha.'),
  newPassword,
});

const userModeration = z.object({
  userId: objectId,
  action: z.enum(['approve', 'reject'], 'Ação inválida.'),
});

const substitutePlayer = z.object({
  tournamentId: objectId,
  className: classLetter,
  oldPlayerId: objectId,
  newPlayerId: objectId,
}).refine((b) => b.oldPlayerId !== b.newPlayerId, { message: 'Selecione um substituto diferente do jogador atual.', path: ['newPlayerId'] });

// Placar: formato dos campos (números vêm como texto do formulário ou número do JSON)
const scoreField = z.union([z.string().trim().max(3), z.number().int().min(0).max(99), z.null()]).optional();
const matchUpdate = z.object({
  outcome: z.enum(['normal', 'wo_p1', 'wo_p2', 'not_played', 'reset'], 'Tipo de resultado inválido.').optional(),
  action: z.enum(['reset', 'save']).optional(),
  s1p1: scoreField, s1p2: scoreField, s2p1: scoreField, s2p2: scoreField, s3p1: scoreField, s3p2: scoreField,
});

const exportWeek = z.object({ round: positiveInt(99) });
const tournamentParam = z.object({ tournamentId: objectId });

// Nova temporada: name, startDate, groupsCount_<classe> e players_<classe>_<grupo> (e-mails)
const tournamentCreate = z.object({
  name: text(1, 100, 'Informe o nome da temporada.'),
  startDate: z.string('Informe a data de início.').regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data de início.'),
}).catchall(z.union([z.string(), z.array(z.string())])).transform((body, ctx) => {
  const groups = [];
  for (const cls of CLASSES) {
    const count = Number(body[`groupsCount_${cls}`] || 0);
    if (!Number.isInteger(count) || count < 0 || count > 8) {
      ctx.addIssue({ code: 'custom', message: `Número de grupos inválido na Classe ${cls} (0 a 8).`, path: [`groupsCount_${cls}`] });
      return z.NEVER;
    }
    for (let g = 1; g <= count; g++) {
      const raw = body[`players_${cls}_${g}`];
      const emails = (Array.isArray(raw) ? raw : (raw ? [raw] : [])).map((e) => e.trim().toLowerCase());
      if (emails.some((e) => !z.email().safeParse(e).success)) {
        ctx.addIssue({ code: 'custom', message: `Jogador inválido na Classe ${cls}, Grupo ${g}.`, path: [`players_${cls}_${g}`] });
        return z.NEVER;
      }
      if (emails.length) groups.push({ className: cls, groupNumber: g, emails });
    }
  }
  return { name: body.name, startDate: body.startDate, groups };
});

// Chave de playoffs: cada vaga é "grupo-posição" (ex.: 2-1) ou o código de melhor 3º (101/102)
const bracketSlot = z.string('Preencha todas as vagas da chave.').regex(/^(\d{1,2}-\d{1,2}|10[12])$/, 'Preencha todas as vagas da chave.');
const bracketSetup = z.object({
  tournamentId: objectId,
  class: classLetter,
  q1_p1: bracketSlot, q1_p2: bracketSlot, q2_p1: bracketSlot, q2_p2: bracketSlot,
  q3_p1: bracketSlot, q3_p2: bracketSlot, q4_p1: bracketSlot, q4_p2: bracketSlot,
});

module.exports = {
  LEGACY_DEFAULT_PASSWORD,
  queryFilters, idParam, login, profileUpdate, registration, passwordChange, userModeration,
  substitutePlayer, matchUpdate, exportWeek, tournamentParam, tournamentCreate, bracketSetup,
};
