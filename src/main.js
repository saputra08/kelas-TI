import './styles/main.css';
import { initClassSocials, renderClassSocials } from './components/classSocials.js';
import { initCrudForm, syncCrudForm } from './components/crudForm.js';
import { initDirectory, renderDirectory } from './components/directory.js';
import { initHeroParallax } from './components/heroParallax.js';
import { initModals, refreshOpenModalIfNeeded } from './components/modals.js';
import { initRegionalMap, renderRegionalMap } from './components/regionalMap.js';
import { HERO_IMAGE_PATH } from './data/cohortData.js';
import { getState, loadInitialData, subscribe } from './state/store.js';

function syncHeroMedia(heroImageUrl) {
  const heroImg = document.getElementById('heroBgImg');
  if (!heroImg) return;
  const targetUrl = heroImageUrl || HERO_IMAGE_PATH;
  if (heroImg.getAttribute('src') !== targetUrl) {
    heroImg.hidden = false;
    heroImg.setAttribute('src', targetUrl);
  }
}

function initHeroMedia() {
  const heroImg = document.getElementById('heroBgImg');
  if (!heroImg) return;
  syncHeroMedia(getState().heroImageUrl);
  heroImg.addEventListener('error', () => {
    heroImg.hidden = true;
  });
}

function initMobileNav() {
  const toggleBtn = document.getElementById('mobileNavToggle');
  const nav = document.getElementById('primaryNav');
  if (!toggleBtn || !nav) return;

  toggleBtn.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('is-open');
    toggleBtn.setAttribute('aria-expanded', String(isOpen));
  });

  nav.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      nav.classList.remove('is-open');
      toggleBtn.setAttribute('aria-expanded', 'false');
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('is-open')) {
      nav.classList.remove('is-open');
      toggleBtn.setAttribute('aria-expanded', 'false');
    }
  });
}

function initSectionSpy() {
  const navLinks = Array.from(document.querySelectorAll('#primaryNav a[href^="#"]'));
  if (navLinks.length === 0 || typeof IntersectionObserver !== 'function') return;

  const sections = navLinks
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);

  const setActive = (id) => {
    for (const link of navLinks) {
      const matches = link.getAttribute('href') === `#${id}`;
      link.classList.toggle('is-active', matches);
    }
  };

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible && visible.target && visible.target.id) {
        setActive(visible.target.id);
      }
    },
    {
      rootMargin: '-25% 0px -55% 0px',
      threshold: [0.1, 0.35, 0.6]
    }
  );

  for (const section of sections) {
    observer.observe(section);
  }
}

function bootstrap() {
  initHeroMedia();
  initHeroParallax();
  initMobileNav();
  initSectionSpy();
  initModals();
  initDirectory();
  initClassSocials();
  initRegionalMap();
  initCrudForm();

  subscribe((nextState) => {
    syncHeroMedia(nextState.heroImageUrl);
    renderDirectory(nextState);
    renderClassSocials(nextState);
    renderRegionalMap(nextState);
    syncCrudForm(nextState);
    refreshOpenModalIfNeeded();
  });

  loadInitialData();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
