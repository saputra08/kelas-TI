import {
  clearFavorites,
  deleteStudent,
  getState,
  isFavorite,
  loginAdmin,
  logoutAdmin,
  removeStudentPhoto,
  setEditingStudent,
  setupAdmin,
  toggleFavorite,
  uploadStudentPhoto
} from '../state/store.js';
import {
  buildSafeInstagramUrl,
  createAvatarNode,
  createEl,
  readImageFileAsDataUrl
} from '../utils/security.js';
import { showToast } from '../utils/toast.js';

let activeModalType = null;
let activeStudentId = null;
let lastFocusedElement = null;

function getElements() {
  return {
    backdrop: document.getElementById('modalBackdrop'),
    content: document.getElementById('modalContent')
  };
}

export function closeModal() {
  const { backdrop, content } = getElements();
  if (!backdrop || !content) return;
  backdrop.classList.remove('is-open');
  backdrop.setAttribute('aria-hidden', 'true');
  content.replaceChildren();
  activeModalType = null;
  activeStudentId = null;
  if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
    lastFocusedElement.focus();
    lastFocusedElement = null;
  }
}

function openModalShell(titleText) {
  const { backdrop, content } = getElements();
  if (!backdrop || !content) return null;

  if (!backdrop.classList.contains('is-open')) {
    lastFocusedElement = document.activeElement;
  }

  content.replaceChildren();

  const closeBtn = createEl('button', {
    className: 'modal-close-btn',
    text: '✕',
    attrs: { type: 'button', 'aria-label': 'Tutup dialog' }
  });
  closeBtn.addEventListener('click', closeModal);

  const header = createEl('div', { className: 'modal-header' }, [
    createEl('h3', { className: 'modal-title', text: titleText, attrs: { id: 'modalTitleHeading' } }),
    closeBtn
  ]);

  const body = createEl('div', { className: 'modal-body' });
  content.append(header, body);

  backdrop.classList.add('is-open');
  backdrop.setAttribute('aria-hidden', 'false');
  closeBtn.focus();
  return body;
}

export function openAuthModal() {
  activeModalType = 'auth';
  activeStudentId = null;
  const state = getState();

  if (state.auth.authenticated && state.auth.user) {
    const body = openModalShell('Sesi Pengurus Aktif');
    if (!body) return;

    const info = createEl('p', {
      className: 'modal-empty-text',
      text: `Anda masuk sebagai ${state.auth.user.username}. Anda memiliki izin penuh untuk menambah, mengubah, dan menghapus data mahasiswa.`
    });

    const stayBtn = createEl('button', {
      className: 'btn-secondary',
      text: 'Tutup',
      attrs: { type: 'button' }
    });
    stayBtn.addEventListener('click', closeModal);

    const logoutBtn = createEl('button', {
      className: 'btn-danger',
      text: 'Keluar ke Mode Baca',
      attrs: { type: 'button' }
    });
    logoutBtn.addEventListener('click', async () => {
      await logoutAdmin();
      showToast('Anda keluar. Portal kembali ke mode baca.');
      closeModal();
    });

    body.append(info, createEl('div', { className: 'modal-footer-actions' }, [stayBtn, logoutBtn]));
    return;
  }

  const isSetup = !state.auth.configured;
  const body = openModalShell(
    isSetup ? 'Aktivasi Akun Pengurus Resmi' : 'Masuk Akun Pengurus Resmi'
  );
  if (!body) return;

  const desc = createEl('p', {
    className: 'modal-empty-text',
    text: isSetup
      ? 'Buat satu akun pengurus resmi Kelas TI 2026. Setelah diaktivasi, hanya akun ini yang dapat masuk untuk mengelola data; pengunjung lain hanya dapat melihat informasi.'
      : 'Hanya akun pengurus resmi Kelas TI 2026 yang dapat masuk. Pengguna lain hanya dapat melihat informasi dalam mode baca.'
  });

  const userInput = createEl('input', {
    attrs: {
      id: 'authUsernameInput',
      type: 'text',
      placeholder: 'Username atau email pengurus',
      autocomplete: 'username',
      required: 'required'
    }
  });

  const passInput = createEl('input', {
    attrs: {
      id: 'authPasswordInput',
      type: 'password',
      placeholder: isSetup ? 'Minimal 8 karakter' : 'Masukkan password',
      autocomplete: isSetup ? 'new-password' : 'current-password',
      required: 'required'
    }
  });

  const formFields = [
    createEl('div', { className: 'form-field' }, [
      createEl('label', { text: 'Username / Email Pengurus', attrs: { for: 'authUsernameInput' } }),
      userInput
    ]),
    createEl('div', { className: 'form-field' }, [
      createEl('label', { text: 'Password', attrs: { for: 'authPasswordInput' } }),
      passInput
    ])
  ];

  let confirmInput = null;
  if (isSetup) {
    confirmInput = createEl('input', {
      attrs: {
        id: 'authConfirmInput',
        type: 'password',
        placeholder: 'Ulangi password',
        autocomplete: 'new-password',
        required: 'required'
      }
    });
    formFields.push(
      createEl('div', { className: 'form-field' }, [
        createEl('label', { text: 'Konfirmasi Password', attrs: { for: 'authConfirmInput' } }),
        confirmInput
      ])
    );
  }

  const errorBox = createEl('div', {
    className: 'crud-form-error',
    attrs: { role: 'alert', hidden: 'hidden' }
  });

  const submitBtn = createEl('button', {
    className: 'btn-primary',
    text: isSetup ? 'Aktifkan & Masuk' : 'Masuk',
    attrs: { type: 'submit' }
  });

  const cancelBtn = createEl('button', {
    className: 'btn-secondary',
    text: 'Batal',
    attrs: { type: 'button' }
  });
  cancelBtn.addEventListener('click', closeModal);

  const form = createEl('form', { className: 'auth-modal-form', attrs: { novalidate: 'novalidate' } }, [
    ...formFields,
    errorBox,
    createEl('div', { className: 'modal-footer-actions' }, [cancelBtn, submitBtn])
  ]);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.hidden = true;
    errorBox.textContent = '';

    const username = userInput.value.trim();
    const password = passInput.value;

    if (!username || !password) {
      errorBox.textContent = 'Username dan password wajib diisi.';
      errorBox.hidden = false;
      return;
    }

    if (isSetup) {
      if (password.length < 8) {
        errorBox.textContent = 'Password minimal 8 karakter.';
        errorBox.hidden = false;
        return;
      }
      if (confirmInput && password !== confirmInput.value) {
        errorBox.textContent = 'Konfirmasi password tidak cocok.';
        errorBox.hidden = false;
        return;
      }
    }

    submitBtn.disabled = true;
    const result = isSetup
      ? await setupAdmin(username, password)
      : await loginAdmin(username, password);
    submitBtn.disabled = false;

    if (!result.ok) {
      errorBox.textContent = result.error;
      errorBox.hidden = false;
      return;
    }

    showToast(`Selamat datang, ${result.user.username}. Mode kelola aktif.`);
    closeModal();
  });

  body.append(desc, form);
  userInput.focus();
}

export function openFavoritesModal() {
  activeModalType = 'favorites';
  activeStudentId = null;
  const state = getState();
  const body = openModalShell(`Daftar Favorit (${state.favorites.length})`);
  if (!body) return;

  if (state.favorites.length === 0) {
    const emptyMsg = createEl('p', {
      className: 'modal-empty-text',
      text: 'Belum ada item favorit tersimpan. Klik tombol bintang pada kartu mahasiswa, dosen, atau mata kuliah untuk menyimpannya di sini.'
    });
    const okBtn = createEl('button', {
      className: 'btn-primary',
      text: 'Mengerti',
      attrs: { type: 'button' }
    });
    okBtn.addEventListener('click', closeModal);
    body.append(emptyMsg, createEl('div', { className: 'modal-footer-actions' }, [okBtn]));
    return;
  }

  const list = createEl('ul', { className: 'fav-modal-list' });

  for (const fav of state.favorites) {
    let title = fav.itemId;
    let subtitle = '';
    let categoryLabel = 'Item';

    if (fav.tipeItem === 'mahasiswa') {
      categoryLabel = 'Mahasiswa';
      const student = state.students.find((s) => s.id === fav.itemId);
      if (student) {
        title = student.nama;
        subtitle = `${student.nim} · ${student.kotaAsal}`;
      }
    } else if (fav.tipeItem === 'dosen') {
      categoryLabel = 'Dosen';
      const lecturer = state.dosen.find((d) => d.id === fav.itemId);
      if (lecturer) {
        title = lecturer.nama;
        subtitle = lecturer.matkul;
      }
    } else if (fav.tipeItem === 'matkul') {
      categoryLabel = 'Mata Kuliah';
      const course = state.matkul.find((m) => m.id === fav.itemId);
      if (course) {
        title = course.nama;
        subtitle = `${course.kode} · ${course.sks} SKS`;
      }
    }

    const infoBlock = createEl('div', { className: 'fav-item-info' }, [
      createEl('div', { className: 'fav-item-meta', text: categoryLabel }),
      createEl('div', { className: 'fav-item-title', text: title }),
      subtitle ? createEl('div', { className: 'fav-item-sub', text: subtitle }) : null
    ]);

    const removeBtn = createEl('button', {
      className: 'icon-btn',
      text: '✕',
      attrs: { type: 'button', 'aria-label': `Hapus ${title} dari favorit` }
    });
    removeBtn.addEventListener('click', () => {
      toggleFavorite(fav.itemId, fav.tipeItem);
      showToast(`Dihapus dari favorit: ${title}`);
      openFavoritesModal();
    });

    const row = createEl('li', { className: 'fav-modal-row' }, [infoBlock, removeBtn]);
    list.append(row);
  }

  const clearBtn = createEl('button', {
    className: 'btn-secondary',
    text: 'Kosongkan Semua',
    attrs: { type: 'button' }
  });
  clearBtn.addEventListener('click', () => {
    clearFavorites();
    showToast('Semua item favorit telah dihapus.');
    openFavoritesModal();
  });

  const doneBtn = createEl('button', {
    className: 'btn-primary',
    text: 'Tutup',
    attrs: { type: 'button' }
  });
  doneBtn.addEventListener('click', closeModal);

  body.append(list, createEl('div', { className: 'modal-footer-actions' }, [clearBtn, doneBtn]));
}

export function openStudentDetailModal(studentId) {
  const state = getState();
  const student = state.students.find((s) => s.id === studentId);
  if (!student) return;

  activeModalType = 'student';
  activeStudentId = studentId;

  const body = openModalShell('Profil Mahasiswa');
  if (!body) return;

  const avatar = createAvatarNode(student, 'modal-student-avatar');
  const roleLine =
    student.jabatan && student.jabatan !== 'Anggota'
      ? `${student.jabatan} · Angkatan 2026`
      : 'Anggota Kelas TI 2026';

  const identity = createEl('div', { className: 'modal-student-identity' }, [
    createEl('div', { className: 'modal-kicker', text: roleLine }),
    createEl('h4', { className: 'modal-student-name', text: student.nama }),
    createEl('div', { className: 'modal-student-nim', text: `NIM ${student.nim}` })
  ]);

  const topHeader = createEl('div', { className: 'modal-student-top' }, [avatar, identity]);

  let photoBar = null;
  if (state.auth.authenticated) {
    const fileInput = createEl('input', {
      attrs: {
        type: 'file',
        accept: 'image/jpeg,image/png,image/webp',
        hidden: 'hidden',
        'aria-label': `Pilih foto untuk ${student.nama}`
      }
    });

    const uploadBtn = createEl('button', {
      className: 'btn-secondary btn-compact',
      text: student.fotoUrl ? 'Ubah Foto' : 'Tambah Foto',
      attrs: { type: 'button' }
    });
    uploadBtn.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;

      const parsed = await readImageFileAsDataUrl(file);
      if (!parsed.ok) {
        showToast(parsed.error);
        return;
      }

      uploadBtn.disabled = true;
      const res = await uploadStudentPhoto(student.id, parsed.dataUrl);
      uploadBtn.disabled = false;
      if (res.ok) {
        showToast(`Foto ${student.nama} berhasil diperbarui.`);
      } else {
        showToast(res.error || 'Gagal mengunggah foto.');
      }
    });

    const controls = [fileInput, uploadBtn];

    if (student.fotoUrl) {
      const removePhotoBtn = createEl('button', {
        className: 'btn-danger btn-compact',
        text: 'Hapus Foto',
        attrs: { type: 'button' }
      });
      removePhotoBtn.addEventListener('click', async () => {
        removePhotoBtn.disabled = true;
        const res = await removeStudentPhoto(student.id);
        removePhotoBtn.disabled = false;
        if (res.ok) {
          showToast(`Foto ${student.nama} telah dihapus.`);
        } else {
          showToast(res.error || 'Gagal menghapus foto.');
        }
      });
      controls.push(removePhotoBtn);
    }

    photoBar = createEl('div', { className: 'modal-photo-controls' }, controls);
  }

  const specs = createEl('dl', { className: 'modal-spec-list' }, [
    createEl('div', { className: 'modal-spec-row' }, [
      createEl('dt', { text: 'Asal Sekolah' }),
      createEl('dd', { text: student.asalSekolah || '-' })
    ]),
    createEl('div', { className: 'modal-spec-row' }, [
      createEl('dt', { text: 'Kabupaten / Kota' }),
      createEl('dd', { text: student.kotaAsal || '-' })
    ]),
    createEl('div', { className: 'modal-spec-row' }, [
      createEl('dt', { text: 'Minat Bidang TI' }),
      createEl('dd', { text: student.minat || '-' })
    ]),
    createEl('div', { className: 'modal-spec-row' }, [
      createEl('dt', { text: 'Instagram' }),
      createEl('dd', { text: student.instagram ? `@${student.instagram}` : '-' })
    ])
  ]);

  const igUrl = buildSafeInstagramUrl(student.instagram);
  const igBtn = igUrl
    ? createEl('a', {
        className: 'ig-btn social-visit-link',
        text: `Buka @${student.instagram}`,
        attrs: {
          href: igUrl,
          target: '_blank',
          rel: 'noopener noreferrer'
        }
      })
    : createEl('button', {
        className: 'ig-btn',
        text: 'Instagram Tidak Tersedia',
        attrs: { type: 'button', disabled: 'disabled' }
      });

  const favState = isFavorite(student.id);
  const favBtn = createEl('button', {
    className: `btn-secondary ${favState ? 'is-fav-btn' : ''}`,
    text: favState ? '★ Tersimpan' : '☆ Simpan Favorit',
    attrs: { type: 'button' }
  });
  favBtn.addEventListener('click', () => {
    const added = toggleFavorite(student.id, 'mahasiswa');
    showToast(added ? `Disimpan ke favorit: ${student.nama}` : `Dihapus dari favorit: ${student.nama}`);
    openStudentDetailModal(student.id);
  });

  const actionRow = createEl('div', { className: 'modal-action-grid' }, [igBtn, favBtn]);

  if (state.auth.authenticated) {
    const editBtn = createEl('button', {
      className: 'btn-secondary',
      text: 'Edit Data',
      attrs: { type: 'button' }
    });
    editBtn.addEventListener('click', () => {
      setEditingStudent(student.id);
      closeModal();
      const manageSection = document.getElementById('kelola');
      if (manageSection) {
        manageSection.scrollIntoView({ behavior: 'smooth' });
      }
      const nameInput = document.getElementById('inputNama');
      if (nameInput) nameInput.focus();
    });
    actionRow.append(editBtn);

    if (student.isSimulasi) {
      const deleteBtn = createEl('button', {
        className: 'btn-danger',
        text: 'Hapus Anggota',
        attrs: { type: 'button' }
      });
      deleteBtn.addEventListener('click', async () => {
        deleteBtn.disabled = true;
        const res = await deleteStudent(student.id);
        deleteBtn.disabled = false;
        if (res.ok) {
          showToast(`Data ${student.nama} telah dihapus.`);
          closeModal();
        } else {
          showToast(res.error || 'Gagal menghapus data.');
        }
      });
      actionRow.append(deleteBtn);
    }
  }

  body.append(topHeader, photoBar, specs, actionRow);
}

export function initModals() {
  const { backdrop } = getElements();
  const openFavBtn = document.getElementById('openFavModalBtn');
  const authHeaderBtn = document.getElementById('authHeaderBtn');
  const authPanelLoginBtn = document.getElementById('authPanelLoginBtn');

  if (openFavBtn) {
    openFavBtn.addEventListener('click', openFavoritesModal);
  }
  if (authHeaderBtn) {
    authHeaderBtn.addEventListener('click', openAuthModal);
  }
  if (authPanelLoginBtn) {
    authPanelLoginBtn.addEventListener('click', openAuthModal);
  }

  if (backdrop) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        closeModal();
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeModalType !== null) {
      closeModal();
    }
  });
}

export function refreshOpenModalIfNeeded() {
  if (activeModalType === 'favorites') {
    openFavoritesModal();
  } else if (activeModalType === 'student' && activeStudentId) {
    const exists = getState().students.some((s) => s.id === activeStudentId);
    if (exists) {
      openStudentDetailModal(activeStudentId);
    } else {
      closeModal();
    }
  }
}
