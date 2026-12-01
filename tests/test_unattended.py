"""Tests for the unattended run: bin/nightly and the extra deny rules it loads.

bin/nightly runs against a stub `claude` in a temp HOME, so no model is called.
"""

import json
import os
import shutil
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
UNATTENDED = REPO / "scheduling" / "unattended-settings.json"

STUB_CLAUDE = """#!/bin/sh
printf '%s\\n' "$@" > "$HOME/claude-args"
echo "batch report"
"""


def deny_rules(path):
    return set(json.loads(path.read_text())["permissions"]["deny"])


class UnattendedSettingsTest(unittest.TestCase):
    def test_agent_cannot_edit_a_script_it_may_run_without_asking(self):
        # acceptEdits approves edits in the working directory. If the agent can also
        # run a script from there without a prompt, editing that script is arbitrary
        # shell. Every allowlisted repo script must sit under an Edit deny.
        allowed = json.loads((REPO / ".claude" / "settings.json").read_text())["permissions"]["allow"]
        scripts = [rule for rule in allowed if rule.startswith("Bash(") and "/bin/" in rule]
        self.assertTrue(scripts, "expected at least one allowlisted bin/ script")
        self.assertIn("Edit(bin/**)", deny_rules(UNATTENDED))

    def test_agent_cannot_edit_its_own_gates(self):
        # queue.toml holds the trusted author list. .claude/ holds the skills, the
        # review gate and the permission files. scheduling/ holds this deny list.
        deny = deny_rules(UNATTENDED)
        for rule in (
            "Edit(queue.toml)",
            "Edit(.claude/**)",
            "Edit(scheduling/**)",
            "Edit(CLAUDE.md)",
            "Edit(~/.claude/**)",
            "Edit(~/Library/LaunchAgents/**)",
        ):
            self.assertIn(rule, deny)


class NightlyTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.harness = self.tmp / "harness"
        (self.harness / "bin").mkdir(parents=True)
        (self.harness / "scheduling").mkdir()
        shutil.copy(REPO / "bin" / "nightly", self.harness / "bin" / "nightly")
        shutil.copy(UNATTENDED, self.harness / "scheduling" / UNATTENDED.name)
        self.home = self.tmp / "home"
        stub_dir = self.home / ".local" / "bin"
        stub_dir.mkdir(parents=True)
        stub = stub_dir / "claude"
        stub.write_text(STUB_CLAUDE)
        stub.chmod(0o755)
        self.env = {**os.environ, "HOME": str(self.home)}

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def run_nightly(self):
        old = os.umask(0o022)
        try:
            return subprocess.run(
                ["zsh", str(self.harness / "bin" / "nightly")],
                capture_output=True, text=True, env=self.env,
            )
        finally:
            os.umask(old)

    def test_run_loads_the_unattended_deny_rules(self):
        result = self.run_nightly()
        self.assertEqual(result.returncode, 0, result.stderr)
        args = (self.home / "claude-args").read_text().splitlines()
        self.assertIn("--settings", args)
        settings = Path(args[args.index("--settings") + 1])
        self.assertEqual(settings.resolve(), (self.harness / "scheduling" / UNATTENDED.name).resolve())

    def test_run_refuses_to_start_without_the_deny_rules(self):
        (self.harness / "scheduling" / UNATTENDED.name).unlink()
        result = self.run_nightly()
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse((self.home / "claude-args").exists())

    def test_logs_are_private_to_the_owner(self):
        # The log holds the whole batch report, which can quote private notes.
        result = self.run_nightly()
        self.assertEqual(result.returncode, 0, result.stderr)
        logs = self.harness / "logs"
        self.assertEqual(stat.S_IMODE(logs.stat().st_mode), 0o700)
        files = list(logs.iterdir())
        self.assertEqual(len(files), 1)
        self.assertIn("batch report", files[0].read_text())
        self.assertEqual(stat.S_IMODE(files[0].stat().st_mode), 0o600)


if __name__ == "__main__":
    unittest.main()
