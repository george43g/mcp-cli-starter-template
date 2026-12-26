//! Tests that what the docs say about the commands is true: `.usage.kdl`, which
//! the completions, manpage and docs/cli/ come from, and the agent skill.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use clap::CommandFactory;

use crate::Cli;

const NAME: &str = env!("CARGO_PKG_NAME");

fn here(path: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join(path)
}

fn usage_spec() -> String {
    let mut spec = clap_usage::spec(&mut Cli::command(), NAME);
    // Both change without a change to the commands.
    spec.version = None;
    spec.usage = String::new();
    let vars = NAME.to_uppercase().replace('-', "_");
    spec.after_help_long = Some(format!(
        "## Environment\n\n\
         {vars}_LOG_DIR: folder for the NDJSON log files.\n\n\
         {vars}_LOG_LEVEL: debug, info, warn, error or silent.\n\n\
         {vars}_LOG_KEEP_FILES: how many log files to keep (default: 5).\n\n\
         ## Exit codes\n\n\
         0: it worked. 1: it failed, or a check in `doctor` did."
    ));
    let header = "// Generated from src/main.rs by `pnpm artifacts`. Do not edit.";
    format!("{header}\n{}\n", spec.to_string().trim_end())
}

/// `check:usage` compares the artifacts with .usage.kdl; this compares
/// .usage.kdl with the program. `pnpm artifacts` sets the variable to write it.
#[test]
fn usage_spec_is_what_the_program_emits_today() {
    let path = here(".usage.kdl");
    if std::env::var_os("WRITE_USAGE_SPEC").is_some() {
        fs::write(&path, usage_spec()).unwrap();
    }
    let committed = fs::read_to_string(&path).unwrap_or_default();
    assert!(
        committed == usage_spec(),
        ".usage.kdl is out of date; run `pnpm artifacts`"
    );
}

/// The skill is the interface, so what it names must exist.
#[test]
fn skill_names_only_real_commands_and_flags_and_every_command() {
    let skill = format!("skills/{NAME}/SKILL.md");
    // At the repo root, or beside the app.
    let skill = fs::read_to_string(here("../..").join(&skill))
        .or_else(|_| fs::read_to_string(here(&skill)))
        .unwrap();
    let (checked, problems) = check_documented_commands(&skill);
    assert!(checked > 0, "found no commands to check");
    assert_eq!(problems, Vec::<String>::new());
    for command in Cli::command().get_subcommands() {
        let call = format!("{NAME} {}", command.get_name());
        assert!(skill.contains(&call), "the skill does not name `{call}`");
    }
}

#[test]
fn a_wrong_command_and_a_wrong_flag_are_caught() {
    let bad = format!("```bash\n{NAME} lst --human\n```\n\nRun `{NAME} list --nope`.");
    assert_eq!(check_documented_commands(&bad).1.len(), 2);
}

/// How many commands were checked, and a line for each command or flag that
/// does not exist.
fn check_documented_commands(markdown: &str) -> (usize, Vec<String>) {
    let mut cli = Cli::command();
    cli.build();
    let mut checked = 0;
    let mut problems = Vec::new();
    for snippet in snippets(markdown) {
        let words = words(&snippet);
        let Some((bin, rest)) = words.split_first() else {
            continue;
        };
        if bin != NAME || rest.is_empty() {
            continue;
        }
        checked += 1;
        let name = rest.iter().find(|word| !word.starts_with('-'));
        let command = name.and_then(|name| cli.find_subcommand(name));
        if name.is_some() && command.is_none() {
            problems.push(format!("no such command: {snippet}"));
        }
        // A built subcommand also lists the global flags.
        let mut known = BTreeSet::new();
        for arg in command.unwrap_or(&cli).get_arguments() {
            known.extend(arg.get_long().map(|long| format!("--{long}")));
            known.extend(arg.get_short().map(|short| format!("-{short}")));
        }
        for word in rest.iter().filter(|word| word.starts_with('-')) {
            let flag = word.split('=').next().unwrap_or(word);
            if !known.contains(flag) {
                problems.push(format!("no flag {flag}: {snippet}"));
            }
        }
    }
    (checked, problems)
}

/// Lines of the bash blocks, and inline code: a table cell teaches a command too.
fn snippets(markdown: &str) -> Vec<String> {
    let mut found = Vec::new();
    let mut fence: Option<&str> = None;
    for line in markdown.lines().map(str::trim) {
        if let Some(language) = line.strip_prefix("```") {
            fence = fence.is_none().then_some(language);
        } else if let Some(language) = fence {
            if ["bash", "sh"].contains(&language) {
                found.push(line.to_string());
            }
        } else {
            found.extend(line.split('`').skip(1).step_by(2).map(String::from));
        }
    }
    found
}

/// Shell words of one line, up to the first pipe, `;`, `&&` or comment.
fn words(line: &str) -> Vec<String> {
    let mut words = vec![String::new()];
    let mut quote = None;
    for c in line.chars() {
        match (quote, c) {
            (Some(open), _) if c == open => quote = None,
            (None, '\'' | '"') => quote = Some(c),
            (None, '|' | ';' | '&' | '#') => break,
            (None, ' ') => words.push(String::new()),
            _ => words.last_mut().unwrap().push(c),
        }
    }
    words.retain(|word| !word.is_empty());
    words
}
