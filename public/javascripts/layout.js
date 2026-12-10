// Comportamentos comuns a todas as páginas
(function () {
  if (window.AOS) window.AOS.init({ duration: 800, once: true }); // animações de entrada

  // Altura do menu fixo e da barra de filtros, usadas pelas barras que grudam no topo ao rolar
  const nav = document.querySelector('nav.navbar');
  if (!nav) return;
  const setHeights = () => {
    document.documentElement.style.setProperty('--rt-nav-h', nav.offsetHeight + 'px');
    const bar = document.querySelector('.filter-sticky');
    if (bar) document.documentElement.style.setProperty('--rt-filter-h', bar.offsetHeight + 'px');
  };
  setHeights();
  window.addEventListener('resize', setHeights);
})();
