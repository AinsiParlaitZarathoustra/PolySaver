# Changelog

- **#88** (2026/12/13): Add `7z` and `tar` fallback for extracting Windows FFmpeg archives in `scripts/prepare-sidecars.sh` when `unzip` is unavailable.
- **#87** (2026/12/13): Disable browser-style webview reload shortcuts and context menu, compact the Engines diagnostics section, integrate `tauri-plugin-window-state`, `tauri-plugin-single-instance`, and `tauri-plugin-notification` with a Settings bell toggle, and bump the release version to `3.0.0`.
- **#86** (2026/12/13): Overhaul the desktop UI from Material UI to shadcn/ui with Lucide icons, remove the native OS window title bar with custom drag and window controls, render Help & Support guides from Markdown, add single-video subtitle support, remove the diagnostics reload button, update default yt-dlp (2026.12.12), FFmpeg (9.1), and Node.js (26.14.0) versions, parallelize `.github/workflows/release.yml`, and add `AGENTS.md`.
