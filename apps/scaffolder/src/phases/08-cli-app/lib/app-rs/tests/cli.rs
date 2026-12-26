//! The built bin, run the way an agent runs it: stdout is a pipe.

use std::fs;
use std::path::PathBuf;
use std::process::{Command, Output};

use serde_json::Value;

const NAME: &str = env!("CARGO_PKG_NAME");
const APP: &str = env!("CARGO_MANIFEST_DIR");

/// Each test logs into its own folder, or one would prune another's file.
fn logs(test: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(format!("{NAME}-{test}"))
}

fn run(test: &str, args: &[&str]) -> Output {
    let vars = NAME.to_uppercase().replace('-', "_");
    let bin = std::env::var_os(format!("CARGO_BIN_EXE_{NAME}")).expect("run this with cargo test");
    Command::new(bin)
        .args(args)
        .env(format!("{vars}_LOG_DIR"), logs(test))
        .env_remove(format!("{vars}_LOG_LEVEL"))
        .output()
        .unwrap()
}

fn stdout(output: &Output) -> &str {
    std::str::from_utf8(&output.stdout).unwrap()
}

#[test]
fn prints_text_by_default_although_stdout_is_a_pipe() {
    let text = run("text", &["list", APP]);
    let json = run("text", &["list", APP, "--json"]);
    assert!(stdout(&text).contains("Cargo.toml "));
    assert!(serde_json::from_str::<Value>(stdout(&text)).is_err());
    let data: Value = serde_json::from_str(stdout(&json)).unwrap();
    assert!(!data["entries"].as_array().unwrap().is_empty());
    assert!(text.stdout.len() < json.stdout.len() / 3);
}

#[test]
fn human_is_the_default_by_name_and_json_wins_over_it() {
    let human = run("human", &["list", APP, "--human"]);
    assert_eq!(human.stdout, run("human", &["list", APP]).stdout);
    let both = run("human", &["--human", "noop", "--input", "hi", "--json"]);
    assert_eq!(stdout(&both), "{\n  \"output\": \"hi\"\n}\n");
}

#[test]
fn names_itself_in_help_and_passes_its_own_doctor() {
    let help = run("doctor", &["--help"]);
    assert!(stdout(&help).contains(&format!("Usage: {NAME} ")));
    let doctor = run("doctor", &["doctor"]);
    assert!(stdout(&doctor).starts_with("ok logs: "));
    assert_eq!(doctor.status.code(), Some(0));
}

#[test]
fn fails_with_a_reason_on_stderr_and_nothing_on_stdout() {
    for args in [
        &["list", "no-such-folder"][..],
        &["list", "--limit", "many"],
        &["lst"],
        &[],
    ] {
        let failed = run("fails", args);
        assert_eq!(failed.status.code(), Some(1), "{args:?}");
        assert!(failed.stdout.is_empty(), "{args:?}");
        assert!(!failed.stderr.is_empty(), "{args:?}");
    }
}

#[test]
fn logs_a_failure_without_what_the_user_typed() {
    let dir = logs("log");
    let _ = fs::remove_dir_all(&dir);
    run("log", &["list", "no-such-folder"]);
    let file = fs::read_dir(&dir).unwrap().next().unwrap().unwrap();
    let name = file.file_name().into_string().unwrap();
    assert!(name.starts_with(&format!("{NAME}-")) && name.ends_with(".ndjson"));
    let text = fs::read_to_string(file.path()).unwrap();
    assert!(!text.contains("no-such-folder"));
    let line: Value = serde_json::from_str(text.lines().last().unwrap()).unwrap();
    assert_eq!(line["level"], "error");
    assert_eq!(line["msg"], "command_failed");
    assert_eq!(line["data"]["kind"], "NotFound");
}
