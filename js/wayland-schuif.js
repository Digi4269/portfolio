// Wayland page: the two before/after phones (shared/components/compare.js).
// The first time a phone comes into view its handle glides left and right and
// back to the middle, to show that you can move it. Not when you already
// touched it, and not with reduced motion.

const calm = matchMedia('(prefers-reduced-motion: reduce)');

function hint(el) {
  if (!('IntersectionObserver' in window)) return;
  let touched = false;
  const touch = () => { touched = true; };
  el.addEventListener('pointerdown', touch, { once: true });
  el.addEventListener('focusin', touch, { once: true });
  // 50 -> 24 -> 74 -> 50, eased per leg
  const legs = [[50, 24, 700], [24, 74, 1000], [74, 50, 700]];
  const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const play = () => {
    let i = 0, t0 = performance.now();
    const step = (now) => {
      if (touched || !el.compare) return;
      const [a, b, d] = legs[i];
      const k = Math.min(1, (now - t0) / d);
      el.compare.set(a + (b - a) * inOut(k));
      if (k < 1) return requestAnimationFrame(step);
      if (++i < legs.length) { t0 = now; requestAnimationFrame(step); }
    };
    requestAnimationFrame(step);
  };
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    if (calm.matches || touched) return;
    setTimeout(play, 350);
  }, { threshold: 0.6 });
  io.observe(el);
}

document.querySelectorAll('.schuif [data-compare]').forEach(hint);
