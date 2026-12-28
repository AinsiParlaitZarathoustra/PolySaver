// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 PolySaver contributors

//! Keeps the system from entering idle sleep while at least one download is active.
//!
//! All `keepawake::KeepAwake` creation and drop calls happen on a single dedicated
//! OS thread because Windows `SetThreadExecutionState` is thread-local.

use polysaver_core::domain::download_job::DownloadId;
use std::collections::HashSet;
use std::sync::mpsc::{self, Sender};

enum SleepCommand {
    JobStarted(DownloadId),
    JobFinished(DownloadId),
}

/// Tracks active download IDs and holds an OS sleep assertion while non-empty.
#[derive(Clone)]
pub struct SleepGuard {
    tx: Sender<SleepCommand>,
}

impl SleepGuard {
    /// Spawns the dedicated keep-awake owner thread.
    #[must_use]
    pub fn new() -> Self {
        let (tx, rx) = mpsc::channel::<SleepCommand>();
        let _ = std::thread::Builder::new()
            .name("polysaver-sleep-guard".to_string())
            .spawn(move || {
                let mut active_jobs = HashSet::new();
                let mut assertion: Option<keepawake::KeepAwake> = None;

                while let Ok(cmd) = rx.recv() {
                    let should_stay_awake = apply_command(&mut active_jobs, cmd);
                    if should_stay_awake && assertion.is_none() {
                        match keepawake::Builder::default()
                            .idle(true)
                            .display(false)
                            .reason("PolySaver is downloading media")
                            .app_name("PolySaver")
                            .app_reverse_domain("io.github.ainsiparlaitzarathoustra.polysaver")
                            .create()
                        {
                            Ok(guard) => assertion = Some(guard),
                            Err(err) => {
                                eprintln!(
                                    "[PolySaver] Could not acquire sleep prevention assertion: {err}"
                                );
                            }
                        }
                    } else if !should_stay_awake && assertion.is_some() {
                        assertion = None;
                    }
                }
            });

        Self { tx }
    }

    /// Marks `job_id` as active, acquiring the sleep assertion on the first job.
    pub fn job_started(&self, job_id: DownloadId) {
        let _ = self.tx.send(SleepCommand::JobStarted(job_id));
    }

    /// Marks `job_id` as finished, releasing the sleep assertion when none remain.
    pub fn job_finished(&self, job_id: DownloadId) {
        let _ = self.tx.send(SleepCommand::JobFinished(job_id));
    }
}

impl Default for SleepGuard {
    fn default() -> Self {
        Self::new()
    }
}

fn apply_command(active_jobs: &mut HashSet<DownloadId>, cmd: SleepCommand) -> bool {
    match cmd {
        SleepCommand::JobStarted(id) => {
            active_jobs.insert(id);
        }
        SleepCommand::JobFinished(id) => {
            active_jobs.remove(&id);
        }
    }
    !active_jobs.is_empty()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_apply_command_tracks_active_set_idempotently() {
        let mut active = HashSet::new();
        let a = DownloadId::new();
        let b = DownloadId::new();

        assert!(apply_command(&mut active, SleepCommand::JobStarted(a)));
        // Duplicate queued event keeps a single entry.
        assert!(apply_command(&mut active, SleepCommand::JobStarted(a)));
        assert_eq!(active.len(), 1);

        assert!(apply_command(&mut active, SleepCommand::JobStarted(b)));
        assert_eq!(active.len(), 2);

        // Finishing one job keeps sleep prevented until the last one finishes.
        assert!(apply_command(&mut active, SleepCommand::JobFinished(a)));
        // Duplicate terminal event for an already-removed ID is harmless.
        assert!(apply_command(&mut active, SleepCommand::JobFinished(a)));
        assert_eq!(active.len(), 1);

        assert!(!apply_command(&mut active, SleepCommand::JobFinished(b)));
        assert!(active.is_empty());
    }
}
