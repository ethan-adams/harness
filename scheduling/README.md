# Scheduling: nightly autonomous batch

`bin/nightly` runs `claude -p "/batch 5"` in this repo and appends the output to
`logs/<date>.log`. Check prerequisites any time with `bin/nightly --dry-run`.

## Enable (opt in)

The plist is a template. Fill in your paths and load it from the repo root:

```sh
sed -e "s|__HARNESS_DIR__|$PWD|g" -e "s|__HOME__|$HOME|g" \
  scheduling/com.ethanadams.harness.nightly.plist \
  > ~/Library/LaunchAgents/com.ethanadams.harness.nightly.plist \
  && launchctl load ~/Library/LaunchAgents/com.ethanadams.harness.nightly.plist
```

Disable: `launchctl unload ~/Library/LaunchAgents/com.ethanadams.harness.nightly.plist`.

It runs at 02:30 daily (edit `StartCalendarInterval` to change). The Mac must be
awake at that time, so use `caffeinate` or a `pmset` wake schedule.

**Not enabled by default.** Unattended runs use `--permission-mode acceptEdits` plus
the allowlist in `.claude/settings.json` and the extra deny rules in
`scheduling/unattended-settings.json` (no edits to the harness itself). Logs are
created readable by the owner only. Review that permission surface once before
turning the job on. The fallback mechanism is a Claude Code scheduled cloud agent
(`/schedule`) if launchd proves flaky.
