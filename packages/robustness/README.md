# @george43g/robustness

Reusable lifecycle and resilience primitives for local Node.js MCP servers,
CLIs, and TUIs.

The package includes:

- Configurable watchdogs for event-loop lag, memory growth, RSS limits, and
  quiet uptime restarts — self-killing by default, or observe-only via an
  `onBreach` hook the consumer owns.
- Graceful shutdown controllers with cleanup registration, signal handling,
  stdin EOF detection, and orphan detection.
- Structured logging with redaction on by default, performance spans, health
  snapshots, retry, timeout, and token-bucket helpers.
- Environment parsing helpers.

## Install

```sh
pnpm add @george43g/robustness
```

Node.js 24 or later and ESM are required.

## Basic MCP lifecycle

```ts
import {
  installShutdownHandlers,
  installWatchdog,
  noteActivity,
} from "@george43g/robustness";

installShutdownHandlers();
installWatchdog();

// Call from each successful or attempted tool dispatch.
noteActivity();
```

`installShutdownHandlers` and `installWatchdog` both accept options and apply
them **in place**. Cleanups already registered, memory-sample subscribers, and
accumulated watchdog state all survive, and repeated calls merge rather than
replace — so configuring after mounting a TUI is safe, and call order does not
change behaviour.

The convenience API reads `MCP_*` environment variables. For a product-specific
namespace or different TUI policy, create isolated controllers:

```ts
import {
  createShutdownController,
  createWatchdog,
} from "@george43g/robustness";

const shutdown = createShutdownController({
  exitOnUncaughtException: false,
  exitOnUnhandledRejection: false,
  onDiagnostic: ({ level, event, data }) => {
    // Forward to the application's logger.
  },
});

const watchdog = createWatchdog({
  envPrefix: "MY_TOOL",
  idleRestart: false,
  memoryGrowthMinMb: 25,
  shutdownController: shutdown,
});

shutdown.installHandlers();
watchdog.install();
```

Call `dispose()` on isolated controllers when embedding them in another process
or when a test finishes. Timers are unreferenced and do not keep the process
alive.

Three defaults to know:

- **Diagnostics are never silent.** When `onDiagnostic` is not wired, a default
  sink logs every lifecycle event via the package logger and writes error-level
  events (uncaught exceptions, cleanup timeouts) to stderr synchronously.
  Installing an `uncaughtException` listener suppresses Node's own report, so
  without this an unwired consumer would lose the crash trail entirely. Pass a
  no-op `onDiagnostic` to silence diagnostics deliberately.
- **Unhandled rejections exit by default** (`exitOnUnhandledRejection: true`,
  exit code 70), matching Node's own fatal-by-default semantics — which merely
  observing the event would otherwise suppress process-wide. Long-running
  interactive TUIs disable it alongside `exitOnUncaughtException`.
- **The idle restart is off** (since 0.15.0; it was on before). It kills a
  healthy process after a long quiet uptime, which helps only where something
  starts it again: launchd `KeepAlive`, the template's dev proxy. An
  interactive Claude Code session does not restart an exited stdio server; it
  marks it failed until someone picks Reconnect in `/mcp`
  (code.claude.com/docs/en/mcp). Turn it on with `idleRestart: true`, or with
  `MCP_IDLE_RESTART=1` (any of `1`, `true`, `yes`, `on`) where you cannot
  change the code. An explicit option wins over the env.

### Cleanup ordering — register write-once cleanups LAST

Cleanups run in registration order in an async pass, **and** the `exit` listener
sweeps the whole registry synchronously. That second pass is a guarantee, not an
accident: a cleanup still runs when an earlier one hangs and trips the force-exit
timer.

The corollary bites anything that writes a line. A stalled `runCleanup` never
reaches `registry.clear()`, so a cleanup the async pass *did* reach runs a second
time in the sweep:

| registered | a later cleanup hangs | all cleanups clean |
|---|---|---|
| first | **2 invocations** | 1 |
| last | 1 | 1 |

Registering write-once cleanups **last** puts them where the sweep is their only
invocation. But last is not a position you can hold: anything that registers a
cleanup at **runtime** lands after yours — a lazily armed watcher inside a tool
handler, or an ink component registering on mount (tui-kit's `FullScreenInk`
does exactly that). In that shape "last" is unstable by construction.

**So make write-once cleanups idempotent. Ordering alone cannot protect them
once registration is dynamic:**

```ts
let written = false;
registerCleanup(() => {
  if (written) return;
  written = true;
  logShutdown(getShutdownCause());
});
```

Measured: marker registered last, then a runtime registration that hangs — two
lines unguarded, one guarded. The ordering advice tells you when it bites; the
guard removes the precondition.

### Why the process is shutting down

A final shutdown log line is far more useful when it names the cause. Without
one, a user quit, a supervisor `SIGTERM`, a watchdog self-kill and an uncaught
exception all produce an identical last line.

```ts
import { getShutdownCause, registerCleanup } from "@george43g/robustness";

registerCleanup(() => {
  log.info("shutdown", { reason: getShutdownCause(), uptime_s: uptime() });
});
// → {"msg":"shutdown","data":{"reason":"signal:SIGTERM","uptime_s":8}}
```

Recorded automatically: `signal:<NAME>`, `uncaught_exception`,
`unhandled_rejection`, `stdin_eof`, `orphaned`, and `watchdog:<reason>` when the
watchdog initiates the kill. Anything else is `"normal"`. Name your own causes
with `noteShutdownCause("user_quit")` before calling `shutdown()`.

**A cause is only recorded when the event actually initiates the shutdown.** If
you run with `exitOnUncaughtException: false` or `exitOnUnhandledRejection:
false` — as a long-running TUI should — an error the process *survives* is not
the cause of an exit six hours later. The `uncaught_exception` /
`unhandled_rejection` diagnostic still fires unconditionally; that is the channel
for "this process survived an error", and the cause is not. Fixed in 0.8.1;
in 0.8.0 a survived error was recorded permanently and first-writer-wins then
masked the real cause.

**First writer wins.** The initiating cause beats the follow-on events it
triggers — a watchdog kill that escalates to a signal still reports
`watchdog:event_loop_blocked`, not `signal:SIGTERM`. Last-writer-wins would make
a postmortem's first line name the symptom rather than the cause.

`stdin_eof` and `orphaned` are also **newly emitted as diagnostics**. Both paths
previously shut the process down without emitting anything at all, so a consumer
sink observed a shutdown with no event to attribute it to. If you match on
diagnostic events, expect these two.

## Logging

The logger keeps an in-memory ring buffer (last 500 lines) and appends NDJSON
to `MCP_LOG_DIR` (default `$TMPDIR/<prefix>/`, 10MB rotation) for post-mortem
analysis.

- **Redaction is ON by default**: phone numbers become `…NNNN` and
  secret-shaped strings (API keys, tokens) become `[redacted]` in every sink —
  ring buffer, file, and stderr mirror. Opt out with `MCP_LOG_REDACT=0` or
  `setLogRedaction(false)`. The underlying `redactString`/`redactValue` are
  exported for redacting your own payloads before they reach any boundary.
- **Emails are NOT redacted by default (new in 0.12.0)** — `redactEmail()` for
  known boundaries, `MCP_LOG_REDACT_EMAILS=1` for the global rule. The default
  is a measurement, not caution; see below.
- **File output is opt-out**: `MCP_LOG_TO_FILE=0` or `setFileLogging(false)`
  for bins whose end users should not accumulate `$TMPDIR` logs by default.
- **Stderr mirror**: `setStderrMirror(true)` mirrors info/warn/error (never
  perf spans) to stderr, so an MCP host's connection log surfaces them. Enable
  it from a stdio entrypoint only — never in a process that renders a TUI.
- **`writeStderrLine(line)`** writes to fd 2 synchronously and never throws:
  the line survives even if the process dies microseconds later, which is what
  makes startup crashes visible in a host's log.
- **Level threshold**: `setLogLevel(level)` or `MCP_LOG_LEVEL` gates
  `debug | info | warn | error | silent`. The default is `debug` — everything
  emits, which is what this logger did before the gate existed, so upgrading
  changes nothing. `perf` spans rank with `info`: `warn` and above drop them.
- **`getFileLogLines(tail, { preferPid })`** prefers the current process's log
  file, falling back to newest. "Newest file" returns the *other* process's log
  whenever two instances share a machine — an MCP server plus a TUI, or a
  respawned host.
- **Old files are reaped (new in 0.11.0)** — `MCP_LOG_KEEP_FILES`, default 5.
  See below; before 0.11.0 rotation bounded file size and nothing bounded disk.

Programmatic setters beat their env knobs; all are read at call time, so flags
parsed into `process.env` after import still take effect. That claim was not
quite true before 0.6.0: `MCP_LOG_PREFIX` was read once at module load, so the
`--log-prefix` flag set the variable and changed nothing.

### Email redaction is opt-in, and the default is a measurement (new in 0.12.0)

A redaction rule has to be **unanchored** to find addresses inside prose — and
unanchored, an email pattern matches far more than mail. Against realistic log
lines, five of six matches are not addresses:

```
"sending to george.x@gmail.com failed"     → george.x@gmail.com          ← the only true positive
"clone git@github.com:george43g/x.git"     → the whole clone URL
"resolved lodash@4.17.21 from registry"    → lodash@4.17.21
"specifier @george43g/robustness@0.11.0"   → george43g/robustness@0.11.0
"postgres://svc@db.internal.corp/main"     → the whole URL
```

The phone rule earns default-on because `+` then 7–15 digits is unambiguous.
`x@y.z` is also the shape of a **version specifier** and an **SSH remote**, so a
default-on rule would corrupt every consumer's logs to protect the ones that
handle mail. An exclusion list was considered and rejected — `git@`,
`scheme://user@host`, `name@semver` already show it is a treadmill.

**So apply it where you know there are addresses:**

```ts
import { redactEmail } from "@george43g/robustness";

logger.error("send_failed", { to: redactEmail(recipient) });
// george.x@gmail.com → g…@gmail.com
```

Or turn on the global rule with `MCP_LOG_REDACT_EMAILS=1` /
`setEmailRedaction(true)` if your logs are mostly mail and mostly not specifiers.

**The mask keeps the first character and the whole domain**, and hides the local
part entirely at 2 characters or fewer. It is deliberately not the `lastFour`
shape: `lastFour` shows 4 of a phone's 7–15 digits and can never disclose the
whole number, but first+last of a two-character local part *is* the whole local
part — `al@x.com` → `a…l@x.com` discloses the address it was asked to hide. The
domain is preserved because it is the half that makes a line diagnostic and
rarely the half that identifies a person.

### Coverage is printed, not implied

Opt-in coverage is a false-confidence hazard: "redaction is on" would otherwise
silently imply emails too. So `logStartup()` carries what is actually covered,
and `redactionCoverage()` returns it:

```json
{"msg":"startup","data":{"pid":123,"redact":{"phones":true,"secrets":true,"emails":false}}}
```

This exists because of a measured failure, not a hypothetical one: **two
consumer sessions independently concluded their apps had not adopted phone
redaction, inferring it from a missing import** — the default-on design had been
doing the work all along, and the silence read as absence. Absence should be a
printed `false`, not an unasked question.

### Rotation bounds file size; `pruneLogs` bounds DISK (new in 0.11.0)

Rotation opens a new file at `MCP_LOG_MAX_BYTES`. Until 0.11.0 nothing ever
deleted the old one, so a long-lived server accumulated 10MB files forever. On
the HTTP transport that happened silently — it deliberately does not mirror to
stderr (stray stderr garbles a TUI), so the files piled up in `$TMPDIR` where
nobody was watching.

`ensureLogFile()` now calls `pruneLogs()` whenever it opens a file: on rotation,
and on the FIRST open, which is what reaps whatever previous runs left behind.

```ts
import { pruneLogs } from "@george43g/robustness";

pruneLogs();              // the configured dir, MCP_LOG_KEEP_FILES (default 5)
pruneLogs(dir, 10);       // or explicitly, e.g. from a maintenance command
```

**A file count, not a byte budget, deliberately.** Rotation already caps every
file at `MCP_LOG_MAX_BYTES`, so `keep x maxBytes` *is* the byte budget — ~50MB
at the defaults — and a count needs no `stat()` call per file.

**A live process's open file is never deleted.** One directory is shared by
every instance with the same prefix, so a plain newest-N prune would destroy a
running peer's log. It would not even crash the peer — `appendFileSync` reopens
by path — it would silently lose its history, which is worse. Only the newest
file per live pid is protected; that process's own rotated files are reapable.
The effective cap is therefore `keep` + one file per live instance.

Ordering is by the **timestamp** segment of the filename, not the whole name: a
plain reverse-lexical sort orders by pid first, so `mcp-9999-<old>` would sort
ahead of `mcp-101-<new>` and "newest" would mean "highest pid". `getFileLogLines`
shared that flaw in its fallback branch and is fixed in the same release.

### `_resetForTests()` also resets the prefixes (changed in 0.6.0)

`_resetForTests()` now clears `logFilePrefixOverride`, `envPrefix` and
`logLevelOverride` alongside the buffers. That fixed a real isolation leak — one
test's `setLogEnvPrefix` used to pin the prefix for every later test in the same
process — but it shipped without being called out, so it is worth stating
plainly: **if you call it in `beforeEach`, your logger configuration is gone from
that point on** and the logger falls back to `MCP_`.

Reconfigure after resetting rather than only at suite start:

```ts
function configureKitLogger() {
  setLogEnvPrefix("MYAPP");
  setFileLogging(false);
}

beforeEach(() => {
  _resetForTests();
  configureKitLogger(); // without this the prefix silently reverts to MCP_
});
```

## Observing a breach instead of killing it

By default every breach the watchdog detects kills the process: it records a
kill reason, attributes the shutdown cause, logs `watchdog_kill: <reason>`, arms
a 5s force-exit net and calls `shutdown(1)`. That is right for an unattended
MCP server and wrong for a long-lived interactive process that would rather
know about a breach than be restarted by one.

`onBreach` lets the consumer decide, per breach:

```ts
import { createWatchdog, type WatchdogBreach } from "@george43g/robustness";

const watchdog = createWatchdog({
  onBreach: ({ reason, data }: WatchdogBreach) => {
    metrics.increment(`watchdog.breach.${reason}`, data);
    // Tolerate memory pressure, still self-kill on a wedged event loop.
    return reason === "rss_exceeded" ? "observe" : "kill";
  },
});
```

`reason` is one of `event_loop_blocked`, `event_loop_sustained_lag`,
`rss_exceeded`, `memory_leak_suspected`, `idle_restart`. `data` is the same
payload the `watchdog_kill` diagnostic carries.

**Nothing changes unless you return `"observe"`.** Returning `"kill"`, returning
nothing at all, or throwing from the hook each leave the kill path exactly as it
was — a hook that crashes must not be able to switch the watchdog off, so a
throw is logged as `watchdog_breach_handler_failed` and the kill proceeds.

An observed breach still logs. It emits `watchdog_breach_observed: <reason>` at
`warn`, with the same data, and does none of the four things a kill does — no
`killReason`, no shutdown cause, no force-exit timer, no `shutdown()`:

```
[warn] watchdog_breach_observed: rss_exceeded {"rss_mb":82.3,"threshold_mb":1}
```

The event name is deliberately not `watchdog_kill`, so a log scraper keyed on
the kill line never sees a kill that did not happen.

**An observed breach re-fires on every subsequent sample that still breaches** —
every 5s for the event loop, every `memorySampleMs` for memory. It is not
latched, because the sampler interval is already the rate limit and a latched
hook makes "kill on the third consecutive breach" impossible to write without
rebuilding the sampler's timing. The one thing suppressed on the observe path is
the `rss_kill_heap_forensics` dump: full heap statistics plus every heap space,
every 60s forever, is not a payload to emit for a condition you have chosen to
tolerate.

The hook is synchronous. The verdict is needed before the sampler can act, so
there is nothing useful to do with a pending promise; feed a queue from the
hook if the reaction is slow.

### Starvation is not a stall (new in 0.13.0)

`event_loop_sustained_lag` used to kill on event-loop lag alone. **Lag alone
cannot tell "my code blocked the loop" from "the OS didn't schedule me"** — from
inside the process the delay histograms are identical.

On a loaded host that made the watchdog a **positive feedback loop**: kill →
respawn → module loading burns CPU → more processes cross the threshold. Two
consumers measured it independently on one machine, each self-killing ~130 times
while at a **0.57% duty cycle**.

The discriminator is CPU consumed during the lag window, with host load as the
tiebreak for the one branch CPU cannot resolve:

| lag sustained | CPU in window | host | verdict | action |
|---|---|---|---|---|
| yes | **high** | any | spinning on its own work | **kill** |
| yes | low | **saturated** | starved by the host | **observe** — logs `event_loop_starved_not_killed` |
| yes | low | idle | blocked in a sync syscall | **kill** |

The third row is why duty cycle alone is not enough: a synchronous syscall
waiting on IPC parks the thread **off-CPU while the loop is fully stopped**. A
pure duty-cycle test reads that as "starved, don't kill" and leaves the process
wedged forever — the exact failure the watchdog exists to catch.

**`event_loop_blocked` is classified too, since 0.14.0 — but only DEFERRED.**

0.13.0 excluded the hard path deliberately, on 223 real starvation samples whose
worst reached 7646ms and never crossed 10s. **That reasoning was falsified**, and
the session that supplied the data had flagged the exact limit: one machine at
~5x oversubscription, unable to speak for a busier host. `up-bank-mcp` then
measured an **11567ms sample at load 58** on a live service and it was killed. At
load 58 an 11.5s stall is starvation with *more* confidence, not less — so the
spike path was reintroducing the feedback loop at a higher threshold rather than
not at all.

**What makes downgrading the hard path safe is the bound, not the
classification.** A starved verdict on `event_loop_blocked` *defers* the kill; it
never cancels it. After `starvationMaxConsecutive` consecutive deferrals
(default 5) the watchdog kills regardless of what the CPU says, because a process
that has not run for that long is not serving anyone. Worst case a genuine wedge
hides for `starvationMaxConsecutive × eventLoopSampleMs` — 25s by default — and
the counter resets on any non-breaching sample.

Two diagnostics make the state visible: `event_loop_blocked_starved_deferring_kill`
while under the bound, and `event_loop_blocked_starved_limit_reached` when it
fires anyway.

**⚠️ Upgrading from 0.13.0: if you have a test that drives the hard path and
asserts a kill, inject `hostLoadReader`.** A test process is low-CPU by nature, so
on a loaded CI host it lands in the starved quadrant and the kill is deferred —
which presents as flake rather than as a deliberate behaviour change. This
package's own suite hit exactly that; the fix is one line
(`hostLoadReader: () => 0` for an idle host).

**`watchdog_installed` now names the classifier** (`starvation_aware`, plus the
three thresholds). Before 0.14.0 that line was byte-identical between 0.12.0 and
0.13.0 despite a behaviour change, and a consumer nearly recorded the starvation
fix as not-live because the only way to tell was to grep `node_modules`.

**Tuning.** `starvationDutyCycle` defaults to **0.05**. Four measurements across
two very different machines:

| condition | duty cycle | where |
|---|---|---|
| off-CPU park (`Atomics.wait`) | 0.01% | darwin/arm64, load ~24 |
| starved, real incident | 0.57% | darwin/arm64, load ~24 |
| busy-spin | 74% | darwin/arm64, load ~24 |
| busy-spin | **16.7%** | shared 2-core CI runner |

That last row is why the default is 0.05 and not 0.15 — it was found by this
package's own test failing in CI. **A real spin can land at 17%**, which a 0.15
threshold clears by only ~10%. Misclassifying a *wedge* as starvation is the
dangerous direction (the process is never recycled and a hung server survives),
so the threshold belongs near the starved cluster, not near the spinning one. At
0.05 the margins are ~9x above the real starvation sample and ~3x below the worst
observed spin. `starvationHostLoad` defaults to `1.0` (loadavg ÷ cores).

> **0.14.0 shipped 0.15 here, against everything this section says.** The code
> literal predated the CI measurement and nothing asserted the value — the
> self-evidencing test checked that `watchdog_installed` *carried* a
> `starvation_duty_cycle`, not what it was. A consumer reading their live log
> line against the release note caught the disagreement. 0.14.1 corrects the
> default to the documented 0.05, and the test now pins the exact values. If
> you deployed 0.14.0 and (improbably) want its wider starved window back, set
> `STARVATION_DUTY_CYCLE=0.15` — but read the table first; the wide window is
> the wedge-survives direction.

**Two platform caveats, both degrading toward today's behaviour (kill):**

- **Windows** returns `[0, 0, 0]` from `os.loadavg()`, so the host always reads as
  idle and this feature does nothing there.
- **Containers**: `os.cpus().length` reports HOST cores, not a cgroup quota, so a
  1-CPU container on a 64-core box understates its own saturation. Pass
  `hostLoadReader` if you know your real quota.

Both readers are injectable (`cpuUsageReader`, `hostLoadReader`) so the matrix is
testable without depending on real host load — which matters more than it looks,
since a test process on a loaded CI host sits in the starved quadrant itself.

## Watchdog state

`readWatchdogState()` returns the live watchdog state — event-loop percentiles,
memory, idle timers, and `killReason`.

**`rssMb`/`heapMb` are populated from the moment the process starts.** The memory
sampler only runs every `memorySampleMs` (default 60s), but consumers poll far
faster — dev panels every few seconds, health endpoints on demand — so both
figures used to read `0` until the first sample landed. A freshly started process
reported using no memory during exactly the window someone debugging a startup
problem is watching. They are now read live on access before the first sample, at
the cost of one `process.memoryUsage()` call.

`memorySampled` tells the two apart when it matters:

```ts
const { rssMb, heapMb, memorySampled } = readWatchdogState();
// memorySampled === false → a live reading taken just now
// memorySampled === true  → the value the sampler last recorded
```

The same fill-in applies to the `MCP_WATCHDOG_STATE_PATH` snapshot, which the
event-loop sampler writes every 5s — twelve times before the first memory sample.

### Testing health branches from a consumer (added in 0.10.0)

`snapshotHealth` takes the watchdog state as an optional second parameter:

```ts
snapshotHealth(counters: HealthCounters, state?: WatchdogState): HealthSnapshot
```

Omit it and nothing changes — it defaults to `readWatchdogState()`.

It exists because the default made the degraded/unhealthy branches
**unreachable from a consumer's test suite**. `health.ts` reads watchdog state
through a package-internal relative import, and vitest externalizes
`node_modules`, so neither `vi.mock("@george43g/robustness")` nor mocking the
subpath file intercepts it. Driving those branches meant `deps.inline` surgery
in every consumer, or not testing them.

Pass the state explicitly and the barrel import becomes your mock seam:

```ts
const snap = snapshotHealth(counters, { ...readWatchdogState(), killReason: "rss_exceeded" });
snap.status; // "unhealthy" — the 503 branch an HTTP /health test needs
```

Note this replaces an escape hatch that is deliberately gone:
`readWatchdogState()` returns a **copy**, so mutating its result no longer
steers the live snapshot.

## Rate limiting

`TokenBucket` offers a blocking and a non-blocking take:

```ts
await bucket.acquire();                     // waits until tokens are free
const { ok, retryMs } = bucket.tryAcquire(); // answers now
if (!ok) throw new Error(`rate limit hit. Retry in ${retryMs}ms`);
```

`tryAcquire` exists for call sites that must answer immediately — an MCP tool
that should fail fast with a retry hint rather than silently stalling the client
for seconds.

- **`retryMs` is sufficient, not merely positive.** Waiting exactly that long
  makes the next call for the same `n` succeed.
- **rps=0 differs between the two.** `acquire` treats it as "limiter off" and
  returns without deducting. `tryAcquire` treats it as a fixed budget: the
  initial `capacity` tokens are spendable and never refill, and once drained it
  returns `{ ok: false, retryMs: 0 }` — 0 meaning *never*, so the caller decides
  rather than being handed a wait that cannot help.
- **Asking for more than `capacity` throws** on both, while the limiter is
  active. Refill caps at `capacity`, so such a request can never be granted;
  before 0.7.0 `acquire` spun on it forever.

## Environment variables

With the default `envPrefix: "MCP"`:

- `MCP_EVENT_LOOP_SAMPLE_MS`
- `MCP_EVENT_LOOP_WARN_MS`
- `MCP_EVENT_LOOP_KILL_MS`
- `MCP_EVENT_LOOP_SUSTAINED_MS`
- `MCP_EVENT_LOOP_SUSTAINED_SAMPLES`
- `MCP_MEMORY_SAMPLE_MS`
- `MCP_MAX_RSS_MB`
- `MCP_HEAP_GROWTH_SAMPLES`
- `MCP_HEAP_GROWTH_MIN_MB`
- `MCP_IDLE_RESTART` (off unless set; an explicit `idleRestart` wins)
- `MCP_RESTART_AFTER_MS`
- `MCP_RESTART_QUIET_MS`
- `MCP_IDLE_CHECK_MS`
- `MCP_WATCHDOG_STATE_PATH`

Changing `envPrefix` changes the prefix for all of these variables.

The logger reads its own knobs, and takes its own prefix via
`setLogEnvPrefix(prefix)` — the logger's and the watchdog's prefixes are set
independently:

- `MCP_LOG_DIR`, `MCP_LOG_PREFIX`
- `MCP_LOG_LEVEL`
- `MCP_LOG_TO_FILE`, `MCP_LOG_REDACT`
- `MCP_LOG_RING_SIZE`, `MCP_LOG_MAX_BYTES`, `MCP_LOG_KEEP_FILES`
- `MCP_LOG_REDACT`, `MCP_LOG_REDACT_EMAILS`
- `MCP_HEAP_WARN_MB`, `MCP_HEAP_CHECK_MS`

```ts
setLogEnvPrefix("IMSG"); // now reads IMSG_LOG_DIR, IMSG_LOG_LEVEL, ...
```

An earlier version of this README stated "the logger has no `envPrefix`
option" as the contract. It has one as of 0.6.0, requested by a consumer
running this package in a non-MCP systemd service that had no business
writing `MCP_` in its unit file.

Note that `setLogEnvPrefix` and `setLogFilePrefix` are different things and
neither replaces the other: the first names environment **variables**, the
second is the slug used for the log **directory, file name and stderr tag**.

## Stability, and what your range opts you into

The package begins at `0.1.0`. Public APIs follow semantic versioning, but
minor releases in the `0.x` line may contain intentional breaking changes.
Use a pinned version when lifecycle stability is more important than automatic
updates.

### Picking a range — the 0.x trap, both directions

**`^0.9.0` locks the MINOR.** It resolves `>=0.9.0 <0.10.0`, so it can never
reach `0.10.0`. Consumers here have sat a release behind while `npm view`
cheerfully reported a version they could not install. If you want additive
releases automatically, a caret on 0.x is not the range you want.

**`>=0.9.0 <1` is what this repo's own packages use** — and it is worth being
explicit about the other side of that trade, because a consumer named it:
**it opts you into the 0.x breaking-change channel on any lockfile
regeneration.** A minor here may carry an intentional break, and you will
receive it unreviewed the next time your lockfile is rebuilt.

**That range assumes you have a verification gate that would catch it.** This
repo's own consumers do: a `pnpm verify` (or equivalent) that pins exact
behaviour — exit codes, log record strings, rendered output — rather than only
typechecking. Types catch a changed signature; they do not catch a changed
`shutdown` marker string or a different exit code, and those are what a
lifecycle package can move in a minor.

If you have no such gate, **pin exactly** and upgrade deliberately. Picking
`>=0.x <1` without one is choosing automatic delivery of changes nothing on
your side is checking.

### A correct range is not enough on pnpm 11

A wide range assumes resolution can actually REACH a new publish, and on pnpm 11
that assumption is false by default.

`minimumReleaseAge` is a supply-chain guard: pnpm refuses to resolve a version
published more recently than its threshold. **Exact specifiers bypass it;
ranges do not.** pnpm 11 enables it by default. So a consumer with the right
range, on the right registry, watching the right package, still gets the old
version — `pnpm install` reports "up to date" and the natural conclusion is that
the publish failed. That misdiagnosis cost a consumer twenty minutes with the
correct range already in hand.

```yaml
# pnpm-workspace.yaml
minimumReleaseAgeExclude:
  - "@george43g/*"
```

Scope it to the packages you publish yourself. The quarantine is a good default
for the rest of the registry and worth keeping.

Reported by the gmail-cli-mcp session, who bisected it on pnpm 11.0.0 and
11.15.1. Measured here on **pnpm 10.29.3 it is OFF by default** — a
`>=0.9.0 <1` range resolves to the newest version — but the setting exists on
10.x, so adding the exclude now is forward-compatible rather than premature.

`resolutionMode` is a separate knob and, at least on 10.29.3, **does not need
setting**: it is unset, the effective default is `highest`, and a direct
`>=0.9.0 <1` dependency resolves to the newest version rather than the floor.
Verified rather than assumed, because the opposite was reported.
