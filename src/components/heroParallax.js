export function initHeroParallax() {
  const hero = document.getElementById('home');
  const heroBg = document.getElementById('heroBg');
  const heroContent = document.getElementById('heroContent');
  if (!hero || !heroBg || !heroContent) return;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (prefersReducedMotion.matches) return;

  let rafId = null;
  let targetX = 0;
  let targetY = 0;

  const applyTransform = () => {
    heroBg.style.transform = `scale(1.06) translate3d(${-targetX}px, ${-targetY}px, 0)`;
    heroContent.style.transform = `translate3d(${targetX * 0.35}px, ${targetY * 0.35}px, 0)`;
    rafId = null;
  };

  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || prefersReducedMotion.matches) return;
    targetX = (e.clientX / window.innerWidth - 0.5) * 18;
    targetY = (e.clientY / window.innerHeight - 0.5) * 18;
    if (!rafId) {
      rafId = window.requestAnimationFrame(applyTransform);
    }
  });

  hero.addEventListener('pointerleave', () => {
    targetX = 0;
    targetY = 0;
    if (!rafId) {
      rafId = window.requestAnimationFrame(applyTransform);
    }
  });
}
