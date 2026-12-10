// Modo escuro: segue o celular/computador. Carregado no <head>, antes de desenhar a página (sem piscar).
(function () {
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function apply() { document.documentElement.setAttribute('data-bs-theme', mq && mq.matches ? 'dark' : 'light'); }
  apply();
  if (mq && mq.addEventListener) mq.addEventListener('change', apply);
})();
