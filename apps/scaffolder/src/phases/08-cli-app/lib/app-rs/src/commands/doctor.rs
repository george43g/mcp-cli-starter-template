//! Preflight checks. Add one per thing your tool needs from the machine.

use std::fs;
use std::path::Path;

use clap::Args;
use serde::Serialize;

use crate::command::{Command, Result};
use crate::log;

/// Check that this machine can run the tool
#[derive(Args)]
pub struct Doctor {}

#[derive(Serialize)]
pub struct Report {
    ok: bool,
    checks: Vec<Check>,
}

#[derive(Serialize)]
struct Check {
    name: &'static str,
    ok: bool,
    detail: String,
}

/// Writes a file to find out: permission bits alone don't answer for a
/// read-only disk or an access list.
fn check_log_dir(dir: &Path) -> Check {
    let probe = dir.join(format!(".doctor-{}", std::process::id()));
    let written = fs::create_dir_all(dir)
        .and_then(|()| fs::write(&probe, ""))
        .and_then(|()| fs::remove_file(&probe));
    Check {
        name: "logs",
        ok: written.is_ok(),
        detail: match written {
            Ok(()) => dir.display().to_string(),
            Err(error) => format!("cannot write: {}: {error}", dir.display()),
        },
    }
}

impl Command for Doctor {
    type Data = Report;

    fn run(self) -> Result<Report> {
        let checks = vec![check_log_dir(&log::dir())];
        Ok(Report {
            ok: checks.iter().all(|check| check.ok),
            checks,
        })
    }

    fn text(data: &Report) -> String {
        let line = |check: &Check| {
            let verdict = if check.ok { "ok" } else { "FAIL" };
            format!("{verdict} {}: {}", check.name, check.detail)
        };
        data.checks.iter().map(line).collect::<Vec<_>>().join("\n")
    }

    fn failed(data: &Report) -> bool {
        !data.ok
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_the_check_that_fails() {
        // A file where the folder should be cannot be written into on any OS.
        let check = check_log_dir(&Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml/logs"));
        let report = Report {
            ok: check.ok,
            checks: vec![check],
        };
        assert!(Doctor::failed(&report));
        assert!(Doctor::text(&report).starts_with("FAIL logs: cannot write: "));
    }
}
