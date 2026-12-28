# PolySaver Project Instructions

## Language

- Default to English for all code, comments, commit messages, documentation, release notes, and changelog entries unless the user explicitly asks for another language.

## Engineering and Verification

- Run Rust tests with `cargo nextest` (for example `cargo nextest run --workspace`), not bare `cargo test`, unless running doc tests separately.
- Keep changes tightly scoped to the request. Remove dead modules and unused code when refactoring rather than leaving legacy code behind.
- For substantial code or workflow changes, run a verification pass with a subagent before concluding.
- Never run `git commit` or `git push` without explicit user approval.

## Frontend UI

- PolySaver V3 runs on CTauri v3 + CEF by default (not Wry), using CTauri's built-in native modules (`dialog`, `opener`, `single-instance`, `window-state`, `notification`, `keep-awake`, `updater`) instead of external `tauri-plugin-*` or `@tauri-apps/plugin-*` packages.
- Use official React `shadcn/ui` components and consult the `shadcn` MCP server when adding or modifying desktop UI components.
- For all development, debugging, and verification on the desktop application, use both of the following MCP servers in addition to `shadcn`:
  - `ctauri` MCP: native CEF debug bridge (`ctauri_doctor`, `ctauri_list_sessions`, `ctauri_window_state`, `ctauri_screenshot`, `ctauri_dom_snapshot`, `ctauri_console_logs`, `ctauri_network_logs`, `ctauri_eval_js`, etc.).
  - `chrome-devtools` MCP: Chrome DevTools Protocol inspection and debugging.
- Use official `shadcn/ui` components and `lucide-react` icons strictly across the desktop UI, including buttons and animations. Do not introduce custom UI primitives when a `shadcn/ui` component exists.
- Run frontend verification checks (`npm run lint && npm run typecheck && npm run test`) to verify React, TypeScript, and unit tests.

## Documentation and Release Notes Style

- Write documentation and release notes in 100% plain, direct, concise, accurate, accessible English.
- Organize documentation into clear sections and keep technical jargon minimal.
- Never use em dashes in documentation, changelog entries, or release notes.
- Keep technical details in `CHANGELOG.md` and keep `README.md` accessible, short, and readable for everyday users.
- For the `README.md` "What's new" section:
  - Start with `## 🆕 Version x.y.z` and a short plain-language summary of what the release brings overall.
  - Follow with a short, non-technical bullet list describing user-facing changes in plain language.
  - Avoid excessive bolding (no bold lead-ins on every bullet) so it reads naturally.
- Format GitHub release notes using the PolySaver release structure:
  - Title: `PolySaver <MAJOR.MINOR.PATCH>: <short user-friendly summary>`
  - Group changes into clear categories using **Emoji + category** headings (for example: `✨ A cleaner Windows experience`, `🎵 Playlists, reimagined`, `🎯 Smarter quality`, `🚀 Always up to date`, `🔧 Under the hood`).
  - Under each category, list clear, accessible items explaining what changed for the user in plain language.
  - Keep technical details brief and grouped under `🔧 Under the hood`.
  - Keep release notes 100% in English.
  - Preserve the open-source unsigned-binary transparency notice in release descriptions.

## Git Commits

- Format commit titles using the bracket convention: `[Type : scope] <infinitive verb> <what was done>` (omit `: scope` only when the change is repository-wide, for example `[Docs] update README`).
- For breaking changes, prepend `!` at the start inside the brackets: `[!Type : scope] <infinitive verb> <what was done>`.
- Do not use parenthesized lowercase headers like `perf(UI): ...`.
- Allowed commit types:
  - `Feat`: add a new user-facing feature (example: `[Feat : ui] add dark mode`)
  - `Fix`: fix a bug (example: `[Fix : api] handle request timeout`)
  - `Docs`: update documentation only (example: `[Docs] update README`)
  - `Refactor`: restructure code without changing behavior (example: `[Refactor : core] simplify queue state machine`)
  - `Style`: formatting, whitespace, or indentation only (example: `[Style : css] remove unused margins`)
  - `Test`: add or fix tests (example: `[Test : ytdlp] add unit coverage`)
  - `Chore`: maintenance or configuration outside shipped code (example: `[Chore] update .gitignore`)
  - `Ci`: continuous integration workflows and scripts (example: `[Ci] cache cargo build artifacts`)
  - `Build`: build tooling or dependencies (example: `[Build : deps] migrate to ctauri v3`)
  - `Perf`: improve performance (example: `[Perf : queue] reduce progress update overhead`)
- Write the commit body as short, direct, effective paragraphs rather than bloated lists.

## Changelog (CHANGELOG.md)

- Update `CHANGELOG.md` on every commit.
- Each entry must include the commit number, date (`YYYY/MM/DD`), and a very concise summary of what the commit adds or changes.

## Versioning, CI Releases, and Auto-Updater

- Use **SemVer** (`MAJOR.MINOR.PATCH`, for example `3.0.0`), not CalVer. PolySaver V3 targets `3.0.0`.
- Target desktop builds for Windows and macOS ARM64 only (`.dmg`, `.setup.exe`, and `.zip`).
- Keep the in-app auto-updater (`tauri::updater`, built into CTauri) pointed strictly at official GitHub Releases, never pre-releases or nightly builds.
- Preserve the open-source unsigned-binary transparency notice in release descriptions. Never commit secrets such as API keys into the repository or rule files.
