// Escapa texto antes de inserir em HTML montado via template string (innerHTML/insertAdjacentHTML).
// Use SEMPRE para dados vindos do banco/usuário: nomes, apelidos, e-mails, mensagens...
window.escapeHtml = function (value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};
