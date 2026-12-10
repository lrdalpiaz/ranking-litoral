// Campos do usuário que podem aparecer em páginas e JSON públicos (via .populate()).
// Nunca inclua password, role ou status aqui.
const PLAYER_PUBLIC_FIELDS = 'name nickname email phone';

module.exports = { PLAYER_PUBLIC_FIELDS };
