// Campos do usuário que podem aparecer em páginas e JSON públicos (via .populate()).
// Nunca inclua password, role ou status aqui.
// email ainda é necessário porque o cálculo do ranking identifica os jogadores por ele.
const PLAYER_PUBLIC_FIELDS = 'name nickname email phone';

module.exports = { PLAYER_PUBLIC_FIELDS };
