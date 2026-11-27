import {
  DEFAULT_CLASS_SOCIALS,
  DEFAULT_STUDENTS,
  DOSEN_LIST,
  HERO_IMAGE_PATH,
  MATKUL_LIST
} from '../data/cohortData.js';

const FAVORITES_STORAGE_KEY = 'ti2026_favorites_v2';
const VALID_TABS = new Set(['all', 'mahasiswa', 'dosen', 'matkul']);
const VALID_MANAGE_TABS = new Set(['mahasiswa', 'dosen', 'matkul', 'sosmed']);

// Bearer session token is kept strictly in JS memory (never localStorage/sessionStorage).
let authToken = null;

function readFavorites() {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((f) => f && typeof f.itemId === 'string' && typeof f.tipeItem === 'string')
      : [];
  } catch {
    return [];
  }
}

function writeFavorites(list) {
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

const state = {
  heroImageUrl: HERO_IMAGE_PATH,
  students: DEFAULT_STUDENTS.map((s) => ({ ...s })),
  dosen: DOSEN_LIST.map((d) => ({ ...d })),
  matkul: MATKUL_LIST.map((m) => ({ ...m })),
  socials: DEFAULT_CLASS_SOCIALS.map((c) => ({ ...c })),
  favorites: readFavorites(),
  searchQuery: '',
  activeTab: 'all',
  activeManageTab: 'mahasiswa',
  cityFilter: 'all',
  sortBy: 'role',
  selectedRegion: 'Banda Aceh',
  editingStudentId: null,
  auth: {
    loading: true,
    configured: false,
    envManaged: false,
    authenticated: false,
    user: null
  }
};

const listeners = new Set();

function notify() {
  writeFavorites(state.favorites);
  for (const listener of listeners) {
    listener(state);
  }
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getState() {
  return state;
}

async function apiRequest(url, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const response = await fetch(url, {
    ...options,
    headers
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (response.status === 401 && authToken) {
    authToken = null;
    state.auth = {
      ...state.auth,
      authenticated: false,
      user: null
    };
    state.editingStudentId = null;
    notify();
  }

  return { ok: response.ok, status: response.status, data };
}

export async function loadInitialData() {
  const [authRes, studentsRes, dosenRes, matkulRes, socialsRes, settingsRes] = await Promise.all([
    apiRequest('/api/auth/status').catch(() => ({ ok: false, data: null })),
    apiRequest('/api/students').catch(() => ({ ok: false, data: null })),
    apiRequest('/api/dosen').catch(() => ({ ok: false, data: null })),
    apiRequest('/api/matkul').catch(() => ({ ok: false, data: null })),
    apiRequest('/api/socials').catch(() => ({ ok: false, data: null })),
    apiRequest('/api/site-settings').catch(() => ({ ok: false, data: null }))
  ]);

  if (authRes.ok && authRes.data) {
    state.auth = {
      loading: false,
      configured: Boolean(authRes.data.configured),
      envManaged: Boolean(authRes.data.envManaged),
      authenticated: Boolean(authRes.data.authenticated),
      user: authRes.data.user || null
    };
  } else {
    state.auth.loading = false;
  }

  if (studentsRes.ok && Array.isArray(studentsRes.data?.students)) {
    state.students = studentsRes.data.students;
  }
  if (dosenRes.ok && Array.isArray(dosenRes.data?.dosen)) {
    state.dosen = dosenRes.data.dosen;
  }
  if (matkulRes.ok && Array.isArray(matkulRes.data?.matkul)) {
    state.matkul = matkulRes.data.matkul;
  }
  if (socialsRes.ok && Array.isArray(socialsRes.data?.socials)) {
    state.socials = socialsRes.data.socials;
  }
  if (settingsRes.ok && typeof settingsRes.data?.heroImageUrl === 'string') {
    state.heroImageUrl = settingsRes.data.heroImageUrl;
  }

  const validIds = new Set([
    ...state.students.map((s) => s.id),
    ...state.dosen.map((d) => d.id),
    ...state.matkul.map((m) => m.id)
  ]);
  state.favorites = state.favorites.filter((f) => validIds.has(f.itemId));

  notify();
}

export async function setupAdmin(username, password) {
  const res = await apiRequest('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });

  if (!res.ok || !res.data?.token) {
    return {
      ok: false,
      error: res.data?.error || 'Gagal mengaktivasi akun pengurus.'
    };
  }

  authToken = res.data.token;
  state.auth = {
    loading: false,
    configured: true,
    envManaged: false,
    authenticated: true,
    user: res.data.user
  };
  notify();
  return { ok: true, user: res.data.user };
}

export async function loginAdmin(username, password) {
  const res = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });

  if (!res.ok || !res.data?.token) {
    return {
      ok: false,
      error: res.data?.error || 'Username atau password salah.'
    };
  }

  authToken = res.data.token;
  state.auth = {
    ...state.auth,
    loading: false,
    configured: true,
    authenticated: true,
    user: res.data.user
  };
  notify();
  return { ok: true, user: res.data.user };
}

export async function logoutAdmin() {
  try {
    if (authToken) {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    }
  } finally {
    authToken = null;
    state.auth = {
      ...state.auth,
      authenticated: false,
      user: null
    };
    state.editingStudentId = null;
    notify();
  }
}

export function setSearchQuery(query) {
  state.searchQuery = String(query ?? '');
  notify();
}

export function setActiveTab(tab) {
  state.activeTab = VALID_TABS.has(tab) ? tab : 'all';
  notify();
}

export function setManageTab(tab) {
  state.activeManageTab = VALID_MANAGE_TABS.has(tab) ? tab : 'mahasiswa';
  notify();
}

export function setCityFilter(city) {
  state.cityFilter = String(city || 'all');
  notify();
}

export function setSortBy(sortBy) {
  state.sortBy = ['role', 'name', 'nim'].includes(sortBy) ? sortBy : 'role';
  notify();
}

export function resetFilters() {
  state.searchQuery = '';
  state.activeTab = 'all';
  state.cityFilter = 'all';
  state.sortBy = 'role';
  notify();
}

export function setSelectedRegion(region) {
  state.selectedRegion = String(region || 'Banda Aceh');
  notify();
}

export function isFavorite(itemId) {
  return state.favorites.some((f) => f.itemId === itemId);
}

export function toggleFavorite(itemId, tipeItem) {
  const index = state.favorites.findIndex((f) => f.itemId === itemId);
  if (index > -1) {
    state.favorites.splice(index, 1);
    notify();
    return false;
  }
  state.favorites.push({
    id: `fav-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    itemId,
    tipeItem,
    tanggalDitambahkan: new Date().toISOString()
  });
  notify();
  return true;
}

export function clearFavorites() {
  state.favorites = [];
  notify();
}

export function setEditingStudent(id) {
  if (!state.auth.authenticated) return;
  state.editingStudentId = id || null;
  state.activeManageTab = 'mahasiswa';
  notify();
}

export async function addStudent(payload) {
  const res = await apiRequest('/api/students', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

  if (!res.ok || !res.data?.student) {
    return {
      ok: false,
      error: res.data?.error || 'Gagal menambahkan mahasiswa.'
    };
  }

  state.students.push(res.data.student);
  notify();
  return { ok: true, student: res.data.student };
}

export async function updateStudent(id, payload) {
  const res = await apiRequest(`/api/students/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });

  if (!res.ok || !res.data?.student) {
    return {
      ok: false,
      error: res.data?.error || 'Gagal memperbarui data mahasiswa.'
    };
  }

  const index = state.students.findIndex((s) => s.id === id);
  if (index !== -1) {
    state.students[index] = res.data.student;
  }
  state.editingStudentId = null;
  notify();
  return { ok: true, student: res.data.student };
}

export async function deleteStudent(id) {
  const target = state.students.find((s) => s.id === id);
  const res = await apiRequest(`/api/students/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });

  if (!res.ok) {
    return {
      ok: false,
      error: res.data?.error || 'Gagal menghapus data mahasiswa.'
    };
  }

  state.students = state.students.filter((s) => s.id !== id);
  state.favorites = state.favorites.filter((f) => f.itemId !== id);
  if (state.editingStudentId === id) {
    state.editingStudentId = null;
  }
  notify();
  return { ok: true, student: target };
}

export async function resetDefaultData() {
  const res = await apiRequest('/api/students/reset', {
    method: 'POST'
  });

  if (!res.ok || !Array.isArray(res.data?.students)) {
    return {
      ok: false,
      error: res.data?.error || 'Gagal mereset data angkatan.'
    };
  }

  state.students = res.data.students;
  state.editingStudentId = null;
  notify();
  return { ok: true };
}

export async function addDosen(payload) {
  const res = await apiRequest('/api/dosen', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

  if (!res.ok || !res.data?.dosen) {
    return { ok: false, error: res.data?.error || 'Gagal menambahkan dosen.' };
  }

  state.dosen.push(res.data.dosen);
  notify();
  return { ok: true, dosen: res.data.dosen };
}

export async function deleteDosen(id) {
  const target = state.dosen.find((d) => d.id === id);
  const res = await apiRequest(`/api/dosen/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });

  if (!res.ok) {
    return { ok: false, error: res.data?.error || 'Gagal menghapus dosen.' };
  }

  state.dosen = state.dosen.filter((d) => d.id !== id);
  state.favorites = state.favorites.filter((f) => f.itemId !== id);
  notify();
  return { ok: true, dosen: target };
}

export async function addMatkul(payload) {
  const res = await apiRequest('/api/matkul', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

  if (!res.ok || !res.data?.matkul) {
    return { ok: false, error: res.data?.error || 'Gagal menambahkan mata kuliah.' };
  }

  state.matkul.push(res.data.matkul);
  notify();
  return { ok: true, matkul: res.data.matkul };
}

export async function deleteMatkul(id) {
  const target = state.matkul.find((m) => m.id === id);
  const res = await apiRequest(`/api/matkul/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });

  if (!res.ok) {
    return { ok: false, error: res.data?.error || 'Gagal menghapus mata kuliah.' };
  }

  state.matkul = state.matkul.filter((m) => m.id !== id);
  state.favorites = state.favorites.filter((f) => f.itemId !== id);
  notify();
  return { ok: true, matkul: target };
}

export async function addClassSocial(payload) {
  const res = await apiRequest('/api/socials', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

  if (!res.ok || !res.data?.social) {
    return { ok: false, error: res.data?.error || 'Gagal menambahkan akun Instagram.' };
  }

  state.socials.push(res.data.social);
  notify();
  return { ok: true, social: res.data.social };
}

export async function updateClassSocial(id, payload) {
  const res = await apiRequest(`/api/socials/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });

  if (!res.ok || !res.data?.social) {
    return { ok: false, error: res.data?.error || 'Gagal memperbarui akun Instagram.' };
  }

  const index = state.socials.findIndex((s) => s.id === id);
  if (index !== -1) {
    state.socials[index] = res.data.social;
  }
  state.editingSocialId = null;
  notify();
  return { ok: true, social: res.data.social };
}

export async function deleteClassSocial(id) {
  const target = state.socials.find((s) => s.id === id);
  const res = await apiRequest(`/api/socials/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });

  if (!res.ok) {
    return { ok: false, error: res.data?.error || 'Gagal menghapus akun Instagram.' };
  }

  state.socials = state.socials.filter((s) => s.id !== id);
  notify();
  return { ok: true, social: target };
}

export async function updateHeroPhoto(dataUrl) {
  const res = await apiRequest('/api/site-settings/hero', {
    method: 'PUT',
    body: JSON.stringify({ dataUrl })
  });

  if (!res.ok || !res.data?.heroImageUrl) {
    return {
      ok: false,
      error: res.data?.error || 'Gagal mengganti foto bersama.'
    };
  }

  state.heroImageUrl = res.data.heroImageUrl;
  notify();
  return { ok: true, heroImageUrl: res.data.heroImageUrl };
}

export async function resetHeroPhoto() {
  const res = await apiRequest('/api/site-settings/hero', {
    method: 'PUT',
    body: JSON.stringify({ reset: true })
  });

  if (!res.ok || !res.data?.heroImageUrl) {
    return {
      ok: false,
      error: res.data?.error || 'Gagal mengembalikan foto bersama default.'
    };
  }

  state.heroImageUrl = res.data.heroImageUrl;
  notify();
  return { ok: true, heroImageUrl: res.data.heroImageUrl };
}

export async function uploadStudentPhoto(studentId, dataUrl) {
  const res = await apiRequest(`/api/students/${encodeURIComponent(studentId)}/photo`, {
    method: 'PUT',
    body: JSON.stringify({ dataUrl })
  });

  if (!res.ok || !res.data?.student) {
    return {
      ok: false,
      error: res.data?.error || 'Gagal memperbarui foto mahasiswa.'
    };
  }

  const index = state.students.findIndex((s) => s.id === studentId);
  if (index !== -1) {
    state.students[index] = res.data.student;
  }
  notify();
  return { ok: true, student: res.data.student };
}

export async function removeStudentPhoto(studentId) {
  const res = await apiRequest(`/api/students/${encodeURIComponent(studentId)}/photo`, {
    method: 'DELETE'
  });

  if (!res.ok || !res.data?.student) {
    return {
      ok: false,
      error: res.data?.error || 'Gagal menghapus foto mahasiswa.'
    };
  }

  const index = state.students.findIndex((s) => s.id === studentId);
  if (index !== -1) {
    state.students[index] = res.data.student;
  }
  notify();
  return { ok: true, student: res.data.student };
}
