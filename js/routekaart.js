/* The marathon route on the flat map. The race clock (js/over.js) says how far
   the run is, from 0 to 1, and the orange line and the dot follow it. Without
   that clock (reduced motion, no scripts) the whole line is simply there. */
const map = document.querySelector('[data-route]');
const clock = document.querySelector('[data-clock]');
if (map && clock) {
  const lines = [...map.querySelectorAll('.route__run path')];
  const dot = map.querySelector('.route__dot');
  const path = map.querySelector('.route__all');
  const marks = [...map.querySelectorAll('.race__km')].map((el) => ({ el, at: Number(el.dataset.at) }));
  const STEPS = 600;
  let points = null;
  clock.addEventListener('race', (e) => {
    const p = e.detail;
    if (!points) {
      // measured once, before the run
      const length = path.getTotalLength();
      points = Array.from({ length: STEPS + 1 }, (_, i) => path.getPointAtLength(length * i / STEPS));
    }
    const at = Math.min(p * STEPS, STEPS - 1e-6);
    const a = points[Math.floor(at)], b = points[Math.floor(at) + 1], f = at % 1;
    dot.setAttribute('transform', `translate(${(a.x + (b.x - a.x) * f).toFixed(1)} ${(a.y + (b.y - a.y) * f).toFixed(1)})`);
    for (const m of marks) m.el.classList.toggle('is-ahead', p < m.at);
    // a dash of length 0 would still show its round end
    for (const l of lines) { l.style.strokeDasharray = `${p} 2`; l.style.visibility = p > 0 ? '' : 'hidden'; }
  });
}
