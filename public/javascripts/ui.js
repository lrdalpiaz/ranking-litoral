// Utilitários das telas: avisos rápidos ("toasts"), aviso que sobrevive a um reload, chamada padrão
// à API (api), máscara de celular, botão "aguarde" e comportamentos declarados no HTML (data-confirm...).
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

  // Chamada à API do site no formato padrão ({ success, error }; ver lib/http.js).
  // Devolve os dados quando dá certo; senão lança um Error com a mensagem para o usuário.
  //   const { message } = await api('/profile/update-profile', { method: 'POST', body: dados });
  async function api(url, { method = 'GET', body } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
    } catch (e) {
      throw new Error('Sem conexão com o servidor. Verifique a internet e tente de novo.');
    }
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok || !data || data.success !== true) {
      const err = new Error((data && data.error) || (res.status >= 500 ? 'Erro no servidor. Tente de novo em instantes.' : 'Não foi possível concluir a ação.'));
      err.status = res.status;
      err.details = data && data.details;
      throw err;
    }
    return data;
  }

  // Máscara de celular: (51) 99999-9999
  function wirePhoneMask(input) {
    if (!input) return;
    input.addEventListener('input', (e) => {
      const x = e.target.value.replace(/\D/g, '').match(/(\d{0,2})(\d{0,5})(\d{0,4})/);
      e.target.value = !x[2] ? (x[1] ? '(' + x[1] : '') : '(' + x[1] + ') ' + x[2] + (x[3] ? '-' + x[3] : '');
    });
  }

  // Botão de envio com indicador de "aguarde"; devolve a função que restaura o botão
  function busy(button, label) {
    if (!button) return () => {};
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>${label || 'Aguarde…'}`;
    return () => { button.disabled = false; button.innerHTML = original; };
  }

  // Comportamentos declarados no HTML (a CSP não permite onclick="" nas páginas):
  //   data-confirm="Mensagem"   → pede confirmação antes do clique/envio
  //   select[data-nav]          → navega para o data-url da opção escolhida
  //   .toggle-details           → mostra/esconde as colunas de saldo da tabela (celular)
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-confirm]');
    if (el && !window.confirm(el.dataset.confirm)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-nav]');
    if (!sel) return;
    const opt = sel.options[sel.selectedIndex];
    if (opt && opt.dataset.url) window.location.href = opt.dataset.url;
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.toggle-details');
    if (!btn) return;
    const on = btn.closest('.league-wrap').classList.toggle('show-details');
    btn.textContent = on ? 'Ocultar saldos' : 'Ver saldos';
    btn.setAttribute('aria-expanded', on);
  });

  window.api = api;
  window.wirePhoneMask = wirePhoneMask;
  window.busy = busy;
  window.showToast = showToast;
  window.flashNext = flashNext;
  window.clearFlash = clearFlash;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showPendingFlash);
  else showPendingFlash();
})();

// Menu do tema (Automático / Claro / Escuro)
(function () {
  const ICONS = { auto: 'bi-circle-half', light: 'bi-sun-fill', dark: 'bi-moon-stars-fill' };
  function sync() {
    const pref = window.rtTheme ? window.rtTheme.get() : 'auto';
    document.querySelectorAll('[data-theme-set]').forEach((b) => {
      const on = b.dataset.themeSet === pref;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    document.querySelectorAll('[data-theme-icon]').forEach((i) => { i.className = `bi ${ICONS[pref]}`; });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme-set]');
    if (!b || !window.rtTheme) return;
    window.rtTheme.set(b.dataset.themeSet);
    sync();
  });
  window.addEventListener('storage', sync);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync); else sync();
})();
