# Ne+Flix

A desktop local media library and video player built with Electron. Ne+Flix scans local folders or external drives, parses movie and TV show filenames, fetches posters, backdrops, ratings, and episode guides from TMDB, and stores watch progress and metadata locally.

## Features

- **Folder & Library Scanning:** Recursively scans selected folders for video files (`.mp4`, `.mkv`, `.avi`, `.webm`, `.mov`, and more) and groups TV episodes by season.
- **TMDB Metadata:** Fetches movie and series details, posters, hero backdrops, ratings, genres, and episode guides from The Movie Database (TMDB).
- **Custom HTML5 Player:** Supports keyboard shortcuts (`Space`, `F`, `M`, `N`, `P`, arrow keys), automatic next-episode playback, and a drive-disconnection watchdog for external storage.
- **Subtitle Support:** Loads matching `.srt` and `.vtt` subtitles (converting `.srt` to WebVTT) with customizable font size, text color, and background color.
- **Local Database & Progress Tracking:** Persists scanned library data, season info, and playback positions locally in `neflix-db.json` inside Electron's `userData` directory.

## Project Structure

- `main.js` — Electron main process, folder scanner, filename parser, TMDB integration, and local JSON database
- `preload.js` — Context-isolated IPC bridge exposing backend methods to the renderer
- `index.html` — Single-page interface, title details view, and custom video player
- `package.json` & `package-lock.json` — Project configuration and dependencies (`electron`, `moviedb-promise`)

## Setup

1. Install dependencies:
   ```cmd
   npm install
