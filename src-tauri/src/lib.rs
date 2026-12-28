// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

//! # PolySaver Tauri Composition Root
//!
//! Wires peripheral adapters into the sovereign core services and registers Tauri IPC commands.

// `IpcError` embeds structured download details and is deliberately not boxed:
// it is the serialized IPC contract consumed by the frontend, and Tauri commands
// must return it by value. Boxing it would only add an allocation per command.
#![allow(clippy::result_large_err)]

pub mod app_state;
pub mod commands;
pub mod dto;
pub mod events;
pub mod path_resolver;

use app_state::AppState;
use events::TauriEventSink;
use polysaver_core::ports::SettingsRepository as _;
use polysaver_core::services::{AnalyzeUrlService, DetectPlaylistService, StartDownloadService};
use polysaver_ffmpeg::FfmpegConverter;
use polysaver_storage::{JsonDownloadHistoryRepository, JsonSettingsRepository};
use polysaver_ytdlp::YtDlpDownloader;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

/// Runs the PolySaver desktop application.
pub fn run() -> Result<(), Box<dyn std::error::Error>> {
    let close_confirm_open = Arc::new(AtomicBool::new(false));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        // Exclude DECORATIONS so persisted state from 3.0.0 ("decorated": false)
        // never overrides the native macOS overlay titlebar or traffic lights.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        .difference(tauri_plugin_window_state::StateFlags::DECORATIONS),
                )
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let handle = app.handle().clone();

            // Enable native Windows 11 rounded corners for the frameless window.
            // On Windows 10, DWM ignores/rejects this attribute and keeps square corners.
            #[cfg(target_os = "windows")]
            if let Some(window) = app.get_webview_window("main")
                && let Ok(hwnd) = window.hwnd()
            {
                use windows_sys::Win32::Graphics::Dwm::{
                    DWM_WINDOW_CORNER_PREFERENCE, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
                    DwmSetWindowAttribute,
                };
                let preference: DWM_WINDOW_CORNER_PREFERENCE = DWMWCP_ROUND;
                // SAFETY: `hwnd` comes from the live Tauri window on the setup thread,
                // and `preference` is a valid stack value matching the declared byte size.
                unsafe {
                    let _ = DwmSetWindowAttribute(
                        hwnd.0 as _,
                        DWMWA_WINDOW_CORNER_PREFERENCE as u32,
                        (&preference as *const DWM_WINDOW_CORNER_PREFERENCE).cast(),
                        std::mem::size_of::<DWM_WINDOW_CORNER_PREFERENCE>() as u32,
                    );
                }
            }

            // Resolve app directories
            let app_data_dir = app.path().app_data_dir()?;
            let app_config_dir = app.path().app_config_dir()?;
            let home_dir = app.path().home_dir()?;
            let default_download_dir = match app.path().download_dir() {
                Ok(d) => d.join("PolySaver"),
                Err(_) => home_dir.join("Downloads").join("PolySaver"),
            };

            let bin_dir = app_data_dir.join("bin");
            let temp_dir = app_data_dir.join("temp");
            let engine_update_cache_file = app_data_dir.join("engine-update-check.json");
            let resource_bin_dir = app.path().resource_dir().ok().map(|r| r.join("bin"));

            // Ensure directories exist
            std::fs::create_dir_all(&bin_dir)?;
            std::fs::create_dir_all(&temp_dir)?;
            std::fs::create_dir_all(&app_config_dir)?;
            std::fs::create_dir_all(&default_download_dir)?;

            // Purge leftover job_* workspaces from a previous crash or SIGKILL.
            // Anything younger than 24 h is left untouched so a concurrently
            // running instance never loses its in-flight temp files.
            let purged = tauri::async_runtime::block_on(
                polysaver_core::services::start_download::purge_orphan_temp_dirs(&temp_dir),
            );
            if purged > 0 {
                eprintln!("[PolySaver] Purged {purged} orphaned temporary job director(ies)");
            }

            let default_settings =
                polysaver_core::domain::AppSettings::defaults_for(&default_download_dir)?;

            // Instantiate centralized binary resolver with positive caching
            let resolver = Arc::new(polysaver_binres::BinaryResolver::new(
                bin_dir.clone(),
                resource_bin_dir,
            ));

            // Instantiate peripheral adapters sharing the centralized resolver
            let event_sink = Arc::new(TauriEventSink::new(handle));
            let ytdlp_downloader = Arc::new(YtDlpDownloader::with_resolver(Arc::clone(&resolver)));
            let ffmpeg_converter = Arc::new(FfmpegConverter::with_resolver(Arc::clone(&resolver)));
            let settings_repo = Arc::new(JsonSettingsRepository::new(
                app_config_dir.clone(),
                default_settings,
            ));
            let history_repo = Arc::new(JsonDownloadHistoryRepository::new(app_config_dir));

            // Apply the persisted cookie source to the downloader before any use,
            // then detect the JavaScript runtime so yt-dlp gets the absolute path.
            // `setup` is synchronous, so block briefly on these local operations.
            if let Ok(settings) = tauri::async_runtime::block_on(settings_repo.load()) {
                tauri::async_runtime::block_on(
                    ytdlp_downloader.set_cookies_from_browser(settings.cookies_from_browser()),
                );
            }
            let detected_runtime = tauri::async_runtime::block_on(
                polysaver_ytdlp::js_runtime::detect_js_runtime(&resolver),
            );
            tauri::async_runtime::block_on(
                ytdlp_downloader.set_js_runtime(detected_runtime.to_spec()),
            );

            // Engine updater used by the single post-update retry path and by IPC.
            let engine_updater: Arc<dyn polysaver_core::services::EngineUpdater> =
                Arc::new(crate::commands::TauriEngineUpdater::new(
                    bin_dir.clone(),
                    engine_update_cache_file.clone(),
                    Arc::clone(&resolver),
                    settings_repo.clone(),
                ));

            // Instantiate core use case services
            let analyze_service = Arc::new(AnalyzeUrlService::new(ytdlp_downloader.clone()));
            // Same adapter, separate use case: the engine answers whether an URL is
            // a playlist, without downloading anything.
            let detect_playlist_service =
                Arc::new(DetectPlaylistService::new(ytdlp_downloader.clone()));
            let start_download_service = Arc::new(
                StartDownloadService::new_with_retry_policy(
                    ytdlp_downloader.clone(),
                    ffmpeg_converter.clone(),
                    ffmpeg_converter,
                    settings_repo.clone(),
                    history_repo,
                    Some(event_sink),
                    temp_dir,
                    polysaver_core::services::RetryPolicy::default(),
                )
                .with_engine_updater(Arc::clone(&engine_updater))
                // The engine, not the URL shape, decides what is a playlist.
                .with_playlist_detector(ytdlp_downloader.clone()),
            );

            let state = AppState {
                start_download_service,
                analyze_service,
                detect_playlist_service,
                settings_repo,
                resolver,
                home_dir,
                app_bin_dir: bin_dir,
                engine_update_cache_file,
                engine_updater,
                ytdlp_downloader,
            };

            app.manage(state);
            Ok(())
        })
        .on_window_event(move |window, event| {
            let tauri::WindowEvent::CloseRequested { api, .. } = event else {
                return;
            };
            if window.label() != "main" {
                return;
            }

            let state = window.state::<AppState>();
            let active_count = tauri::async_runtime::block_on(async {
                let jobs = state.start_download_service.list_downloads().await;
                commands::engine::active_job_count(&jobs)
            });
            if active_count == 0 {
                return;
            }

            api.prevent_close();
            if close_confirm_open.swap(true, Ordering::SeqCst) {
                return;
            }

            let is_english = tauri::async_runtime::block_on(state.settings_repo.load())
                .is_ok_and(|s| s.language() == polysaver_core::domain::Language::English);

            let (title, message, quit_label, cancel_label) = if is_english {
                (
                    "Downloads in progress",
                    if active_count == 1 {
                        "1 download is still in progress. Closing PolySaver will cancel it. Close anyway?".to_string()
                    } else {
                        format!("{active_count} downloads are still in progress. Closing PolySaver will cancel them. Close anyway?")
                    },
                    "Close anyway",
                    "Keep downloading",
                )
            } else {
                (
                    "Téléchargements en cours",
                    if active_count == 1 {
                        "1 téléchargement est encore en cours. Fermer PolySaver l’annulera. Fermer quand même ?".to_string()
                    } else {
                        format!("{active_count} téléchargements sont encore en cours. Fermer PolySaver les annulera. Fermer quand même ?")
                    },
                    "Fermer quand même",
                    "Continuer",
                )
            };

            let window_clone = window.clone();
            let guard = Arc::clone(&close_confirm_open);
            window
                .app_handle()
                .dialog()
                .message(message)
                .title(title)
                .kind(MessageDialogKind::Warning)
                .parent(window)
                .buttons(MessageDialogButtons::OkCancelCustom(
                    quit_label.to_string(),
                    cancel_label.to_string(),
                ))
                .show(move |confirmed| {
                    guard.store(false, Ordering::SeqCst);
                    if confirmed {
                        let _ = window_clone.destroy();
                    }
                });
        })
        .invoke_handler(tauri::generate_handler![
            commands::health_check,
            commands::analyze_url,
            commands::detect_playlist,
            commands::cancel_playlist_detection,
            commands::cancel_analyze,
            commands::get_settings,
            commands::set_settings,
            commands::list_downloads,
            commands::start_download,
            commands::start_playlist_download,
            commands::dismiss_download,
            commands::open_download_source_url,
            commands::reveal_downloaded_file,
            commands::open_downloaded_file,
            commands::list_download_history,
            commands::remove_download_history_entry,
            commands::reveal_history_file,
            commands::get_history_thumbnail,
            commands::open_history_file,
            commands::open_history_source_url,
            commands::cancel_download,
            commands::retry_download,
            commands::check_engine_update,
            commands::update_engine,
            commands::rollback_engine,
            commands::check_js_runtime,
            commands::install_js_runtime,
            commands::open_support_page,
            commands::get_release_notes,
            commands::open_contact_email,
        ])
        .run(tauri::generate_context!())?;

    Ok(())
}
