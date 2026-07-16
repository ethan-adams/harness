# Scheduling — nightly autonomous batch

`bin/nightly` runs `claude -p "/batch 5"` in this repo and logs to `logs/`.
Verify prerequisites anytime with `bin/nightly --dry-run`.

## Enable (one command, Ethan's call)

```sh
cp scheduling/com.ethanadams.harness.nightly.plist ~/Library/LaunchAgents/ \
  && launchctl load ~/Library/LaunchAgents/com.ethanadams.harness.nightly.plist
```

Disable: `launchctl unload ~/Library/LaunchAgents/com.ethanadams.harness.nightly.plist`.
Runs at 02:30 daily (edit `StartCalendarInterval` to change). Mac must be awake —
either let `caffeinate`/Amphetamine handle it or add a `pmset` wake schedule.

**Deliberately not auto-enabled.** Unattended runs execute with `acceptEdits` and an
allowlist in `.claude/settings.json`; Ethan should bless that permission surface once
before turning it on. Alternative mechanism (fallback per PLAN.md): Claude Code
scheduled cloud agents via `/schedule` — revisit if launchd proves flaky.
