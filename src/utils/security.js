const AVATAR_TONES = [
  { bg: '#13243b', fg: '#7dd3fc', border: 'rgba(56, 189, 248, 0.35)' },
  { bg: '#162238', fg: '#93c5fd', border: 'rgba(96, 165, 250, 0.35)' },
  { bg: '#14262e', fg: '#5eead4', border: 'rgba(45, 212, 191, 0.32)' },
  { bg: '#1c2038', fg: '#a5b4fc', border: 'rgba(129, 140, 248, 0.35)' },
  { bg: '#1d2432', fg: '#cbd5e1', border: 'rgba(148, 163, 184, 0.32)' }
];

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeInstagramHandle(handle) {
  return String(handle ?? '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9._]/g, '')
    .slice(0, 30);
}

export function getInitials(name) {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'TI';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getAvatarTone(seed) {
  const str = String(seed ?? 'ti');
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function buildSafeInstagramUrl(handle) {
  const clean = sanitizeInstagramHandle(handle);
  return clean ? `https://www.instagram.com/${encodeURIComponent(clean)}/` : '';
}

export function safeOpenExternal(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const anchor = document.createElement('a');
    anchor.href = parsed.toString();
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    return true;
  } catch {
    return false;
  }
}

export function createEl(tag, options = {}, children = []) {
  const el = document.createElement(tag);
  if (options.className) el.className = options.className;
  if (options.text !== undefined) el.textContent = options.text;
  if (options.attrs) {
    for (const [key, val] of Object.entries(options.attrs)) {
      if (val !== undefined && val !== null) {
        el.setAttribute(key, String(val));
      }
    }
  }
  if (options.dataset) {
    for (const [key, val] of Object.entries(options.dataset)) {
      if (val !== undefined && val !== null) {
        el.dataset[key] = String(val);
      }
    }
  }
  for (const child of children) {
    if (child !== null && child !== undefined) {
      el.append(child);
    }
  }
  return el;
}

export function createAvatarNode(student, className = 'student-avatar') {
  const wrapper = createEl('div', { className: `${className} avatar-frame` });
  const tone = getAvatarTone(student.id || student.nama);

  const fallback = createEl('div', {
    className: 'avatar-monogram',
    text: getInitials(student.nama),
    attrs: { 'aria-hidden': 'true' }
  });
  fallback.style.backgroundColor = tone.bg;
  fallback.style.color = tone.fg;

  if (student.fotoUrl) {
    const img = createEl('img', {
      className: 'avatar-img',
      attrs: {
        src: student.fotoUrl,
        alt: `Foto ${student.nama}`,
        loading: 'lazy',
        referrerpolicy: 'no-referrer'
      }
    });
    img.addEventListener('error', () => {
      img.remove();
      wrapper.append(fallback);
    });
    wrapper.append(img);
  } else {
    wrapper.append(fallback);
  }

  return wrapper;
}

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_FILE_BYTES = 4 * 1024 * 1024;

export function readImageFileAsDataUrl(file) {
  return new Promise((resolve) => {
    if (!file) {
      resolve({ ok: false, error: 'Tidak ada file gambar yang dipilih.' });
      return;
    }
    if (!ALLOWED_IMAGE_MIME.has(file.type)) {
      resolve({ ok: false, error: 'Format file harus JPG, PNG, atau WebP.' });
      return;
    }
    if (file.size > MAX_IMAGE_FILE_BYTES) {
      resolve({ ok: false, error: 'Ukuran gambar maksimal 4 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve({ ok: true, dataUrl: reader.result });
      } else {
        resolve({ ok: false, error: 'Gagal membaca file gambar.' });
      }
    };
    reader.onerror = () => {
      resolve({ ok: false, error: 'Gagal membaca file gambar.' });
    };
    reader.readAsDataURL(file);
  });
}

