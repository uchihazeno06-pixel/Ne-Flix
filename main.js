const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { MovieDb } = require('moviedb-promise');

const VIDEO_EXTS = new Set([
  'mp4','m4v','webm','mov','ogv','mkv','avi',
  'ts','m2ts','mpg','mpeg','wmv','flv','3gp','divx'
]);
const SUB_EXTS = ['srt', 'vtt'];

const TMDB_API_KEY = '**********************************';
const tmdb = new MovieDb(TMDB_API_KEY);

// Single master database for everything
const DB_FILE = path.join(app.getPath('userData'), 'neflix-db.json');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1500, height: 950, backgroundColor: '#0b0b0f', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
    }
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.removeMenu();
  mainWindow.loadFile('index.html');
}

function parseFilename(filename) {
  let base = filename.replace(/\.[a-z0-9]{2,4}$/i, '');
  base = base.replace(/[._\-\[\]()]/g, ' ');
  base = base.replace(/\s+/g, ' ').trim();
  base = base.replace(/\[[^\]]*\]/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\{[^}]*\}/g, ' ');

  const JUNK = [
    '\\d{3,4}[pi]','blu\\s?ray','brrip','bdrip','web\\s?rip','web\\s?dl','webdl','web',
    'hdtv','dvdrip','hdrip','remux','hdr','sdr','uhd','4k','x264','x265','h\\.?264',
    'h\\.?265','hevc','avc','xvid','divx','aac','ac3','eac3','dts','dd5\\s?1','ddp5\\s?1',
    '5\\s?1','7\\s?1','10bit','8bit','proper','repack','internal','extended','unrated',
    'remastered','multi','dual\\s?audio','dubbed','subbed','yts','yify','rarbg','eztv',
    '1337x','torrent9','uindex','psa','galaxyrg','fgt','evo','ntb','cmrg','megusta',
    'amzn','nf','www\\s+[a-z0-9]+\\s+[a-z]{2,4}'
  ];

  let prev = '', safety = 0;
  while (prev !== base && safety++ < 10) {
    prev = base;
    for (const tag of JUNK) base = base.replace(new RegExp(tag, 'gi'), ' ');
    base = base.replace(/\s+/g, ' ').trim();
  }

  let title = base, season = null, episode = null;
  let m = base.match(/^(.*?)\s*s(\d{1,2})\s*e(\d{1,3})/i);
  if (!m) m = base.match(/^(.*?)\s+(\d{1,2})x(\d{1,3})/);
  if (!m) m = base.match(/^(.*?)\s*season\s*(\d{1,2})\s*(?:episode|ep)\s*(\d{1,3})/i);
  if (!m) {
    const epOnly = base.match(/^(.*?)\s*(?:e|ep|episode)\s*(\d{1,3})\b/i);
    if (epOnly) { title = epOnly[1]; episode = parseInt(epOnly[2], 10); season = 1; m = [null, title, season, episode]; }
  }
  if (!m) {
    const numOnly = base.match(/^(.*?)\s+(\d{1,3})$/);
    if (numOnly && numOnly[1].length > 3) { title = numOnly[1]; episode = parseInt(numOnly[2], 10); season = 1; m = [null, title, season, episode]; }
  }
  if (m) { title = m[1]; season = parseInt(m[2], 10); episode = parseInt(m[3], 10); }

  const yearMatch = base.match(/\b(19\d{2}|20\d{2})\b/);
  const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
  if (year) title = title.replace(new RegExp('\\s*\\b' + year + '\\b\\s*$'), '').trim();
  title = title.replace(/\s+/g, ' ').replace(/^[\s\-]+|[\s\-]+$/g, '').trim();
  if (!title || title.length < 2) title = base;
  title = title.replace(/\b\w/g, c => c.toUpperCase());
  return { title, year, season, episode, isTV: season !== null };
}

function scanFolder(root) {
  const results = [];
  function walk(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        const ext = entry.name.split('.').pop().toLowerCase();
        if (VIDEO_EXTS.has(ext)) {
          const info = parseFilename(entry.name);
          let size = 0;
          try { size = fs.statSync(full).size; } catch {}
          results.push({ name: entry.name, path: full, folder: dir, size, ...info });
        }
      }
    }
  }
  walk(root);
  return results;
}

function findSubtitles(videoPath) {
  const dir = path.dirname(videoPath);
  const base = path.basename(videoPath, path.extname(videoPath)).toLowerCase();
  const found = [];
  try {
    const entries = fs.readdirSync(dir);
    for (const entry of entries) {
      const ext = entry.split('.').pop().toLowerCase();
      if (!SUB_EXTS.includes(ext)) continue;
      const entryBase = path.basename(entry, '.' + ext);
      if (entryBase.toLowerCase().startsWith(base) || base.startsWith(entryBase.toLowerCase())) {
        let lang = entryBase.slice(base.length).replace(/^[._\-]/, '') || 'Default';
        if (lang.length === 2 || lang.length === 3) lang = lang.toUpperCase();
        else lang = lang.charAt(0).toUpperCase() + lang.slice(1);
        found.push({ path: path.join(dir, entry), lang, format: ext });
      }
    }
  } catch {}
  return found;
}

function srtToVtt(srtText) {
  let text = srtText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  text = text.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  text = text.replace(/^\d+\s*$/gm, '');
  text = text.replace(/\n{3,}/g, '\n\n');
  return 'WEBVTT\n\n' + text.trim() + '\n';
}

const STOP_WORDS = new Set(['the','a','an','of','and','or','to','in','on','for','with','at','by','from','is','it','as']);
function tokenize(s) { return (s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 0).filter(w => !STOP_WORDS.has(w)).map(w => w.replace(/s$/, '')); }
function overlapCount(query, candidate) {
  const qWords = tokenize(query), cWords = tokenize(candidate);
  if (!qWords.length || !cWords.length) return { overlap: 0, qWords: qWords.length };
  const cCount = new Map();
  for (const w of cWords) cCount.set(w, (cCount.get(w) || 0) + 1);
  let overlap = 0;
  for (const w of qWords) { if (cCount.get(w) > 0) { overlap++; cCount.set(w, cCount.get(w) - 1); } }
  return { overlap, qWords: qWords.length };
}

async function matchWithTMDB(file) {
  const isTV = file.isTV, query = file.title;
  try {
    const searchFn = isTV ? tmdb.searchTv.bind(tmdb) : tmdb.searchMovie.bind(tmdb);
    const searchRes = await searchFn({ query });
    const results = searchRes.results || [];
    if (!results.length) return { matched: false };

    let chosen = null, bestScore = -Infinity;
    for (const r of results.slice(0, 10)) {
      const rTitle = r.name || r.title || '';
      const rYear = parseInt((r.first_air_date || r.release_date || '').slice(0, 4), 10) || null;
      const { overlap, qWords } = overlapCount(query, rTitle);
      let score = qWords ? overlap / qWords : 0;
      const isMovieResult = !!r.release_date, isTVResult = !!r.first_air_date;
      if (isTV && isTVResult) score += 0.15;
      if (!isTV && isMovieResult) score += 0.15;
      if (file.year && rYear) {
        const gap = Math.abs(file.year - rYear);
        if (gap === 0) score += 0.2; else if (gap <= 2) score += 0.1; else if (gap > 5) score -= 0.2;
      }
      if (r.poster_path) score += 0.05;
      if (score > bestScore) { bestScore = score; chosen = r; }
    }

    if (!chosen) return { matched: false };
    const { overlap } = overlapCount(query, chosen.name || chosen.title || '');
    if (overlap === 0) return { matched: false };

    const detailsFn = isTV ? tmdb.tvInfo.bind(tmdb) : tmdb.movieInfo.bind(tmdb);
    const details = await detailsFn({ id: chosen.id });
    const posterPath = details.poster_path || chosen.poster_path;
    const backdropPath = details.backdrop_path || chosen.backdrop_path;
    
    return {
      matched: true, tmdbId: chosen.id, title: details.name || details.title || chosen.name || chosen.title,
      year: (details.first_air_date || details.release_date || '').slice(0, 4) || file.year,
      posterUrl: posterPath ? `https://image.tmdb.org/t/p/w500${posterPath}` : null,
      backdropUrl: backdropPath ? `https://image.tmdb.org/t/p/w1280${backdropPath}` : null,
      overview: details.overview || '', voteAverage: details.vote_average || 0,
      genres: (details.genres || []).map(g => g.name),
    };
  } catch (e) { return { matched: false }; }
}

async function groupFilesWithTMDB(files, onProgress) {
  const groups = new Map(), unmatched = [], matchCache = new Map();
  const total = files.length; let done = 0;

  const rawGroups = new Map();
  for (const f of files) {
    const key = `${f.isTV ? 'tv' : 'movie'}:${f.title.toLowerCase()}`;
    if (!rawGroups.has(key)) rawGroups.set(key, []);
    rawGroups.get(key).push(f);
  }

  for (const [key, groupFiles] of rawGroups.entries()) {
    const sample = groupFiles[0];
    const match = await matchWithTMDB(sample);
    await new Promise(r => setTimeout(r, 80));

    if (!match.matched) {
      unmatched.push(...groupFiles);
    } else {
      const groupKey = `${sample.isTV ? 'tv' : 'movie'}:${match.tmdbId}`;
      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          key: groupKey, tmdbId: match.tmdbId, title: match.title, year: match.year,
          posterUrl: match.posterUrl, backdropUrl: match.backdropUrl, overview: match.overview,
          voteAverage: match.voteAverage, genres: match.genres || [], isTV: sample.isTV, episodes: [], files: []
        });
      }
      const g = groups.get(groupKey);
      g.files.push(...groupFiles);
      if (sample.isTV) g.episodes.push(...groupFiles);
    }
    done += groupFiles.length;
    onProgress?.(done, total);
  }

  for (const g of groups.values()) {
    if (g.isTV) g.episodes.sort((a, b) => (a.season - b.season) || (a.episode - b.episode));
  }

  return {
    groups: Array.from(groups.values()).sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })),
    unmatched: unmatched.map(f => ({ name: f.name, folder: f.folder }))
  };
}

// ==========================================
// NEW OFFLINE MASTER DATABASE LOGIC
// ==========================================
function loadDB() {
  if (fs.existsSync(DB_FILE)) {
    try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) {}
  }
  return { folders: [], groups: [], progress: {}, seasons: {} };
}

function saveDB(data) {
  try { fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2)); } catch (e) {}
}

ipcMain.handle('pick-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
  return (result.canceled || !result.filePaths.length) ? null : result.filePaths[0];
});

ipcMain.handle('get-cached-library', async () => {
  const db = loadDB();
  return { folders: db.folders, groups: db.groups, totalFiles: db.groups.reduce((acc, g) => acc + g.files.length, 0) };
});

ipcMain.handle('get-progress', async () => {
  return loadDB().progress;
});

ipcMain.handle('save-progress', async (_e, key, time, duration) => {
  const db = loadDB();
  db.progress[key] = { t: time, d: duration, ts: Date.now() };
  saveDB(db);
  return true;
});

ipcMain.handle('video-url', async (_e, filePath) => {
  return pathToFileURL(filePath).href;
});

ipcMain.handle('get-subtitles', async (_e, videoPath) => {
  const subs = findSubtitles(videoPath);
  const result = [];
  for (const sub of subs) {
    try {
      const content = fs.readFileSync(sub.path, 'utf8');
      result.push({ lang: sub.lang, format: sub.format, vtt: sub.format === 'srt' ? srtToVtt(content) : content });
    } catch (e) {}
  }
  return result;
});

ipcMain.handle('pick-subtitle-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose a subtitle file', filters: [{ name: 'Subtitles', extensions: ['srt', 'vtt'] }], properties: ['openFile']
  });
  if (result.canceled || !result.filePaths.length) return null;
  const filePath = result.filePaths[0];
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return { success: true, vtt: filePath.endsWith('.srt') ? srtToVtt(content) : content, filename: path.basename(filePath) };
  } catch (e) { return { success: false, error: e.message }; }
});

ipcMain.handle('get-season-details', async (_e, tmdbId, seasonNum) => {
  const db = loadDB();
  const cacheKey = `${tmdbId}_s${seasonNum}`;
  
  // Check if we already downloaded the episodes
  if (db.seasons && db.seasons[cacheKey]) {
    return db.seasons[cacheKey];
  }

  try {
    const season = await tmdb.seasonInfo({ id: tmdbId, season_number: seasonNum });
    const eps = season.episodes || [];
    
    // Save permanently to the database
    if (!db.seasons) db.seasons = {};
    db.seasons[cacheKey] = eps;
    saveDB(db);
    
    return eps;
  } catch (e) { return []; }
});

ipcMain.handle('search-download', async (_e, query) => {
  const url = `https://*************.com/?q=${encodeURIComponent(query)}`;
  require('electron').shell.openExternal(url);
  return true;
});

ipcMain.handle('set-fullscreen', async (_e, on) => {
  if (!mainWindow) return false;
  if (on) { mainWindow.setMenuBarVisibility(false); mainWindow.setFullScreen(true); }
  else { mainWindow.setFullScreen(false); mainWindow.setMenuBarVisibility(false); }
  return mainWindow.isFullScreen();
});
ipcMain.handle('get-fullscreen', async () => mainWindow ? mainWindow.isFullScreen() : false);

ipcMain.handle('scan-folders', async (event, folders) => {
  let allFiles = [];
  for (const folder of folders) allFiles = allFiles.concat(scanFolder(folder));
  
  let lastUpdate = 0;
  const { groups, unmatched } = await groupFilesWithTMDB(allFiles, (done, total) => {
    if (Date.now() - lastUpdate > 500 || done === total) {
      lastUpdate = Date.now();
      event.sender.send('scan-progress', { done, total });
    }
  });

  const db = loadDB();
  db.folders = folders;
  db.groups = groups;
  // Notice we DO NOT delete the season cache or progress. It stays offline forever.
  saveDB(db);

  return { folders, groups, totalFiles: allFiles.length };
});

app.whenReady().then(() => { createWindow(); app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); }); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });