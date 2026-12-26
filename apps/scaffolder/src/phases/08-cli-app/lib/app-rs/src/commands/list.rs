//! Demo list: what is in a folder. It is here to show how to keep a list short.

use std::ffi::OsString;
use std::fs::{self, Metadata};
use std::io;
use std::path::{absolute, Component, Path, PathBuf};

use clap::Args;
use jiff::{Timestamp, Unit};
use serde::Serialize;

use crate::command::{Command, Result};

/// List a folder: one entry per line, name and size
#[derive(Args)]
pub struct List {
    /// Folder to list
    #[arg(value_name = "dir", default_value = ".")]
    pub dir: PathBuf,
    /// Most entries to show; 0 for all
    #[arg(long, value_name = "n", default_value_t = 50)]
    pub limit: usize,
}

#[derive(Serialize)]
pub struct Listing {
    dir: String,
    total: usize,
    entries: Vec<Entry>,
}

#[derive(Serialize)]
struct Entry {
    name: String,
    path: String,
    kind: Kind,
    bytes: u64,
    modified: String,
}

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    File,
    Dir,
    Link,
    Other,
}

impl From<&Metadata> for Kind {
    fn from(stat: &Metadata) -> Self {
        if stat.is_dir() {
            Self::Dir
        } else if stat.is_symlink() {
            Self::Link
        } else if stat.is_file() {
            Self::File
        } else {
            Self::Other
        }
    }
}

/// Absolute, with `..` taken out by name: the path a reader would write, not
/// where a symlink leads.
fn resolve(dir: &Path) -> io::Result<PathBuf> {
    let mut out = PathBuf::new();
    for part in absolute(dir)?.components() {
        if part == Component::ParentDir {
            out.pop();
        } else {
            out.push(part);
        }
    }
    Ok(out)
}

/// In whole numbers, so a half rounds up: `{:.1}` would print 1280 bytes as 1.2K.
fn size(bytes: u64) -> String {
    const KB: u64 = 1024;
    let tenths = |unit: u64| (u128::from(bytes) * 10 + u128::from(unit / 2)) / u128::from(unit);
    let (tenths, suffix) = match bytes {
        0..KB => return format!("{bytes}B"),
        KB..0x10_0000 => (tenths(KB), "K"),
        _ => (tenths(KB * KB), "M"),
    };
    format!("{}.{}{suffix}", tenths / 10, tenths % 10)
}

fn modified(stat: &Metadata) -> Result<String> {
    let time = Timestamp::try_from(stat.modified()?)?.round(Unit::Millisecond)?;
    Ok(format!("{time:.3}"))
}

impl Command for List {
    type Data = Listing;

    fn run(self) -> Result<Listing> {
        let root = resolve(&self.dir)?;
        // Say which folder: the system's own message doesn't.
        let named = |error: io::Error| {
            io::Error::new(
                error.kind(),
                format!("cannot list {}: {error}", root.display()),
            )
        };
        let mut names: Vec<OsString> = fs::read_dir(&root)
            .and_then(|dir| dir.map(|entry| Ok(entry?.file_name())).collect())
            .map_err(named)?;
        names.sort();

        let total = names.len();
        let shown = if self.limit == 0 { total } else { self.limit };
        let mut entries = Vec::new();
        for name in names.iter().take(shown) {
            let path = root.join(name);
            let stat = fs::symlink_metadata(&path)?;
            entries.push(Entry {
                name: name.to_string_lossy().into_owned(),
                path: path.to_string_lossy().into_owned(),
                kind: Kind::from(&stat),
                bytes: stat.len(),
                modified: modified(&stat)?,
            });
        }
        Ok(Listing {
            dir: root.to_string_lossy().into_owned(),
            total,
            entries,
        })
    }

    // The text form leaves out what the reader can work out (the full path) or
    // rarely needs (the date), and says so when the list was cut.
    fn text(data: &Listing) -> String {
        let total = data.total;
        if total == 0 {
            return "(empty)".to_string();
        }
        let line = |entry: &Entry| match entry.kind {
            Kind::Dir => format!("{}/", entry.name),
            Kind::Link => format!("{}@", entry.name),
            _ => format!("{} {}", entry.name, size(entry.bytes)),
        };
        let mut lines: Vec<String> = data.entries.iter().map(line).collect();
        let hidden = total - data.entries.len();
        if hidden > 0 {
            lines.push(format!("({hidden} more; --limit 0 shows all {total})"));
        }
        lines.join("\n")
    }
}

#[cfg(test)]
mod tests {
    use std::time::{Duration, UNIX_EPOCH};

    use super::*;

    /// A folder with a.txt (5 bytes), big.bin (2048) and an empty sub/.
    struct Folder(PathBuf);

    impl Folder {
        fn new(test: &str) -> Self {
            let id = std::process::id();
            let dir = std::env::temp_dir().join(format!("list-{test}-{id}"));
            fs::create_dir_all(dir.join("sub")).unwrap();
            fs::write(dir.join("a.txt"), "hello").unwrap();
            fs::write(dir.join("big.bin"), [0; 2048]).unwrap();
            Self(dir)
        }

        fn list(&self, below: &str, limit: usize) -> Listing {
            let dir = self.0.join(below);
            List { dir, limit }.run().unwrap()
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn prints_one_short_line_per_entry() {
        let folder = Folder::new("lines");
        let text = "a.txt 5B\nbig.bin 2.0K\nsub/";
        assert_eq!(List::text(&folder.list("", 50)), text);
        assert_eq!(List::text(&folder.list("", 0)), text);
        assert_eq!(List::text(&folder.list("sub", 50)), "(empty)");
    }

    #[test]
    fn says_how_many_entries_the_limit_left_out() {
        let folder = Folder::new("limit");
        let text = "a.txt 5B\n(2 more; --limit 0 shows all 3)";
        assert_eq!(List::text(&folder.list("", 1)), text);
    }

    #[test]
    fn gives_absolute_paths_and_utc_milliseconds() {
        let folder = Folder::new("json");
        let file = fs::File::options()
            .write(true)
            .open(folder.0.join("a.txt"))
            .unwrap();
        file.set_modified(UNIX_EPOCH + Duration::new(1_700_000_000, 123_600_000))
            .unwrap();
        let data = folder.list("sub/..", 1);
        assert_eq!(data.dir, folder.0.to_string_lossy());
        assert_eq!(data.entries[0].modified, "2023-11-14T22:13:20.124Z");
    }

    #[test]
    fn rounds_half_up() {
        for (bytes, text) in [
            (1023, "1023B"),
            (1280, "1.3K"),
            (1_048_575, "1024.0K"),
            (1_310_720, "1.3M"),
        ] {
            assert_eq!(size(bytes), text);
        }
    }
}
