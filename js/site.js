// На светлых секциях шапка получает тёмный фон.
const header = document.querySelector('#site-header');
const updateHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 24);
window.addEventListener('scroll', updateHeader, { passive: true });
updateHeader();

// Мобильное меню закрывается по Escape, ссылке и при переходе к широкой версии.
const menu = document.querySelector('#mobile-menu');
const menuOpen = document.querySelector('[aria-controls="mobile-menu"]');
const menuClose = menu.querySelector('button');
const menuLinks = [...menu.querySelectorAll('a[href]')];
const pageContent = [...document.querySelectorAll('#site-header, main, footer')];

function setMenu(open, restoreFocus = true) {
  menu.hidden = !open;
  menuOpen.setAttribute('aria-expanded', String(open));
  document.body.style.overflow = open ? 'hidden' : '';
  pageContent.forEach((element) => { element.inert = open; });

  if (open) menuClose.focus();
  else if (restoreFocus) menuOpen.focus();
}

menuOpen.addEventListener('click', () => setMenu(true));
menuClose.addEventListener('click', () => setMenu(false));
for (const link of menuLinks) {
  link.addEventListener('click', () => {
    setMenu(false);
    if (location.pathname !== link.pathname || !link.hash) return;
    const target = document.getElementById(link.hash.slice(1));
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  });
}
matchMedia('(min-width: 64rem)').addEventListener('change', (event) => {
  if (event.matches && !menu.hidden) setMenu(false, false);
});
menu.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setMenu(false);
  if (event.key !== 'Tab') return;
  const last = menuLinks.at(-1);
  if (event.shiftKey && document.activeElement === menuClose) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    menuClose.focus();
  }
});

// Сохраняем заполненные поля при ошибке. Успех показываем после ответа сервера.
const form = document.querySelector('#lead-form');
if (form) {
  const button = form.querySelector('button[type="submit"]');
  const status = document.querySelector('#lead-status');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    status.dataset.state = 'pending';
    status.textContent = 'Отправляем заявку…';

    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams(new FormData(form)),
        signal: AbortSignal.timeout(20000),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        const message = response.status === 429
          ? 'Слишком много попыток. Попробуйте чуть позже.'
          : 'Не удалось отправить заявку. Попробуйте ещё раз или свяжитесь с нами по телефону.';
        status.dataset.state = 'error';
        status.textContent = result?.message || message;
        return;
      }

      form.reset();
      status.dataset.state = 'success';
      status.textContent = 'Заявка отправлена. Мы свяжемся с вами.';
    } catch {
      status.dataset.state = 'error';
      status.textContent = 'Сайт не получил подтверждение. Попробуйте чуть позже или позвоните нам.';
    } finally {
      button.disabled = false;
    }
  });
}
