/**
 * Cape Jazz & Blues Setlist Builder
 * app.js - Direct CSV Ingestion matching index.html IDs
 */

// Visual error catcher: surface errors directly to the on-screen error banner
window.addEventListener('error', (event) => {
  const banner = document.getElementById('error-banner');
  const msg = document.getElementById('error-msg');
  if (banner && msg) {
    banner.classList.remove('hidden');
    msg.innerText = `${event.message} (${event.filename ? event.filename.split('/').pop() : 'script'}:${event.lineno})`;
  }
});

const SPREADSHEET_ID = '1BLrbe4BDbFx7-5XBRlo0ICproWUw6bJot-3rLwa4NJo';
const SHEET_GID = '477864766';

// Global app handlers exposed immediately before any DOM event runs
window.app = {
  addCustomCue: (setKey) => {
    const text = prompt("Enter stage cue (e.g. 'Switch guitars', 'Acoustic Guitar', 'Break'):", "Switch guitars");
    if (!text || !text.trim()) return;
    const target = setKey === 'set1' ? document.getElementById('set1-list') : document.getElementById('set2-list');
    if (!target) return;

    target.appendChild(createCueCard(text.trim()));
    updateSetStats();
  },
  updateStats: () => updateSetStats()
};

// State
let allSongs = [];
let activeFilter = 'all';
let showHoliday = false;

// Initialize as soon as DOM is ready or immediately if already loaded
function startApp() {
  setDefaultTitle();
  initSortable();
  setupEventListeners();
  loadSheetCSV();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startApp);
} else {
  startApp();
}

// 1. Default Title: "Set List M/D/YY"
function setDefaultTitle() {
  const titleInput = document.getElementById('gig-title');
  if (!titleInput) return;
  const now = new Date();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  const yy = String(now.getFullYear()).slice(-2);
  titleInput.value = `Set List ${m}/${d}/${yy}`;
}

// 2. Fetch CSV Directly from Google Sheets
async function loadSheetCSV() {
  const pool = document.getElementById('pool-list');
  if (pool) {
    pool.innerHTML = '<div class="p-3 text-slate-400 text-xs font-mono">⏳ Loading songs from Google Sheet...</div>';
  }

  const csvUrl = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/export?format=csv&gid=${SHEET_GID}`;

  try {
    const res = await fetch(csvUrl);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: Ensure Google Sheet is shared with 'Anyone with the link can view'`);
    }
    const csvText = await res.text();
    parseCSVAndIngest(csvText);
  } catch (err) {
    console.error('Sheet fetch error:', err);
    if (pool) {
      pool.innerHTML = `<div class="p-3 text-rose-300 bg-rose-950/80 border border-rose-800 rounded text-xs leading-relaxed">
        <strong>Error loading songs:</strong><br>${err.message}
      </div>`;
    }
    const banner = document.getElementById('error-banner');
    const msg = document.getElementById('error-msg');
    if (banner && msg) {
      banner.classList.remove('hidden');
      msg.innerText = `Google Sheet Load Failure: ${err.message}`;
    }
  }
}

// 3. Robust CSV Parser
function parseCSV(text) {
  const lines = [];
  let row = [''];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        row[row.length - 1] += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      row.push('');
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && next === '\n') i++;
      lines.push(row);
      row = [''];
    } else {
      row[row.length - 1] += char;
    }
  }
  if (row.length > 1 || row[0] !== '') lines.push(row);
  return lines;
}

// 4. Ingest & Gate Data
function parseCSVAndIngest(csvText) {
  const rows = parseCSV(csvText);
  allSongs = [];

  // Data starts at Sheet Row 4 (index 3). Row index 2 contains headers.
  for (let i = 3; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length === 0) continue;

    const title = (r[0] || '').trim();
    const genre = (r[2] || '').trim();
    const rawReady = (r[5] || '').trim().toUpperCase();
    const rawPBass = (r[6] || '').trim();
    const rawHorns = (r[7] || '').trim();
    const rawTime = (r[10] || '').trim();

    // STRICT CRITERION: Title must exist AND Ready must be strictly 'A' or 'B'
    if (!title || (rawReady !== 'A' && rawReady !== 'B')) {
      continue;
    }

    const isHoliday = /holiday/i.test(genre) ||
                      /\b(christmas|xmas|santa|noel|winter wonderland|jingle)\b/i.test(title);

    allSongs.push({
      id: `song_${i}_${title.replace(/[^a-zA-Z0-9]/g, '')}`,
      title,
      genre,
      ready: rawReady,
      pBass: rawPBass !== '' && rawPBass !== '0' && rawPBass.toLowerCase() !== 'no',
      horns: rawHorns !== '' && rawHorns !== '0' && rawHorns.toLowerCase() !== 'no',
      duration: rawTime || '3:00',
      isHoliday,
      isCopy: false
    });
  }

  console.log(`Ingested ${allSongs.length} eligible songs (A/B Ready).`);
  renderPool();
}

// Determine genre CSS class
function getGenreTitleClass(song) {
  if (song.isHoliday) return 'title-holiday';
  const g = (song.genre || '').toLowerCase();
  if (g.includes('jazz')) return 'title-jazz';
  if (g.includes('blues')) return 'title-blues';
  return 'title-other';
}

// 5. Render Candidate Cards to #pool-list (Strictly Alphabetical)
function renderPool() {
  const pool = document.getElementById('pool-list');
  const countBadge = document.getElementById('pool-count');
  if (!pool) return;

  const assignedIds = new Set();
  document.querySelectorAll('#set1-list [data-id], #set1-res-list [data-id], #set2-list [data-id], #set2-res-list [data-id]').forEach(el => {
    assignedIds.add(el.getAttribute('data-id'));
  });

  const visibleSongs = allSongs.filter(song => {
    if (assignedIds.has(song.id)) return false;
    if (song.isHoliday && !showHoliday) return false;

    if (activeFilter === 'readyA' && song.ready !== 'A') return false;
    if (activeFilter === 'readyB' && song.ready !== 'B') return false;
    if (activeFilter === 'phil' && !song.pBass) return false;
    if (activeFilter === 'horns' && !song.horns) return false;

    return true;
  });

  visibleSongs.sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true })
  );

  pool.innerHTML = '';

  visibleSongs.forEach(song => {
    pool.appendChild(createSongCard(song));
  });

  if (countBadge) {
    countBadge.innerText = visibleSongs.length;
  }
}

// 6. Song Card Builder
function createSongCard(song) {
  const card = document.createElement('div');
  const holidayCardClass = song.isHoliday ? 'genre-holiday-card' : '';
  card.className = `song-card card-song bg-slate-900 border border-slate-800 hover:border-slate-700 p-2.5 rounded select-none cursor-grab text-xs transition-colors ${holidayCardClass}`;
  card.setAttribute('data-id', song.id);
  card.setAttribute('data-title', song.title);
  card.setAttribute('data-duration', song.duration);

  const titleClass = getGenreTitleClass(song);

  card.innerHTML = `
    <div class="flex items-center justify-between mb-1.5 gap-2">
      <span class="${titleClass} font-semibold pointer-events-none">${escapeHtml(song.title)}</span>
      <div class="flex items-center gap-2 shrink-0">
        <button type="button" class="btn-duplicate-song px-1.5 py-0.5 rounded bg-slate-800 hover:bg-cyan-900 text-slate-300 hover:text-cyan-200 border border-slate-700 text-[10px] font-medium cursor-pointer transition-colors" title="Create a copy below">
          Duplicate
        </button>
        <span class="font-mono text-[11px] text-slate-400 pointer-events-none">${song.duration}</span>
      </div>
    </div>
    <div class="flex items-center justify-between text-[10px] pointer-events-none">
      <div class="flex items-center gap-1.5">
        <span class="px-1.5 py-0.5 rounded font-mono font-bold ${song.ready === 'A' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : (song.ready === 'B' ? 'bg-blue-950 text-blue-400 border border-blue-800' : 'bg-slate-800 text-slate-300 border border-slate-700')}">
          ${song.ready ? `Ready ${song.ready}` : 'Custom'}
        </span>
        ${song.pBass ? '<span class="px-1.5 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-800 font-bold">🎸 Bass</span>' : ''}
        ${song.horns ? '<span class="px-1.5 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 font-bold">🎺 Horns</span>' : ''}
      </div>
      ${song.genre ? `<span class="text-slate-500 italic">${escapeHtml(song.genre)}</span>` : ''}
    </div>
  `;

  const dupBtn = card.querySelector('.btn-duplicate-song');
  dupBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const copySong = {
      ...song,
      id: `${song.id}_copy_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      isCopy: true
    };
    const idx = allSongs.findIndex(s => s.id === song.id);
    if (idx !== -1) {
      allSongs.splice(idx + 1, 0, copySong);
    } else {
      allSongs.push(copySong);
    }
    const newCard = createSongCard(copySong);
    card.after(newCard);
    updateSetStats();
    if (card.parentElement && card.parentElement.id === 'pool-list') {
      const countBadge = document.getElementById('pool-count');
      if (countBadge) countBadge.innerText = document.querySelectorAll('#pool-list .song-card').length;
    }
  });

  return card;
}

// Cue Card Builder
function createCueCard(text) {
  const card = document.createElement('div');
  card.className = 'song-card card-cue bg-rose-950/40 border border-rose-800 text-rose-200 p-2 rounded text-xs select-none cursor-grab flex items-center justify-between';
  card.setAttribute('data-cue', 'true');
