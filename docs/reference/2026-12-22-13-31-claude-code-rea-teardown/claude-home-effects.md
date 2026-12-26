# Claude home effects from the refused precondition (2026-12-22 13:48)

The observer's `--no-session-persistence` still ran Claude Code startup. Before the run `~/.claude` mtime was `Dec 16 23:42:50 2026`; after it was `Dec 22 13:48:35 2026`. `find ~/.claude -type f -newermt '2026-12-22 13:47:00'` listed 392 files: 284 under `skills/synced`, 100 under `skills`, 2 under `plugins/synced`, and one each under `cache`, `plugins`, `session-env`, `.last-cleanup`, `file-history`, and `backups`. Full paths, sizes and timestamps are in `claude-home-effects.txt`.

Plan rule: files created by the run in `~/.claude` are inventoried and reported, not silently deleted. No file was deleted or edited by this session. The refused run created session-scoped starter files for session `82ef386e-1d5c-4333-b792-31c668089458` and refreshed plugin/skill sync caches.
