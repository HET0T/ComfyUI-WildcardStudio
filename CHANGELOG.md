# Changelog

All notable changes to Wildcard Studio are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-30

Initial release.

### Added

- **Wildcard Studio** ComfyUI node (`WildcardPromptStudio`, category `text/wildcards`).
- Manual wildcard folder picker with suggested folders, directory browsing, and path entry.
- Recursive indexing of `.txt`, `.yaml`, and `.yml` wildcards from the selected folder only.
- Search across wildcard keys, paths, and sample content, with previews and full-list lazy loading.
- Inline prompt editor with wildcard chips, autocomplete on `__`, raw `__wildcard__` conversion, and typing before, between, and after chips.
- Random groups with multiple wildcard and text options, named groups, deterministic seed-based selection, and `Reroll seed`.
- Live resolved prompt preview with rolled group choices, unresolved-wildcard warnings, and copy support.
- Saved prompts in browser storage that keep text, individual wildcards, and groups intact across page reloads.
- Resizable node layout that follows the ComfyUI node width and height.
- Backend unit tests and a GitHub Actions test workflow.
- Comfy Registry metadata, icon, banner, MIT license, and publishing guide.
