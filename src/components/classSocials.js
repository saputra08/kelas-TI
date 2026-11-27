import { getState, setManageTab } from '../state/store.js';
import { createEl } from '../utils/security.js';
import { showToast } from '../utils/toast.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const OFFICIAL_HASHTAG = '#TI2026PoltekAceh';

function sanitizeHttpUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

async function copyTextToClipboard(text, successMessage) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      showToast(successMessage);
      return;
    }
  } catch {
    // Fallback below
  }

  const tempInput = document.createElement('input');
  tempInput.value = text;
  tempInput.setAttribute('readonly', 'readonly');
  tempInput.style.position = 'fixed';
  tempInput.style.opacity = '0';
  document.body.append(tempInput);
  tempInput.select();
  try {
    document.execCommand('copy');
    showToast(successMessage);
  } catch {
    showToast('Tidak dapat menyalin otomatis di browser ini.');
  } finally {
    tempInput.remove();
  }
}

function createSvgElement(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, String(val));
  }
  return el;
}

function createInstagramIcon() {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '22',
    height: '22',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.85',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true'
  });

  svg.append(
    createSvgElement('rect', { x: 3, y: 3, width: 18, height: 18, rx: 5 }),
    createSvgElement('circle', { cx: 12, cy: 12, r: 4 }),
    createSvgElement('circle', { cx: 17.5, cy: 6.5, r: 0.9, fill: 'currentColor', stroke: 'none' })
  );

  return createEl('span', { className: 'social-platform-icon' }, [svg]);
}

function renderSplitInstagramCard(containerEl, account, config, canEdit) {
  if (!containerEl || !account) return;
  containerEl.replaceChildren();

  const safeHref = sanitizeHttpUrl(account.url);

  const headerTop = createEl('div', { className: 'social-card-top' }, [
    createEl('div', { className: 'social-card-brand' }, [
      createInstagramIcon(),
      createEl('div', { className: 'social-card-heading' }, [
        createEl('div', { className: 'social-card-platform', text: config.kicker }),
        createEl('h3', { className: 'ig-split-title', text: account.namaKanal })
      ])
    ])
  ]);

  if (canEdit) {
    const editBtn = createEl('button', {
      className: 'icon-btn',
      text: '✎',
      attrs: {
        type: 'button',
        'aria-label': `Edit ${account.namaKanal}`,
        title: `Ubah ${config.shortLabel}`
      }
    });
    editBtn.addEventListener('click', () => {
      setManageTab('sosmed');
      const section = document.getElementById('kelola');
      if (section) section.scrollIntoView({ behavior: 'smooth' });
      const targetInput = document.getElementById(config.focusInputId);
      if (targetInput) targetInput.focus();
    });
    headerTop.append(editBtn);
  }

  const handleBox = createEl('div', { className: 'ig-split-handle-box' }, [
    createEl('span', {
      className: 'social-handle-mono tabular-nums',
      text: account.handle
    }),
    createEl('button', {
      className: 'btn-secondary btn-compact',
      text: 'Salin @',
      attrs: { type: 'button', title: `Salin ${account.handle}` }
    })
  ]);
  const copyHandleBtn = handleBox.querySelector('button');
  if (copyHandleBtn) {
    copyHandleBtn.addEventListener('click', () => {
      copyTextToClipboard(account.handle, `${account.handle} disalin ke clipboard.`);
    });
  }

  const desc = createEl('p', {
    className: 'ig-split-desc',
    text: account.deskripsi
  });

  const openLink = safeHref
    ? createEl('a', {
        className: 'btn-primary',
        text: config.ctaLabel,
        attrs: {
          href: safeHref,
          target: '_blank',
          rel: 'noopener noreferrer',
          'aria-label': `${config.ctaLabel} (${account.handle}) di tab baru`
        }
      })
    : null;

  const secondaryBtn = createEl('button', {
    className: 'btn-secondary',
    text: config.secondaryLabel,
    attrs: { type: 'button' }
  });
  secondaryBtn.addEventListener('click', () => {
    copyTextToClipboard(config.copyValue(), config.copySuccessMessage);
  });

  const actions = createEl('div', { className: 'ig-split-actions' }, [
    openLink,
    secondaryBtn
  ]);

  containerEl.append(
    createEl('div', { className: 'ig-split-body' }, [headerTop, handleBox, desc]),
    actions
  );
}

export function renderClassSocials(state) {
  const kelasPanel = document.getElementById('igKelasPanel');
  const kampusPanel = document.getElementById('igKampusPanel');
  if (!kelasPanel || !kampusPanel) return;

  const socials = Array.isArray(state.socials) ? state.socials : [];
  const kelasAccount =
    socials.find((s) => s.id === 'soc-kelas' || s.kategori === 'Kelas TI 2026') || socials[0];
  const kampusAccount =
    socials.find((s) => s.id === 'soc-kampus' || s.kategori === 'Kampus Politeknik Aceh') ||
    socials[1];

  const canEdit = Boolean(state.auth.authenticated);

  renderSplitInstagramCard(
    kelasPanel,
    kelasAccount,
    {
      kicker: '1 · Instagram Khusus Kelas',
      shortLabel: 'Instagram Kelas TI 2026',
      ctaLabel: 'Buka IG Kelas',
      secondaryLabel: `Salin ${OFFICIAL_HASHTAG}`,
      copyValue: () => OFFICIAL_HASHTAG,
      copySuccessMessage: `Tagar ${OFFICIAL_HASHTAG} disalin ke clipboard.`,
      focusInputId: 'inputKelasIgHandle'
    },
    canEdit
  );

  renderSplitInstagramCard(
    kampusPanel,
    kampusAccount,
    {
      kicker: '2 · Instagram Khusus Kampus',
      shortLabel: 'Instagram Kampus Politeknik Aceh',
      ctaLabel: 'Buka IG Kampus',
      secondaryLabel: 'Salin Link Portal',
      copyValue: () => window.location.href,
      copySuccessMessage: 'Tautan portal Kelas TI 2026 disalin.',
      focusInputId: 'inputKampusIgHandle'
    },
    canEdit
  );
}

export function initClassSocials() {
  renderClassSocials(getState());
}
