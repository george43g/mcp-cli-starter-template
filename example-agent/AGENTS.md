# example-agent: agent instructions

> **Status: DRAFT.** The onboarder fills this in.

## What this agent is for

<One paragraph. Quote George's words with their date.>

## Authority

- May: <what this agent decides or writes>.
- May not: <what it must ask for>.
- Writes only in this repository.

## Identity

- Home is this repository. Bus name and inbox: `example-agent`, `ag-in-example-agent`.
- Items live in this repository's ledger. `.claude/settings.json` sets `ITEMLOG_AGENT` and `BUS_AGENT`, and points memory at `memory/`.
- This file names capabilities, never one tool's commands. Tool, model and host live in the launch file.

## Read first

1. This file.
2. The handoff: `docs/HANDOFF.md`.
