// Tema claro/escuro. Carregado no <head>, antes de desenhar a página (sem piscar).
// Padrão: segue o celular/computador. A escolha manual (menu do tema) fica salva neste aparelho.
(function () {
  var KEY = 'rt-theme'; // 'light' | 'dark' | ausente = automático
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function saved() {
    try { var v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'auto'; } catch (e) { return 'auto'; }
  }
  function apply() {
    var pref = saved();
    var theme = pref === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : pref;
    document.documentElement.setAttribute('data-bs-theme', theme);
    document.documentElement.setAttribute('data-theme-pref', pref);
  }
  window.rtTheme = {
    get: saved,
    set: function (pref) {
      try {
        if (pref === 'light' || pref === 'dark') localStorage.setItem(KEY, pref);
        else localStorage.removeItem(KEY);
      } catch (e) { /* navegação privada: vale só nesta página */ }
      apply();
    },
  };
  apply();
  if (mq && mq.addEventListener) mq.addEventListener('change', apply);
  // Outra aba mudou o tema
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
})();
