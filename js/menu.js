/* The Projecten menu (css/menu.css). The HTML has a plain link to #projecten.
   This turns it into a button that unfolds the header into a stage with the
   four projects. The stage and its pictures are made on the first sign that
   somebody is going for Projecten, not on page load.
   Mouse: opens after a short pause on Projecten, stays open anywhere on the header
   or the stage, closes a moment after you leave it. A click pins it.
   Touch and keyboard: the button toggles. Esc, focus leaving, or a press
   outside closes it.
   The stage stands next to the header in the page, not inside it, and it keeps
   a layer of its own. Inside the sticky header Safari (iPhone and Mac) stopped
   drawing it as soon as it had come down: once the slide was over it was drawn
   as a part of the header, and Safari cut off what hung out below the bar.
   Every browser gets the same stage. On a phone it is a full screen that fades. */

const ROOT = new URL('../', import.meta.url);
const PROJECTS = [
  ['sensa', 'SENSA', 460, 740],
  ['wayland', 'Wayland', 338, 760],
  ['swipelibrary', 'SwipeLibrary', 346, 760],
  ['valheim', 'Mods voor Valheim', 1015, 800],
];
const OPEN_AFTER = 110;
const CLOSE_AFTER = 380;
const SCROLL_AWAY = 160;
const DOUBLE_TAP = 350;
const COAST = 150;
const FOLD = 400;          // longer than the way back up (css/menu.css)
const phone = matchMedia('(max-width: 880px)');
const hover = matchMedia('(hover: hover)');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

const header = document.querySelector('.site-header');
const link = header && header.querySelector('a.nav__work');

function build(workHref) {
  const here = (location.pathname.match(/\/werk\/([a-z0-9-]+)\//) || [])[1];
  const menu = document.createElement('div');
  menu.className = 'menu';
  menu.id = 'menu-projecten';
  menu.innerHTML = `<div class="menu__stage"><ul class="menu__list">${PROJECTS.map(([slug, name, w, h], i) => `
    <li class="menu__li" style="--i:${i}"><a class="menu__item" href="${new URL(`werk/${slug}/`, ROOT).pathname}"${slug === here ? ' aria-current="page"' : ''}>
      <span class="menu__drop"><span class="menu__obj menu__obj--${slug}"><img src="${new URL(`img/menu/${slug}.webp`, ROOT).pathname}" width="${w}" height="${h}" alt="" decoding="async" data-menu-vt="vt-${slug}"></span></span>
      <span class="menu__name">${name}</span>
      <span class="menu__here">${slug === here ? 'Je bent hier' : ''}</span>
    </a></li>`).join('')}</ul>
    <a class="menu__all" href="${workHref}">Alle projecten</a></div>`;
  return menu;
}

function init() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nav__work';
  button.textContent = link.textContent;
  button.setAttribute('aria-expanded', 'false');
  if (link.hasAttribute('aria-current')) button.setAttribute('aria-current', 'true');
  const workHref = link.getAttribute('href');
  link.replaceWith(button);

  let menu = null;
  let open = false;
  let pinned = false;
  let timer = 0;
  let folding = 0;
  let openedAt = 0;
  let since = 0;
  let rolled = 0;       // when the page last scrolled
  let coasting = false;

  const inside = (el) => header.contains(el) || (menu && menu.contains(el));
  const left = (e) => {
    const to = e.relatedTarget;
    if (open && to && to !== button && !menu.contains(to)) hide();
  };
  const ready = () => {
    if (menu) return;
    menu = build(workHref);
    menu.inert = true;
    header.after(menu);
    button.setAttribute('aria-controls', menu.id);
    menu.addEventListener('focusout', left);
    menu.addEventListener('pointerover', over);
    menu.addEventListener('pointerleave', away);
    menu.addEventListener('transitionend', (e) => { if (e.target === menu && !open) folded(); });
    menu.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      // the project you are already in: just go back to the page
      if (a.getAttribute('aria-current') === 'page') { e.preventDefault(); hide(true); }
      else if (a.classList.contains('menu__all') && workHref.startsWith('#')) hide();
    });
  };
  const show = (pin) => {
    clearTimeout(timer);
    ready();
    pinned = pinned || pin;
    if (open) return;
    open = true;
    openedAt = window.scrollY;
    since = performance.now();
    coasting = since - rolled < COAST;
    menu.getBoundingClientRect();   // the closed state has to exist before it can move
    folded();
    header.classList.add('is-menu');
    menu.classList.add('is-open');
    menu.inert = false;
    button.setAttribute('aria-expanded', 'true');
  };
  const hide = (refocus) => {
    clearTimeout(timer);
    if (!open) return;
    open = pinned = false;
    if (refocus) button.focus({ preventScroll: true });
    header.classList.remove('is-menu');
    // while the stage folds up behind them, the name and the menu stay on top of it
    if (!reduce.matches && !phone.matches) { header.classList.add('is-menu-out'); folding = setTimeout(folded, FOLD); }
    menu.classList.remove('is-open');
    menu.inert = true;   // at once: while it folds up it can no longer take focus
    button.setAttribute('aria-expanded', 'false');
  };
  const folded = () => { clearTimeout(folding); header.classList.remove('is-menu-out'); };
  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  // The stage can arrive under a mouse that lies still, and that tells the page nothing.
  // So the place of the mouse decides: on the part of the window where the stage lies, it stays.
  let mouseY = -1;
  const where = (e) => { if (e.pointerType === 'mouse') mouseY = e.clientY; };
  window.addEventListener('pointermove', where, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouseY = -1; });
  const leave = () => { if (mouseY < 0 || mouseY >= menu.offsetHeight) hide(); };

  // mouse
  button.addEventListener('pointerenter', (e) => {
    ready();
    where(e);
    if (e.pointerType === 'mouse' && hover.matches) later(() => show(false), open ? 0 : OPEN_AFTER);
  });
  function over(e) {
    if (e.pointerType !== 'mouse' || !hover.matches || button.contains(e.target)) return;
    if (!open) { clearTimeout(timer); return; }
    // another menu item: give the hand time to pass over it on its way down
    const other = e.target.closest('a') && !menu.contains(e.target);
    if (other && !pinned) later(() => hide(), CLOSE_AFTER);
    else clearTimeout(timer);
  }
  function away(e) {
    if (e.pointerType !== 'mouse' || !hover.matches) return;
    if (open && !pinned) later(leave, CLOSE_AFTER);
    else if (!open) clearTimeout(timer);
  }
  header.addEventListener('pointerover', over);
  header.addEventListener('pointerleave', away);

  // click, tap, Enter, Space. A click that follows the hover keeps it open.
  button.addEventListener('focus', ready);
  button.addEventListener('click', () => {
    if (!open || !pinned) show(true);
    else if (performance.now() - since > DOUBLE_TAP) hide();
  });

  // in the page the stage comes after Contact. Tab still goes from Projecten into
  // the stage, and from its last link on to Over mij
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !open) return;
    const items = [...menu.querySelectorAll('a')], now = document.activeElement;
    const bar = [...header.querySelectorAll('a, button')];
    const to = now === button && !e.shiftKey ? items[0]
      : now === items[0] && e.shiftKey ? button
      : now === items[items.length - 1] && !e.shiftKey ? bar[bar.indexOf(button) + 1]
      : null;
    if (to) { e.preventDefault(); to.focus(); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !open) return;
    hide(inside(document.activeElement));
  });
  header.addEventListener('focusout', left);
  document.addEventListener('pointerdown', (e) => { if (open && !inside(e.target)) hide(); });
  // turning a tablet can switch between the two forms
  phone.addEventListener('change', () => { hide(); folded(); });
  // really scrolled away (a nudge does not count), or back from the browser's page cache
  window.addEventListener('scroll', () => {
    const now = performance.now();
    // a trackpad rolls on after the fingers have let go: that is not scrolling away
    if (open && coasting && now - rolled < COAST) openedAt = window.scrollY;
    else coasting = false;
    rolled = now;
    if (open && !phone.matches && Math.abs(window.scrollY - openedAt) > SCROLL_AWAY) hide();
  }, { passive: true });
  window.addEventListener('pageshow', (e) => { if (e.persisted) hide(); });
}

if (link) init();
