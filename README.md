# Ne+Flix

A desktop local media library and streaming-style video player built with Electron. Ne+Flix scans your local folders or external hard drives, automatically parses movie and TV show filenames, fetches posters, backdrops, ratings, and episode guides from The Movie Database (TMDB), and tracks your playback progress offline.

## Features

- **Automatic Library Scanning:** Recursively scans selected folders for common video formats (`.mp4`, `.mkv`, `.avi`, `.webm`, `.mov`, `.m4v`, `.ts`, `.wmv`, `.flv`, and more) and automatically groups TV episodes by series and season.
- **Smart Filename Parsing:** Strips release tags, resolutions, codecs, and brackets from filenames to accurately extract titles, release years, and season/episode numbers.
- **TMDB Metadata & Episode Guides:** Matches movies and TV shows against TMDB to populate high-resolution posters, hero backdrops, ratings, genres, overviews, and season-by-season episode descriptions.
- **Custom HTML5 Video Player:**
  - Keyboard shortcuts: `Space` (Play/Pause), `F` (Fullscreen), `M` (Mute), `N` (Next Episode), `P` (Previous Episode), `←`/`→` (10-second seek), and `Esc` (Exit).
  - Automatic episode progression when watching TV series.
  - **Drive-Disconnection Watchdog:** Detects if an external hard drive is unplugged mid-playback, pauses safely, and lets you resume once reconnected.
- **Subtitle Engine:** Automatically detects matching local `.srt` and `.vtt` subtitle files (converting `.srt` to WebVTT on the fly), supports manual subtitle file loading, and includes live customization for font size, text color, and background color.
- **Offline Caching & Watch History:** Saves scanned library metadata, season episode lists, and watch progress locally in `neflix-db.json` inside Electron's `userData` directory so previously scanned libraries work completely offline.

## Project Structure

- `start.bat` — One-click Windows launcher that checks dependencies (`node_modules`) and starts the Electron app (`npm start`)
- `main.js` — Electron main process handling window management, folder scanning, filename parsing, TMDB API requests, subtitle conversion, and local JSON persistence
- `preload.js` — Context-isolated IPC bridge exposing backend functions safely to the renderer
- `index.html` — Single-page frontend UI, library grid, series/movie detail views, and custom video player
- `package.json` & `package-lock.json` — Project manifest and dependencies (`electron`, `moviedb-promise`)

## Setup & Usage

### Prerequisites
- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- *(Optional)* A free API key from [The Movie Database (TMDB)](https://www.themoviedb.org/settings/api) for automatic poster, backdrop, and episode metadata matching.

### Option 1: One-Click Launch (Windows)
1. Clone or download this repository and open the folder.
2. *(Optional)* Add `TMDB_API_KEY` to your Windows User Environment Variables if you want TMDB metadata.
3. Double-click **`start.bat`**. On the first launch, it automatically installs dependencies (`npm install`) and starts the app.

### Option 2: Run via Terminal (Command Prompt / PowerShell)
1. Clone the repository and enter the project directory:
   ```cmd
   git clone [https://github.com/uchihazeno06-pixel/Ne-Flix.git](https://github.com/uchihazeno06-pixel/Ne-Flix.git)
   cd Ne-Flix
