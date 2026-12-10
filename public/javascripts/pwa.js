// App instalável (PWA): registra o service worker, oferece "instalar" no celular
// e avisa quando a página aberta é a cópia salva (sem sinal).
(function () {
  const PAGE_CACHE = 'rt-pages';
  const DISMISS_KEY = 'rt-install-dismissed';
  const STALE_AFTER_MS = 3 * 60 * 1000;

  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker não registrado:', err));
    });
  }

  // Páginas salvas são do usuário logado: ao sair (ou entrar com outra conta) elas são apagadas
  function clearSavedPages() {
    if (window.caches) caches.delete(PAGE_CACHE).catch(() => {});
  }
  document.addEventListener('submit', (e) => {
    const action = e.target.getAttribute('action') || '';
    if (action === '/logout' || action === '/login') clearSavedPages();
  });

  function banner(id, html, variant) {
    if (document.getElementById(id)) return null;
    const el = document.createElement('div');
    el.id = id;
    el.className = `rt-banner rt-banner-${variant}`;
    el.setAttribute('role', 'status');
    el.innerHTML = html;
    document.body.prepend(el);
    return el;
  }

  // ---------- Cópia salva / sem conexão ----------
  function fmtTime(ms) {
    const d = new Date(ms);
    const sameDay = d.toDateString() === new Date().toDateString();
    const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return sameDay ? `hoje às ${time}` : `${d.toLocaleDateString('pt-BR')} às ${time}`;
  }
  // checkAge: só na carga da página (uma página antiga vinda do "voltar" do navegador não é cópia offline)
  function showOfflineNotice(checkAge) {
    const rendered = Number(document.body.dataset.renderedAt);
    const old = checkAge === true && rendered && Date.now() - rendered > STALE_AFTER_MS;
    if (!old && navigator.onLine) return;
    const when = rendered ? ` salva ${fmtTime(rendered)}` : ' salva';
    banner('rt-offline', `<i class="bi bi-wifi-off" aria-hidden="true"></i>
      <span>Sem conexão: mostrando a versão${when}.</span>
      <button type="button" class="rt-banner-btn" data-reload>Atualizar</button>`, 'warn');
  }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-reload]')) location.reload(); });
  window.addEventListener('DOMContentLoaded', () => showOfflineNotice(true));
  window.addEventListener('pageshow', (e) => { if (e.persisted) showOfflineNotice(false); });
  window.addEventListener('offline', () => showOfflineNotice(false));
  window.addEventListener('online', () => {
    const el = document.getElementById('rt-offline');
    if (el) el.querySelector('span').textContent = 'Conexão de volta. Toque em atualizar para ver os dados novos.';
  });

  // ---------- Convite para instalar ----------
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isPhone = window.matchMedia('(max-width: 767px)').matches;
  const dismissed = () => localStorage.getItem(DISMISS_KEY) === '1';
  if (isStandalone || dismissed()) return;

  function installBanner(html, onInstall) {
    const el = banner('rt-install', `<img src="/images/icons/icon-192.png" alt="" width="36" height="36">
      <span>${html}</span>
      ${onInstall ? '<button type="button" class="rt-banner-btn" data-install>Instalar</button>' : ''}
      <button type="button" class="rt-banner-close" aria-label="Fechar"><i class="bi bi-x-lg" aria-hidden="true"></i></button>`, 'install');
    if (!el) return;
    el.querySelector('.rt-banner-close').addEventListener('click', () => {
      localStorage.setItem(DISMISS_KEY, '1');
      el.remove();
    });
    if (onInstall) el.querySelector('[data-install]').addEventListener('click', () => onInstall(el));
  }

  // Android/Chrome: o navegador avisa quando o app pode ser instalado
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    if (!isPhone) return;
    installBanner('<strong>Ranking Top no celular</strong><br>Ícone na tela inicial e agenda mesmo sem sinal.', async (el) => {
      e.prompt();
      const choice = await e.userChoice.catch(() => null);
      if (choice && choice.outcome === 'accepted') el.remove();
    });
  });
  window.addEventListener('appinstalled', () => {
    const el = document.getElementById('rt-install');
    if (el) el.remove();
  });

  // iPhone (Safari): não há botão de instalar; mostra como fazer
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  if (isIos && isPhone) {
    window.addEventListener('DOMContentLoaded', () => installBanner(
      '<strong>Instale o Ranking Top</strong><br>Toque em <i class="bi bi-box-arrow-up" aria-label="Compartilhar"></i> e depois em “Adicionar à Tela de Início”.'
    ));
  }
})();
