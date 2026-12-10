// Avisos rápidos ("toasts") e aviso que sobrevive a um reload/redirecionamento.
//   showToast('Placar salvo')                → aviso verde
//   showToast('Erro ao salvar', 'error')     → aviso vermelho (fica mais tempo)
//   flashNext('Dados atualizados'); location.reload();  → mostra o aviso na próxima página
(function () {
  const FLASH_KEY = 'rt-flash';
  const ICONS = { success: 'bi-check-circle-fill', error: 'bi-exclamation-triangle-fill', info: 'bi-info-circle-fill' };

  function area() {
    let el = document.getElementById('toast-area');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast-area';
      el.className = 'toast-area';
      el.setAttribute('aria-live', 'polite');
      el.setAttribute('aria-atomic', 'false');
      document.body.appendChild(el);
    }
    return el;
  }

  function showToast(message, variant) {
    const kind = ICONS[variant] ? variant : 'success';
    const toast = document.createElement('div');
    toast.className = `rt-toast rt-toast-${kind}`;
    toast.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    toast.innerHTML = `<i class="bi ${ICONS[kind]}" aria-hidden="true"></i><span></span>
      <button type="button" class="rt-toast-close" aria-label="Fechar aviso"><i class="bi bi-x-lg" aria-hidden="true"></i></button>`;
    toast.querySelector('span').textContent = String(message || '');
    const close = () => { toast.classList.add('is-leaving'); setTimeout(() => toast.remove(), 250); };
    toast.querySelector('.rt-toast-close').addEventListener('click', close);
    area().appendChild(toast);
    setTimeout(close, kind === 'error' ? 7000 : 3500);
    return toast;
  }

  function flashNext(message, variant) {
    try { sessionStorage.setItem(FLASH_KEY, JSON.stringify({ message, variant: variant || 'success' })); } catch (e) { /* modo privado */ }
  }

  function clearFlash() {
    try { sessionStorage.removeItem(FLASH_KEY); } catch (e) { /* ignore */ }
  }

  function showPendingFlash() {
    let data = null;
    try { data = JSON.parse(sessionStorage.getItem(FLASH_KEY) || 'null'); } catch (e) { data = null; }
    clearFlash();
    if (data && data.message) showToast(data.message, data.variant);
  }

  window.showToast = showToast;
  window.flashNext = flashNext;
  window.clearFlash = clearFlash;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showPendingFlash);
  else showPendingFlash();
})();
