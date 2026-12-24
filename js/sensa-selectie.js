/* SENSA case page since 24 December 2026: js/sensa.js for a selection of the pages. */
/* SENSA case page: the chapters light up.

   The magazine gives each of its four chapters a colour, so the reader always
   knows which phase of the project a page belongs to. Under the flipbook sits
   a map of all 36 pages. As you turn the pages, the chapter you are in lights
   up in its own colour, on the map and as light thrown back from the open
   magazine onto the paper around it. The four buttons jump to a chapter
   opener, a click on the map jumps to that page.

   Markup: [data-chapters] after [data-flipbook] inside .flipbook-wrap, one
   button per chapter with data-from, data-to and data-color. Without JS the
   map is hidden (a <noscript> style in the page). The colour change only
   animates without a request for less motion (css/sensa.css). */

const rail = document.querySelector('[data-chapters]');
const wrap = rail && rail.closest('.flipbook-wrap');
const book = wrap && wrap.querySelector('[data-flipbook]');

if (rail && wrap && book) {
  const total = parseInt(rail.dataset.pages, 10) || 36;
  // this version shows a selection: only these pages open, the flipbook counts in positions
  const open = new Set(rail.dataset.open.split(',').map(Number));
  const folios = book.dataset.folios.split(',').map(Number);
  const go = (page) => { if (book.flipbook && open.has(page)) { book.flipbook.goTo(folios.indexOf(page)); render(pagesInView()); } };
  const ads = new Set((rail.dataset.ads || '').split(',').map(Number).filter(Number.isFinite));
  const buttons = [...rail.querySelectorAll('.chapters__btn')];
  const chapters = buttons.map((btn) => ({
    btn,
    from: +btn.dataset.from,
    to: +btn.dataset.to,
    color: btn.dataset.color,
  }));
  const chapterOf = (page) => chapters.find((c) => page >= c.from && page <= c.to) || null;

  // the map: one slot per page, in the colour of its chapter
  const bar = rail.querySelector('.chapters__bar');
  const slots = [];
  for (let i = 0; i < total; i++) {
    const slot = document.createElement('span');
    slot.className = 'chapters__slot';
    const c = chapterOf(i);
    if (c) { slot.classList.add('is-chapter'); slot.style.setProperty('--c', c.color); }
    else if (ads.has(i)) slot.classList.add('is-ad');
    slot.classList.add(open.has(i) ? 'is-open' : 'is-closed');
    bar.append(slot);
    slots.push(slot);
  }
  const here = document.createElement('span');
  here.className = 'chapters__here';
  bar.append(here);

  let shown = [];
  let lit = null;

  /* the pages in view, from the flipbook's own state (the change event also
     carries them, but a resize between one page and two sends none) */
  const pagesInView = () => {
    const api = book.flipbook;
    if (!api) return [];
    const p = folios[api.page];
    if (book.dataset.mode !== 'spread' || p === 0 || p === total - 1) return [p];
    const left = p % 2 ? p : p - 1;             // printed spreads: odd left, even right
    return [left, left + 1].filter((i) => i < total);
  };

  const place = () => {
    if (!shown.length) return;
    const a = slots[shown[0]], b = slots[shown[shown.length - 1]];
    here.style.width = `${b.offsetLeft + b.offsetWidth - a.offsetLeft}px`;
    here.style.transform = `translateX(${a.offsetLeft}px)`;
  };

  const render = (pages) => {
    shown = pages.filter((i) => i != null && i >= 0 && i < total).sort((x, y) => x - y);
    if (!shown.length) return;
    const right = shown[shown.length - 1];
    const c = chapterOf(right) || chapterOf(shown[0]);
    slots.forEach((s, i) => s.classList.toggle('is-here', shown.includes(i)));
    if (c !== lit) {
      lit = c;
      for (const ch of chapters) {
        const on = ch === c;
        slots.forEach((s, i) => { if (i >= ch.from && i <= ch.to) s.classList.toggle('is-lit', on); });
        if (on) ch.btn.setAttribute('aria-current', 'true');
        else ch.btn.removeAttribute('aria-current');
      }
      if (c) {
        wrap.style.setProperty('--chap', c.color);
        wrap.dataset.lit = '';
      } else {
        delete wrap.dataset.lit;
      }
    }
    place();
  };

  book.addEventListener('flipbook:change', (e) => {
    const pages = e.detail && e.detail.folios;
    render(pages && pages.length ? pages : pagesInView());
  });

  for (const c of chapters) {
    c.btn.addEventListener('click', () => go([...open].find((i) => i >= c.from && i <= c.to)));
  }

  // a click on the map opens that page (the buttons and the arrow keys do the same for keyboards)
  bar.addEventListener('click', (e) => {
    if (!book.flipbook) return;
    const r = bar.getBoundingClientRect();
    const i = Math.min(total - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * total)));
    go(i);
  });

  // one page or two follows the width: re-read after a resize
  let t = 0;
  const sync = () => { clearTimeout(t); t = setTimeout(() => render(pagesInView()), 80); };
  if (typeof ResizeObserver === 'function') new ResizeObserver(sync).observe(rail);
  else window.addEventListener('resize', sync, { passive: true });

  const start = () => render(pagesInView());
  if (book.flipbook) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}
