import { ACEH_REGIONS } from '../data/cohortData.js';
import { getState, setActiveTab, setCityFilter, setSelectedRegion } from '../state/store.js';
import { createEl } from '../utils/security.js';
import { openStudentDetailModal } from './modals.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export function renderRegionalMap(state) {
  const pinsLayer = document.getElementById('mapPinsLayer');
  const regionTag = document.getElementById('mapRegionTag');
  const regionTitle = document.getElementById('mapRegionTitle');
  const regionDesc = document.getElementById('mapRegionDesc');
  const listEl = document.getElementById('mapStudentList');
  const googleLink = document.getElementById('mapGoogleLink');
  const filterDirBtn = document.getElementById('mapFilterDirectoryBtn');

  if (!pinsLayer || !listEl) return;

  const activeRegion =
    ACEH_REGIONS.find((r) => r.name.toLowerCase() === state.selectedRegion.toLowerCase()) ||
    ACEH_REGIONS[1];

  pinsLayer.replaceChildren();

  for (const region of ACEH_REGIONS) {
    const count = state.students.filter(
      (s) => s.kotaAsal.toLowerCase() === region.name.toLowerCase()
    ).length;
    const isActive = region.name.toLowerCase() === activeRegion.name.toLowerCase();

    const group = createSvgEl('g', {
      class: `map-pin ${isActive ? 'is-active' : ''}`,
      role: 'button',
      tabindex: '0',
      'aria-label': `Wilayah ${region.name}, ${count} mahasiswa`,
      'aria-pressed': String(isActive)
    });

    const halo = createSvgEl('circle', {
      cx: region.cx,
      cy: region.cy,
      r: isActive ? 16 : 12,
      class: 'pin-halo'
    });

    const core = createSvgEl('circle', {
      cx: region.cx,
      cy: region.cy,
      r: isActive ? 7.5 : 6,
      class: 'pin-core'
    });

    const label = createSvgEl('text', {
      x: region.labelX,
      y: region.labelY,
      class: 'pin-label'
    });
    label.textContent = `${region.name} (${count})`;

    const select = () => setSelectedRegion(region.name);
    group.addEventListener('click', select);
    group.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        select();
      }
    });

    group.append(halo, core, label);
    pinsLayer.append(group);
  }

  const regionalStudents = state.students.filter(
    (s) => s.kotaAsal.toLowerCase() === activeRegion.name.toLowerCase()
  );

  if (regionTag) {
    regionTag.textContent = `Provinsi Aceh · ${activeRegion.name}`;
  }
  if (regionTitle) {
    regionTitle.textContent = `${regionalStudents.length} Mahasiswa Asal ${activeRegion.name}`;
  }
  if (regionDesc) {
    regionDesc.textContent = activeRegion.description;
  }

  if (googleLink) {
    googleLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${activeRegion.name}, Aceh, Indonesia`
    )}`;
  }

  if (filterDirBtn) {
    filterDirBtn.onclick = () => {
      setCityFilter(activeRegion.name);
      setActiveTab('mahasiswa');
      const dirSection = document.getElementById('direktori');
      if (dirSection) dirSection.scrollIntoView({ behavior: 'smooth' });
    };
  }

  listEl.replaceChildren();
  if (regionalStudents.length === 0) {
    listEl.append(
      createEl('li', {
        className: 'map-student-empty',
        text: `Belum ada mahasiswa tercatat dari ${activeRegion.name}.`
      })
    );
    return;
  }

  for (const student of regionalStudents) {
    const itemBtn = createEl('button', {
      className: 'map-student-btn',
      attrs: { type: 'button' }
    });
    itemBtn.append(
      createEl('span', { className: 'map-student-name', text: student.nama }),
      createEl('span', {
        className: 'map-student-meta tabular-nums',
        text: `${student.nim} · ${student.asalSekolah}`
      })
    );
    itemBtn.addEventListener('click', () => openStudentDetailModal(student.id));
    listEl.append(createEl('li', {}, [itemBtn]));
  }
}

export function initRegionalMap() {
  renderRegionalMap(getState());
}
