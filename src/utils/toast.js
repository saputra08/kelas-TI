let hideTimer = null;

export function showToast(message) {
  const toastEl = document.getElementById('toastBox');
  if (!toastEl) return;

  toastEl.textContent = String(message ?? '');
  toastEl.classList.add('is-visible');

  if (hideTimer) {
    window.clearTimeout(hideTimer);
  }
  hideTimer = window.setTimeout(() => {
    toastEl.classList.remove('is-visible');
    hideTimer = null;
  }, 2800);
}
