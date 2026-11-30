# Local checks, same as CI. Needs uv, node, and zsh. No network after the first run.
PYTHON ?= uv run --no-project --python 3.12 python
SHELLCHECK ?= uvx --from shellcheck-py==0.10.0.1 shellcheck
NODE ?= env -u NODE_OPTIONS node

.PHONY: check lint test

check: lint test

lint:
	$(SHELLCHECK) bin/codex-review
	zsh -n bin/nightly
	$(PYTHON) -c "import ast, sys; ast.parse(open(sys.argv[1]).read(), sys.argv[1])" bin/queue
	$(PYTHON) -c "import plistlib, sys; [plistlib.load(open(p, 'rb')) for p in sys.argv[1:]]" scheduling/*.plist

test:
	$(PYTHON) -m unittest discover -s tests -p 'test_*.py'
	$(NODE) --test tests/review-gate.test.mjs
