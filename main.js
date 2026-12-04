const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { MovieDb } = require('moviedb-promise');

const VIDEO_EXTS = new Set([
  'mp4', 'm4v', 'webm', 'mov', 'ogv', 'mkv', 'avi',
  'ts', 'm2ts', 'mpg', 'mpeg', 'wmv', 'flv', '3gp', 'divx'
]);
const SUB_EXTS = ['srt', 'vtt'];

const SUB_LANG_CODES = new Set([
  'en', 'eng', 'english', 'es', 'spa', 'spanish', 'fr', 'fre', 'french',
  'de', 'ger', 'german', 'pt', 'por', 'portuguese', 'ar', 'ara', 'arabic',
  'ja', 'jpn', 'japanese', 'ko', 'kor', 'korean', 'zh', 'chi', 'chinese',
  'hi', 'hin', 'hindi', 'it', 'ita', 'italian', 'ru', 'rus', 'russian',
  'tr', 'tur', 'turkish', 'nl', 'dut', 'dutch', 'pl', 'pol', 'polish',
  'id', 'ind', 'indonesian', 'vi', 'vie', 'vietnamese', 'th', 'tha', 'thai',
  'default', 'forced', 'sdh', 'cc'
]);

const TMDB_API_KEY = process.env.TMDB_API_KEY || '';
const tmdb = TMDB_API_KEY ? new MovieDb(TMDB_API_KEY) : null;

const DB_FILE = path.join(app.getPath('userData'), 'neflix-db.json');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 950,
    backgroundColor: '#0b0b0f',
    autoHideMenuBar: true,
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
    '\\d{3,4}[pi]', 'blu\\s?ray', 'brrip', 'bdrip', 'web\\s?rip', 'web\\s?dl', 'webdl', 'web',
    'hdtv', 'dvdrip', 'hdrip', 'remux', 'hdr', 'sdr', 'uhd', '4k', 'x264', 'x265', 'h\\.?264',
    'h\\.?265', 'hevc', 'avc', 'xvid', 'divx', 'aac', 'ac3', 'eac3', 'dts', 'dd5\\s?1', 'ddp5\\s?1',
    '5\\s?1', '7\\s?1', '10bit', '8bit', 'proper', 'repack', 'internal', 'extended', 'unrated',
    'remastered', 'multi', 'dual\\s?audio', 'dubbed', 'subbed', 'yts', 'yify', 'rarbg', 'eztv',
    '1337x', 'torrent9', 'uindex', 'psa', 'galaxyrg', 'fgt', 'evo', 'ntb', 'cmrg', 'megusta',
    'amzn', 'nf', 'www\\s+[a-z0-9]+\\s+[a-z]{2,4}'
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
    if (epOnly) {
      title = epOnly[1];
      episode = parseInt(epOnly[2], 10);
      season = 1;
      m = [null, title, season, episode];
    }
  }
  if (!m) {
    const numOnly = base.match(/^(.*?)\s+(\d{1,3})$/);
    if (numOnly && numOnly[1].length > 3) {
      title = numOnly[1];
      episode = parseInt(numOnly[2], 10);
      season = 1;
      m = [null, title, season, episode];
    }
  }
  if (m) {
    title = m[1];
    season = parseInt(m[2], 10);
    episode = parseInt(m[3], 10);
  }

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

function extractSubtitleLang(rawSubBase) {
  const bracketLang = rawSubBase.match(/[\[(]([a-z]{2,12})[\])]\s*$/i);
  if (bracketLang && SUB_LANG_CODES.has(bracketLang[1].toLowerCase())) {
    const code = bracketLang[1];
    return code.length <= 3 ? code.toUpperCase() : code.charAt(0).toUpperCase() + code.slice(1).toLowerCase();
  }

  const suffixLang = rawSubBase.match(/[-_.\s]+([a-z]{2,12})$/i);
  if (suffixLang && SUB_LANG_CODES.has(suffixLang[1].toLowerCase())) {
    const code = suffixLang[1];
    return code.length <= 3 ? code.toUpperCase() : code.charAt(0).toUpperCase() + code.slice(1).toLowerCase();
  }

  return 'Default';
}

function parseMediaSignature(rawBase) {
  let clean = rawBase
    .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, ' ')
    .replace(/[-_.\s]+([a-z]{2,12})$/i, (m, code) =>
      SUB_LANG_CODES.has(code.toLowerCase()) ? ' ' : m
    )
    .replace(/[._\-]+/g, ' ')
    .replace(/\b(240p|360p|480p|540p|720p|1080p|1440p|2160p|4k|8k|web\s?rip|web\s?dl|webdl|blu\s?ray|brrip|bdrip|hdrip|hdtv|dvdrip|remux|hdr|sdr|x264|x265|h264|h265|hevc|avc|10bit|8bit|aac|ac3|eac3|dts|dd5\s?1|ddp5\s?1|5\s?1|7\s?1|proper|repack|extended|unrated|remastered|dual\s?audio|multi|dubbed|subbed|yts|yify|rarbg|eztv|psa|galaxyrg|ntb|amzn|nf)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let season = null;
  let episode = null;
  let titlePart = clean;

  let m = clean.match(/^(.*?)\bs(\d{1,2})\s*(?:e|ep|episode)\s*(\d{1,3})\b/i);
  if (!m) m = clean.match(/^(.*?)\b(\d{1,2})x(\d{1,3})\b/i);
  if (!m) m = clean.match(/^(.*?)\bseason\s*(\d{1,2})\s*(?:episode|ep|e)\s*(\d{1,3})\b/i);

  if (m) {
    titlePart = m[1];
    season = parseInt(m[2], 10);
    episode = parseInt(m[3], 10);
  } else {
    const epOnly = clean.match(/^(.*?)\b(?:ep|episode|e)\s*(\d{1,3})\b/i);
    if (epOnly) {
      titlePart = epOnly[1];
      season = 1;
      episode = parseInt(epOnly[2], 10);
    } else {
      const trailingNum = clean.match(/^(.*?)\s+(\d{1,3})$/);
      if (trailingNum && !/^(19\d{2}|20\d{2})$/.test(trailingNum[2])) {
        titlePart = trailingNum[1];
        season = 1;
        episode = parseInt(trailingNum[2], 10);
      }
    }
  }

  titlePart = titlePart
    .replace(/\b(19\d{2}|20\d{2})\b/g, ' ')
    .replace(/\b(and|&|n)\b/gi, ' ')
    .replace(/[^a-z0-9\s]/gi, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title: titlePart,
    season,
    episode,
    isTV: episode !== null
  };
}

async function findSubtitlesAsync(videoPath) {
  const dir = path.dirname(videoPath);
  const rawVideoBase = path.basename(videoPath, path.extname(videoPath));
  const videoSig = parseMediaSignature(rawVideoBase);
  const scored = [];

  try {
    const entries = await fs.promises.readdir(dir);
    for (const entry of entries) {
      const ext = entry.split('.').pop().toLowerCase();
      if (!SUB_EXTS.includes(ext)) continue;

      const rawSubBase = path.basename(entry, '.' + ext);
      const subSig = parseMediaSignature(rawSubBase);
      let score = 0;

      if (
        rawSubBase.toLowerCase().startsWith(rawVideoBase.toLowerCase()) ||
        rawVideoBase.toLowerCase().startsWith(rawSubBase.toLowerCase())
      ) {
        score += 100;
      }

      if (videoSig.isTV && subSig.isTV) {
        if (videoSig.season === subSig.season && videoSig.episode === subSig.episode) {
          score += 60;
          if (!subSig.title) {
            score += 20;
          } else if (videoSig.title && subSig.title) {
            const { overlap, qWords } = overlapCount(videoSig.title, subSig.title);
            if (overlap > 0 && overlap / qWords >= 0.5) score += 35;
            else score -= 50;
          }
        }
      } else if (!videoSig.isTV && !subSig.isTV) {
        if (videoSig.title && subSig.title) {
          if (videoSig.title === subSig.title) {
            score += 80;
          } else {
            const { overlap, qWords } = overlapCount(videoSig.title, subSig.title);
            if (overlap > 0 && overlap / qWords >= 0.6) score += 50;
          }
        }
      }

      if (score >= 50) {
        scored.push({
          path: path.join(dir, entry),
          lang: extractSubtitleLang(rawSubBase),
          format: ext,
          score
        });
      }
    }
  } catch {}

  scored.sort((a, b) => b.score - a.score);
  return scored.map(({ path: subPath, lang, format }) => ({ path: subPath, lang, format }));
}

function srtToVtt(srtText) {
  let text = srtText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  text = text.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  text = text.replace(/^\d+\s*$/gm, '');
  text = text.replace(/\n{3,}/g, '\n\n');
  return 'WEBVTT\n\n' + text.trim() + '\n';
}

const STOP_WORDS = new Set(['the', 'a', 'an', 'of', 'and', 'or', 'to', 'in', 'on', 'for', 'with', 'at', 'by', 'from', 'is', 'it', 'as']);
function tokenize(s) {
  return (s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 0 && !STOP_WORDS.has(w)).map(w => w.replace(/s$/, ''));
}

function overlapCount(query, candidate) {
  const qWords = tokenize(query), cWords = tokenize(candidate);
  if (!qWords.length || !cWords.length) return { overlap: 0, qWords: qWords.length };
  const cCount = new Map();
  for (const w of cWords) cCount.set(w, (cCount.get(w) || 0) + 1);
  let overlap = 0;
  for (const w of qWords) {
    if (cCount.get(w) > 0) {
      overlap++;
      cCount.set(w, cCount.get(w) - 1);
    }
  }
  return { overlap, qWords: qWords.length };
}

async function matchWithTMDB(file) {
  if (!tmdb) return { matched: false };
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
        if (gap === 0) score += 0.2;
        else if (gap <= 2) score += 0.1;
        else if (gap > 5) score -= 0.2;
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
      matched: true,
      tmdbId: chosen.id,
      title: details.name || details.title || chosen.name || chosen.title,
      year: (details.first_air_date || details.release_date || '').slice(0, 4) || file.year,
      posterUrl: posterPath ? `https://image.tmdb.org/t/p/w500${posterPath}` : null,
      backdropUrl: backdropPath ? `https://image.tmdb.org/t/p/w1280${backdropPath}` : null,
      overview: details.overview || '',
      voteAverage: details.vote_average || 0,
      genres: (details.genres || []).map(g => g.name)
    };
  } catch {
    return { matched: false };
  }
}

async function groupFilesWithTMDB(files, onProgress) {
  const groups = new Map(), unmatched = [];
  const total = files.length;
  let done = 0;

  const rawGroups = new Map();
  for (const f of files) {
    const key = `${f.isTV ? 'tv' : 'movie'}:${f.title.toLowerCase()}`;
    if (!rawGroups.has(key)) rawGroups.set(key, []);
    rawGroups.get(key).push(f);
  }

  for (const [, groupFiles] of rawGroups.entries()) {
    const sample = groupFiles[0];
    const match = await matchWithTMDB(sample);
    await new Promise(r => setTimeout(r, 80));

    if (!match.matched) {
      unmatched.push(...groupFiles);
    } else {
      const groupKey = `${sample.isTV ? 'tv' : 'movie'}:${match.tmdbId}`;
      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          key: groupKey,
          tmdbId: match.tmdbId,
          title: match.title,
          year: match.year,
          posterUrl: match.posterUrl,
          backdropUrl: match.backdropUrl,
          overview: match.overview,
          voteAverage: match.voteAverage,
          genres: match.genres || [],
          isTV: sample.isTV,
          episodes: [],
          files: []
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

function loadDB() {
  let db = { folders: [], groups: [], seasons: {}, profiles: {}, activeProfileId: 'default' };
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      db = { ...db, ...parsed };
    } catch {}
  }

  if (!db.profiles || typeof db.profiles !== 'object' || Object.keys(db.profiles).length === 0) {
    db.profiles = {
      default: {
        id: 'default',
        name: 'Default',
        avatar: '#e50914',
        progress: db.progress || {},
        history: {}
      }
    };
    db.activeProfileId = 'default';
    delete db.progress;
    saveDB(db);
  }

  if (!db.activeProfileId || !db.profiles[db.activeProfileId]) {
    db.activeProfileId = Object.keys(db.profiles)[0];
  }

  return db;
}

function saveDB(data) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
  } catch {}
}

function getActiveProfile(db) {
  return db.profiles[db.activeProfileId];
}

ipcMain.handle('get-profiles', async () => {
  const db = loadDB();
  return {
    profiles: Object.values(db.profiles).map(p => ({ id: p.id, name: p.name, avatar: p.avatar })),
    activeProfileId: db.activeProfileId
  };
});

ipcMain.handle('create-profile', async (_e, name, avatar) => {
  const db = loadDB();
  const id = 'profile_' + Date.now();
  db.profiles[id] = {
    id,
    name: (name || 'User').trim().slice(0, 24),
    avatar: avatar || '#2563eb',
    progress: {},
    history: {}
  };
  db.activeProfileId = id;
  saveDB(db);
  return {
    profiles: Object.values(db.profiles).map(p => ({ id: p.id, name: p.name, avatar: p.avatar })),
    activeProfileId: db.activeProfileId
  };
});

ipcMain.handle('switch-profile', async (_e, profileId) => {
  const db = loadDB();
  if (db.profiles[profileId]) {
    db.activeProfileId = profileId;
    saveDB(db);
  }
  return {
    profiles: Object.values(db.profiles).map(p => ({ id: p.id, name: p.name, avatar: p.avatar })),
    activeProfileId: db.activeProfileId
  };
});

ipcMain.handle('delete-profile', async (_e, profileId) => {
  const db = loadDB();
  const ids = Object.keys(db.profiles);
  if (ids.length <= 1 || !db.profiles[profileId]) {
    return {
      profiles: Object.values(db.profiles).map(p => ({ id: p.id, name: p.name, avatar: p.avatar })),
      activeProfileId: db.activeProfileId
    };
  }
  delete db.profiles[profileId];
  if (db.activeProfileId === profileId) {
    db.activeProfileId = Object.keys(db.profiles)[0];
  }
  saveDB(db);
  return {
    profiles: Object.values(db.profiles).map(p => ({ id: p.id, name: p.name, avatar: p.avatar })),
    activeProfileId: db.activeProfileId
  };
});

ipcMain.handle('pick-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
  return (result.canceled || !result.filePaths.length) ? null : result.filePaths[0];
});

ipcMain.handle('get-cached-library', async () => {
  const db = loadDB();
  return {
    folders: db.folders,
    groups: db.groups,
    totalFiles: db.groups.reduce((acc, g) => acc + g.files.length, 0)
  };
});

ipcMain.handle('remove-group', async (_e, groupKey) => {
  const db = loadDB();
  db.groups = db.groups.filter(g => g.key !== groupKey);
  saveDB(db);
  return {
    folders: db.folders,
    groups: db.groups,
    totalFiles: db.groups.reduce((acc, g) => acc + g.files.length, 0)
  };
});

ipcMain.handle('get-progress', async () => {
  const db = loadDB();
  return getActiveProfile(db).progress || {};
});

ipcMain.handle('get-history', async () => {
  const db = loadDB();
  const historyMap = getActiveProfile(db).history || {};
  return Object.values(historyMap).sort((a, b) => (b.ts || 0) - (a.ts || 0));
});

ipcMain.handle('save-progress', async (_e, key, time, duration, meta = null) => {
  const db = loadDB();
  const profile = getActiveProfile(db);
  const now = Date.now();

  profile.progress[key] = { t: time, d: duration, ts: now };

  if (meta && meta.groupKey) {
    if (!profile.history) profile.history = {};
    profile.history[meta.groupKey] = {
      groupKey: meta.groupKey,
      title: meta.title || 'Untitled',
      isTV: !!meta.isTV,
      season: meta.season || null,
      episode: meta.episode || null,
      episodeTitle: meta.episodeTitle || '',
      posterUrl: meta.posterUrl || null,
      backdropUrl: meta.backdropUrl || null,
      year: meta.year || null,
      filePath: key,
      t: time,
      d: duration,
      ts: now
    };
  }

  saveDB(db);
  return true;
});

ipcMain.handle('file-exists', async (_e, filePath) => {
  if (!filePath) return false;
  try {
    await fs.promises.access(filePath);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('video-url', async (_e, filePath) => {
  return pathToFileURL(filePath).href;
});

ipcMain.handle('get-subtitles', async (_e, videoPath) => {
  const subs = await findSubtitlesAsync(videoPath);
  const result = [];
  for (const sub of subs) {
    try {
      const content = await fs.promises.readFile(sub.path, 'utf8');
      result.push({
        lang: sub.lang,
        format: sub.format,
        vtt: sub.format === 'srt' ? srtToVtt(content) : content
      });
    } catch {}
  }
  return result;
});

ipcMain.handle('pick-subtitle-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose a subtitle file',
    filters: [{ name: 'Subtitles', extensions: ['srt', 'vtt'] }],
    properties: ['openFile']
  });
  if (result.canceled || !result.filePaths.length) return null;
  const filePath = result.filePaths[0];
  try {
    const content = await fs.promises.readFile(filePath, 'utf8');
    return {
      success: true,
      vtt: filePath.endsWith('.srt') ? srtToVtt(content) : content,
      filename: path.basename(filePath)
    };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('get-season-details', async (_e, tmdbId, seasonNum) => {
  if (!tmdb) return [];
  const db = loadDB();
  const cacheKey = `${tmdbId}_s${seasonNum}`;

  if (db.seasons && db.seasons[cacheKey]) {
    return db.seasons[cacheKey];
  }

  try {
    const season = await tmdb.seasonInfo({ id: tmdbId, season_number: seasonNum });
    const eps = season.episodes || [];

    if (!db.seasons) db.seasons = {};
    db.seasons[cacheKey] = eps;
    saveDB(db);

    return eps;
  } catch {
    return [];
  }
});

ipcMain.handle('search-download', async (_e, query) => {
  const url = `https://www.themoviedb.org/search?query=${encodeURIComponent(query)}`;
  shell.openExternal(url);
  return true;
});

ipcMain.handle('set-fullscreen', async (_e, on) => {
  if (!mainWindow) return false;
  if (on) {
    mainWindow.setMenuBarVisibility(false);
    mainWindow.setFullScreen(true);
  } else {
    mainWindow.setFullScreen(false);
    mainWindow.setMenuBarVisibility(false);
  }
  return mainWindow.isFullScreen();
});

ipcMain.handle('get-fullscreen', async () => (mainWindow ? mainWindow.isFullScreen() : false));

ipcMain.handle('scan-folders', async (event, folders) => {
  let allFiles = [];
  for (const folder of folders) allFiles = allFiles.concat(scanFolder(folder));

  let lastUpdate = 0;
  const { groups } = await groupFilesWithTMDB(allFiles, (done, total) => {
    if (Date.now() - lastUpdate > 500 || done === total) {
      lastUpdate = Date.now();
      event.sender.send('scan-progress', { done, total });
    }
  });

  const db = loadDB();
  db.folders = folders;
  db.groups = groups;
  saveDB(db);

  return { folders, groups, totalFiles: allFiles.length };
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
