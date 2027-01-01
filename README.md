# Wildcard Studio for ComfyUI

Build prompts with **random groups** that choose between phrases and wildcard files. Reroll the seed, see what each group picked, and copy the final prompt or send it to a text encoder without generating a test image.

[![Tests](https://github.com/HET0T/ComfyUI-WildcardStudio/actions/workflows/tests.yml/badge.svg)](https://github.com/HET0T/ComfyUI-WildcardStudio/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

![Wildcard Studio prompt editor and wildcard browser](docs/banner.png)

[![Support Wildcard Studio on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/het0t)

[Install](#installation) · [Random groups](#random-groups) · [Use your files](#use-your-wildcard-files) · [Report an issue](https://github.com/HET0T/ComfyUI-WildcardStudio/issues)

## Installation

### Install via ComfyUI Manager

1. Open **Manager** in ComfyUI and select **Custom Nodes Manager** (or the custom nodes list).
2. Search for **Wildcard Studio** or `wildcard-studio`. Select the package by **het0t**.
3. Click **Install**, then restart ComfyUI.

If the node does not appear in the Manager search, use **Install via Git URL** if available and enter `https://github.com/HET0T/ComfyUI-WildcardStudio.git`, or follow the manual installation steps below.

### Manual installation

From the directory containing your `ComfyUI` folder, run these commands.

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/HET0T/ComfyUI-WildcardStudio.git
```

Restart ComfyUI and search for **Wildcard Studio** under `text/wildcards`. Connect the node’s `prompt` output to a text input that accepts a `STRING`, or use **Copy** to take the result elsewhere.

Requires Python 3.10+ and a ComfyUI frontend with DOM widget support. Tested with ComfyUI 0.45.0 and frontend 1.59.1. YAML support uses PyYAML, included with ComfyUI.

## Example workflow

[Download the example workflow](https://raw.githubusercontent.com/HET0T/ComfyUI-WildcardStudio/main/example_workflows/Wildcard-Studio-Example.json)

A simple text-to-image workflow demonstrating how to use Wildcard Studio with random groups and editable prompts.

## Random groups

A group marks one spot in your prompt where you want **one of several options**. Everything you type around it stays in place. Use separate groups for choices you want to combine, such as a location and a lighting style. Put choices in the same group when you want only one of them.

![Random group editor with text options and wildcard search](docs/group-editor.png)

### Create a group

1. Click in the prompt where the choice should appear, then click **New random group**.
2. Give the group an optional name, such as **Lighting**. The name helps you identify the group in the editor and preview. It stays out of the finished prompt.
3. Type a phrase and click **Add text**. Repeat for each alternative. Text-only groups work without a wildcard folder.
4. To include a wildcard, [choose a library](#use-your-wildcard-files) first. Search inside the group editor and click **+ Add** beside each file you want. You can mix text and wildcards in the same group.
5. Click **Save group**. The group appears as a single chip at the cursor. Click it again to add or remove options.

### How the roll works

The seed picks one option from each group. If it picks a phrase, that phrase goes into the prompt. If it picks a wildcard, the node then draws a choice from that wildcard.

For example, a **Lighting** group with `soft daylight` and a wildcard containing 100 lines still has just **two options**. The file gets one slot in the group, regardless of how many lines it contains.

Check **Rolled** to see which option each group picked. The preview shows the final text after wildcard expansion. Click **↻ Reroll seed** to try another combination without running the workflow.

Each group uses its own ID and the node’s seed. With the same seed and options, editing surrounding text leaves the group’s pick unchanged. A new seed can still pick the same option.

## Use your wildcard files

1. Click **Choose wildcard folder…**. Browse, pick a suggestion, or enter a path and press **Go**. Confirm with **Use this folder**.
2. Search by name, path, or sample text. Click a result to preview its contents, then double-click it or press **Insert wildcard**.
3. Type around the inserted wildcard, or type `__` anywhere in your prompt to open autocomplete.

![Choosing a wildcard library](docs/folder-picker.png)

### File formats

- **TXT** — Write one choice per line. Blank lines and lines starting with `#` are ignored. A file named `Lighting/Soft Light.txt` becomes `__lighting/soft-light__`.
- **YAML / YML** — Nested keys form the wildcard name. A list under `sets` → `colors` becomes `__sets/colors__`.

Choices can contain other wildcard references or alternatives in braces. The resolver detects cycles and limits nesting depth. Click **↻** in the node header to rescan after editing files.

### Folder access

The node indexes the folder you choose and its subfolders. You can select a linked folder directly. Recursive scans skip linked subdirectories. The workflow saves the folder path, so you may need to select a new folder on another machine.

> **Shared servers** — The picker browses the computer running ComfyUI. Anyone who can access the node’s endpoints can browse folders and preview TXT and YAML files that ComfyUI can read. On shared hosts, run ComfyUI under an account with limited file access.

## Save and reuse prompts

Click **Save prompt**, enter a name, and press **Save**. Open **Saved** to load, overwrite, or delete a prompt. Loading replaces the current editor contents and refreshes the preview. Wildcards and groups stay editable.

Saved prompts live in the current browser profile. The workflow separately stores the prompt currently in the node and its library path.

![Saved prompts dialog](docs/saved-prompts.png)

## Editor shortcuts

| Action | Shortcut |
| --- | --- |
| Open wildcard suggestions | Type `__` |
| Move through suggestions | ↑ or ↓ |
| Insert the highlighted suggestion | Enter or Tab |
| Close suggestions | Esc |
| Insert a line break outside autocomplete | Enter |
| Remove a wildcard or group | Backspace, Delete, or the × on the chip |

You can also paste prompts containing `__wildcard__` references. Drag a corner to resize the node. At narrow widths the editor and library stack vertically.

## Troubleshooting

- **A token stays visible in the preview.** Check the warning, selected folder, and spelling. Unresolved tokens stay in the output. Rescan after adding or editing files.
- **The prompt changes after each run.** Set the seed control to `fixed` to repeat a result with the same prompt and wildcard files.

## Developer reference

<details>
<summary>Node inputs, stored prompt format, HTTP endpoints and tests</summary>

The node class is `WildcardPromptStudio`. Inputs are `seed` (INT), `prompt_json` and `wildcard_folder` (hidden). The output is `prompt` (STRING).

### Stored prompt format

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

### HTTP endpoints

The node registers these ComfyUI routes for the UI:

- `GET /wildcard_studio/folders?path=...` — lists subfolders, direct wildcard files, and suggested wildcard folders for the folder picker.
- `GET /wildcard_studio/library?folder=...` — returns the index for the selected folder (`&refresh=1` rescans it).
- `GET /wildcard_studio/preview?folder=...&key=...` — returns the line/choice preview for one wildcard in the selected folder.
- `POST /wildcard_studio/resolve` — resolves `{ "prompt_json": "...", "seed": 0, "folder": "..." }` and returns `prompt`, `warnings`, and `selections`. With an empty folder, plain text still resolves and wildcard tokens remain literal with warnings.

The preview and the executed node use the same resolver.

### Development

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

See [PUBLISHING.md](PUBLISHING.md) for the release checklist.

</details>

## Support

[Report a bug or suggest a feature](https://github.com/HET0T/ComfyUI-WildcardStudio/issues). For bugs, include your ComfyUI and frontend versions, a small example prompt, and what you expected to see.

[Support Wildcard Studio on Ko-fi](https://ko-fi.com/het0t)

Released under the [MIT license](LICENSE).


## License

MIT — see [LICENSE](LICENSE).
