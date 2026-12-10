const createError = require('http-errors');
const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const logger = require('morgan');
const mongoose = require('mongoose');
const helmet = require('helmet');
const { wantsJson } = require('./lib/http');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
require('dotenv').config();

const indexRouter = require('./routes/index');
const usersRouter = require('./routes/users');
const simulatorRouter = require('./routes/simulator.js');
const matchesRouter = require('./routes/matches');
const playoffsRouter = require('./routes/playoffs');
const tournamentsRouter = require('./routes/tournaments');
const registrationRouter = require('./routes/registration');
const profileRouter = require('./routes/profile');
const groupRouter = require('./routes/group');
const athletesRouter = require('./routes/athletes');
const app = express();

// Segredos vêm SEMPRE do ambiente (.env local ou variáveis do servidor). Nada de valor padrão no código.
const mongoURI = process.env.MONGODB_URI;
const sessionSecret = process.env.SESSION_SECRET;
if (!mongoURI || !sessionSecret) {
  console.error('❌ Defina MONGODB_URI e SESSION_SECRET (veja .env.example).');
  process.exit(1);
}
const isProduction = process.env.NODE_ENV === 'production';

mongoose.connect(mongoURI)
  .then(() => console.log("✅ Conectado ao MongoDB Atlas com sucesso!"))
  .catch((err) => console.error("❌ Erro ao conectar ao MongoDB:", err));

// view engine setup
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'pug');

// Regras de placar disponíveis nos templates (ex.: ScoreRules.matchOutcome(match))
app.locals.CLASSES = require('./models/classes');
app.locals.ScoreRules = require('./public/javascripts/scoreRules');

// Datas de prazo: são gravadas como dia (meia-noite/meio-dia UTC); formatar em UTC evita mostrar o dia anterior no Brasil
app.locals.formatDate = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '');

// JSON seguro para embutir em <script> nas views (!{safeJson(x)}): impede fechar a tag com </script>
app.locals.safeJson = (value) => JSON.stringify(value ?? null)
  .replace(/</g, '\\u003c')
  .replace(/>/g, '\\u003e')
  .replace(/&/g, '\\u0026')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

// Cabeçalhos de segurança. A CSP só aceita scripts do próprio site: nada de <script> embutido
// nem onclick="" nas views (o JavaScript de cada tela fica em public/javascripts).
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'script-src-attr': ["'none'"],
      // Atributos style="" ainda são usados nas views (só estilo; não executam código)
      'style-src': ["'self'", "'unsafe-inline'"],
      'img-src': ["'self'", 'data:'],
      'font-src': ["'self'", 'data:'],
      'connect-src': ["'self'"],
      'form-action': ["'self'"],
      'frame-ancestors': ["'none'"],
      'object-src': ["'none'"],
      'base-uri': ["'self'"],
      // Em desenvolvimento (http://localhost) não força https
      'upgrade-insecure-requests': isProduction ? [] : null,
    },
  },
  // HSTS só faz sentido no site publicado com HTTPS
  strictTransportSecurity: isProduction,
  // O padrão do helmet (no-referrer) faz o navegador mandar "Origin: null" nos formulários,
  // e a proteção contra CSRF (middleware/originCheck.js) bloquearia login e placares.
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));
app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
// Atrás de proxy HTTPS (Render, Railway, Nginx...) para o cookie 'secure' funcionar
if (isProduction) app.set('trust proxy', 1);

app.use(session({
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  // Sessões salvas no Mongo: sobrevivem a restart e não vazam memória.
  // Nome próprio para não misturar com a coleção 'sessions' que já existe no banco sample_mflix.
  store: MongoStore.create({ mongoUrl: mongoURI, collectionName: 'app_sessions' }),
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    // 'auto': o cookie recebe a flag Secure quando a requisição chega por HTTPS (via proxy do Render).
    // Com secure:true fixo, se o app não reconhecer o HTTPS o cookie é descartado em silêncio
    // e o login "funciona" mas o usuário não fica logado.
    secure: isProduction ? 'auto' : false,
    maxAge: 1000 * 60 * 60 * 24 // Login dura 24 horas
  }
}));
app.use(express.static(path.join(__dirname, 'public')));
// Ícones e fontes vindos do npm, servidos localmente (sem depender de CDN)
const vendor = (pkgPath) => express.static(path.join(__dirname, 'node_modules', pkgPath), { maxAge: '30d' });
app.use('/vendor/bootstrap-icons', vendor('bootstrap-icons/font'));
app.use('/vendor/inter', vendor('@fontsource-variable/inter'));
app.use('/vendor/playfair', vendor('@fontsource/playfair-display'));
app.use('/vendor/tom-select', vendor('tom-select/dist'));
app.use(require('./middleware/filters'));
app.use(require('./middleware/originCheck'));

app.use((req, res, next) => {
  if (req.session.userId) {
      res.locals.user = {
          id: req.session.userId,
          name: req.session.userName,
          email: req.session.userEmail,
          role: req.session.role
      };
  } else {
      res.locals.user = null;
  }
  next();
});
app.use('/', indexRouter);
app.use('/simulator', simulatorRouter);
app.use('/users', usersRouter);
app.use('/matches', matchesRouter);
app.use('/playoffs', playoffsRouter);
app.use('/tournaments', tournamentsRouter);
app.use('/registration', registrationRouter);
app.use('/profile', profileRouter);
app.use('/group', groupRouter);
app.use('/atleta', athletesRouter);

// Página/rota inexistente
app.use((req, res, next) => {
  next(createError(404, wantsJson(req) ? 'Endereço não encontrado.' : 'Página não encontrada.'));
});
// O servidor HTTP é iniciado em bin/www (npm start / npm run dev), usando a variável PORT.

// Tratador único de erros. No Express 5, erros (e promessas rejeitadas) das rotas async chegam aqui
// sozinhos, sem try/catch em cada rota. Formato: página de erro na navegação, JSON padrão nas
// chamadas de API ({ success: false, error, details? }; ver lib/http.js).
app.use(function(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = err.status || err.statusCode || 500;
  let message = err.message;
  if (err.type === 'entity.parse.failed') { status = 400; message = 'Dados enviados em formato inválido.'; }
  if (err.name === 'CastError') { status = 400; message = 'Identificador inválido.'; }

  // Detalhes internos (mensagem e stack) só com NODE_ENV=development definido explicitamente
  const showDetails = process.env.NODE_ENV === 'development';
  if (status >= 500) {
    console.error(err);
    if (!showDetails) message = 'Erro interno do servidor. Tente de novo em instantes.';
  }

  res.status(status);
  if (wantsJson(req)) {
    return res.json({ success: false, error: message, ...(err.details && status < 500 ? { details: err.details } : {}) });
  }
  res.render('error', { message, status, error: showDetails && status >= 500 ? err : null });
});

module.exports = app;
