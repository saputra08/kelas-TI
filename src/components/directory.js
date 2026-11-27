import {
  deleteDosen,
  deleteMatkul,
  deleteStudent,
  getState,
  isFavorite,
  resetFilters,
  setActiveTab,
  setCityFilter,
  setEditingStudent,
  setSearchQuery,
  setSortBy,
  toggleFavorite
} from '../state/store.js';
import { buildSafeInstagramUrl, createAvatarNode, createEl } from '../utils/security.js';
import { showToast } from '../utils/toast.js';
import { openStudentDetailModal } from './modals.js';

function getFilteredStudents(state) {
  const q = state.searchQuery.trim().toLowerCase();
  const list = state.students.filter((s) => {
    const matchesCity = state.cityFilter === 'all' || s.kotaAsal === state.cityFilter;
    if (!matchesCity) return false;
    if (!q) return true;
    return (
      s.nama.toLowerCase().includes(q) ||
      s.nim.toLowerCase().includes(q) ||
      s.asalSekolah.toLowerCase().includes(q) ||
      s.kotaAsal.toLowerCase().includes(q) ||
      s.minat.toLowerCase().includes(q) ||
      s.jabatan.toLowerCase().includes(q)
    );
  });

  const sorted = [...list];
  if (state.sortBy === 'name') {
    sorted.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  } else if (state.sortBy === 'nim') {
    sorted.sort((a, b) => a.nim.localeCompare(b.nim, 'id'));
  } else {
    const rank = (jabatan) => {
      if (jabatan === 'Ketua Kelas') return 0;
      if (jabatan === 'Bendahara') return 1;
      return 2;
    };
    sorted.sort((a, b) => rank(a.jabatan) - rank(b.jabatan) || a.nim.localeCompare(b.nim, 'id'));
  }
  return sorted;
}

function renderEmptyState(container, message) {
  const resetBtn = createEl('button', {
    className: 'btn-secondary',
    text: 'Reset Filter',
    attrs: { type: 'button' }
  });
  resetBtn.addEventListener('click', () => {
    resetFilters();
    showToast('Filter pencarian direset.');
  });

  const box = createEl('div', { className: 'empty-state-box' }, [
    createEl('p', { className: 'empty-state-text', text: message }),
    resetBtn
  ]);
  container.append(box);
}

function renderStatsAndOrg(state) {
  const uniqueCities = new Set(state.students.map((s) => s.kotaAsal).filter(Boolean));
  const statTotalMhs = document.getElementById('statTotalMhs');
  const statTotalDosen = document.getElementById('statTotalDosen');
  const statTotalMatkul = document.getElementById('statTotalMatkul');
  const statTotalCities = document.getElementById('statTotalCities');
  const favBadge = document.getElementById('favCountBadge');
  const membersBanner = document.getElementById('orgMembersBanner');
  const authHeaderBtn = document.getElementById('authHeaderBtn');

  if (statTotalMhs) statTotalMhs.textContent = String(state.students.length);
  if (statTotalDosen) statTotalDosen.textContent = String(state.dosen.length);
  if (statTotalMatkul) statTotalMatkul.textContent = String(state.matkul.length);
  if (statTotalCities) statTotalCities.textContent = String(uniqueCities.size);
  if (favBadge) favBadge.textContent = String(state.favorites.length);
  if (membersBanner) {
    membersBanner.textContent = `Anggota Aktif Kelas TI 2026 · ${state.students.length} Mahasiswa Terdaftar`;
  }
  if (authHeaderBtn) {
    if (state.auth.authenticated) {
      authHeaderBtn.textContent = 'Akun Pengurus';
      authHeaderBtn.classList.add('is-authenticated');
    } else {
      authHeaderBtn.textContent = state.auth.configured ? 'Masuk Pengurus' : 'Aktivasi Pengurus';
      authHeaderBtn.classList.remove('is-authenticated');
    }
  }

  const leadersContainer = document.getElementById('leadersContainer');
  if (!leadersContainer) return;
  leadersContainer.replaceChildren();

  const leaders = state.students.filter(
    (s) => s.jabatan === 'Ketua Kelas' || s.jabatan === 'Bendahara'
  );

  for (const leader of leaders) {
    const card = createEl('article', {
      className: 'leader-card',
      attrs: { tabindex: '0', role: 'button', 'aria-label': `Lihat profil ${leader.nama}` }
    });

    const avatar = createAvatarNode(leader, 'leader-avatar');
    const info = createEl('div', { className: 'leader-info' }, [
      createEl('div', { className: 'leader-role-text', text: leader.jabatan }),
      createEl('h3', { className: 'leader-name', text: leader.nama }),
      createEl('div', {
        className: 'leader-meta-line',
        text: `${leader.nim} · ${leader.asalSekolah}`
      })
    ]);

    card.append(avatar, info);

    const openProfile = () => openStudentDetailModal(leader.id);
    card.addEventListener('click', openProfile);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openProfile();
      }
    });

    leadersContainer.append(card);
  }
}

function renderCityOptions(state) {
  const citySelect = document.getElementById('cityFilterSelect');
  if (!citySelect) return;

  const cities = Array.from(new Set(state.students.map((s) => s.kotaAsal).filter(Boolean))).sort(
    (a, b) => a.localeCompare(b, 'id')
  );
  const current = state.cityFilter;

  citySelect.replaceChildren();
  citySelect.append(createEl('option', { text: 'Semua Daerah', attrs: { value: 'all' } }));
  for (const city of cities) {
    citySelect.append(createEl('option', { text: city, attrs: { value: city } }));
  }
  citySelect.value = cities.includes(current) || current === 'all' ? current : 'all';
}

function renderStudentsGrid(state) {
  const grid = document.getElementById('studentsGrid');
  const countEl = document.getElementById('studentsResultCount');
  if (!grid) return;

  const filtered = getFilteredStudents(state);
  if (countEl) {
    countEl.textContent = `${filtered.length} dari ${state.students.length} mahasiswa`;
  }

  grid.replaceChildren();
  if (filtered.length === 0) {
    renderEmptyState(
      grid,
      state.searchQuery
        ? `Tidak ditemukan mahasiswa untuk kata kunci "${state.searchQuery}".`
        : 'Tidak ada mahasiswa di daerah yang dipilih.'
    );
    return;
  }

  const canEdit = Boolean(state.auth.authenticated);

  for (const student of filtered) {
    const card = createEl('article', { className: 'student-card' });

    const avatar = createAvatarNode(student, 'student-avatar');
    const kickerText =
      student.jabatan !== 'Anggota'
        ? `${student.jabatan} · ${student.nim}`
        : `NIM ${student.nim}`;

    const nameBtn = createEl('button', {
      className: 'student-name-btn',
      text: student.nama,
      attrs: { type: 'button' }
    });
    nameBtn.addEventListener('click', () => openStudentDetailModal(student.id));

    const identity = createEl('div', { className: 'student-identity' }, [
      createEl('div', { className: 'student-kicker', text: kickerText }),
      nameBtn
    ]);

    const cardTop = createEl('div', { className: 'card-top' }, [avatar, identity]);

    const metaList = createEl('dl', { className: 'card-meta' }, [
      createEl('div', { className: 'meta-row' }, [
        createEl('dt', { className: 'meta-label', text: 'Sekolah' }),
        createEl('dd', { className: 'meta-value', text: student.asalSekolah })
      ]),
      createEl('div', { className: 'meta-row' }, [
        createEl('dt', { className: 'meta-label', text: 'Asal' }),
        createEl('dd', { className: 'meta-value', text: student.kotaAsal })
      ]),
      createEl('div', { className: 'meta-row' }, [
        createEl('dt', { className: 'meta-label', text: 'Minat' }),
        createEl('dd', { className: 'meta-value', text: student.minat })
      ])
    ]);

    const igUrl = buildSafeInstagramUrl(student.instagram);
    const igBtn = igUrl
      ? createEl('a', {
          className: 'ig-btn social-visit-link',
          text: `@${student.instagram}`,
          attrs: {
            href: igUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            'aria-label': `Buka Instagram @${student.instagram} milik ${student.nama}`
          }
        })
      : createEl('button', {
          className: 'ig-btn',
          text: 'Instagram',
          attrs: {
            type: 'button',
            disabled: 'disabled',
            'aria-label': `Instagram ${student.nama} tidak tersedia`
          }
        });

    if (igUrl) {
      igBtn.addEventListener('click', () => {
        igBtn.classList.remove('is-burst');
        void igBtn.offsetWidth;
        igBtn.classList.add('is-burst');
        showToast(`Membuka Instagram @${student.instagram}...`);
      });
    }

    const favActive = isFavorite(student.id);
    const favBtn = createEl('button', {
      className: `icon-btn ${favActive ? 'is-fav-active' : ''}`,
      text: favActive ? '★' : '☆',
      attrs: {
        type: 'button',
        'aria-label': favActive ? `Hapus ${student.nama} dari favorit` : `Favoritkan ${student.nama}`,
        'aria-pressed': String(favActive),
        title: favActive ? 'Hapus dari favorit' : 'Simpan ke favorit'
      }
    });
    favBtn.addEventListener('click', () => {
      const added = toggleFavorite(student.id, 'mahasiswa');
      showToast(added ? `Disimpan ke favorit: ${student.nama}` : `Dihapus dari favorit: ${student.nama}`);
    });

    const actions = createEl('div', { className: 'card-actions' }, [igBtn, favBtn]);

    if (canEdit) {
      const editBtn = createEl('button', {
        className: 'icon-btn',
        text: '✎',
        attrs: {
          type: 'button',
          'aria-label': `Edit ${student.nama}`,
          title: 'Edit data mahasiswa'
        }
      });
      editBtn.addEventListener('click', () => {
        setEditingStudent(student.id);
        const section = document.getElementById('kelola');
        if (section) section.scrollIntoView({ behavior: 'smooth' });
        const input = document.getElementById('inputNama');
        if (input) input.focus();
      });
      actions.append(editBtn);

      if (student.isSimulasi) {
        const delBtn = createEl('button', {
          className: 'icon-btn icon-btn-danger',
          text: '✕',
          attrs: {
            type: 'button',
            'aria-label': `Hapus ${student.nama}`,
            title: 'Hapus data anggota'
          }
        });
        delBtn.addEventListener('click', async () => {
          delBtn.disabled = true;
          const res = await deleteStudent(student.id);
          delBtn.disabled = false;
          if (res.ok) {
            showToast(`Data ${student.nama} dihapus.`);
          } else {
            showToast(res.error || 'Gagal menghapus data.');
          }
        });
        actions.append(delBtn);
      }
    }

    card.append(createEl('div', { className: 'card-body' }, [cardTop, metaList]), actions);
    grid.append(card);
  }
}

function renderDosenAndMatkul(state) {
  const q = state.searchQuery.trim().toLowerCase();
  const canEdit = Boolean(state.auth.authenticated);

  const dosenGrid = document.getElementById('dosenGrid');
  const dosenCountEl = document.getElementById('dosenResultCount');
  if (dosenGrid) {
    dosenGrid.replaceChildren();
    const filteredDosen = state.dosen.filter(
      (d) =>
        d.nama.toLowerCase().includes(q) ||
        d.bidang.toLowerCase().includes(q) ||
        d.matkul.toLowerCase().includes(q)
    );

    if (dosenCountEl) {
      dosenCountEl.textContent = q
        ? `${filteredDosen.length} dari ${state.dosen.length} dosen`
        : `${state.dosen.length} dosen`;
    }

    if (filteredDosen.length === 0) {
      renderEmptyState(
        dosenGrid,
        q
          ? `Tidak ada dosen yang cocok dengan "${state.searchQuery}".`
          : 'Belum ada data dosen pengampu.'
      );
    } else {
      for (const d of filteredDosen) {
        const favActive = isFavorite(d.id);
        const favBtn = createEl('button', {
          className: `icon-btn ${favActive ? 'is-fav-active' : ''}`,
          text: favActive ? '★' : '☆',
          attrs: {
            type: 'button',
            'aria-label': `Favoritkan ${d.nama}`,
            'aria-pressed': String(favActive)
          }
        });
        favBtn.addEventListener('click', () => {
          const added = toggleFavorite(d.id, 'dosen');
          showToast(added ? `Disimpan ke favorit: ${d.nama}` : `Dihapus dari favorit: ${d.nama}`);
        });

        const cardActions = createEl('div', { className: 'academic-card-actions' }, [favBtn]);

        if (canEdit) {
          const delDosenBtn = createEl('button', {
            className: 'icon-btn icon-btn-danger',
            text: '✕',
            attrs: {
              type: 'button',
              'aria-label': `Hapus dosen ${d.nama}`,
              title: 'Hapus dosen pengampu'
            }
          });
          delDosenBtn.addEventListener('click', async () => {
            delDosenBtn.disabled = true;
            const res = await deleteDosen(d.id);
            delDosenBtn.disabled = false;
            if (res.ok) {
              showToast(`Dosen ${d.nama} dihapus.`);
            } else {
              showToast(res.error || 'Gagal menghapus dosen.');
            }
          });
          cardActions.append(delDosenBtn);
        }

        const card = createEl('article', { className: 'academic-card' }, [
          createEl('div', { className: 'academic-card-info' }, [
            createEl('div', { className: 'academic-kicker', text: `Dosen Pengampu · ${d.matkul}` }),
            createEl('h4', { className: 'academic-title', text: d.nama }),
            createEl('p', { className: 'academic-sub', text: d.bidang })
          ]),
          cardActions
        ]);
        dosenGrid.append(card);
      }
    }
  }

  const matkulGrid = document.getElementById('matkulGrid');
  const matkulCountEl = document.getElementById('matkulResultCount');
  if (matkulGrid) {
    matkulGrid.replaceChildren();
    const filteredMatkul = state.matkul.filter(
      (m) =>
        m.nama.toLowerCase().includes(q) ||
        m.kode.toLowerCase().includes(q) ||
        m.jadwal.toLowerCase().includes(q)
    );

    if (matkulCountEl) {
      matkulCountEl.textContent = q
        ? `${filteredMatkul.length} dari ${state.matkul.length} mata kuliah`
        : `${state.matkul.length} mata kuliah`;
    }

    if (filteredMatkul.length === 0) {
      renderEmptyState(
        matkulGrid,
        q
          ? `Tidak ada mata kuliah yang cocok dengan "${state.searchQuery}".`
          : 'Belum ada data mata kuliah.'
      );
    } else {
      for (const m of filteredMatkul) {
        const favActive = isFavorite(m.id);
        const favBtn = createEl('button', {
          className: `icon-btn ${favActive ? 'is-fav-active' : ''}`,
          text: favActive ? '★' : '☆',
          attrs: {
            type: 'button',
            'aria-label': `Favoritkan ${m.nama}`,
            'aria-pressed': String(favActive)
          }
        });
        favBtn.addEventListener('click', () => {
          const added = toggleFavorite(m.id, 'matkul');
          showToast(added ? `Disimpan ke favorit: ${m.nama}` : `Dihapus dari favorit: ${m.nama}`);
        });

        const cardActions = createEl('div', { className: 'academic-card-actions' }, [favBtn]);

        if (canEdit) {
          const delMatkulBtn = createEl('button', {
            className: 'icon-btn icon-btn-danger',
            text: '✕',
            attrs: {
              type: 'button',
              'aria-label': `Hapus mata kuliah ${m.nama}`,
              title: 'Hapus mata kuliah'
            }
          });
          delMatkulBtn.addEventListener('click', async () => {
            delMatkulBtn.disabled = true;
            const res = await deleteMatkul(m.id);
            delMatkulBtn.disabled = false;
            if (res.ok) {
              showToast(`Mata kuliah ${m.nama} dihapus.`);
            } else {
              showToast(res.error || 'Gagal menghapus mata kuliah.');
            }
          });
          cardActions.append(delMatkulBtn);
        }

        const card = createEl('article', { className: 'academic-card' }, [
          createEl('div', { className: 'academic-card-info' }, [
            createEl('div', { className: 'academic-kicker tabular-nums', text: `${m.kode} · ${m.sks} SKS` }),
            createEl('h4', { className: 'academic-title', text: m.nama }),
            createEl('p', { className: 'academic-sub', text: `Jadwal: ${m.jadwal}` })
          ]),
          cardActions
        ]);
        matkulGrid.append(card);
      }
    }
  }
}

function syncToolbarControls(state) {
  const searchInput = document.getElementById('globalSearchInput');
  if (searchInput && searchInput.value !== state.searchQuery) {
    searchInput.value = state.searchQuery;
  }

  const sortSelect = document.getElementById('sortSelect');
  if (sortSelect && sortSelect.value !== state.sortBy) {
    sortSelect.value = state.sortBy;
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const isActive = btn.dataset.tab === state.activeTab;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  const mhsBlock = document.getElementById('mahasiswaBlock');
  const dosenBlock = document.getElementById('dosenBlock');
  const matkulBlock = document.getElementById('matkulBlock');

  if (mhsBlock) {
    mhsBlock.hidden = !(state.activeTab === 'all' || state.activeTab === 'mahasiswa');
  }
  if (dosenBlock) {
    dosenBlock.hidden = !(state.activeTab === 'all' || state.activeTab === 'dosen');
  }
  if (matkulBlock) {
    matkulBlock.hidden = !(state.activeTab === 'all' || state.activeTab === 'matkul');
  }
}

export function renderDirectory(state) {
  renderStatsAndOrg(state);
  renderCityOptions(state);
  syncToolbarControls(state);
  renderStudentsGrid(state);
  renderDosenAndMatkul(state);
}

export function initDirectory() {
  const searchInput = document.getElementById('globalSearchInput');
  const citySelect = document.getElementById('cityFilterSelect');
  const sortSelect = document.getElementById('sortSelect');

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      setSearchQuery(e.target.value);
    });
  }

  if (citySelect) {
    citySelect.addEventListener('change', (e) => {
      setCityFilter(e.target.value);
    });
  }

  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      setSortBy(e.target.value);
    });
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setActiveTab(btn.dataset.tab || 'all');
    });
  });

  renderDirectory(getState());
}
