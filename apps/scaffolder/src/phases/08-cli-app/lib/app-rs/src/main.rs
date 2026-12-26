//! The single bin. This file only wires commands to clap; what each one does is
//! in src/commands/<name>.rs.

mod command;
mod commands;
#[cfg(test)]
mod generated_docs;
mod log;

use std::io::{self, IsTerminal, Write};
use std::process::ExitCode;
use std::time::Instant;

use clap::{Args, Parser, Subcommand};
use command::{Command, Result};
use serde_json::json;

#[derive(Parser)]
#[command(
    version,
    about,
    long_about = "Prints compact text by default, piped or not. Add --json when a program reads the output.",
    disable_help_subcommand = true
)]
struct Cli {
    #[command(flatten)]
    global: Global,
    #[command(subcommand)]
    command: Commands,
}

#[derive(Args)]
struct Global {
    /// Emit machine-readable JSON (where supported by the subcommand)
    #[arg(long, global = true)]
    json: bool,
    /// Suppress non-error output to stderr
    #[arg(short, long, global = true)]
    quiet: bool,
    /// Also show warnings and errors from the log on stderr
    #[arg(short, long, global = true)]
    verbose: bool,
    /// Disable color output
    #[arg(long, global = true)]
    no_color: bool,
    /// Compact text (the default, piped or not); --json wins over it
    #[arg(long, global = true)]
    human: bool,
}

/// The one-line help of each command is the doc comment on its struct.
#[derive(Subcommand)]
enum Commands {
    Doctor(commands::doctor::Doctor),
    List(commands::list::List),
    Noop(commands::noop::Noop),
}

fn main() -> ExitCode {
    let cli = match Cli::try_parse() {
        Ok(cli) => cli,
        Err(error) => {
            // clap would exit 2 for a wrong flag. Every failure here is 1.
            let _ = error.print();
            return ExitCode::from(u8::from(error.use_stderr()));
        }
    };
    if cli.global.verbose && !cli.global.quiet {
        log::mirror_to_stderr();
    }
    let global = &cli.global;
    match cli.command {
        Commands::Doctor(command) => execute("doctor", command, global),
        Commands::List(command) => execute("list", command, global),
        Commands::Noop(command) => execute("noop", command, global),
    }
}

fn execute<C: Command>(name: &str, command: C, global: &Global) -> ExitCode {
    let started = Instant::now();
    let result = command.run();
    log::perf(&format!("command.{name}"), started.elapsed());
    let printed = result.and_then(|data| {
        let text = if global.json {
            serde_json::to_string_pretty(&data)?
        } else {
            C::text(&data)
        };
        print(&text)?;
        Ok(C::failed(&data))
    });
    match printed {
        Ok(failed) => ExitCode::from(u8::from(failed)),
        Err(error) => {
            let kind = error.downcast_ref::<io::Error>().map(io::Error::kind);
            let kind = kind.map_or("other".to_string(), |kind| format!("{kind:?}"));
            log::error("command_failed", json!({ "command": name, "kind": kind }));
            report(&error.to_string(), global.no_color);
            ExitCode::FAILURE
        }
    }
}

/// `println!` panics when the reader has gone, as in `... | head -1`.
fn print(text: &str) -> Result<()> {
    match writeln!(io::stdout(), "{text}") {
        Err(error) if error.kind() != io::ErrorKind::BrokenPipe => Err(error.into()),
        _ => Ok(()),
    }
}

fn report(message: &str, no_color: bool) {
    let plain = no_color
        || std::env::var_os("NO_COLOR").is_some_and(|value| !value.is_empty())
        || !io::stderr().is_terminal();
    let _ = if plain {
        writeln!(io::stderr(), "{message}")
    } else {
        writeln!(io::stderr(), "\x1b[31m{message}\x1b[39m")
    };
}
