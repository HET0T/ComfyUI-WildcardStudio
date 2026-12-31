# Wildcard Studio for ComfyUI

[![Tests](https://github.com/HET0T/ComfyUI-WildcardStudio/actions/workflows/tests.yml/badge.svg)](https://github.com/HET0T/ComfyUI-WildcardStudio/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A single ComfyUI node for searching wildcard files, writing a prompt, and building random groups that pick one option from the seed.

![Wildcard Studio](docs/banner.png)

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/het0t)

## Installation

Clone this repository into your `ComfyUI/custom_nodes` folder:

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/HET0T/ComfyUI-WildcardStudio.git
```

Restart ComfyUI, then add **Wildcard Studio** (category `text/wildcards`). No extra pip packages are required; YAML wildcard support uses the PyYAML package that ships with ComfyUI.

Tested with ComfyUI 0.45.0 and frontend 1.59.1. The node requires a ComfyUI version with DOM widget support and Python 3.10 or newer.

See [PUBLISHING.md](PUBLISHING.md) for the Comfy Registry release checklist.

## What it does

- **Searchable wildcard library** — search the selected folder's wildcards by key, path, and sample content. Select a result to preview its first lines, then insert it. Long result lists load more rows automatically as you scroll, so every match stays reachable.
- **Type and insert together** — type normal prompt text and drop wildcard chips anywhere in the prompt. Typing `__` opens an autocomplete list. Typing a complete token such as `__lens/all__` converts it into a chip automatically.
- **Random groups** — create a group, add as many wildcards and plain-text options as you like, and place the group anywhere in the prompt. Every run picks exactly one option using the node's `seed`.
- **Live resolved preview** — shows the exact prompt text that will leave the node, including which options groups rolled. `Reroll seed` picks a new seed; `Copy` copies the resolved prompt.
- **Saved prompts** — save the current prompt with its text, individual wildcard chips, and every random group (with all its options and names). Load, overwrite, rename, or delete saved prompts later; they survive page reloads in the same browser profile.
- **Manual folder selection** — nothing is scanned until you choose a folder. The built-in folder picker starts at the ComfyUI root, offers suggested wildcard folders, and lets you browse or type any path. Only the selected folder is indexed, and the choice is saved in the workflow.
- **Resizable layout** — drag any corner to resize in both directions. The panel follows the node width and height, and on narrow widths the prompt and wildcard columns stack with scrolling.

## Where it lives

| Item | Value |
| --- | --- |
| Repository | `https://github.com/HET0T/ComfyUI-WildcardStudio` |
| Install folder | `ComfyUI/custom_nodes/ComfyUI-WildcardStudio` |
| Node class | `WildcardPromptStudio` |
| Node title | `Wildcard Studio` |
| Menu category | `text/wildcards` |
| Inputs | `seed` (INT), `prompt_json` (hidden prompt data), `wildcard_folder` (hidden folder path) |
| Output | `prompt` (STRING) |

Connect `prompt` to any text encoder or prompt input.

## Quick start

1. Add **Wildcard Studio** to the workflow. No wildcard folder is selected yet, so nothing is scanned.
2. Click **Choose wildcard folder…** (or the folder button at the top of the Wildcards panel). Pick a folder from the suggestions, browse to it, or type its path and press **Go**, then press **Use this folder**.
3. Click the prompt box and type your base prompt, for example `masterpiece, `.
4. In the **Wildcards** panel on the right, search for a wildcard, for example `hair-style/all`.
5. Click the result to preview it, then press **Insert wildcard** (or double-click the result). You can also type `__hair` in the prompt and press `Enter` on a suggestion.
6. To add a random group, press **New random group**. Search for wildcards in the group editor and click **+ Add** for each one you want. The group picker lists every match — scroll its result list to load the rest, with the loaded/total count shown above it. You can also add plain-text options and give the group a name.
7. Press **Save group**. Place it at the cursor (or append it if there is no cursor position), then keep typing around it.
8. Press **Save prompt** to keep the whole prompt (text, individual wildcards, and groups). Give it a name and press **Save**. Open **Saved** later to load, overwrite, or delete it.
9. Set `seed` on the node to control the result. Click **↻ Reroll seed** to try another seed immediately.

You can write plain text without choosing a folder. Groups made only of text options also resolve without a folder. Wildcard chips and `__token__` references need a selected folder; until then they stay literal and the preview shows a warning.

![Folder picker](docs/folder-picker.png)

Click an existing group chip in the prompt to reopen the group editor.

![Random group editor](docs/group-editor.png)

## Saving and loading prompts

Press **Save prompt** in the prompt toolbar (or open **Saved** and use the form at the top of the dialog). Saved prompts keep the complete editable structure:

- all typed text,
- every individual wildcard chip,
- every random group, including its name, ID, and all wildcard and text options in order.

Loading a saved prompt replaces the editor contents with that saved structure and immediately resolves the preview again. Loading does not resolve wildcards to frozen text, so a loaded saved prompt stays fully editable and its groups continue to reroll with the seed.

- Saving under an existing name asks for confirmation before replacing it.
- Deleting asks for confirmation first.
- Saved prompts are stored in this browser profile (`localStorage`) and remain available after closing or refreshing ComfyUI. They are separate from the workflow file, which always keeps the prompt currently in the node.

![Saved prompts](docs/saved-prompts.png)

## Seed behavior

- The same `seed`, prompt document, and wildcard files always produce the same prompt.
- A group's choice depends on the seed and the group's own ID, so editing plain text elsewhere in the prompt does not change which option that group picks.
- Different seeds pick different options. With mostly two or three options, some seeds naturally land on the same one.
- Wildcards inside a group and wildcards outside groups are also chosen deterministically from the seed.
- ComfyUI's normal seed control-after-generate modes (`fixed`, `increment`, `randomize`, `decrement`) work as usual.

## Prompt editor

- Plain typing creates normal text. You can type before, between, and after wildcard/group chips — every chip keeps an editable caret slot on both sides. Click just before or after a chip (or anywhere in the empty space next to it) and start typing.
- `Enter` inserts a line break.
- Backspace/Delete remove chips as single units.
- Click the `×` on a chip to remove it.
- Click a group chip to edit its options.
- Type `__` to open autocomplete:
  - `↑` / `↓` move through suggestions
  - `Enter` or `Tab` inserts the highlighted wildcard
  - `Esc` closes autocomplete without inserting
- Typing a complete matching token such as `__lens/all__` inserts the wildcard chip automatically.
- Pasting text with `__wildcard__` tokens works too; those tokens are still resolved by the backend if they stay as plain text.

## Wildcard library

The node indexes **only the folder you select**, recursively. Suggestions in the folder picker point at common locations (`models/wildcards`, `user/wildcards`, and each installed node's `wildcards`, `custom_wildcards`, and `assets/wildcards` folders), but you can browse anywhere or enter any folder path.

Supported files:

- `.txt` — one choice per line. Blank lines and lines starting with `#` are ignored.
- `.yaml` / `.yml` — nested mapping keys become wildcard keys and each leaf list becomes the choice list. Example: `sets: { colors: [red, blue] }` in `palette.yaml` inside the selected folder becomes `__sets/colors__`.

Wildcard keys are relative to the selected folder: lowercased, spaces replaced with `-`, and backslashes replaced with `/`. Selecting a different folder replaces the library immediately. The selected path is stored in the hidden `wildcard_folder` widget, so it is saved with the workflow and used during execution.

Press **↻** in the node header after adding or editing wildcard files outside the UI to rescan the selected folder. Use the folder button above the search box to change folders at any time.

## Raw syntax

The resolver understands both chips and plain text:

- `__some/key__` expands that wildcard.
- `{red | blue | green}` picks one alternative using the seed. This is useful inside wildcard files from other collections.
- Nested references are expanded recursively with a depth limit and cycle detection.

If a wildcard cannot be found, it stays as literal text and the preview shows a warning instead of silently dropping it.

## Stored prompt format

The hidden `prompt_json` widget stores a small versioned document:

```json
{
  "version": 1,
  "sequence": [
    {"type": "text", "text": "masterpiece, "},
    {"type": "wildcard", "key": "hair-style/all"},
    {"type": "text", "text": ", "},
    {
      "type": "group",
      "id": "g-abc123",
      "name": "shot",
      "options": [
        {"type": "wildcard", "key": "lens/all"},
        {"type": "text", "text": "wide shot"}
      ]
    }
  ]
}
```

Plain text passed as `prompt_json` is also accepted and treated as a raw prompt. The selected folder is stored separately in the hidden `wildcard_folder` widget.

## HTTP endpoints

The node registers these ComfyUI routes for the UI:

- `GET /wildcard_studio/folders?path=...` — lists subfolders, direct wildcard files, and suggested wildcard folders for the folder picker.
- `GET /wildcard_studio/library?folder=...` — returns the index for the selected folder (`&refresh=1` rescans it).
- `GET /wildcard_studio/preview?folder=...&key=...` — returns the line/choice preview for one wildcard in the selected folder.
- `POST /wildcard_studio/resolve` — resolves `{ "prompt_json": "...", "seed": 0, "folder": "..." }` and returns `prompt`, `warnings`, and `selections`. With an empty folder, plain text still resolves and wildcard tokens remain literal with warnings.

The preview and the executed node use the same resolver.

## Development

Run the backend unit tests (requires Python 3.10+ and PyYAML):

```bash
python3 -m pip install pyyaml
python3 -m unittest discover -s tests
```

Check the frontend modules for syntax errors with Node.js:

```bash
node --check web/wildcard_studio.js
node --check web/core.js
```

The GitHub Actions workflow in `.github/workflows/tests.yml` runs these checks on every push and pull request.

## License

MIT — see [LICENSE](LICENSE).
