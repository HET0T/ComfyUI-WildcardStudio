# Publishing Wildcard Studio

This repository is prepared for publication via the [Comfy Registry](https://registry.comfy.org), which powers ComfyUI-Manager and `comfy node registry-install`.

## Current status

- GitHub repository: `https://github.com/HET0T/ComfyUI-WildcardStudio` (currently **private**).
- Registry node id (`[project].name`): `wildcard-studio`.
- Registry publisher id (`[tool.comfy].PublisherId`): `het0t` — provisional until the publisher is registered.
- Version: `0.1.0` in `pyproject.toml`.
- Metadata, icon, banner, license, `.comfyignore`, test workflow, and publish workflow are already in place.

## Before the first publish

1. **Create the Registry publisher.**
   - Sign in at <https://registry.comfy.org> with GitHub.
   - Create a publisher account. The publisher id is permanent and appears after the `@` symbol on your profile page.
   - If the publisher id is not `het0t`, update `PublisherId` in `pyproject.toml` to match it exactly.

2. **Create a Registry publishing API key.**
   - On the Registry site, open your publisher and create a publishing key.
   - Save it somewhere safe. It is only shown once.

3. **Make the GitHub repository public when you are ready to publish.**
   - The Registry expects a public repository, and the `Icon` / `Banner` URLs in `pyproject.toml` point at `raw.githubusercontent.com` on `main`, so they must be publicly readable.
   - GitHub website: **Settings → General → Danger Zone → Change visibility → Make public**.
   - Or with GitHub CLI:

     ```bash
     gh repo edit HET0T/ComfyUI-WildcardStudio \
       --visibility public \
       --accept-visibility-change-consequences
     ```

4. **Add the publishing key as a GitHub Actions secret** if you want to publish from GitHub instead of the CLI:

   ```bash
   gh secret set REGISTRY_ACCESS_TOKEN -R HET0T/ComfyUI-WildcardStudio
   ```

   Paste the Registry API key when prompted.

5. **Review the legal and listing details.** `LICENSE` is MIT with copyright `2026 HET0T`; change it now if you want a different license or holder. Check the description, `DisplayName`, `Icon`, and `Banner` in `pyproject.toml` and the images in `docs/`.

## Release checklist

1. Run the checks locally:

   ```bash
   python3 -m pip install pyyaml
   python3 -m unittest discover -s tests -v
   node --check web/wildcard_studio.js
   node --check web/core.js
   ```

   The GitHub **Tests** workflow runs the same checks on Python 3.10 and 3.12.

2. Bump `version` in `pyproject.toml` using semantic versioning (`MAJOR.MINOR.PATCH`) and add an entry to `CHANGELOG.md`.
3. Commit and push to `main`.
4. Publish (choose one):
   - **GitHub Actions:** open **Actions → Publish to Comfy Registry → Run workflow**, or push a version tag such as `git tag v0.1.0 && git push origin v0.1.0`.
   - **Comfy CLI:**

     ```bash
     python3 -m pip install --user comfy-cli
     comfy node publish
     ```

     Run it from this repository root. It reads `pyproject.toml`, packages files tracked by git minus `.comfyignore`, and prompts for the publisher API key.

5. Verify the listing on the Registry and install it through the Registry path:

   ```bash
   comfy node registry-install wildcard-studio
   ```

6. Add the Registry link/badge to `README.md` and create a GitHub Release for the version tag.

## What gets packaged

`comfy node publish` packages git-tracked files and then applies `.comfyignore`. The archive contains the runtime node (`__init__.py`, `nodes.py`, `web/`), metadata, README, and license. `docs/`, `tests/`, `.github/`, `PUBLISHING.md`, and `CHANGELOG.md` are excluded from the runtime package but remain in the repository.

## Important things that cannot be changed after publishing

- `[project].name` (`wildcard-studio`) — permanent node id used for `comfy node install wildcard-studio`.
- `[tool.comfy].PublisherId` — permanent once the node is published under that publisher.
- A published version number cannot be reused; bump the version for every release.
