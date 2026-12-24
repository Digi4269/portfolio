/* SENSA case page, the three cards: the readable part starts at its real size, in its
   real place on the page, and grows into a card as soon as its first centimetre
   comes up from the bottom of the window. Once per page. Without JS or with reduced
   motion it is a card from the start (css/sensa-versies.css). */
const PEEK = 38;   // px of the part itself, not of the page around it
if (matchMedia('(prefers-reduced-motion: no-preference)').matches && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.parentElement.classList.remove('is-waiting'); io.unobserve(e.target); }
  }, { rootMargin: `0px 0px -${PEEK}px 0px` });
  for (const s of document.querySelectorAll('[data-los]')) { s.classList.add('is-waiting'); io.observe(s.querySelector('.stuk__scherp')); }
}
