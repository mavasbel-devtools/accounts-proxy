# Static evidence — Claude Code REA teardown (2026-12-22)

Target: `/opt/homebrew/Caskroom/claude-code/2.1.352/claude`, copied unchanged to the scratch observer. SHA-256 `366bea1a9845844a54b928f99fb746a1c1924c3eaceac684b9f601e7a65d5148`.

REA `inspect_artifact` returned artifact evidence `ev_3d3f3a5d2e5aba3379887a4eb54dc8c04afd7c4f38fe5f24ca2136777d4f16ca` with format `mach-o`, architecture `arm64`. Ghidra import failed with `DuplicateNameException: __TEXT __text already exists`; later REA calls were unavailable. Consequently `static-anchors.json` records raw literal offsets only: they prove bytes exist in the shipped bundle, not a JavaScript call site or control point.

Seed summary: `/v1/messages` matched at offset 79918674; `anthropic-beta` at 77835364; `metadata.user_id` no-match; `thinking`, `tool_use`, `system`, `model` each matched at their first raw literal offset. Absence is never inferred from a no-match.
