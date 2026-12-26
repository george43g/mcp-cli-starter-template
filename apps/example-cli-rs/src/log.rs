//! The NDJSON log file: same folder, file name and line as
//! `@george43g/robustness`, so one collector reads both.
//!
//! A log failure never stops the command. Never log a value the user passed or
//! a secret: log which command, and what kind of failure. Unlike robustness,
//! nothing here redacts.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::Duration;

use jiff::Timestamp;
use serde::Serialize;
use serde_json::Value;

/// The folder, the file prefix and, in capitals, the variables' prefix.
const APP: &str = env!("CARGO_PKG_NAME");

static MIRROR: AtomicBool = AtomicBool::new(false);
static FILE: OnceLock<Option<PathBuf>> = OnceLock::new();

#[derive(Serialize)]
struct Line<'a> {
    ts: String,
    level: &'a str,
    msg: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    dur_ms: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    data: Option<Value>,
}

/// `<APP>_LOG_DIR` and the like. An empty variable counts as unset.
fn var(suffix: &str) -> Option<String> {
    let prefix = APP.to_uppercase().replace('-', "_");
    std::env::var(format!("{prefix}_{suffix}"))
        .ok()
        .filter(|value| !value.is_empty())
}

pub fn dir() -> PathBuf {
    var("LOG_DIR").map_or_else(|| std::env::temp_dir().join(APP), PathBuf::from)
}

/// Also show warnings and errors on stderr.
pub fn mirror_to_stderr() {
    MIRROR.store(true, Ordering::Relaxed);
}

pub fn error(msg: &str, data: Value) {
    emit("error", msg, None, Some(data));
}

/// How long something took.
pub fn perf(msg: &str, took: Duration) {
    emit("perf", msg, Some(took.as_secs_f64() * 1000.0), None);
}

fn rank(level: &str) -> u8 {
    match level {
        "silent" => 5,
        "error" => 4,
        "warn" => 3,
        "info" | "perf" => 2,
        // An unknown threshold must not silence the log.
        _ => 1,
    }
}

fn emit(level: &str, msg: &str, dur_ms: Option<f64>, data: Option<Value>) {
    let threshold = var("LOG_LEVEL").unwrap_or_default().to_lowercase();
    if rank(level) < rank(threshold.trim()) {
        return;
    }
    let line = Line {
        ts: format!("{:.3}", Timestamp::now()),
        level,
        msg,
        dur_ms,
        data,
    };
    let Ok(json) = serde_json::to_string(&line) else {
        return;
    };
    if MIRROR.load(Ordering::Relaxed) && level != "perf" {
        let _ = writeln!(std::io::stderr(), "[{APP}] {json}");
    }
    if let Some(path) = FILE.get_or_init(open) {
        let file = OpenOptions::new().create(true).append(true).open(path);
        let _ = file.and_then(|mut file| file.write_all(format!("{json}\n").as_bytes()));
    }
}

/// One file per run. Every run removes the oldest, or the folder only grows.
fn open() -> Option<PathBuf> {
    let dir = dir();
    fs::create_dir_all(&dir).ok()?;
    let keep = var("LOG_KEEP_FILES").and_then(|keep| keep.parse().ok());
    prune(&dir, keep.unwrap_or(5));
    let stamp = format!("{:.0}", Timestamp::now()).replace(':', "-");
    let stamp = stamp.trim_end_matches('Z');
    Some(dir.join(format!("{APP}-{}-{stamp}.ndjson", std::process::id())))
}

/// The time in `<app>-<pid>-<time>.ndjson`, or None for a file that isn't ours.
fn stamp(name: &str) -> Option<&str> {
    let rest = name.strip_prefix(APP)?.strip_prefix('-')?;
    let (pid, stamp) = rest.strip_suffix(".ndjson")?.split_once('-')?;
    pid.parse::<u32>().is_ok().then_some(stamp)
}

fn prune(dir: &Path, keep: usize) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut files: Vec<(String, PathBuf)> = entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name();
            Some((stamp(name.to_str()?)?.to_string(), entry.path()))
        })
        .collect();
    files.sort();
    for (_, path) in files.iter().rev().skip(keep) {
        let _ = fs::remove_file(path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prunes_the_oldest_by_time_and_only_our_files() {
        let dir = std::env::temp_dir().join(format!("log-prune-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let old = format!("{APP}-999-2026-01-01T00-00-00.ndjson");
        let new = format!("{APP}-1-2026-01-02T00-00-00.ndjson");
        let other = format!("{APP}-other-1-2025-01-01T00-00-00.ndjson");
        for name in [&old, &new, &other] {
            fs::write(dir.join(name), "").unwrap();
        }
        prune(&dir, 1);
        let left = [&old, &new, &other].map(|name| dir.join(name).exists());
        fs::remove_dir_all(&dir).unwrap();
        assert_eq!(left, [false, true, true]);
    }
}
