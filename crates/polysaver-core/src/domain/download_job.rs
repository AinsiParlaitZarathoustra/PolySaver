// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

use crate::domain::format::DownloadPreset;
use crate::domain::media_url::MediaUrl;
use crate::error::{CoreError, DownloadErrorDetails};
use serde::{Deserialize, Serialize};
use std::fmt;
use std::path::PathBuf;
use uuid::Uuid;

/// Strongly-typed identifier for a download job.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(transparent)]
pub struct DownloadId(Uuid);

impl DownloadId {
    /// Generates a new random UUID v4 identifier.
    #[must_use]
    pub fn new() -> Self {
        Self(Uuid::new_v4())
    }

    /// Creates a typed identifier from an existing UUID.
    #[must_use]
    pub const fn from_uuid(uuid: Uuid) -> Self {
        Self(uuid)
    }

    /// Access the underlying UUID.
    #[must_use]
    pub const fn as_uuid(&self) -> &Uuid {
        &self.0
    }
}

impl Default for DownloadId {
    fn default() -> Self {
        Self::new()
    }
}

impl fmt::Display for DownloadId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl TryFrom<&str> for DownloadId {
    type Error = CoreError;

    fn try_from(value: &str) -> Result<Self, Self::Error> {
        let uuid = Uuid::parse_str(value).map_err(|err| {
            CoreError::InvalidSettings(format!("Invalid DownloadId UUID '{value}': {err}"))
        })?;
        Ok(Self(uuid))
    }
}

impl TryFrom<String> for DownloadId {
    type Error = CoreError;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::try_from(value.as_str())
    }
}

/// Lifecycle status of a download job.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DownloadStatus {
    Queued,
    Preparing,
    Probing,
    Downloading,
    Converting,
    Finalizing,
    Completed,
    Failed,
    Canceled,
}

/// Membership of a job in a playlist download.
///
/// Every video of a playlist stays an independent job (own progress,
/// cancellation, retry, history); this only lets the UI group them and the
/// pipeline number the files in playlist order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PlaylistMembership {
    /// Shared by every job queued from the same playlist submission.
    pub group_id: Uuid,
    /// Playlist title, as shown to the user.
    pub title: String,
    /// 1-based position of the video in the playlist.
    pub position: u32,
    /// Number of videos queued for this playlist submission.
    pub total: u32,
    /// Highest position in the submission. Every file of the group is padded to
    /// its digit count, so names sort in playlist order (`099` before `140`).
    pub last_position: u32,
}

impl PlaylistMembership {
    /// File name prefix keeping playlist order, e.g. `"07 - "`: at least two
    /// digits, and the same width for the whole group.
    #[must_use]
    pub fn file_prefix(&self) -> String {
        let width = self
            .last_position
            .max(self.position)
            .to_string()
            .len()
            .max(2);
        format!("{:0width$} - ", self.position)
    }
}

/// Sovereign domain model of a download job.
/// All fields are private to guarantee invariant enforcement.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DownloadJob {
    id: DownloadId,
    url: MediaUrl,
    preset: DownloadPreset,
    title: Option<String>,
    status: DownloadStatus,
    progress_percent: Option<u8>,
    downloaded_bytes: Option<u64>,
    total_bytes: Option<u64>,
    speed_bytes_per_second: Option<u64>,
    destination_path: Option<String>,
    error_message: Option<String>,
    error_details: Option<DownloadErrorDetails>,
    target_dir: Option<PathBuf>,
    retry_count: u8,
    playlist: Option<PlaylistMembership>,
    subtitle_language: Option<String>,
    embed_chapters: bool,
}

impl DownloadJob {
    /// Creates a new job in the `Queued` state.
    #[must_use]
    pub fn new(url: MediaUrl, preset: DownloadPreset) -> Self {
        Self {
            id: DownloadId::new(),
            url,
            preset,
            title: None,
            status: DownloadStatus::Queued,
            progress_percent: None,
            downloaded_bytes: None,
            total_bytes: None,
            speed_bytes_per_second: None,
            destination_path: None,
            error_message: None,
            error_details: None,
            target_dir: None,
            retry_count: 0,
            playlist: None,
            subtitle_language: None,
            embed_chapters: false,
        }
    }

    #[must_use]
    pub const fn embed_chapters(&self) -> bool {
        self.embed_chapters
    }

    pub fn set_embed_chapters(&mut self, embed: bool) {
        self.embed_chapters = embed;
    }

    #[must_use]
    pub fn subtitle_language(&self) -> Option<&str> {
        self.subtitle_language.as_deref()
    }

    pub fn set_subtitle_language(&mut self, language: Option<String>) {
        self.subtitle_language = language;
    }

    /// Read-only accessors
    #[must_use]
    pub const fn id(&self) -> DownloadId {
        self.id
    }

    #[must_use]
    pub const fn url(&self) -> &MediaUrl {
        &self.url
    }

    #[must_use]
    pub const fn preset(&self) -> DownloadPreset {
        self.preset
    }

    #[must_use]
    pub fn title(&self) -> Option<&str> {
        self.title.as_deref()
    }

    #[must_use]
    pub const fn status(&self) -> DownloadStatus {
        self.status
    }

    #[must_use]
    pub const fn progress_percent(&self) -> Option<u8> {
        self.progress_percent
    }

    #[must_use]
    pub const fn downloaded_bytes(&self) -> Option<u64> {
        self.downloaded_bytes
    }

    #[must_use]
    pub const fn total_bytes(&self) -> Option<u64> {
        self.total_bytes
    }

    #[must_use]
    pub const fn speed_bytes_per_second(&self) -> Option<u64> {
        self.speed_bytes_per_second
    }

    #[must_use]
    pub fn destination_path(&self) -> Option<&str> {
        self.destination_path.as_deref()
    }

    #[must_use]
    pub fn error_message(&self) -> Option<&str> {
        self.error_message.as_deref()
    }

    /// Destination directory this job was configured with, if known.
    #[must_use]
    pub fn target_dir(&self) -> Option<&std::path::Path> {
        self.target_dir.as_deref()
    }

    /// Records the destination directory chosen for this job (used for faithful retries).
    pub fn set_target_dir(&mut self, target_dir: PathBuf) {
        self.target_dir = Some(target_dir);
    }

    /// Replaces the requested video quality with the one actually delivered.
    ///
    /// The engine falls back to the closest available quality (4K asked on a
    /// 1080p video gives 1080p), and the queue and history must show what the
    /// file really is. Audio presets are left untouched.
    pub fn record_delivered_quality(&mut self, quality: crate::domain::format::VideoQuality) {
        if let DownloadPreset::Video { format, .. } = self.preset {
            self.preset = DownloadPreset::Video { format, quality };
        }
    }

    /// Playlist this job was queued from, if any.
    #[must_use]
    pub const fn playlist(&self) -> Option<&PlaylistMembership> {
        self.playlist.as_ref()
    }

    /// Records the playlist this job belongs to (kept across retries).
    pub fn set_playlist(&mut self, playlist: PlaylistMembership) {
        self.playlist = Some(playlist);
    }

    /// Number of automatic retry attempts already performed for this job.
    #[must_use]
    pub const fn retry_count(&self) -> u8 {
        self.retry_count
    }

    /// Returns the job to `Queued` for a new automatic attempt.
    ///
    /// Valid from any non-terminal state (the pipeline may have failed while
    /// downloading, converting, or finalizing). Increments the retry counter so
    /// the UI can display `Tentative n/max`.
    pub fn reset_for_retry(&mut self) -> Result<(), CoreError> {
        self.ensure_not_terminal("reset_for_retry")?;
        self.status = DownloadStatus::Queued;
        self.progress_percent = None;
        self.downloaded_bytes = None;
        self.total_bytes = None;
        self.speed_bytes_per_second = None;
        self.error_message = None;
        self.error_details = None;
        self.retry_count = self.retry_count.saturating_add(1);
        Ok(())
    }

    #[must_use]
    pub const fn error_details(&self) -> Option<&DownloadErrorDetails> {
        self.error_details.as_ref()
    }

    /// Returns whether the job is in a terminal state.
    #[must_use]
    pub const fn is_terminal(&self) -> bool {
        matches!(
            self.status,
            DownloadStatus::Completed | DownloadStatus::Failed | DownloadStatus::Canceled
        )
    }

    /// Sets the known media title.
    pub fn set_title(&mut self, title: String) {
        self.title = Some(title);
    }

    /// Transitions to `Preparing`. Valid from `Queued`.
    pub fn transition_to_preparing(&mut self) -> Result<(), CoreError> {
        self.ensure_not_terminal("transition_to_preparing")?;
        if self.status != DownloadStatus::Queued {
            return Err(CoreError::IllegalTransition {
                current: format!("{:?}", self.status),
                attempted: "Preparing".to_string(),
                reason: "Can only prepare a queued job".to_string(),
            });
        }
        self.status = DownloadStatus::Preparing;
        self.progress_percent = None;
        self.downloaded_bytes = None;
        self.total_bytes = None;
        self.speed_bytes_per_second = None;
        Ok(())
    }

    /// Transitions to `Probing`. Valid from `Queued` or `Preparing`.
    pub fn transition_to_probing(&mut self) -> Result<(), CoreError> {
        self.ensure_not_terminal("transition_to_probing")?;
        if !matches!(
            self.status,
            DownloadStatus::Queued | DownloadStatus::Preparing
        ) {
            return Err(CoreError::IllegalTransition {
                current: format!("{:?}", self.status),
                attempted: "Probing".to_string(),
                reason: "Can only probe a queued or preparing job".to_string(),
            });
        }
        self.status = DownloadStatus::Probing;
        self.progress_percent = None;
        self.downloaded_bytes = None;
        self.total_bytes = None;
        self.speed_bytes_per_second = None;
        Ok(())
    }

    /// Transitions to `Downloading`. Valid from `Probing` or `Preparing` or `Queued`.
    pub fn transition_to_downloading(&mut self) -> Result<(), CoreError> {
        self.ensure_not_terminal("transition_to_downloading")?;
        if !matches!(
            self.status,
            DownloadStatus::Queued | DownloadStatus::Preparing | DownloadStatus::Probing
        ) {
            return Err(CoreError::IllegalTransition {
                current: format!("{:?}", self.status),
                attempted: "Downloading".to_string(),
                reason: "Job must be Queued, Preparing or Probing to start Downloading".to_string(),
            });
        }
        self.status = DownloadStatus::Downloading;
        self.progress_percent = Some(0);
        self.downloaded_bytes = None;
        self.total_bytes = None;
        self.speed_bytes_per_second = None;
        Ok(())
    }

    /// Updates download progress during `Downloading`.
    /// Progress must be monotonically increasing (0..=100).
    pub fn update_progress(
        &mut self,
        percent: Option<u8>,
        downloaded: Option<u64>,
        total: Option<u64>,
        speed: Option<u64>,
    ) -> Result<(), CoreError> {
        self.ensure_not_terminal("update_progress")?;
        if self.status != DownloadStatus::Downloading {
            return Err(CoreError::IllegalTransition {
                current: format!("{:?}", self.status),
                attempted: "update_progress".to_string(),
                reason: "Can only update progress during Downloading".to_string(),
            });
        }

        if let Some(p) = percent {
            if p > 100 {
                return Err(CoreError::InvalidProgress {
                    current: self.progress_percent.unwrap_or(0),
                    attempted: p,
                });
            }

            if let Some(current) = self.progress_percent
                && p < current
            {
                return Err(CoreError::InvalidProgress {
                    current,
                    attempted: p,
                });
            }
            self.progress_percent = Some(p);
        }

        self.downloaded_bytes = downloaded;
        self.total_bytes = total;
        self.speed_bytes_per_second = speed;
        Ok(())
    }

    /// Transitions to `Converting`. Valid from `Downloading`.
    pub fn transition_to_converting(&mut self) -> Result<(), CoreError> {
        self.ensure_not_terminal("transition_to_converting")?;
        if self.status != DownloadStatus::Downloading {
            return Err(CoreError::IllegalTransition {
                current: format!("{:?}", self.status),
                attempted: "Converting".to_string(),
                reason: "Can only convert after Downloading".to_string(),
            });
        }
        self.status = DownloadStatus::Converting;
        self.progress_percent = None;
        self.downloaded_bytes = None;
        self.total_bytes = None;
        self.speed_bytes_per_second = None;
        Ok(())
    }

    /// Transitions to `Finalizing`. Valid from `Downloading` or `Converting`.
    pub fn transition_to_finalizing(&mut self) -> Result<(), CoreError> {
        self.ensure_not_terminal("transition_to_finalizing")?;
        if !matches!(
            self.status,
            DownloadStatus::Downloading | DownloadStatus::Converting
        ) {
            return Err(CoreError::IllegalTransition {
                current: format!("{:?}", self.status),
                attempted: "Finalizing".to_string(),
                reason: "Can only finalize after Downloading or Converting".to_string(),
            });
        }
        self.status = DownloadStatus::Finalizing;
        self.progress_percent = None;
        self.downloaded_bytes = None;
        self.total_bytes = None;
        self.speed_bytes_per_second = None;
        Ok(())
    }

    /// Transitions to `Completed` (terminal). Valid from `Downloading`, `Converting` or `Finalizing`.
    pub fn transition_to_completed(&mut self, destination_path: String) -> Result<(), CoreError> {
        self.ensure_not_terminal("transition_to_completed")?;
        if !matches!(
            self.status,
            DownloadStatus::Downloading | DownloadStatus::Converting | DownloadStatus::Finalizing
        ) {
            return Err(CoreError::IllegalTransition {
                current: format!("{:?}", self.status),
                attempted: "Completed".to_string(),
                reason: "Job must be Downloading, Converting or Finalizing to complete".to_string(),
            });
        }
        self.status = DownloadStatus::Completed;
        self.progress_percent = None;
        self.downloaded_bytes = None;
        self.total_bytes = None;
        self.speed_bytes_per_second = None;
        self.destination_path = Some(destination_path);
        self.error_message = None;
        self.error_details = None;
        Ok(())
    }

    /// Transitions to `Failed` (terminal) with structured error details.
    pub fn transition_to_failed(&mut self, error: DownloadErrorDetails) -> Result<(), CoreError> {
        self.ensure_not_terminal("transition_to_failed")?;
        self.status = DownloadStatus::Failed;
        self.error_message = Some(error.message.clone());
        self.error_details = Some(error);
        self.progress_percent = None;
        self.downloaded_bytes = None;
        self.total_bytes = None;
        self.speed_bytes_per_second = None;
        Ok(())
    }

    /// Transitions to `Canceled` (terminal). Valid from any non-terminal state.
    pub fn transition_to_canceled(&mut self) -> Result<(), CoreError> {
        self.ensure_not_terminal("transition_to_canceled")?;
        self.status = DownloadStatus::Canceled;
        self.progress_percent = None;
        self.downloaded_bytes = None;
        self.total_bytes = None;
        self.speed_bytes_per_second = None;
        Ok(())
    }

    fn ensure_not_terminal(&self, attempted: &str) -> Result<(), CoreError> {
        if self.is_terminal() {
            return Err(CoreError::IllegalTransition {
                current: format!("{:?}", self.status),
                attempted: attempted.to_string(),
                reason: "Cannot mutate a terminal download job".to_string(),
            });
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_playlist_file_prefix_keeps_names_sorted() {
        let membership = |position, last_position| PlaylistMembership {
            group_id: Uuid::new_v4(),
            title: "Playlist".to_string(),
            position,
            total: 3,
            last_position,
        };
        assert_eq!(membership(7, 12).file_prefix(), "07 - ");
        assert_eq!(membership(1, 1).file_prefix(), "01 - ");
        // The whole group shares the width of its highest position, so names
        // sort in playlist order even across 99 -> 100.
        assert_eq!(membership(5, 100).file_prefix(), "005 - ");
        assert_eq!(membership(99, 100).file_prefix(), "099 - ");
        assert_eq!(membership(100, 100).file_prefix(), "100 - ");
    }
}
