//! Demo command: echo a string. Copy this file to start a new one.

use clap::builder::NonEmptyStringValueParser;
use clap::Args;
use serde::Serialize;

use crate::command::{Command, Result};

/// Demo: echo a string
#[derive(Args)]
pub struct Noop {
    /// Text to echo
    #[arg(long, value_name = "text", value_parser = NonEmptyStringValueParser::new())]
    pub input: String,
    /// Return it upper-cased
    #[arg(long)]
    pub upper: bool,
}

#[derive(Serialize)]
pub struct Echo {
    output: String,
}

impl Command for Noop {
    type Data = Echo;

    fn run(self) -> Result<Echo> {
        let output = if self.upper {
            self.input.to_uppercase()
        } else {
            self.input
        };
        Ok(Echo { output })
    }

    fn text(data: &Echo) -> String {
        data.output.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn echoes_and_upper_cases_on_request() {
        for (upper, expected) in [(false, "hi"), (true, "HI")] {
            let input = "hi".to_string();
            let data = Noop { input, upper }.run().unwrap();
            assert_eq!(Noop::text(&data), expected);
        }
    }
}
