## JES-57 — 2026-11-30
- **cue:** Bumping the Go version in `go.mod` (or any pinned toolchain/runtime version).
- **lesson:** `grep -rn` the repo docs (`README.md` Prerequisites, `AGENTS.md`, deploy scripts) for the old version string and update them in the same change as `go.mod`.
- **evidence:** The PR changed only `go.mod`; `pr-reviewer` flagged `README.md:14` still saying "Go 1.22+", and it was fixed in a follow-up commit.
