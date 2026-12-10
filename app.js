var createError = require('http-errors');
var express = require('express');
var path = require('path');
var cookieParser = require('cookie-parser');
var logger = require('morgan');
const mongoose = require('mongoose');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
require('dotenv').config();

var indexRouter = require('./routes/index');
var usersRouter = require('./routes/users');
var simulatorRouter = require('./routes/simulator.js');
var matchesRouter = require('./routes/matches');
var playoffsRouter = require('./routes/playoffs');
var tournamentsRouter = require('./routes/tournaments');
var registrationRouter = require('./routes/registration');
var profileRouter = require('./routes/profile');
var groupRouter = require('./routes/group');
var app = express();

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
  // Sessões salvas no Mongo: sobrevivem a restart e não vazam memória
  store: MongoStore.create({ mongoUrl: mongoURI, collectionName: 'sessions' }),
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction, // Em produção o cookie só trafega via HTTPS
    maxAge: 1000 * 60 * 60 * 24 // Login dura 24 horas
  }
}));
app.use(express.static(path.join(__dirname, 'public')));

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

// catch 404 and forward to error handler
app.use(function(req, res, next) {
  next(createError(404));
});
// O servidor HTTP é iniciado em bin/www (npm start / npm run dev), usando a variável PORT.

// error handler
app.use(function(err, req, res, next) {
  // set locals, only providing error in development
  res.locals.message = err.message;
  res.locals.error = req.app.get('env') === 'development' ? err : {};

  // render the error page
  res.status(err.status || 500);
  res.render('error');
});

module.exports = app;
