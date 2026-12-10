// Preenchimento rápido: num set (0 a 7) o foco pula para o próximo campo após 1 dígito,
// na ordem set 1 (J1, J2) → set 2 (J1, J2) → tie-breakão. Usado também na tela de placar.
function wireAutoAdvance(container) {
  const order = ['s1p1', 's1p2', 's2p1', 's2p2', 's3p1', 's3p2'];
  const byField = (f) => container.querySelector(`[data-field="${f}"], [name="${f}"]`);
  order.slice(0, 4).forEach((f, i) => {
    const el = byField(f);
    if (!el) return;
    el.addEventListener('input', () => {
      if (el.value.length >= 1) {
        const next = byField(order[i + 1]);
        if (next && !next.disabled) { next.focus(); next.select(); }
      }
    });
  });
}
