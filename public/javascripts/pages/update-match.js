// Tela de placar (admin): WO / não realizado travam os campos; aviso de sucesso na próxima página
(function () {
  const outcome = document.getElementById('outcome');
  const grid = document.getElementById('score-inputs');
  if (!outcome || !grid) return;
  const inputs = grid.querySelectorAll('.score-input');
  function sync() {
    const isScore = outcome.value === 'normal';
    inputs.forEach((i) => { i.disabled = !isScore; });
    grid.classList.toggle('is-disabled', !isScore);
  }
  outcome.addEventListener('change', sync);
  sync();
  wireAutoAdvance(grid);

  // Se a tela voltou com erro, descarta o aviso de sucesso guardado no envio anterior
  if (document.querySelector('.alert-danger')) clearFlash();
  document.getElementById('score-form').addEventListener('submit', (e) => {
    const isReset = e.submitter && e.submitter.value === 'reset';
    flashNext(isReset ? 'Resultado zerado' : 'Resultado salvo');
  });
})();
