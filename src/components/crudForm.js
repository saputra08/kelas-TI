import { HERO_IMAGE_PATH } from '../data/cohortData.js';
import {
  addDosen,
  addMatkul,
  addStudent,
  getState,
  logoutAdmin,
  resetDefaultData,
  resetHeroPhoto,
  setEditingStudent,
  setManageTab,
  updateClassSocial,
  updateHeroPhoto,
  updateStudent
} from '../state/store.js';
import {
  createAvatarNode,
  readImageFileAsDataUrl,
  sanitizeInstagramHandle
} from '../utils/security.js';
import { showToast } from '../utils/toast.js';

let pendingFotoDataUrl = null;
let pendingRemovePhoto = false;

function renderStudentPhotoPreview(student) {
  const previewBox = document.getElementById('studentPhotoPreview');
  const removeBtn = document.getElementById('studentPhotoRemoveBtn');
  if (!previewBox) return;

  previewBox.replaceChildren();

  let previewUrl = '';
  if (pendingFotoDataUrl) {
    previewUrl = pendingFotoDataUrl;
  } else if (!pendingRemovePhoto && student?.fotoUrl) {
    previewUrl = student.fotoUrl;
  }

  const avatarNode = createAvatarNode(
    {
      id: student?.id || 'preview',
      nama: student?.nama || document.getElementById('inputNama')?.value.trim() || 'TI',
      fotoUrl: previewUrl
    },
    'student-avatar'
  );
  previewBox.append(avatarNode);

  if (removeBtn) {
    removeBtn.hidden = !previewUrl;
  }
}

function populateFormForEdit(student) {
  const formTitle = document.getElementById('crudFormTitle');
  const submitBtn = document.getElementById('crudSubmitBtn');
  const cancelBtn = document.getElementById('crudCancelEditBtn');
  const nama = document.getElementById('inputNama');
  const nim = document.getElementById('inputNim');
  const sekolah = document.getElementById('inputSekolah');
  const kota = document.getElementById('inputKota');
  const minat = document.getElementById('inputMinat');
  const ig = document.getElementById('inputIg');

  if (!nama || !nim || !sekolah || !kota || !ig) return;

  if (student) {
    if (formTitle) formTitle.textContent = `Edit Data: ${student.nama}`;
    if (submitBtn) submitBtn.textContent = 'Simpan Perubahan';
    if (cancelBtn) cancelBtn.hidden = false;
    nama.value = student.nama;
    nim.value = student.nim;
    sekolah.value = student.asalSekolah;
    kota.value = student.kotaAsal;
    if (minat) minat.value = student.minat || '';
    ig.value = student.instagram;
  } else {
    if (formTitle) formTitle.textContent = 'Tambah Anggota Baru';
    if (submitBtn) submitBtn.textContent = 'Tambah Mahasiswa';
    if (cancelBtn) cancelBtn.hidden = true;
  }

  renderStudentPhotoPreview(student);
}

function setBoxError(elementId, message) {
  const errEl = document.getElementById(elementId);
  if (!errEl) return;
  if (message) {
    errEl.textContent = message;
    errEl.hidden = false;
  } else {
    errEl.textContent = '';
    errEl.hidden = true;
  }
}

function setFormError(message) {
  setBoxError('crudFormError', message);
}

function syncManageTabs(state) {
  const activeTab = state.activeManageTab || 'mahasiswa';
  document.querySelectorAll('.manage-tab-btn').forEach((btn) => {
    const isActive = btn.dataset.manageTab === activeTab;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  const panels = {
    mahasiswa: document.getElementById('manageTabMahasiswa'),
    dosen: document.getElementById('manageTabDosen'),
    matkul: document.getElementById('manageTabMatkul'),
    sosmed: document.getElementById('manageTabSosmed')
  };

  for (const [key, panel] of Object.entries(panels)) {
    if (panel) {
      panel.hidden = key !== activeTab;
    }
  }
}

function syncSplitInstagramForms(state) {
  const socials = Array.isArray(state.socials) ? state.socials : [];
  const kelas =
    socials.find((s) => s.id === 'soc-kelas' || s.kategori === 'Kelas TI 2026') || socials[0];
  const kampus =
    socials.find((s) => s.id === 'soc-kampus' || s.kategori === 'Kampus Politeknik Aceh') ||
    socials[1];

  if (kelas) {
    const kName = document.getElementById('inputKelasIgName');
    const kHandle = document.getElementById('inputKelasIgHandle');
    const kUrl = document.getElementById('inputKelasIgUrl');
    const kDesc = document.getElementById('inputKelasIgDesc');
    if (kName && document.activeElement !== kName) kName.value = kelas.namaKanal || '';
    if (kHandle && document.activeElement !== kHandle) kHandle.value = kelas.handle || '';
    if (kUrl && document.activeElement !== kUrl) kUrl.value = kelas.url || '';
    if (kDesc && document.activeElement !== kDesc) kDesc.value = kelas.deskripsi || '';
  }

  if (kampus) {
    const pName = document.getElementById('inputKampusIgName');
    const pHandle = document.getElementById('inputKampusIgHandle');
    const pUrl = document.getElementById('inputKampusIgUrl');
    const pDesc = document.getElementById('inputKampusIgDesc');
    if (pName && document.activeElement !== pName) pName.value = kampus.namaKanal || '';
    if (pHandle && document.activeElement !== pHandle) pHandle.value = kampus.handle || '';
    if (pUrl && document.activeElement !== pUrl) pUrl.value = kampus.url || '';
    if (pDesc && document.activeElement !== pDesc) pDesc.value = kampus.deskripsi || '';
  }
}

function syncHeroPhotoControls(state) {
  const heroPreviewImg = document.getElementById('heroPhotoPreviewImg');
  const heroResetBtn = document.getElementById('heroPhotoResetBtn');
  const heroQuickEditBtn = document.getElementById('heroQuickEditBtn');

  const currentHeroUrl = state.heroImageUrl || HERO_IMAGE_PATH;
  if (heroPreviewImg) {
    heroPreviewImg.src = currentHeroUrl;
  }
  if (heroResetBtn) {
    heroResetBtn.hidden = currentHeroUrl === HERO_IMAGE_PATH;
  }
  if (heroQuickEditBtn) {
    heroQuickEditBtn.hidden = !state.auth.authenticated;
  }
}

export function syncCrudForm(state) {
  const lockedNotice = document.getElementById('crudLockedNotice');
  const editorPanel = document.getElementById('crudEditorPanel');
  const resetBtn = document.getElementById('resetDataBtn');
  const logoutBtn = document.getElementById('crudLogoutBtn');
  const statusNote = document.getElementById('crudAuthStatusNote');
  const lockDesc = document.getElementById('crudLockDesc');
  const lockLoginBtn = document.getElementById('authPanelLoginBtn');

  const isAuth = Boolean(state.auth.authenticated);

  if (lockedNotice) lockedNotice.hidden = isAuth;
  if (editorPanel) editorPanel.hidden = !isAuth;
  if (resetBtn) resetBtn.hidden = !isAuth;
  if (logoutBtn) logoutBtn.hidden = !isAuth;

  syncHeroPhotoControls(state);

  if (statusNote) {
    statusNote.textContent = isAuth && state.auth.user
      ? `Masuk sebagai ${state.auth.user.username}`
      : 'Mode Baca (Terkunci)';
  }

  if (lockDesc) {
    lockDesc.textContent = state.auth.configured
      ? 'Pengunjung hanya dapat melihat informasi kelas. Masuk menggunakan akun pengurus resmi untuk menambah, mengubah, atau menghapus data dan foto.'
      : 'Portal berada dalam mode baca. Aktivasi satu akun pengurus resmi untuk mulai mengelola data dan foto kelas.';
  }

  if (lockLoginBtn) {
    lockLoginBtn.textContent = state.auth.configured
      ? 'Masuk sebagai Pengurus'
      : 'Aktivasi Akun Pengurus';
  }

  if (!isAuth) {
    pendingFotoDataUrl = null;
    pendingRemovePhoto = false;
    return;
  }

  syncManageTabs(state);

  if (state.editingStudentId) {
    const target = state.students.find((s) => s.id === state.editingStudentId);
    populateFormForEdit(target || null);
  } else {
    populateFormForEdit(null);
  }

  syncSplitInstagramForms(state);
}

export function initCrudForm() {
  const form = document.getElementById('addStudentForm');
  const dosenForm = document.getElementById('addDosenForm');
  const matkulForm = document.getElementById('addMatkulForm');
  const kelasIgForm = document.getElementById('editKelasIgForm');
  const kampusIgForm = document.getElementById('editKampusIgForm');

  const submitBtn = document.getElementById('crudSubmitBtn');
  const cancelBtn = document.getElementById('crudCancelEditBtn');
  const resetBtn = document.getElementById('resetDataBtn');
  const exportBtn = document.getElementById('exportDataBtn');
  const logoutBtn = document.getElementById('crudLogoutBtn');

  const studentPhotoInput = document.getElementById('studentPhotoFileInput');
  const studentPhotoPickBtn = document.getElementById('studentPhotoPickBtn');
  const studentPhotoRemoveBtn = document.getElementById('studentPhotoRemoveBtn');

  const heroPhotoInput = document.getElementById('heroPhotoFileInput');
  const heroPhotoChangeBtn = document.getElementById('heroPhotoChangeBtn');
  const heroPhotoResetBtn = document.getElementById('heroPhotoResetBtn');
  const heroQuickEditBtn = document.getElementById('heroQuickEditBtn');

  document.querySelectorAll('.manage-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setManageTab(btn.dataset.manageTab || 'mahasiswa');
    });
  });

  if (studentPhotoPickBtn && studentPhotoInput) {
    studentPhotoPickBtn.addEventListener('click', () => studentPhotoInput.click());
    studentPhotoInput.addEventListener('change', async () => {
      const file = studentPhotoInput.files?.[0];
      studentPhotoInput.value = '';
      if (!file) return;
      const parsed = await readImageFileAsDataUrl(file);
      if (!parsed.ok) {
        setFormError(parsed.error);
        return;
      }
      setFormError('');
      pendingFotoDataUrl = parsed.dataUrl;
      pendingRemovePhoto = false;
      const state = getState();
      const target = state.editingStudentId
        ? state.students.find((s) => s.id === state.editingStudentId)
        : null;
      renderStudentPhotoPreview(target);
    });
  }

  if (studentPhotoRemoveBtn) {
    studentPhotoRemoveBtn.addEventListener('click', () => {
      pendingFotoDataUrl = null;
      pendingRemovePhoto = true;
      const state = getState();
      const target = state.editingStudentId
        ? state.students.find((s) => s.id === state.editingStudentId)
        : null;
      renderStudentPhotoPreview(target);
    });
  }

  const handleHeroFileSelect = async (file) => {
    if (!file) return;
    const parsed = await readImageFileAsDataUrl(file);
    if (!parsed.ok) {
      showToast(parsed.error);
      return;
    }
    if (heroPhotoChangeBtn) heroPhotoChangeBtn.disabled = true;
    const res = await updateHeroPhoto(parsed.dataUrl);
    if (heroPhotoChangeBtn) heroPhotoChangeBtn.disabled = false;
    if (res.ok) {
      showToast('Foto bersama beranda berhasil diperbarui.');
    } else {
      showToast(res.error || 'Gagal mengganti foto bersama.');
    }
  };

  if (heroPhotoChangeBtn && heroPhotoInput) {
    heroPhotoChangeBtn.addEventListener('click', () => heroPhotoInput.click());
    heroPhotoInput.addEventListener('change', () => {
      const file = heroPhotoInput.files?.[0];
      heroPhotoInput.value = '';
      handleHeroFileSelect(file);
    });
  }

  if (heroQuickEditBtn && heroPhotoInput) {
    heroQuickEditBtn.addEventListener('click', () => {
      heroPhotoInput.click();
    });
  }

  if (heroPhotoResetBtn) {
    heroPhotoResetBtn.addEventListener('click', async () => {
      heroPhotoResetBtn.disabled = true;
      const res = await resetHeroPhoto();
      heroPhotoResetBtn.disabled = false;
      if (res.ok) {
        showToast('Foto bersama dikembalikan ke foto default.');
      } else {
        showToast(res.error || 'Gagal mengembalikan foto bersama.');
      }
    });
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      setFormError('');

      const nama = document.getElementById('inputNama').value.trim();
      const nim = document.getElementById('inputNim').value.trim();
      const asalSekolah = document.getElementById('inputSekolah').value.trim();
      const kotaAsal = document.getElementById('inputKota').value;
      const minatInput = document.getElementById('inputMinat');
      const minat = minatInput ? minatInput.value.trim() : '';
      const instagram = sanitizeInstagramHandle(document.getElementById('inputIg').value);

      if (nama.length < 2) {
        setFormError('Nama mahasiswa minimal 2 karakter.');
        return;
      }
      if (!/^[a-zA-Z0-9-]{5,20}$/.test(nim)) {
        setFormError('NIM harus terdiri dari 5–20 karakter angka atau huruf.');
        return;
      }
      if (asalSekolah.length < 3) {
        setFormError('Asal sekolah minimal 3 karakter.');
        return;
      }

      if (submitBtn) submitBtn.disabled = true;

      const state = getState();
      const wasEditing = Boolean(state.editingStudentId);
      let res;
      if (state.editingStudentId) {
        res = await updateStudent(state.editingStudentId, {
          nama,
          nim,
          asalSekolah,
          kotaAsal,
          minat: minat || 'Informatics Student',
          instagram,
          fotoDataUrl: pendingFotoDataUrl || undefined,
          removePhoto: pendingRemovePhoto
        });
      } else {
        res = await addStudent({
          nama,
          nim,
          asalSekolah,
          kotaAsal,
          minat: minat || 'Informatics Student',
          instagram,
          fotoDataUrl: pendingFotoDataUrl || undefined
        });
      }

      if (submitBtn) submitBtn.disabled = false;

      if (!res.ok) {
        setFormError(res.error);
        return;
      }

      pendingFotoDataUrl = null;
      pendingRemovePhoto = false;
      form.reset();
      renderStudentPhotoPreview(null);
      showToast(
        wasEditing
          ? `Data ${nama} berhasil diperbarui.`
          : `Mahasiswa ${nama} ditambahkan ke direktori.`
      );
    });
  }

  if (cancelBtn) {
    cancelBtn.addEventListener('click', () => {
      pendingFotoDataUrl = null;
      pendingRemovePhoto = false;
      setEditingStudent(null);
      setFormError('');
      if (form) form.reset();
      renderStudentPhotoPreview(null);
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', async () => {
      resetBtn.disabled = true;
      const res = await resetDefaultData();
      resetBtn.disabled = false;
      pendingFotoDataUrl = null;
      pendingRemovePhoto = false;
      setFormError('');
      if (form) form.reset();
      renderStudentPhotoPreview(null);
      if (res.ok) {
        showToast('Data dikembalikan ke daftar awal Kelas TI 2026.');
      } else {
        showToast(res.error || 'Gagal mereset data.');
      }
    });
  }

  if (dosenForm) {
    const dosenSubmitBtn = document.getElementById('dosenSubmitBtn');
    dosenForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      setBoxError('dosenFormError', '');

      const nama = document.getElementById('inputDosenNama')?.value.trim() || '';
      const bidang = document.getElementById('inputDosenBidang')?.value.trim() || '';
      const matkul = document.getElementById('inputDosenMatkul')?.value.trim() || '';

      if (nama.length < 3) {
        setBoxError('dosenFormError', 'Nama dosen minimal 3 karakter.');
        return;
      }
      if (bidang.length < 3) {
        setBoxError('dosenFormError', 'Bidang keahlian minimal 3 karakter.');
        return;
      }
      if (matkul.length < 2) {
        setBoxError('dosenFormError', 'Mata kuliah ampu wajib diisi.');
        return;
      }

      if (dosenSubmitBtn) dosenSubmitBtn.disabled = true;
      const res = await addDosen({ nama, bidang, matkul });
      if (dosenSubmitBtn) dosenSubmitBtn.disabled = false;

      if (!res.ok) {
        setBoxError('dosenFormError', res.error);
        return;
      }

      dosenForm.reset();
      showToast(`Dosen ${nama} ditambahkan ke direktori.`);
    });
  }

  if (matkulForm) {
    const matkulSubmitBtn = document.getElementById('matkulSubmitBtn');
    matkulForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      setBoxError('matkulFormError', '');

      const kode = (document.getElementById('inputMatkulKode')?.value.trim() || '').toUpperCase();
      const nama = document.getElementById('inputMatkulNama')?.value.trim() || '';
      const sks = Number(document.getElementById('inputMatkulSks')?.value);
      const jadwal = document.getElementById('inputMatkulJadwal')?.value.trim() || '';

      if (!/^[A-Z0-9-]{2,15}$/.test(kode)) {
        setBoxError('matkulFormError', 'Kode mata kuliah harus 2–15 karakter (contoh: TI-106).');
        return;
      }
      if (nama.length < 3) {
        setBoxError('matkulFormError', 'Nama mata kuliah minimal 3 karakter.');
        return;
      }
      if (!Number.isInteger(sks) || sks < 1 || sks > 8) {
        setBoxError('matkulFormError', 'Jumlah SKS harus angka bulat antara 1–8.');
        return;
      }
      if (jadwal.length < 3) {
        setBoxError('matkulFormError', 'Jadwal perkuliahan wajib diisi.');
        return;
      }

      if (matkulSubmitBtn) matkulSubmitBtn.disabled = true;
      const res = await addMatkul({ kode, nama, sks, jadwal });
      if (matkulSubmitBtn) matkulSubmitBtn.disabled = false;

      if (!res.ok) {
        setBoxError('matkulFormError', res.error);
        return;
      }

      matkulForm.reset();
      const sksInput = document.getElementById('inputMatkulSks');
      if (sksInput) sksInput.value = '3';
      showToast(`Mata kuliah ${kode} — ${nama} ditambahkan.`);
    });
  }

  const wireSplitInstagramForm = (formEl, config) => {
    if (!formEl) return;
    const submitBtn = document.getElementById(config.submitBtnId);
    const handleInput = document.getElementById(config.handleId);
    const urlInput = document.getElementById(config.urlId);

    if (handleInput && urlInput) {
      handleInput.addEventListener('blur', () => {
        const cleanHandle = sanitizeInstagramHandle(handleInput.value);
        if (cleanHandle && !urlInput.value.trim()) {
          urlInput.value = `https://www.instagram.com/${cleanHandle}/`;
        }
      });
    }

    formEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      setBoxError(config.errorId, '');

      const namaKanal = document.getElementById(config.nameId)?.value.trim() || '';
      const rawHandle = document.getElementById(config.handleId)?.value.trim() || '';
      const cleanHandle = rawHandle.replace(/^@+/, '');
      let url = document.getElementById(config.urlId)?.value.trim() || '';
      const deskripsi = document.getElementById(config.descId)?.value.trim() || '';

      if (namaKanal.length < 3) {
        setBoxError(config.errorId, 'Nama akun Instagram minimal 3 karakter.');
        return;
      }
      if (cleanHandle.length < 2) {
        setBoxError(config.errorId, 'Username Instagram wajib diisi.');
        return;
      }
      if (!url) {
        url = `https://www.instagram.com/${encodeURIComponent(cleanHandle)}/`;
      }
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          setBoxError(config.errorId, 'Tautan URL harus diawali https:// atau http://.');
          return;
        }
      } catch {
        setBoxError(config.errorId, 'Format tautan URL Instagram tidak valid.');
        return;
      }

      const current = getState();
      const target = current.socials.find(
        (s) => s.id === config.slotId || s.kategori === config.kategori
      );
      if (!target) {
        setBoxError(config.errorId, 'Slot Instagram tidak ditemukan.');
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      const res = await updateClassSocial(target.id, {
        platform: 'Instagram',
        kategori: config.kategori,
        namaKanal,
        handle: `@${cleanHandle}`,
        url,
        deskripsi
      });
      if (submitBtn) submitBtn.disabled = false;

      if (!res.ok) {
        setBoxError(config.errorId, res.error);
        return;
      }

      showToast(`${config.successLabel} berhasil diperbarui.`);
    });
  };

  wireSplitInstagramForm(kelasIgForm, {
    slotId: 'soc-kelas',
    kategori: 'Kelas TI 2026',
    nameId: 'inputKelasIgName',
    handleId: 'inputKelasIgHandle',
    urlId: 'inputKelasIgUrl',
    descId: 'inputKelasIgDesc',
    errorId: 'kelasIgFormError',
    submitBtnId: 'kelasIgSubmitBtn',
    successLabel: 'Instagram Kelas TI 2026'
  });

  wireSplitInstagramForm(kampusIgForm, {
    slotId: 'soc-kampus',
    kategori: 'Kampus Politeknik Aceh',
    nameId: 'inputKampusIgName',
    handleId: 'inputKampusIgHandle',
    urlId: 'inputKampusIgUrl',
    descId: 'inputKampusIgDesc',
    errorId: 'kampusIgFormError',
    submitBtnId: 'kampusIgSubmitBtn',
    successLabel: 'Instagram Kampus Politeknik Aceh'
  });

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await logoutAdmin();
      pendingFotoDataUrl = null;
      pendingRemovePhoto = false;
      if (form) form.reset();
      if (dosenForm) dosenForm.reset();
      if (matkulForm) matkulForm.reset();
      setFormError('');
      setBoxError('dosenFormError', '');
      setBoxError('matkulFormError', '');
      setBoxError('kelasIgFormError', '');
      setBoxError('kampusIgFormError', '');
      showToast('Anda keluar. Portal kembali ke mode baca.');
    });
  }

  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      const current = getState();
      const payload = JSON.stringify(
        {
          students: current.students,
          dosen: current.dosen,
          matkul: current.matkul,
          socials: current.socials
        },
        null,
        2
      );
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'kelas-ti-2026-portal.json';
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Data portal berhasil diekspor sebagai JSON.');
    });
  }

  syncCrudForm(getState());
}
