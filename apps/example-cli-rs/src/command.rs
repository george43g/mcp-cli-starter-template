//! One command, one file: what it accepts, what it does, how it reads as text.
//!
//! Nothing here knows about stdout or exit codes. `run` returns data, so the
//! same command can be called from a test or from another program.

use std::error::Error;

use serde::Serialize;

pub type Result<T> = std::result::Result<T, Box<dyn Error>>;

/// Implemented by the command's input: a struct that also derives `clap::Args`.
pub trait Command {
    /// What `--json` prints.
    type Data: Serialize;

    fn run(self) -> Result<Self::Data>;

    /// The default output. Keep it short: an agent pays for every character.
    fn text(data: &Self::Data) -> String;

    /// True when the command ran but its answer is a failure (exit code 1).
    fn failed(_data: &Self::Data) -> bool {
        false
    }
}
