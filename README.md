# TRP2 Week 1 — The Routed Harness

A model-routing plugin for the Pi coding agent (`@earendil-works/pi-coding-agent`).
It decides, call by call and sub-task by sub-task, which model and reasoning effort handles the next piece of work,
and it is evaluated on held-out SWE-rebench tasks run through Harbor.

> Status: work in progress (interim stage). Sections marked TODO are not done yet.

## Repository layout

| Path | What it holds |
|---|---|
| `interim/world/` | Sim Hours world and scenario files (interim submission) |
| `interim/ADMISSION.md` | Admission result for each scenario (TODO) |
| `interim/SOURCES.md` | Where each scenario's mechanism is documented or observed (TODO) |
| `PREDICTIONS.md` | Probability per scenario, with reasons (TODO) |
| `notes/` | My working notes (not graded) |

## Versions (pinned)

| Component | Version |
|---|---|
| Pi (`@earendil-works/pi-coding-agent`) | TODO — pinned in Phase 2 |
| Harbor | TODO |
| Harbor agent adapter for Pi | TODO |

## Install

TODO — one command that installs the plugin into the pinned Pi version.

## Run

TODO — one command that runs a configuration (A, B or Best) through Harbor on a list of task ids.

## Safety

Pi runs only inside a Docker container. Only the one model API key it needs is passed in. Keys live in `.env` (never committed); see `.env.example`.

## Credits

TODO — any forked code (for example pi-jev-router) is credited here, with my own parts marked.
