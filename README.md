# Ranking Top Litoral Norte – RS

Site do circuito de tênis: agenda de jogos por temporada, classificação dos grupos,
playoffs, simulador de classificação e cadastro/moderação de atletas.

Stack: Node 24 + Express 5, MongoDB (Mongoose), views em Pug, Bootstrap no front.
Instalável no celular como app (PWA), com as páginas públicas disponíveis sem sinal.

---

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `routes/` | Rotas Express (uma por módulo, ver abaixo) |
| `models/` | `User`, `Match`, `Tournament`, `classes.js` (classes A–H) e `fields.js` (campos públicos do jogador) |
| `middleware/` | `requireLogin`/`requireAdmin`, checagem de origem (CSRF), filtros de URL validados (`req.filters`), limites de tentativas |
| `lib/schemas.js` | **O que cada rota aceita** (schemas zod), usado por `lib/validate.js` |
| `lib/http.js` | Padrão de respostas (página × JSON) e o middleware `api` |
| `lib/athleteStats.js` | Números da página do atleta |
| `views/mixins/page.pug` | Cabeçalho, seletor de temporada e barra de classe/grupo comuns às telas |
| `public/javascripts/pages/` | JavaScript de cada tela (nada de script embutido nas views) |
| `public/sw.js`, `public/manifest.webmanifest` | App instalável e uso sem sinal |
| `public/javascripts/scoreRules.js` | **Regras de placar** (fonte única, usada no servidor, nas telas e no simulador) |
| `public/javascripts/rankingLogic.js` | Cálculo e ordenação da classificação |
| `scripts/` | Seed local, migração de senhas, redefinição de senha |
| `test/` | Testes unitários (`npm test`) |

## Dados

- **User**: `name` (nome de exibição), `fullName`, `nickname`, `email` (único), `phone`, `password` (bcrypt),
  `role` (`player` | `admin`), `status` (`active` | `pending` | `rejected`), `creationDate`.
- **Tournament** (temporada): `name`, `startDate`, `status`.
- **Match**: `tournamentId`, `className` (A–H), `groupNumber`, `round` (semana), `deadline`,
  `player1Id`/`player2Id` (referência ao `User`, sempre ObjectId), `set1`/`set2`/`set3`, `played`,
  `result` (`normal` | `wo` | `not_played`).
  Playoffs: `isPlayoff`, `playoffStage`, `playoffKey` (Q1..Q4, S1, S2, F1), `nextPlayoffKey`/`nextPlayoffSlot`
  (para onde vai o vencedor) e `player1Source`/`player2Source` (classe, grupo e posição de origem).

## Regras de placar (`scoreRules.js`)

- Set válido: 6-0 a 6-4, 7-5 ou 7-6. Não existe set empatado; o tie-break do set não é registrado.
- Tie-breakão (3º "set"): só quando os sets ficam 1-1. Vence quem chega a 10 com 2 de vantagem (10-8, 11-9, 12-10...).
- Pontos: vitória por 2-0 = **3 x 0**; vitória no tie-breakão = **2 x 1**.
- **WO**: registrado como 6-0 6-0 para quem compareceu (3 x 0).
- **Não realizado / WO duplo**: 0x0, ninguém pontua e o jogo não conta como disputado.
- Playoff: precisa de vencedor (WO permitido, "não realizado" não).

## Classificação (`rankingLogic.js`)

Ordem: pontos → confronto direto (empate entre 2) → vitórias → saldo de sets → mini-liga entre os
empatados → saldo de games. Os melhores 3º colocados (vagas 101 e 102 da chave) são comparados entre
grupos por pontos → vitórias → saldo de sets → saldo de games.

## Módulos

| Rota | O que faz | Acesso |
|---|---|---|
| `/login`, `POST /logout` | Entrar e sair | público |
| `/registration` | Cadastro de atleta (nasce `pending`; senha mínima de 6, não aceita `123456`) | público |
| `/registration/admin/users/pending` | Aprovar ou recusar cadastros | admin |
| `/matches/pending` | Agenda por temporada/classe/grupo (filtro via AJAX em `/matches/filter`), link de WhatsApp do adversário | público |
| `/matches/score/:id`, `POST /matches/update/:id` | Lançar placar, WO, não realizado ou zerar (também inline na agenda) | admin |
| `/matches/admin/export-week/:round` | Boletim da semana (todas as classes) para enviar pelo WhatsApp | admin |
| `/matches/ranking` | Classificação dos grupos | público |
| `/simulator` | Simula resultados pendentes e mostra a classificação resultante | público |
| `/playoffs/matches` | Chave dos playoffs | público |
| `/playoffs/admin`, `setup-bracket`, `lock-groups/:id` | Monta a chave e preenche os classificados a partir dos grupos | admin |
| `/tournaments/new` | Cria temporada e gera os jogos de todos contra todos (1 semana por rodada) | admin |
| `/group/admin/edit` | Substituição de jogador numa classe | admin |
| `/profile` | Editar dados e trocar senha | logado |
| `/users/usuarios` | Lista de usuários | admin |
| `/atleta/:id`, `/atleta/me` | Histórico do atleta: temporadas, aproveitamento, confrontos diretos, evolução de classe | público |

Regras importantes:
- Ao lançar o resultado de um playoff, o vencedor vai automaticamente para a vaga do jogo seguinte.
  Não é possível mudar o vencedor (ou zerar) se a fase seguinte já foi disputada: zere de trás para frente.
- Prazos são datas em UTC (exibidas sem deslocamento de fuso).

## Convenções do código

- **Respostas**: navegação (links e formulários comuns) sempre recebe uma **página**; chamadas feitas pelo
  JavaScript das telas recebem **JSON** no formato `{ success: true, ... }` ou
  `{ success: false, error, details? }`. Rotas de API usam o middleware `api`; no navegador, use `api()` (`ui.js`).
- **Erros**: as rotas são `async` sem `try/catch`; o Express 5 leva qualquer erro ao tratador único do `app.js`,
  que escolhe página ou JSON. Para um erro esperado, `throw createError(400, 'mensagem')`.
- **Entradas**: valide com `validate({ body, params })` e um schema de `lib/schemas.js`; leia de `req.valid`.
  Filtros da URL (`tournamentId`, `class`, `group`) vêm em `req.filters` — no Express 5 `req.query` não pode ser
  alterado, então nunca use `req.query` direto.
- **CSP** (helmet): só scripts do próprio site. Nada de `<script>` com código nem `onclick=""` nas views:
  o JavaScript vai em `public/javascripts/pages/`, os dados vão em `script(type="application/json")` e as ações
  simples usam atributos (`data-confirm`, `select[data-nav]`). Bibliotecas vêm do npm em `/vendor/...`.

---

## Rodando localmente

Pré-requisitos: Node 24 (`nvm use`, veja `.nvmrc`) e Docker.

```bash
cp .env.example .env          # ajuste SESSION_SECRET
npm install
npm run db:up                 # MongoDB local em 127.0.0.1:27017
npm run seed:dev              # APAGA o banco local e cria admin, 8 jogadores e uma temporada
npm run dev                   # http://localhost:3000 (reinicia ao salvar arquivos)
npm test                      # testes unitários (regras de placar e classificação)
```

Login de teste: `DEV_ADMIN_EMAIL` / `DEV_ADMIN_PASSWORD` (admin) e `ana@local.test` … `hugo@local.test` com `DEV_PLAYER_PASSWORD`.
O `seed:dev` se recusa a rodar se `MONGODB_URI` não apontar para um banco local.

### Senhas
- As senhas são gravadas com bcrypt. Senhas antigas em texto puro são convertidas no primeiro login
  ou de uma vez com `npm run migrate:passwords` (dry run) / `npm run migrate:passwords -- --apply`.
- A senha padrão antiga `123456` não é mais aceita. Para gerar uma senha temporária:
  `npm run reset-password -- email@dominio.com`.

### Variáveis de ambiente
Obrigatórias: `MONGODB_URI` e `SESSION_SECRET` (sem elas o app não sobe). Veja `.env.example`. Em produção use `NODE_ENV=production`
(cookie de sessão só via HTTPS e sem stack trace nas páginas de erro).
