import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import {
  cloneGroup,
  documentHasContent,
  emptyDocument,
  makeGroupId,
  normalizeDocument,
  normalizeKey,
  optionLabel,
  prepareLibrary,
  searchItems,
} from "./core.js";

const NODE_TYPE = "WildcardPromptStudio";
const PROMPT_WIDGET = "prompt_json";
const FOLDER_WIDGET = "wildcard_folder";
const DEFAULT_WIDTH = 900;
const MIN_WIDTH = 760;
const PANEL_MIN_HEIGHT = 460;
const PANEL_DEFAULT_HEIGHT = 640;
const MAIN_RESULT_BATCH = 60;
const GROUP_RESULT_BATCH = 80;
const PREVIEW_DEBOUNCE_MS = 120;

const GROUP_ICON_MARKUP =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1.1" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1.1" fill="currentColor" stroke="none"/></svg>';

const GROUP_BUTTON_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1.1" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1.1" fill="currentColor" stroke="none"/></svg>';

const FOLDER_ICON_MARKUP =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.2a2 2 0 0 1 2-2h4l2 2.3h7a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>';

const PANEL_TEMPLATE = `
  <div class="wfs-header">
    <div class="wfs-brand">
      <div class="wfs-mark" aria-hidden="true">W</div>
      <div class="wfs-brand-text">
        <div class="wfs-title">Wildcard Studio</div>
        <div class="wfs-tagline">Type a prompt. Drop in wildcards. Let a group roll the dice.</div>
      </div>
    </div>
    <div class="wfs-header-right">
      <span class="wfs-lib-count" title="Wildcard library">No folder</span>
      <button type="button" class="wfs-btn wfs-icon-btn wfs-refresh" data-action="refresh" title="Rescan the selected wildcard folder" aria-label="Rescan the selected wildcard folder" disabled>↻</button>
    </div>
  </div>
  <div class="wfs-body">
    <section class="wfs-prompt-col" aria-label="Prompt builder">
      <div class="wfs-section-head">
        <span class="wfs-section-title">
          <span class="wfs-label">Prompt</span>
          <span class="wfs-editor-count"></span>
        </span>
        <span class="wfs-hint">Type around chips · <code>__</code> suggests wildcards</span>
      </div>
      <div class="wfs-editor-shell">
        <div class="wfs-editor is-empty" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Prompt editor" spellcheck="false" data-placeholder="Type your prompt here… e.g. masterpiece, __hair-style/all__, soft light"></div>
        <div class="wfs-autocomplete" role="listbox" aria-label="Wildcard suggestions" hidden></div>
      </div>
      <div class="wfs-action-row">
        <button type="button" class="wfs-btn wfs-btn-primary-soft" data-action="new-group">${GROUP_BUTTON_ICON}<span>New random group</span></button>
        <button type="button" class="wfs-btn wfs-btn-ghost wfs-save-prompt-btn" data-action="save-prompt" title="Save the current prompt with all wildcards and groups">Save prompt</button>
        <button type="button" class="wfs-btn wfs-btn-ghost wfs-saved-prompts-btn" data-action="open-saved" title="Open saved prompts">Saved</button>
        <span class="wfs-action-spacer"></span>
        <button type="button" class="wfs-btn wfs-btn-ghost" data-action="clear">Clear</button>
      </div>
      <div class="wfs-preview-card">
        <div class="wfs-preview-head">
          <span class="wfs-label">Resolved preview</span>
          <div class="wfs-preview-tools">
            <span class="wfs-preview-status" aria-live="polite"></span>
            <button type="button" class="wfs-btn wfs-btn-mini" data-action="reroll" title="Pick a new seed and preview again">↻ Reroll seed</button>
            <button type="button" class="wfs-btn wfs-btn-mini" data-action="copy" title="Copy the resolved prompt">Copy</button>
          </div>
        </div>
        <div class="wfs-resolved" tabindex="0"><span class="wfs-placeholder">Your resolved prompt will appear here.</span></div>
        <div class="wfs-picked" hidden></div>
        <div class="wfs-warnings" hidden></div>
      </div>
    </section>
    <section class="wfs-lib-col" aria-label="Wildcard library">
      <div class="wfs-section-head">
        <span class="wfs-label">Wildcards</span>
        <span class="wfs-lib-meta"></span>
      </div>
      <button type="button" class="wfs-folder-btn is-empty" data-action="choose-folder" title="Choose the wildcard folder this node uses">
        <span class="wfs-folder-icon">${FOLDER_ICON_MARKUP}</span>
        <span class="wfs-folder-text">
          <span class="wfs-folder-name">Choose wildcard folder…</span>
          <span class="wfs-folder-path">Pick a folder with .txt, .yaml or .yml files</span>
        </span>
        <span class="wfs-folder-chevron" aria-hidden="true">▾</span>
      </button>
      <div class="wfs-search-shell">
        <span class="wfs-search-icon" aria-hidden="true">⌕</span>
        <input class="wfs-search" type="text" placeholder="Choose a folder first…" autocomplete="off" spellcheck="false" aria-label="Search wildcards" disabled>
        <button type="button" class="wfs-search-clear" data-action="clear-search" title="Clear search" aria-label="Clear search" hidden>×</button>
      </div>
      <div class="wfs-results" role="listbox" aria-label="Wildcard search results"></div>
      <div class="wfs-detail">
        <div class="wfs-detail-empty">Select a wildcard to preview its contents.</div>
        <div class="wfs-detail-body" hidden>
          <div class="wfs-detail-head">
            <div class="wfs-detail-name"></div>
            <div class="wfs-detail-meta"></div>
          </div>
          <div class="wfs-detail-sample"></div>
          <div class="wfs-detail-actions">
            <button type="button" class="wfs-btn wfs-btn-primary" data-action="insert-selected" disabled>Insert wildcard</button>
            <button type="button" class="wfs-btn" data-action="group-selected" title="Start a new random group containing this wildcard" disabled>＋ Into group</button>
          </div>
        </div>
      </div>
    </section>
  </div>
  <div class="wfs-overlay" hidden></div>
`;

const GROUP_SHEET_TEMPLATE = `
  <div class="wfs-sheet" role="dialog" aria-modal="true" aria-label="Random group editor">
    <div class="wfs-sheet-head">
      <div>
        <div class="wfs-sheet-title">Random group</div>
        <div class="wfs-sheet-sub">The seed picks exactly one option each run. Add wildcards, plain text, or both.</div>
      </div>
      <button type="button" class="wfs-btn wfs-icon-btn" data-group-action="cancel" aria-label="Close group editor" title="Close">×</button>
    </div>
    <div class="wfs-sheet-body">
      <label class="wfs-field">
        <span class="wfs-field-label">Group name <em>optional</em></span>
        <input class="wfs-input wfs-group-name" type="text" maxlength="60" placeholder="e.g. hair, outfit, camera" autocomplete="off">
      </label>
      <div class="wfs-field">
        <div class="wfs-field-label">Options in this group <span class="wfs-group-count"></span></div>
        <div class="wfs-group-options"></div>
      </div>
      <div class="wfs-group-addtext">
        <input class="wfs-input wfs-group-text" type="text" placeholder="…or add a plain-text option" autocomplete="off" aria-label="Plain-text option">
        <button type="button" class="wfs-btn" data-group-action="add-text">Add text</button>
      </div>
      <div class="wfs-field wfs-group-picker">
        <div class="wfs-group-picker-head">
          <div class="wfs-field-label">Add wildcards</div>
          <span class="wfs-group-result-count" aria-live="polite"></span>
        </div>
        <div class="wfs-search-shell wfs-group-search-shell">
          <span class="wfs-search-icon" aria-hidden="true">⌕</span>
          <input class="wfs-group-search" type="text" placeholder="Search the wildcard library…" autocomplete="off" spellcheck="false" aria-label="Search wildcards to add to the group">
        </div>
        <div class="wfs-group-results"></div>
      </div>
    </div>
    <div class="wfs-sheet-foot">
      <span class="wfs-sheet-error" role="alert"></span>
      <button type="button" class="wfs-btn" data-group-action="cancel">Cancel</button>
      <button type="button" class="wfs-btn wfs-btn-primary" data-group-action="done">Save group</button>
    </div>
  </div>
`;

const FOLDER_SHEET_TEMPLATE = `
  <div class="wfs-sheet wfs-folder-sheet" role="dialog" aria-modal="true" aria-label="Choose wildcard folder" tabindex="-1">
    <div class="wfs-sheet-head">
      <div>
        <div class="wfs-sheet-title">Choose wildcard folder</div>
        <div class="wfs-sheet-sub">Pick the folder whose .txt, .yaml, and .yml wildcard files this node should use. Subfolders are included.</div>
      </div>
      <button type="button" class="wfs-btn wfs-icon-btn" data-folder-action="cancel" aria-label="Close folder picker" title="Close">×</button>
    </div>
    <div class="wfs-sheet-body wfs-folder-body">
      <div class="wfs-folder-suggest" hidden>
        <div class="wfs-field-label">Suggested wildcard folders</div>
        <div class="wfs-folder-suggest-list"></div>
      </div>
      <div class="wfs-folder-nav">
        <button type="button" class="wfs-btn wfs-icon-btn wfs-folder-up" data-folder-action="up" title="Parent folder" aria-label="Parent folder">↑</button>
        <input class="wfs-input wfs-folder-path-input" type="text" placeholder="Folder path" autocomplete="off" spellcheck="false" aria-label="Folder path">
        <button type="button" class="wfs-btn" data-folder-action="go">Go</button>
      </div>
      <div class="wfs-folder-current" aria-live="polite"></div>
      <div class="wfs-folder-dirs"></div>
    </div>
    <div class="wfs-sheet-foot">
      <span class="wfs-sheet-error" role="alert"></span>
      <button type="button" class="wfs-btn" data-folder-action="cancel">Cancel</button>
      <button type="button" class="wfs-btn wfs-btn-primary" data-folder-action="use" disabled>Use this folder</button>
    </div>
  </div>
`;

const SAVED_SHEET_TEMPLATE = `
  <div class="wfs-sheet wfs-saved-sheet" role="dialog" aria-modal="true" aria-label="Saved prompts" tabindex="-1">
    <div class="wfs-sheet-head">
      <div>
        <div class="wfs-sheet-title">Saved prompts</div>
        <div class="wfs-sheet-sub">Save the current prompt with its text, individual wildcards, and every random group. Loading a saved prompt restores all of it.</div>
      </div>
      <button type="button" class="wfs-btn wfs-icon-btn" data-saved-action="close" aria-label="Close saved prompts" title="Close">×</button>
    </div>
    <div class="wfs-sheet-body wfs-saved-body">
      <div class="wfs-saved-savebox">
        <div class="wfs-field-label">Save current prompt</div>
        <div class="wfs-saved-save-row">
          <input class="wfs-input wfs-saved-name" type="text" maxlength="80" placeholder="Prompt name…" autocomplete="off" spellcheck="false" aria-label="Prompt name">
          <button type="button" class="wfs-btn wfs-btn-primary wfs-saved-save" data-saved-action="save">Save</button>
        </div>
        <div class="wfs-saved-summary"></div>
        <div class="wfs-saved-status" aria-live="polite"></div>
      </div>
      <div class="wfs-field wfs-saved-list-field">
        <div class="wfs-field-label">Your saved prompts <span class="wfs-saved-count"></span></div>
        <div class="wfs-saved-list"></div>
      </div>
    </div>
    <div class="wfs-sheet-foot">
      <span class="wfs-sheet-error" role="alert"></span>
      <button type="button" class="wfs-btn" data-saved-action="close">Close</button>
    </div>
  </div>
`;

const SAVED_PROMPTS_KEY = "ComfyUI.WildcardStudio.savedPrompts.v1";
const libraryCache = new Map();
const libraryRequests = new Map();

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

function truncate(value, maxLength = 120) {
  const text = String(value ?? "");
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
}

function cloneOption(option) {
  return option.type === "wildcard"
    ? { type: "wildcard", key: option.key }
    : { type: "text", text: option.text };
}

function getWidget(node, name) {
  return node.widgets?.find((widget) => widget.name === name);
}

function getSeedWidget(state) {
  return getWidget(state.node, "seed");
}

function hideInternalWidget(widget) {
  if (!widget) return;
  widget.hidden = true;
  widget.options = widget.options || {};
  widget.options.hidden = true;
  widget.computeSize = () => [0, -4];
  widget.draw = () => {};
  if (widget.inputEl) widget.inputEl.style.display = "none";
  if (widget.element) widget.element.style.display = "none";
}

async function apiJson(path, options) {
  let response;
  try {
    response = await api.fetchApi(path, options);
  } catch (error) {
    throw new Error("Could not reach ComfyUI. Check that the server is still running.");
  }
  const text = await response.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }
  if (!response.ok) {
    let message = data?.error;
    if (!message && response.status === 404) {
      message = "Wildcard Studio routes are not active yet. Restart ComfyUI, then refresh this page.";
    }
    if (!message) message = `Request failed (${response.status}).`;
    throw new Error(message);
  }
  return data;
}

function normalizeFolder(value) {
  return String(value ?? "").trim();
}

function folderBaseName(folder) {
  const raw = normalizeFolder(folder);
  if (!raw) return "";
  const text = raw.replace(/[\\/]+$/, "");
  if (!text) return raw;
  const parts = text.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || text;
}

function shortenFolderPath(folder, maxLength = 42) {
  const text = normalizeFolder(folder);
  if (text.length <= maxLength) return text;
  const parts = text.split(/[\\/]/).filter(Boolean);
  const kept = [];
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const candidateParts = [parts[index], ...kept];
    const prefix = index > 0 ? "…/" : text.startsWith("/") ? "/" : "";
    if (prefix.length + candidateParts.join("/").length > maxLength) break;
    kept.unshift(parts[index]);
  }
  if (!kept.length) return `…${text.slice(-(maxLength - 1))}`;
  const prefix = kept.length < parts.length ? "…/" : text.startsWith("/") ? "/" : "";
  return `${prefix}${kept.join("/")}`;
}

function updateFolderUi(state) {
  const folder = normalizeFolder(state.folder);
  const { folderButton, folderName, folderPath, search, libCount, refresh } = state.refs;
  folderButton.classList.toggle("is-empty", !folder);
  if (folder) {
    folderName.textContent = folderBaseName(folder);
    folderPath.textContent = shortenFolderPath(folder);
    folderButton.title = `${folder}\nClick to change the wildcard folder`;
    folderPath.title = folder;
  } else {
    folderName.textContent = "Choose wildcard folder…";
    folderPath.textContent = "Pick a folder with .txt, .yaml or .yml files";
    folderButton.title = "Choose the wildcard folder this node uses";
    folderPath.title = "";
  }
  if (refresh) {
    refresh.disabled = !folder || Boolean(state.refreshing);
    refresh.title = folder ? "Rescan the selected wildcard folder" : "Choose a wildcard folder first";
  }
  if (!state.library) {
    search.disabled = true;
    search.placeholder = folder ? (state.libraryError ? "Folder unavailable" : "Loading wildcards…") : "Choose a folder first…";
    if (!folder) {
      if (libCount) {
        libCount.textContent = "No folder";
        libCount.title = "No wildcard folder selected";
      }
    } else if (!state.libraryError && libCount) {
      libCount.textContent = "Loading…";
      libCount.title = folder;
    }
  }
}

function setFolderValue(state, folder) {
  state.folder = normalizeFolder(folder);
  if (state.folderWidget) state.folderWidget.value = state.folder;
  updateFolderUi(state);
}

async function loadLibrary(folder, refresh = false) {
  const key = normalizeFolder(folder);
  if (!key) throw new Error("Choose a wildcard folder first.");
  if (!refresh && libraryCache.has(key)) return libraryCache.get(key);
  if (libraryRequests.has(key)) return libraryRequests.get(key);
  const request = apiJson(`/wildcard_studio/library?folder=${encodeURIComponent(key)}${refresh ? "&refresh=1" : ""}`)
    .then((data) => {
      const prepared = prepareLibrary(data);
      prepared.folder = data.folder || key;
      libraryCache.set(key, prepared);
      return prepared;
    })
    .finally(() => {
      libraryRequests.delete(key);
    });
  libraryRequests.set(key, request);
  return request;
}

/* ------------------------------------------------------------------ */
/* Library rendering                                                    */
/* ------------------------------------------------------------------ */

function renderFolderEmpty(state) {
  const { results, libMeta, libCount, detailEmpty, detailBody } = state.refs;
  state.results = [];
  state.resultsShown = 0;
  state.activeResultIndex = -1;
  results.replaceChildren();
  results.scrollTop = 0;
  const box = el("div", "wfs-state");
  box.append(
    el("strong", "", "Choose a wildcard folder"),
    el("small", "", "Pick the folder that contains the .txt, .yaml, or .yml wildcards you want to use. Nothing is scanned until you choose one.")
  );
  const button = el("button", "wfs-btn wfs-btn-primary-soft", "Choose folder…");
  button.type = "button";
  button.dataset.action = "choose-folder";
  box.append(button);
  results.append(box);
  libMeta.textContent = "";
  libMeta.title = "";
  libCount.textContent = "No folder";
  libCount.title = "No wildcard folder selected";
  detailEmpty.hidden = false;
  detailBody.hidden = true;
  updateFolderUi(state);
}

function renderLibraryLoading(state) {
  const { results, libMeta, detailEmpty, detailBody } = state.refs;
  state.results = [];
  state.resultsShown = 0;
  state.activeResultIndex = -1;
  results.replaceChildren();
  results.scrollTop = 0;
  const box = el("div", "wfs-state");
  box.append(el("div", "wfs-spinner"), el("strong", "", "Loading wildcard library…"), el("small", "", "Scanning the selected folder for .txt, .yaml and .yml files."));
  results.append(box);
  libMeta.textContent = "";
  libMeta.title = "";
  detailEmpty.hidden = false;
  detailBody.hidden = true;
  updateFolderUi(state);
}

function renderLibraryError(state) {
  const { results, libMeta, detailEmpty, detailBody, libCount } = state.refs;
  state.results = [];
  state.resultsShown = 0;
  state.activeResultIndex = -1;
  results.replaceChildren();
  results.scrollTop = 0;
  const box = el("div", "wfs-state");
  box.append(el("strong", "", "Wildcard library unavailable"), el("small", "", state.libraryError || "Unknown error"));
  const actions = el("div", "wfs-state-actions");
  const retry = el("button", "wfs-btn", "Try again");
  retry.type = "button";
  retry.dataset.action = "refresh";
  const change = el("button", "wfs-btn", "Change folder");
  change.type = "button";
  change.dataset.action = "choose-folder";
  actions.append(retry, change);
  box.append(actions);
  results.append(box);
  libMeta.textContent = "";
  libMeta.title = "";
  libCount.textContent = "Folder error";
  detailEmpty.hidden = false;
  detailBody.hidden = true;
  updateFolderUi(state);
}

function buildResultButton(item, options = {}) {
  const button = el("button", "wfs-result");
  button.type = "button";
  button.setAttribute("role", "option");
  button.dataset.key = item.key;
  if (options.selected) {
    button.classList.add("is-selected");
    button.setAttribute("aria-selected", "true");
  } else {
    button.setAttribute("aria-selected", "false");
  }
  if (options.active) button.classList.add("is-active");

  const key = el("span", "wfs-result-key", item.key);
  key.title = item.key;
  button.append(key);

  if (options.addMode) {
    if (options.added) button.classList.add("is-added");
    const add = el("span", "wfs-result-add", options.added ? "Added" : "+ Add");
    button.append(add);
  } else {
    const kind = el("span", "wfs-result-source", String(item.kind || "txt").toUpperCase());
    kind.title = item.path ? `${item.source ? `${item.source} · ` : ""}${item.path}` : item.source || "";
    button.append(kind);
  }

  if (item.sample) {
    const sample = el("span", "wfs-result-sample", item.sample);
    sample.title = item.sample;
    button.append(sample);
  }
  return button;
}

function appendMainResults(state) {
  const container = state.refs.results;
  const results = state.results;
  const start = state.resultsShown;
  if (start >= results.length) return;
  const end = Math.min(results.length, start + MAIN_RESULT_BATCH);
  const fragment = document.createDocumentFragment();
  for (let index = start; index < end; index += 1) {
    const item = results[index];
    const button = buildResultButton(item, {
      selected: item.key === state.selectedKey,
      active: index === state.activeResultIndex,
    });
    button.dataset.index = String(index);
    fragment.append(button);
  }
  state.resultsShown = end;
  if (end >= results.length) {
    fragment.append(el("div", "wfs-results-end", `All ${formatNumber(results.length)} shown`));
  }
  container.append(fragment);
}

function ensureMainResultsRendered(state, index) {
  while (state.resultsShown <= index && state.resultsShown < state.results.length) {
    appendMainResults(state);
  }
}

function renderResults(state) {
  if (!normalizeFolder(state.folder)) {
    renderFolderEmpty(state);
    return;
  }
  if (!state.library) {
    if (state.libraryError) renderLibraryError(state);
    else renderLibraryLoading(state);
    return;
  }
  const { results: container, libMeta } = state.refs;
  const { results, total } = searchItems(state.library, state.searchQuery, Number.MAX_SAFE_INTEGER);
  state.results = results;
  state.resultsShown = 0;
  if (state.activeResultIndex >= results.length) state.activeResultIndex = -1;

  const query = state.searchQuery.trim();
  libMeta.textContent = query
    ? `${formatNumber(total)} match${total === 1 ? "" : "es"}`
    : `${formatNumber(total)} wildcard${total === 1 ? "" : "s"}`;

  container.replaceChildren();
  container.scrollTop = 0;
  if (!results.length) {
    const box = el("div", "wfs-state");
    box.append(
      el("strong", "", "No wildcards match your search"),
      el("small", "", "Try fewer words, a different spelling, or add .txt / .yaml files to the selected folder and press ↻.")
    );
    container.append(box);
    return;
  }
  appendMainResults(state);
}

function updateResultHighlights(state, scroll = false) {
  const buttons = state.refs.results.querySelectorAll(".wfs-result");
  buttons.forEach((button) => {
    const index = Number(button.dataset.index);
    const selected = button.dataset.key === state.selectedKey;
    const active = index === state.activeResultIndex;
    button.classList.toggle("is-selected", selected);
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", selected ? "true" : "false");
    if (selected && scroll) button.scrollIntoView({ block: "nearest" });
  });
}

function setDetailLoading(state) {
  const { detailEmpty, detailBody, detailName, detailMeta, detailSample, insertSelected, groupSelected } = state.refs;
  detailEmpty.hidden = true;
  detailBody.hidden = false;
  detailName.textContent = state.selectedKey;
  detailName.title = state.selectedKey;
  detailMeta.textContent = "Loading…";
  detailSample.textContent = "Loading preview…";
  insertSelected.disabled = true;
  groupSelected.disabled = true;
}

function setDetailEmpty(state) {
  const { detailEmpty, detailBody, insertSelected, groupSelected } = state.refs;
  state.selectedKey = null;
  state.selectedPreview = null;
  state.previewToken = (state.previewToken || 0) + 1;
  detailEmpty.hidden = false;
  detailBody.hidden = true;
  insertSelected.disabled = true;
  groupSelected.disabled = true;
  updateResultHighlights(state);
}

function renderDetailPreview(state, preview) {
  const { detailEmpty, detailBody, detailName, detailMeta, detailSample, insertSelected, groupSelected } = state.refs;
  state.selectedPreview = preview;
  detailEmpty.hidden = true;
  detailBody.hidden = false;
  detailName.textContent = preview.key;
  detailName.title = `__${preview.key}__`;
  const unit = preview.kind === "yaml" ? "option" : "line";
  detailMeta.textContent = `${preview.source} · ${formatNumber(preview.count)} ${unit}${preview.count === 1 ? "" : "s"}`;
  detailMeta.title = `${preview.source} · ${preview.path}`;
  const lines = Array.isArray(preview.sample_lines) ? preview.sample_lines : [];
  detailSample.textContent = lines.length
    ? lines.map((line) => `· ${truncate(line, 180)}`).join("\n")
    : "This wildcard file has no usable lines yet.";
  insertSelected.disabled = false;
  groupSelected.disabled = false;
  updateDetailButtonLabels(state);
}

function updateDetailButtonLabels(state) {
  const { insertSelected, groupSelected } = state.refs;
  const edit = state.groupEdit;
  if (edit) {
    insertSelected.textContent = "Add to group";
    groupSelected.textContent = "Close group";
    groupSelected.hidden = false;
  } else {
    insertSelected.textContent = "Insert wildcard";
    groupSelected.textContent = "＋ Into group";
    groupSelected.hidden = false;
  }
}

async function selectWildcard(state, key, options = {}) {
  if (!state.library?.byKey.has(key)) return;
  state.selectedKey = key;
  if (Number.isInteger(options.index)) state.activeResultIndex = options.index;
  else state.activeResultIndex = state.results.findIndex((item) => item.key === key);
  if (state.activeResultIndex >= 0) ensureMainResultsRendered(state, state.activeResultIndex);
  updateResultHighlights(state, Boolean(options.scroll));
  setDetailLoading(state);

  const cached = state.previewCache.get(key);
  if (cached) {
    renderDetailPreview(state, cached);
    return;
  }
  const token = (state.previewToken = (state.previewToken || 0) + 1);
  try {
    const preview = await apiJson(
      `/wildcard_studio/preview?folder=${encodeURIComponent(state.folder)}&key=${encodeURIComponent(key)}`
    );
    if (state.destroyed || token !== state.previewToken || state.selectedKey !== key) return;
    state.previewCache.set(key, preview);
    renderDetailPreview(state, preview);
  } catch (error) {
    if (state.destroyed || token !== state.previewToken || state.selectedKey !== key) return;
    const { detailMeta, detailSample } = state.refs;
    detailMeta.textContent = "Preview unavailable";
    detailSample.textContent = error.message;
    state.refs.insertSelected.disabled = true;
    state.refs.groupSelected.disabled = true;
  }
}

function applyLibraryToState(state, library) {
  state.library = library;
  state.libraryError = null;
  state.refs.libCount.textContent = `${formatNumber(library.count)} wildcard${library.count === 1 ? "" : "s"}`;
  state.refs.libCount.title = `${formatNumber(library.count)} wildcards · ${formatNumber(library.file_count ?? library.count)} files · ${library.folder || state.folder}`;
  state.refs.search.disabled = false;
  state.refs.search.placeholder = `Search ${formatNumber(library.count)} wildcards…`;
  updateFolderUi(state);
  if (state.selectedKey && !library.byKey.has(state.selectedKey)) {
    setDetailEmpty(state);
  }
  renderResults(state);
  if (state.selectedKey) updateResultHighlights(state);
  if (state.groupEdit) {
    if (state.groupRefs) {
      state.groupRefs.search.disabled = false;
      state.groupRefs.search.placeholder = "Search the wildcard library…";
    }
    resetGroupResults(state);
  }
  if (state.focusSearchAfterFolder) {
    state.focusSearchAfterFolder = false;
    requestAnimationFrame(() => {
      if (!state.destroyed) state.refs.search.focus();
    });
  }
}

async function loadCurrentFolderLibrary(state, options = {}) {
  const folder = normalizeFolder(state.folder);
  state.library = null;
  state.libraryError = null;
  state.previewCache.clear();
  state.previewSeq = (state.previewSeq || 0) + 1;
  setDetailEmpty(state);
  updateFolderUi(state);
  if (!folder) {
    renderFolderEmpty(state);
    state.searchQuery = "";
    state.refs.search.value = "";
    state.refs.searchClear.hidden = true;
    schedulePreview(state, true);
    return;
  }
  renderLibraryLoading(state);
  try {
    const library = await loadLibrary(folder, Boolean(options.refresh));
    if (state.destroyed || normalizeFolder(state.folder) !== folder) return;
    applyLibraryToState(state, library);
  } catch (error) {
    if (state.destroyed || normalizeFolder(state.folder) !== folder) return;
    state.library = null;
    state.libraryError = error.message;
    renderLibraryError(state);
  }
}

async function refreshLibrary(state) {
  if (state.refreshing) return;
  const folder = normalizeFolder(state.folder);
  if (!folder) {
    openFolderPicker(state);
    return;
  }
  state.refreshing = true;
  state.refs.refresh.classList.add("is-spinning");
  updateFolderUi(state);
  try {
    const hadLibrary = Boolean(state.library);
    const library = await loadLibrary(folder, true);
    if (state.destroyed || normalizeFolder(state.folder) !== folder) return;
    if (state.library?.signature && state.library.signature !== library.signature) {
      state.previewCache.clear();
      if (state.selectedKey) {
        state.selectedKey = null;
        setDetailEmpty(state);
      }
    }
    applyLibraryToState(state, library);
    if (!hadLibrary) state.refs.libMeta.textContent = "Library ready";
    if (state.selectedKey) selectWildcard(state, state.selectedKey);
    schedulePreview(state, true);
  } catch (error) {
    if (state.destroyed || normalizeFolder(state.folder) !== folder) return;
    state.libraryError = error.message;
    state.library = null;
    renderLibraryError(state);
  } finally {
    state.refreshing = false;
    state.refs.refresh.classList.remove("is-spinning");
    updateFolderUi(state);
  }
}

/* ------------------------------------------------------------------ */
/* Prompt editor                                                        */
/* ------------------------------------------------------------------ */

function createWildcardChip(piece) {
  const chip = el("span", "wfs-chip wfs-chip-wildcard");
  chip.contentEditable = "false";
  chip.dataset.chipType = "wildcard";
  chip.dataset.key = piece.key;
  chip.title = `__${piece.key}__`;
  const glyph = el("span", "wfs-chip-glyph", "W");
  const label = el("span", "wfs-chip-label", piece.key);
  const remove = el("span", "wfs-chip-x", "×");
  remove.setAttribute("role", "button");
  remove.setAttribute("aria-label", `Remove ${piece.key}`);
  remove.dataset.chipRemove = "1";
  chip.append(glyph, label, remove);
  return chip;
}

function createGroupChip(piece) {
  const group = cloneGroup(piece);
  const chip = el("span", "wfs-chip wfs-chip-group");
  chip.contentEditable = "false";
  chip.dataset.chipType = "group";
  chip.dataset.groupId = group.id;
  chip.dataset.groupName = group.name;
  chip.dataset.groupOptions = JSON.stringify(group.options);
  chip.title = [
    `Click to edit · Random group${group.name ? `: ${group.name}` : ""} — the seed picks 1 of ${group.options.length}`,
    ...group.options.map((option, index) => `${index + 1}. ${optionLabel(option)}`),
  ].join("\n");
  const glyph = el("span", "wfs-chip-glyph");
  glyph.innerHTML = GROUP_ICON_MARKUP;
  const label = el("span", "wfs-chip-label", group.name || "Random group");
  const count = el("span", "wfs-chip-count", String(group.options.length));
  const remove = el("span", "wfs-chip-x", "×");
  remove.setAttribute("role", "button");
  remove.setAttribute("aria-label", `Remove group ${group.name || "Random group"}`);
  remove.dataset.chipRemove = "1";
  chip.append(glyph, label, count, remove);
  return chip;
}

function pieceFromChip(chip) {
  if (!chip) return null;
  if (chip.dataset.chipType === "wildcard") {
    return chip.dataset.key ? { type: "wildcard", key: chip.dataset.key } : null;
  }
  if (chip.dataset.chipType === "group") {
    let options = [];
    try {
      options = JSON.parse(chip.dataset.groupOptions || "[]");
    } catch {
      options = [];
    }
    if (!Array.isArray(options) || !options.length) return null;
    return {
      type: "group",
      id: chip.dataset.groupId || makeGroupId(),
      name: chip.dataset.groupName || "",
      options,
    };
  }
  return null;
}

function serializeEditor(editor) {
  const out = [];
  let buffer = "";
  const flush = () => {
    if (buffer === "") return;
    if (out.length && out[out.length - 1].type === "text") {
      out[out.length - 1].text += buffer;
    } else {
      out.push({ type: "text", text: buffer });
    }
    buffer = "";
  };
  const walk = (parent) => {
    for (const node of parent.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        buffer += node.nodeValue.replace(/\u00a0/g, " ").replace(/\u200b/g, "");
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.classList.contains("wfs-chip")) {
        flush();
        const piece = pieceFromChip(node);
        if (piece) out.push(piece);
        continue;
      }
      if (node.tagName === "BR") {
        if (node.dataset.wfsBreak === "1") buffer += "\n";
        continue;
      }
      const isBlock = node.tagName === "DIV" || node.tagName === "P" || node.tagName === "LI";
      if (isBlock && buffer && !buffer.endsWith("\n")) buffer += "\n";
      walk(node);
      if (isBlock && buffer && !buffer.endsWith("\n")) buffer += "\n";
    }
  };
  walk(editor);
  flush();
  const hasChip = out.some((piece) => piece.type !== "text");
  if (!hasChip && out.every((piece) => piece.type === "text" && piece.text.trim() === "")) {
    return [];
  }
  return out;
}

function updateEmptyState(state) {
  const sequence = state.doc.sequence;
  const hasChip = sequence.some((piece) => piece.type !== "text");
  const hasText = sequence.some((piece) => piece.type === "text" && piece.text.trim() !== "");
  state.refs.editor.classList.toggle("is-empty", !hasChip && !hasText);
}

function updateEditorMeta(state) {
  const sequence = state.doc.sequence;
  const wildcards = sequence.filter((piece) => piece.type === "wildcard").length;
  const groups = sequence.filter((piece) => piece.type === "group").length;
  const parts = [];
  if (groups) parts.push(`${groups} random group${groups === 1 ? "" : "s"}`);
  if (wildcards) parts.push(`${wildcards} wildcard${wildcards === 1 ? "" : "s"}`);
  state.refs.editorCount.textContent = parts.join(" · ");
  state.refs.editorCount.title = parts.join(" · ");
  updateEmptyState(state);
}

function syncBackingWidget(state) {
  if (state.hiddenWidget) {
    state.hiddenWidget.value = JSON.stringify(state.doc);
  }
}

function syncEditorToState(state, options = {}) {
  state.doc = { version: 1, sequence: serializeEditor(state.refs.editor) };
  syncBackingWidget(state);
  updateEditorMeta(state);
  if (options.preview !== false) schedulePreview(state);
}

function createSoftBreak() {
  const br = document.createElement("br");
  br.dataset.wfsBreak = "1";
  return br;
}

function isSoftBreak(node) {
  return Boolean(node && node.nodeType === Node.ELEMENT_NODE && node.tagName === "BR" && node.dataset.wfsBreak === "1");
}

function ensureTrailingSentinel(editor) {
  if (isSoftBreak(editor.lastChild)) {
    editor.append(document.createTextNode("\u200b"));
  }
}

function ensureChipTextSentinels(editor) {
  // Give every chip editable zero-width text on both sides. Without these, browsers
  // struggle to place a caret between adjacent chips or after a chip at the end of a prompt.
  const chips = Array.from(editor.querySelectorAll(".wfs-chip"));
  for (const chip of chips) {
    const previous = chip.previousSibling;
    const next = chip.nextSibling;
    if (!previous || previous.nodeType === Node.ELEMENT_NODE) {
      chip.parentNode.insertBefore(document.createTextNode("\u200b"), chip);
    }
    if (!next || next.nodeType === Node.ELEMENT_NODE) {
      chip.parentNode.insertBefore(document.createTextNode("\u200b"), chip.nextSibling);
    }
  }
}

function normalizeEditorSentinels(editor) {
  ensureChipTextSentinels(editor);
  ensureTrailingSentinel(editor);
}

function setCaretAtEnd(state, focus = true) {
  const editor = state.refs.editor;
  normalizeEditorSentinels(editor);
  if (focus) editor.focus({ preventScroll: true });
  const range = document.createRange();
  const last = editor.lastChild;
  if (
    last &&
    last.nodeType === Node.TEXT_NODE &&
    last.nodeValue.startsWith("\u200b") &&
    (isSoftBreak(last.previousSibling) || last.previousSibling?.classList?.contains("wfs-chip"))
  ) {
    range.setStart(last, 0);
    range.collapse(true);
  } else {
    range.selectNodeContents(editor);
    range.collapse(false);
  }
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  state.savedRange = range.cloneRange();
}

function setCaretAfterNode(state, node, focus = true) {
  const editor = state.refs.editor;
  if (focus) editor.focus({ preventScroll: true });
  const range = document.createRange();
  const next = node.nextSibling;
  if (next && next.nodeType === Node.TEXT_NODE) range.setStart(next, 0);
  else range.setStartAfter(node);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  state.savedRange = range.cloneRange();
}

function renderEditor(state, options = {}) {
  const editor = state.refs.editor;
  editor.replaceChildren();
  for (const piece of state.doc.sequence) {
    if (piece.type === "text") {
      const lines = piece.text.split("\n");
      lines.forEach((line, index) => {
        if (line) editor.append(document.createTextNode(line));
        if (index < lines.length - 1) editor.append(createSoftBreak());
      });
    } else if (piece.type === "wildcard") {
      editor.append(createWildcardChip(piece));
    } else if (piece.type === "group") {
      editor.append(createGroupChip(piece));
    }
  }
  normalizeEditorSentinels(editor);
  updateEditorMeta(state);
  if (options.focus === "end") {
    setCaretAtEnd(state, true);
    editor.scrollTop = editor.scrollHeight;
  } else if (options.focus === "group" && options.groupId) {
    const chip = Array.from(editor.querySelectorAll(".wfs-chip-group")).find(
      (item) => item.dataset.groupId === options.groupId
    );
    if (chip) {
      setCaretAfterNode(state, chip, true);
      chip.scrollIntoView({ block: "nearest" });
    } else {
      setCaretAtEnd(state, true);
    }
  } else {
    state.savedRange = null;
  }
}

function getEditorRange(state) {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const editor = state.refs.editor;
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null;
  return range;
}

function saveSelection(state) {
  const range = getEditorRange(state);
  if (range) state.savedRange = range.cloneRange();
}

function restoreSavedSelection(state) {
  const range = state.savedRange;
  const editor = state.refs.editor;
  if (!range || !editor.contains(range.startContainer) || !editor.contains(range.endContainer)) {
    return false;
  }
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range.cloneRange());
  return true;
}

function insertNodesAtRange(state, range, nodes, options = {}) {
  const editor = state.refs.editor;
  editor.focus({ preventScroll: true });
  range.deleteContents();
  const fragment = document.createDocumentFragment();
  for (const node of nodes) fragment.appendChild(node);
  range.insertNode(fragment);
  ensureChipTextSentinels(editor);
  const last = nodes[nodes.length - 1];
  const caret = document.createRange();
  if (last.nodeType === Node.TEXT_NODE) {
    caret.setStart(last, options.caretAtStart ? 0 : last.nodeValue.length);
  } else if (last.nodeType === Node.ELEMENT_NODE && last.classList.contains("wfs-chip")) {
    const next = last.nextSibling;
    if (next && next.nodeType === Node.TEXT_NODE) caret.setStart(next, 0);
    else caret.setStartAfter(last);
  } else {
    caret.setStartAfter(last);
  }
  caret.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(caret);
  state.savedRange = caret.cloneRange();
}

function insertNodesAtSelection(state, nodes) {
  const editor = state.refs.editor;
  let range = null;
  if (state.savedRange && editor.contains(state.savedRange.startContainer) && editor.contains(state.savedRange.endContainer)) {
    range = state.savedRange.cloneRange();
  } else {
    const live = getEditorRange(state);
    if (live) range = live.cloneRange();
  }
  if (!range) {
    range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
  }
  insertNodesAtRange(state, range, nodes);
}

function closeAutocomplete(state) {
  state.autocomplete = null;
  state.autocompleteActive = 0;
  state.refs.autocomplete.hidden = true;
  state.refs.autocomplete.replaceChildren();
}

function searchAutocomplete(state, query) {
  if (!state.library) return { results: [], total: 0 };
  const normalized = normalizeKey(query);
  return searchItems(state.library, normalized, 8);
}

function renderAutocomplete(state) {
  const ac = state.autocomplete;
  const popup = state.refs.autocomplete;
  if (!ac) {
    popup.hidden = true;
    popup.replaceChildren();
    return;
  }
  popup.replaceChildren();
  const head = el("div", "wfs-ac-head", ac.query.trim() ? `Match for “__${ac.query}”` : "Wildcard suggestions");
  popup.append(head);
  if (!ac.items.length) {
    popup.append(el("div", "wfs-ac-empty", state.library ? `No wildcard starts with “${ac.query}”.` : "Library is still loading…"));
  } else {
    ac.items.forEach((item, index) => {
      const row = el("div", "wfs-ac-item");
      row.setAttribute("role", "option");
      row.dataset.index = String(index);
      if (index === state.autocompleteActive) row.classList.add("is-active");
      const glyph = el("span", "wfs-ac-glyph", "W");
      const text = el("div", "wfs-ac-text");
      text.append(el("div", "wfs-ac-key", item.key), el("div", "wfs-ac-meta", `${item.source}${item.sample ? ` · ${item.sample}` : ""}`));
      row.append(glyph, text);
      popup.append(row);
    });
  }

  popup.hidden = false;
  const shell = state.refs.editorShell;
  const shellRect = shell.getBoundingClientRect();
  const range = getEditorRange(state);
  let rect = null;
  if (range) {
    const caret = range.cloneRange();
    caret.collapse(true);
    rect = caret.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0 && rect.top === 0 && rect.left === 0)) rect = null;
  }
  const width = Math.max(220, Math.min(330, shellRect.width - 16));
  popup.style.width = `${width}px`;
  const rawLeft = rect ? rect.left - shellRect.left : 8;
  const left = Math.max(8, Math.min(rawLeft, shellRect.width - width - 8));
  const top = rect ? Math.max(6, rect.bottom - shellRect.top + 5) : 32;
  popup.style.left = `${left}px`;
  popup.style.top = `${top}px`;
  const active = popup.querySelector(".wfs-ac-item.is-active");
  if (active) active.scrollIntoView({ block: "nearest" });
}

function updateAutocomplete(state) {
  const live = getEditorRange(state);
  if (!live || !live.collapsed || live.startContainer.nodeType !== Node.TEXT_NODE) {
    closeAutocomplete(state);
    return;
  }
  const node = live.startContainer;
  const offset = live.startOffset;
  const before = node.nodeValue.slice(0, offset);
  const open = before.lastIndexOf("__");
  if (open < 0) {
    closeAutocomplete(state);
    return;
  }
  const query = before.slice(open + 2);
  if (query.length > 60 || query.includes("__") || query.includes("\n")) {
    closeAutocomplete(state);
    return;
  }
  const { results } = searchAutocomplete(state, query);
  state.autocomplete = {
    startNode: node,
    startOffset: open,
    query,
    items: results,
  };
  state.autocompleteActive = 0;
  renderAutocomplete(state);
}

function moveAutocomplete(state, delta) {
  const ac = state.autocomplete;
  if (!ac || !ac.items.length) return;
  const count = ac.items.length;
  state.autocompleteActive = (state.autocompleteActive + delta + count) % count;
  const rows = state.refs.autocomplete.querySelectorAll(".wfs-ac-item");
  rows.forEach((row, index) => row.classList.toggle("is-active", index === state.autocompleteActive));
  const active = rows[state.autocompleteActive];
  if (active) active.scrollIntoView({ block: "nearest" });
}

function chooseAutocomplete(state, index) {
  const ac = state.autocomplete;
  if (!ac) return;
  const item = ac.items[index];
  if (!item || !ac.startNode.isConnected) {
    closeAutocomplete(state);
    return;
  }
  const live = getEditorRange(state);
  if (!live || !live.collapsed || live.endContainer !== ac.startNode) {
    closeAutocomplete(state);
    return;
  }
  const start = Math.min(ac.startOffset, ac.startNode.nodeValue.length);
  const end = Math.min(live.endOffset, ac.startNode.nodeValue.length);
  if (end < start) {
    closeAutocomplete(state);
    return;
  }
  const range = document.createRange();
  range.setStart(ac.startNode, start);
  range.setEnd(ac.startNode, end);
  const chip = createWildcardChip({ type: "wildcard", key: item.key });
  closeAutocomplete(state);
  insertNodesAtRange(state, range, [chip, document.createTextNode(" ")]);
  syncEditorToState(state);
}

function tryConvertCompletedToken(state) {
  const live = getEditorRange(state);
  if (!live || !live.collapsed || live.startContainer.nodeType !== Node.TEXT_NODE) return false;
  const node = live.startContainer;
  const offset = live.startOffset;
  const before = node.nodeValue.slice(0, offset);
  if (!before.endsWith("__")) return false;
  const tail = before.slice(0, -2);
  const open = tail.lastIndexOf("__");
  if (open < 0) return false;
  const rawCandidate = tail.slice(open + 2);
  if (!rawCandidate || rawCandidate.includes("\n")) return false;
  const key = normalizeKey(rawCandidate);
  if (!key || !state.library?.byKey.has(key)) return false;
  const start = offset - (rawCandidate.length + 4);
  if (start < 0) return false;
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, offset);
  const chip = createWildcardChip({ type: "wildcard", key });
  closeAutocomplete(state);
  insertNodesAtRange(state, range, [chip, document.createTextNode(" ")]);
  syncEditorToState(state);
  return true;
}

function insertPlainTextAtCaret(state, text) {
  const editor = state.refs.editor;
  editor.focus({ preventScroll: true });
  let range = getEditorRange(state);
  if (!range) {
    range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
  }
  closeAutocomplete(state);
  if (text === "\n") {
    insertNodesAtRange(state, range, [createSoftBreak(), document.createTextNode("\u200b")], { caretAtStart: true });
  } else {
    const normalized = text.replace(/\r\n?/g, "\n").replace(/\u200b/g, "");
    if (!normalized.includes("\n")) {
      insertNodesAtRange(state, range, [document.createTextNode(normalized)]);
    } else {
      const nodes = [];
      const lines = normalized.split("\n");
      lines.forEach((line, index) => {
        if (line) nodes.push(document.createTextNode(line));
        if (index < lines.length - 1) {
          nodes.push(createSoftBreak(), document.createTextNode("\u200b"));
        }
      });
      insertNodesAtRange(state, range, nodes, { caretAtStart: normalized.endsWith("\n") });
    }
  }
  syncEditorToState(state);
}

function handleSentinelKeys(state, event) {
  if (event.key !== "Backspace" && event.key !== "Delete") return false;
  const live = getEditorRange(state);
  if (!live || !live.collapsed || live.startContainer.nodeType !== Node.TEXT_NODE) return false;
  const node = live.startContainer;
  if (live.startOffset !== 0 || !node.nodeValue.startsWith("\u200b")) return false;
  if (event.key === "Backspace") {
    const previous = node.previousSibling;
    if (previous?.classList?.contains("wfs-chip")) {
      event.preventDefault();
      event.stopPropagation();
      previous.remove();
      syncEditorToState(state);
      return true;
    }
    if (isSoftBreak(previous)) {
      event.preventDefault();
      event.stopPropagation();
      previous.remove();
      syncEditorToState(state);
      return true;
    }
    if (previous?.nodeType === Node.ELEMENT_NODE && previous.tagName === "BR") {
      event.preventDefault();
      event.stopPropagation();
      previous.remove();
      syncEditorToState(state);
      return true;
    }
    return false;
  }
  const next = node.nextSibling;
  if (next?.classList?.contains("wfs-chip")) {
    event.preventDefault();
    event.stopPropagation();
    next.remove();
    syncEditorToState(state);
    return true;
  }
  if (isSoftBreak(next)) {
    event.preventDefault();
    event.stopPropagation();
    next.remove();
    syncEditorToState(state);
    return true;
  }
  if (next?.nodeType === Node.TEXT_NODE) {
    event.preventDefault();
    event.stopPropagation();
    const caret = document.createRange();
    caret.setStart(next, 0);
    caret.collapse(true);
    node.nodeValue = node.nodeValue.slice(1);
    if (!node.nodeValue) node.remove();
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(caret);
    state.savedRange = caret.cloneRange();
    syncEditorToState(state);
    return true;
  }
  return false;
}

function insertWildcardFromLibrary(state, key) {
  if (!state.library?.byKey.has(key)) return;
  closeAutocomplete(state);
  insertNodesAtSelection(state, [createWildcardChip({ type: "wildcard", key })]);
  syncEditorToState(state);
}

function handleEditorInput(state) {
  syncEditorToState(state);
  if (tryConvertCompletedToken(state)) return;
  updateAutocomplete(state);
}

function handleEditorKeydown(state, event) {
  if (event.isComposing) return;
  const ac = state.autocomplete;
  if (ac) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      moveAutocomplete(state, event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      if (ac.items.length) chooseAutocomplete(state, state.autocompleteActive);
      else closeAutocomplete(state);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeAutocomplete(state);
      return;
    }
  }
  if (handleSentinelKeys(state, event)) return;
  if (event.key === "Enter") {
    event.preventDefault();
    event.stopPropagation();
    insertPlainTextAtCaret(state, "\n");
  }
}

function handleEditorClick(state, event) {
  const chip = event.target.closest(".wfs-chip");
  if (!chip) return;
  if (event.target.closest(".wfs-chip-x")) {
    event.preventDefault();
    event.stopPropagation();
    chip.remove();
    closeAutocomplete(state);
    if (serializeEditor(state.refs.editor).length === 0) {
      state.refs.editor.replaceChildren();
      setCaretAtEnd(state, true);
    }
    syncEditorToState(state);
    state.refs.editor.focus({ preventScroll: true });
    return;
  }
  if (chip.dataset.chipType === "group") {
    event.preventDefault();
    event.stopPropagation();
    const piece = pieceFromChip(chip);
    if (piece) openGroupEditor(state, piece);
  }
}

function handleEditorPaste(state, event) {
  event.preventDefault();
  const text = (event.clipboardData || window.clipboardData)?.getData("text/plain") || "";
  if (text) insertPlainTextAtCaret(state, text);
}

/* ------------------------------------------------------------------ */
/* Saved prompts                                                        */
/* ------------------------------------------------------------------ */

function readSavedPrompts() {
  try {
    const raw = window.localStorage.getItem(SAVED_PROMPTS_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data
      .filter((item) => item && typeof item.name === "string" && typeof item.prompt_json === "string")
      .map((item) => ({
        name: item.name.trim().slice(0, 80),
        prompt_json: item.prompt_json,
        saved_at: Number(item.saved_at) || 0,
      }))
      .filter((item) => item.name);
  } catch {
    return [];
  }
}

function writeSavedPrompts(prompts) {
  try {
    window.localStorage.setItem(SAVED_PROMPTS_KEY, JSON.stringify(prompts));
    return true;
  } catch {
    return false;
  }
}

function summarizePromptDoc(doc) {
  let wildcards = 0;
  let groups = 0;
  let options = 0;
  let textChars = 0;
  for (const piece of doc?.sequence || []) {
    if (piece.type === "wildcard") {
      wildcards += 1;
    } else if (piece.type === "group") {
      groups += 1;
      options += (piece.options || []).length;
    } else if (piece.type === "text") {
      textChars += String(piece.text || "").trim().length;
    }
  }
  const parts = [];
  if (wildcards) parts.push(`${formatNumber(wildcards)} wildcard${wildcards === 1 ? "" : "s"}`);
  if (groups) parts.push(`${formatNumber(groups)} random group${groups === 1 ? "" : "s"} (${formatNumber(options)} option${options === 1 ? "" : "s"})`);
  if (textChars) parts.push(`${formatNumber(textChars)} text character${textChars === 1 ? "" : "s"}`);
  return parts.join(" · ") || "Empty prompt";
}

function updateSavedBadge(state) {
  const count = readSavedPrompts().length;
  const button = state.refs.savedButton;
  if (!button) return;
  button.textContent = count ? `Saved (${count})` : "Saved";
  button.title = count
    ? `${count} saved prompt${count === 1 ? "" : "s"} — open, load, or delete them`
    : "No saved prompts yet — save the current prompt with all wildcards and groups";
}

function setSavedMessage(state, text, tone = "") {
  const refs = state.savedRefs;
  if (!refs) return;
  refs.status.textContent = text || "";
  refs.status.classList.toggle("is-error", tone === "error");
  refs.status.classList.toggle("is-warn", tone === "warn");
  refs.status.classList.toggle("is-ok", tone === "ok");
}

function renderSavedSummary(state) {
  const refs = state.savedRefs;
  if (!refs) return;
  const hasContent = documentHasContent(state.doc);
  refs.saveBtn.disabled = !hasContent;
  refs.summary.textContent = hasContent
    ? `Includes: ${summarizePromptDoc(state.doc)}`
    : "Nothing to save yet — add text, wildcards, or a random group first.";
  refs.summary.classList.toggle("is-empty", !hasContent);
}

function renderSavedList(state) {
  const refs = state.savedRefs;
  if (!refs) return;
  const prompts = state.savedPrompts || [];
  refs.list.replaceChildren();
  refs.count.textContent = prompts.length ? `${prompts.length}` : "";
  if (!prompts.length) {
    const empty = el("div", "wfs-saved-empty");
    empty.append(
      el("strong", "", "No saved prompts yet"),
      el("small", "", "Name the current prompt above and press Save. Its text, individual wildcards, and every random group are kept intact.")
    );
    refs.list.append(empty);
    return;
  }
  for (const prompt of prompts) {
    const doc = normalizeDocument(prompt.prompt_json);
    const row = el("div", "wfs-saved-row");
    if (state.savedPendingDelete === prompt.name) row.classList.add("is-confirming-delete");
    const main = el("div", "wfs-saved-main");
    const name = el("div", "wfs-saved-row-name", prompt.name);
    name.title = prompt.name;
    const date = prompt.saved_at ? new Date(prompt.saved_at).toLocaleString() : "";
    const metaText = [summarizePromptDoc(doc), date].filter(Boolean).join(" · ");
    const meta = el("div", "wfs-saved-row-meta", metaText);
    meta.title = metaText;
    main.append(name, meta);

    const actions = el("div", "wfs-saved-row-actions");
    const load = el("button", "wfs-btn wfs-btn-mini wfs-btn-primary-soft", "Load");
    load.type = "button";
    load.dataset.savedLoad = prompt.name;
    load.title = `Load “${prompt.name}” into the prompt editor`;
    const remove = el(
      "button",
      `wfs-btn wfs-btn-mini wfs-btn-ghost wfs-saved-delete${state.savedPendingDelete === prompt.name ? " is-confirming" : ""}`,
      state.savedPendingDelete === prompt.name ? "Confirm delete" : "Delete"
    );
    remove.type = "button";
    remove.dataset.savedDelete = prompt.name;
    remove.title = state.savedPendingDelete === prompt.name ? "Press again to permanently delete this saved prompt" : `Delete “${prompt.name}”`;
    actions.append(load, remove);
    row.append(main, actions);
    refs.list.append(row);
  }
}

function closeSavedPrompts(state, options = {}) {
  const overlay = state.refs.overlay;
  if (overlay) {
    overlay.hidden = true;
    overlay.replaceChildren();
    overlay.onclick = null;
  }
  state.savedOpen = false;
  state.savedRefs = null;
  state.savedPendingOverwrite = "";
  state.savedPendingDelete = "";
  if (options.restoreFocus !== false) {
    state.refs.editor.focus({ preventScroll: true });
    if (!restoreSavedSelection(state)) setCaretAtEnd(state, true);
  }
}

function openSavedPrompts(state, options = {}) {
  if (state.groupEdit || state.folderPicker || state.savedOpen) return;
  syncEditorToState(state, { preview: false });
  closeAutocomplete(state);
  state.savedPrompts = readSavedPrompts();
  state.savedPendingOverwrite = "";
  state.savedPendingDelete = "";
  state.savedOpen = true;

  const overlay = state.refs.overlay;
  overlay.innerHTML = SAVED_SHEET_TEMPLATE;
  overlay.hidden = false;
  const sheet = overlay.querySelector(".wfs-saved-sheet");
  const refs = {
    root: overlay,
    sheet,
    name: overlay.querySelector(".wfs-saved-name"),
    summary: overlay.querySelector(".wfs-saved-summary"),
    status: overlay.querySelector(".wfs-saved-status"),
    list: overlay.querySelector(".wfs-saved-list"),
    count: overlay.querySelector(".wfs-saved-count"),
    saveBtn: overlay.querySelector(".wfs-saved-save"),
    error: overlay.querySelector(".wfs-sheet-error"),
  };
  state.savedRefs = refs;
  refs.name.value = state.lastSavedPromptName || "";
  renderSavedSummary(state);
  renderSavedList(state);

  overlay.onclick = (event) => {
    if (event.target === overlay) {
      closeSavedPrompts(state);
      return;
    }
    const actionButton = event.target.closest("[data-saved-action]");
    if (actionButton) {
      const action = actionButton.dataset.savedAction;
      if (action === "close") closeSavedPrompts(state);
      else if (action === "save") saveCurrentPrompt(state);
      return;
    }
    const loadButton = event.target.closest("[data-saved-load]");
    if (loadButton) {
      loadSavedPrompt(state, loadButton.dataset.savedLoad);
      return;
    }
    const deleteButton = event.target.closest("[data-saved-delete]");
    if (deleteButton) deleteSavedPrompt(state, deleteButton.dataset.savedDelete);
  };
  refs.name.addEventListener("input", () => {
    state.savedPendingOverwrite = "";
    state.savedPendingDelete = "";
    if (refs.saveBtn.textContent !== "Save") refs.saveBtn.textContent = "Save";
    setSavedMessage(state, "");
  });
  refs.name.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      saveCurrentPrompt(state);
    }
  });
  refs.sheet.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeSavedPrompts(state);
    } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      saveCurrentPrompt(state);
    }
  });

  if (options.focusName && !refs.saveBtn.disabled) {
    refs.name.focus({ preventScroll: true });
    refs.name.select();
  } else {
    sheet.focus({ preventScroll: true });
  }
}

function saveCurrentPrompt(state) {
  const refs = state.savedRefs;
  if (!refs) return;
  state.savedPendingDelete = "";
  const name = refs.name.value.trim().replace(/\s+/g, " ").slice(0, 80);
  if (!documentHasContent(state.doc)) {
    setSavedMessage(state, "Nothing to save yet — add text, wildcards, or a random group first.", "error");
    return;
  }
  if (!name) {
    setSavedMessage(state, "Give this prompt a name first.", "error");
    refs.name.focus();
    return;
  }
  const prompts = readSavedPrompts();
  const existing = prompts.find((prompt) => prompt.name.toLowerCase() === name.toLowerCase());
  if (existing && state.savedPendingOverwrite !== name.toLowerCase()) {
    state.savedPendingOverwrite = name.toLowerCase();
    refs.saveBtn.textContent = "Replace";
    setSavedMessage(state, `“${existing.name}” already exists. Press Replace to overwrite it.`, "warn");
    return;
  }
  const record = { name, prompt_json: JSON.stringify(state.doc), saved_at: Date.now() };
  const updated = [record, ...prompts.filter((prompt) => prompt.name.toLowerCase() !== name.toLowerCase())];
  if (!writeSavedPrompts(updated)) {
    setSavedMessage(state, "Couldn’t save — browser storage is unavailable.", "error");
    return;
  }
  state.savedPrompts = updated;
  state.lastSavedPromptName = name;
  state.savedPendingOverwrite = "";
  refs.name.value = name;
  refs.saveBtn.textContent = "Save";
  renderSavedList(state);
  updateSavedBadge(state);
  setSavedMessage(state, existing ? `Replaced “${name}”.` : `Saved “${name}”.`, "ok");
}

function loadSavedPrompt(state, name) {
  const prompts = readSavedPrompts();
  const record = prompts.find((prompt) => prompt.name === name);
  if (!record) {
    state.savedPrompts = prompts;
    renderSavedList(state);
    setSavedMessage(state, "That saved prompt no longer exists.", "error");
    return;
  }
  const doc = normalizeDocument(record.prompt_json);
  state.lastSavedPromptName = record.name;
  closeSavedPrompts(state, { restoreFocus: false });
  closeAutocomplete(state);
  state.doc = doc;
  renderEditor(state, { focus: "end" });
  syncEditorToState(state);
  state.node.setDirtyCanvas?.(true, true);
}

function deleteSavedPrompt(state, name) {
  const refs = state.savedRefs;
  const prompts = readSavedPrompts();
  if (!prompts.some((prompt) => prompt.name === name)) {
    state.savedPrompts = prompts;
    state.savedPendingDelete = "";
    renderSavedList(state);
    setSavedMessage(state, "That saved prompt no longer exists.", "error");
    return;
  }
  if (state.savedPendingDelete !== name) {
    state.savedPendingDelete = name;
    state.savedPendingOverwrite = "";
    if (refs) refs.saveBtn.textContent = "Save";
    renderSavedList(state);
    setSavedMessage(state, `Press Confirm delete to remove “${name}”.`, "warn");
    return;
  }
  const updated = prompts.filter((prompt) => prompt.name !== name);
  if (!writeSavedPrompts(updated)) {
    setSavedMessage(state, "Couldn’t delete — browser storage is unavailable.", "error");
    return;
  }
  state.savedPrompts = updated;
  state.savedPendingDelete = "";
  if (state.lastSavedPromptName === name) state.lastSavedPromptName = "";
  renderSavedList(state);
  updateSavedBadge(state);
  setSavedMessage(state, `Deleted “${name}”.`, "ok");
}

/* ------------------------------------------------------------------ */
/* Folder picker                                                        */
/* ------------------------------------------------------------------ */

function displayFolderPath(picker, path) {
  const base = picker?.basePath || picker?.data?.base_path || "";
  const value = String(path || "");
  if (base && value.startsWith(`${base}/`)) return value.slice(base.length + 1);
  if (base && value === base) return ".";
  return shortenFolderPath(value, 60);
}

function renderFolderSuggestions(state) {
  const picker = state.folderPicker;
  const refs = state.folderPickerRefs;
  if (!picker || !refs) return;
  const suggestions = picker.suggestions || [];
  refs.suggestList.replaceChildren();
  refs.suggest.hidden = !suggestions.length;
  for (const suggestion of suggestions) {
    const row = el("button", "wfs-folder-row wfs-folder-suggest-row");
    row.type = "button";
    row.dataset.folderOpen = suggestion.path;
    row.title = `Browse ${suggestion.path}`;
    const viewing = Boolean(picker.data) && picker.path === suggestion.path;
    if (viewing) row.classList.add("is-current");
    const icon = el("span", "wfs-folder-row-icon");
    icon.innerHTML = FOLDER_ICON_MARKUP;
    const text = el("span", "wfs-folder-row-text");
    text.append(
      el("span", "wfs-folder-row-name", suggestion.name || suggestion.label || folderBaseName(suggestion.path)),
      el("span", "wfs-folder-row-path", displayFolderPath(picker, suggestion.path))
    );
    const side = el("span", "wfs-folder-row-side", viewing ? "Viewing" : "Browse");
    row.append(icon, text, side);
    refs.suggestList.append(row);
    if (viewing) {
      requestAnimationFrame(() => {
        if (state.folderPicker && row.isConnected) row.scrollIntoView({ block: "nearest" });
      });
    }
  }
}

function renderFolderDirectories(state) {
  const picker = state.folderPicker;
  const refs = state.folderPickerRefs;
  if (!picker || !refs) return;
  refs.dirs.replaceChildren();
  if (picker.loading) {
    const box = el("div", "wfs-state");
    box.append(el("div", "wfs-spinner"), el("small", "", "Reading folder…"));
    refs.dirs.append(box);
    return;
  }
  const directories = picker.data?.directories || [];
  if (!directories.length) {
    const box = el("div", "wfs-state");
    box.append(el("small", "", "No subfolders here. You can use this folder or go up."));
    refs.dirs.append(box);
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const directory of directories) {
    const row = el("button", "wfs-folder-row");
    row.type = "button";
    row.dataset.folderOpen = directory.path;
    row.title = directory.path;
    const icon = el("span", "wfs-folder-row-icon");
    icon.innerHTML = FOLDER_ICON_MARKUP;
    const text = el("span", "wfs-folder-row-text");
    text.append(el("span", "wfs-folder-row-name", directory.name));
    const side = el("span", "wfs-folder-row-side", "Open");
    row.append(icon, text, side);
    fragment.append(row);
  }
  refs.dirs.append(fragment);
}

function renderFolderCurrent(state) {
  const picker = state.folderPicker;
  const refs = state.folderPickerRefs;
  if (!picker || !refs) return;
  if (picker.loading) {
    refs.current.textContent = "Reading folder…";
    refs.current.classList.remove("is-empty-folder");
    refs.useBtn.disabled = true;
    refs.up.disabled = true;
    return;
  }
  const data = picker.data;
  if (!data) return;
  refs.input.value = data.path;
  refs.up.disabled = !data.parent;
  refs.useBtn.disabled = !data.parent;
  refs.useBtn.title = data.parent ? `Use ${data.path}` : "Choose a folder inside the drive root";
  const count = Number(data.direct_wildcard_count || 0);
  const sample = Array.isArray(data.direct_sample) ? data.direct_sample : [];
  if (!data.parent) {
    refs.current.textContent = "This is the filesystem root. Open a folder inside it before using it.";
    refs.current.classList.add("is-empty-folder");
  } else if (count > 0) {
    refs.current.textContent = `${formatNumber(count)} wildcard file${count === 1 ? "" : "s"} directly in this folder: ${sample.join(", ")}${count > sample.length ? ", …" : ""}`;
    refs.current.classList.remove("is-empty-folder");
  } else {
    refs.current.textContent = "No .txt, .yaml, or .yml files directly in this folder. Subfolders are indexed too if they contain wildcards.";
    refs.current.classList.add("is-empty-folder");
  }
}

async function loadFolderListing(state, path) {
  const picker = state.folderPicker;
  const refs = state.folderPickerRefs;
  if (!picker || !refs) return;
  const token = (picker.seq = (picker.seq || 0) + 1);
  picker.loading = true;
  picker.error = "";
  refs.error.textContent = "";
  refs.dirs.replaceChildren();
  refs.current.textContent = "Reading folder…";
  refs.useBtn.disabled = true;
  refs.up.disabled = true;
  renderFolderDirectories(state);
  try {
    const data = await apiJson(`/wildcard_studio/folders?path=${encodeURIComponent(path || "")}`);
    if (state.destroyed || state.folderPicker !== picker || picker.seq !== token) return;
    picker.loading = false;
    picker.data = data;
    picker.path = data.path;
    picker.basePath = data.base_path || "";
    picker.suggestions = Array.isArray(data.suggestions) ? data.suggestions : [];
    refs.input.value = data.path;
    renderFolderSuggestions(state);
    renderFolderDirectories(state);
    renderFolderCurrent(state);
    return true;
  } catch (error) {
    if (state.destroyed || state.folderPicker !== picker || picker.seq !== token) return false;
    picker.loading = false;
    picker.data = null;
    picker.error = error.message;
    refs.error.textContent = error.message;
    refs.current.textContent = "";
    refs.current.classList.remove("is-empty-folder");
    refs.input.value = path || "";
    refs.useBtn.disabled = true;
    refs.up.disabled = true;
    refs.dirs.replaceChildren();
    const box = el("div", "wfs-state");
    box.append(el("strong", "", "Can’t open that folder"), el("small", "", error.message));
    refs.dirs.append(box);
    renderFolderSuggestions(state);
    return false;
  }
}

function closeFolderPicker(state, options = {}) {
  const overlay = state.refs.overlay;
  if (overlay) {
    overlay.hidden = true;
    overlay.replaceChildren();
    overlay.onclick = null;
  }
  state.folderPicker = null;
  state.folderPickerRefs = null;
  if (options.restoreFocus !== false) {
    state.refs.folderButton.focus({ preventScroll: true });
  }
}

function chooseFolder(state, path) {
  const folder = normalizeFolder(path);
  if (!folder) return;
  closeFolderPicker(state, { restoreFocus: false });
  state.searchQuery = "";
  state.refs.search.value = "";
  state.refs.searchClear.hidden = true;
  state.activeResultIndex = -1;
  state.focusSearchAfterFolder = true;
  setFolderValue(state, folder);
  state.node.setDirtyCanvas?.(true, true);
  loadCurrentFolderLibrary(state);
  schedulePreview(state, true);
}

function openFolderPicker(state) {
  if (state.groupEdit || state.folderPicker || state.savedOpen) return;
  closeAutocomplete(state);
  const starting = normalizeFolder(state.folder);
  const picker = { seq: 0, path: starting, data: null, loading: true, error: "", suggestions: [], basePath: "" };
  state.folderPicker = picker;
  const overlay = state.refs.overlay;
  overlay.innerHTML = FOLDER_SHEET_TEMPLATE;
  overlay.hidden = false;
  const sheet = overlay.querySelector(".wfs-folder-sheet");
  const refs = {
    root: overlay,
    sheet,
    suggest: overlay.querySelector(".wfs-folder-suggest"),
    suggestList: overlay.querySelector(".wfs-folder-suggest-list"),
    up: overlay.querySelector(".wfs-folder-up"),
    input: overlay.querySelector(".wfs-folder-path-input"),
    current: overlay.querySelector(".wfs-folder-current"),
    dirs: overlay.querySelector(".wfs-folder-dirs"),
    error: overlay.querySelector(".wfs-sheet-error"),
    useBtn: overlay.querySelector('[data-folder-action="use"]'),
  };
  state.folderPickerRefs = refs;
  refs.suggest.hidden = true;

  overlay.onclick = (event) => {
    if (event.target === overlay) {
      closeFolderPicker(state);
      return;
    }
    const actionButton = event.target.closest("[data-folder-action]");
    if (actionButton) {
      const action = actionButton.dataset.folderAction;
      if (action === "cancel") {
        closeFolderPicker(state);
      } else if (action === "up") {
        const parent = state.folderPicker?.data?.parent;
        if (parent) loadFolderListing(state, parent);
      } else if (action === "go") {
        loadFolderListing(state, refs.input.value.trim());
      } else if (action === "use") {
        const picker = state.folderPicker;
        if (picker?.data && !picker.loading) chooseFolder(state, picker.data.path);
      }
      return;
    }
    const row = event.target.closest("[data-folder-open]");
    if (row?.dataset.folderOpen) loadFolderListing(state, row.dataset.folderOpen);
  };
  refs.input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      loadFolderListing(state, refs.input.value.trim());
    }
  });
  refs.sheet.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeFolderPicker(state);
    } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      const picker = state.folderPicker;
      if (picker?.data && !picker.loading) chooseFolder(state, picker.data.path);
    }
  });

  loadFolderListing(state, starting).then((ok) => {
    if (ok || !starting || state.destroyed || state.folderPicker !== picker) return;
    if (!picker.suggestions.length) loadFolderListing(state, "");
  });
  requestAnimationFrame(() => {
    if (state.folderPicker) refs.sheet.focus({ preventScroll: true });
  });
}

/* ------------------------------------------------------------------ */
/* Group editor                                                         */
/* ------------------------------------------------------------------ */

function setGroupError(state, message) {
  if (state.groupRefs?.error) state.groupRefs.error.textContent = message || "";
}

function renderGroupOptions(state) {
  const refs = state.groupRefs;
  const edit = state.groupEdit;
  if (!refs || !edit) return;
  refs.options.replaceChildren();
  const count = edit.options.length;
  refs.count.textContent = `${count} option${count === 1 ? "" : "s"}`;
  if (!count) {
    refs.options.append(el("div", "wfs-group-empty", "No options yet — add wildcards or a text option below."));
    return;
  }
  edit.options.forEach((option, index) => {
    const row = el("div", "wfs-option-row");
    const badge = el(
      "span",
      `wfs-option-badge${option.type === "text" ? " is-text" : ""}`,
      option.type === "wildcard" ? "W" : "A"
    );
    const text = el("div", "wfs-option-text", option.type === "wildcard" ? option.key : option.text || "(empty)");
    text.title = optionLabel(option);
    if (option.type === "wildcard") {
      const tail = el("small", "", "wildcard");
      text.append(tail);
    } else {
      const tail = el("small", "", "text");
      text.append(tail);
    }
    const remove = el("button", "wfs-option-remove", "×");
    remove.type = "button";
    remove.dataset.removeOption = String(index);
    remove.title = "Remove option";
    remove.setAttribute("aria-label", `Remove option ${index + 1}`);
    row.append(badge, text, remove);
    refs.options.append(row);
  });
  refs.options.scrollTop = refs.options.scrollHeight;
}

function groupHasWildcard(edit, key) {
  return Boolean(edit?.options.some((option) => option.type === "wildcard" && option.key === key));
}

function updateGroupResultCount(state) {
  const refs = state.groupRefs;
  if (!refs) return;
  const query = state.groupSearchQuery.trim();
  if (!query || !state.groupResults.length) {
    refs.resultCount.textContent = "";
    return;
  }
  const total = state.groupSearchTotal;
  const shown = state.groupSearchShown;
  if (shown < total) {
    refs.resultCount.textContent = `Showing ${formatNumber(shown)} of ${formatNumber(total)} — scroll for more`;
  } else {
    refs.resultCount.textContent = `${formatNumber(total)} match${total === 1 ? "" : "es"}`;
  }
}

function updateGroupResultButtons(state) {
  const refs = state.groupRefs;
  const edit = state.groupEdit;
  if (!refs || !edit) return;
  refs.results.querySelectorAll(".wfs-result[data-add-key]").forEach((button) => {
    const key = button.dataset.addKey;
    const added = groupHasWildcard(edit, key);
    button.classList.toggle("is-added", added);
    button.disabled = added;
    const badge = button.querySelector(".wfs-result-add");
    if (badge) badge.textContent = added ? "Added" : "+ Add";
    button.setAttribute("aria-label", added ? `${key} is already added` : `Add ${key} to group`);
  });
}

function appendGroupResults(state) {
  const refs = state.groupRefs;
  const edit = state.groupEdit;
  if (!refs || !edit) return;
  const results = state.groupResults;
  const start = state.groupSearchShown;
  if (start >= results.length) {
    updateGroupResultCount(state);
    return;
  }
  const end = Math.min(results.length, start + GROUP_RESULT_BATCH);
  const fragment = document.createDocumentFragment();
  for (let index = start; index < end; index += 1) {
    const item = results[index];
    const added = groupHasWildcard(edit, item.key);
    const button = buildResultButton(item, { addMode: true, added });
    button.dataset.addKey = item.key;
    button.disabled = added;
    button.setAttribute("aria-label", added ? `${item.key} is already added` : `Add ${item.key} to group`);
    fragment.append(button);
  }
  state.groupSearchShown = end;
  if (end >= results.length) {
    fragment.append(el("div", "wfs-group-results-end", `All ${formatNumber(results.length)} match${results.length === 1 ? "" : "es"} shown`));
  }
  refs.results.append(fragment);
  updateGroupResultCount(state);
}

function resetGroupResults(state) {
  const refs = state.groupRefs;
  const edit = state.groupEdit;
  if (!refs || !edit) return;
  refs.results.replaceChildren();
  refs.results.scrollTop = 0;
  state.groupResults = [];
  state.groupSearchTotal = 0;
  state.groupSearchShown = 0;
  updateGroupResultCount(state);
  if (!normalizeFolder(state.folder)) {
    const box = el("div", "wfs-state");
    box.append(el("small", "", "Choose a wildcard folder in the main panel to browse wildcards here. Plain-text options still work."));
    refs.results.append(box);
    return;
  }
  if (!state.library) {
    const box = el("div", "wfs-state");
    box.append(el("div", "wfs-spinner"), el("small", "", "Loading wildcard library…"));
    refs.results.append(box);
    return;
  }
  if (!state.groupSearchQuery.trim()) {
    const box = el("div", "wfs-state");
    box.append(el("small", "", "Start typing above to find wildcards for this group."));
    refs.results.append(box);
    return;
  }
  const { results, total } = searchItems(state.library, state.groupSearchQuery, Number.MAX_SAFE_INTEGER);
  state.groupResults = results;
  state.groupSearchTotal = total;
  if (!results.length) {
    const box = el("div", "wfs-state");
    box.append(el("small", "", "No wildcards match that search."));
    refs.results.append(box);
    return;
  }
  appendGroupResults(state);
}

function addGroupWildcard(state, key) {
  const edit = state.groupEdit;
  if (!edit || !state.library?.byKey.has(key)) return;
  if (groupHasWildcard(edit, key)) return;
  edit.options.push({ type: "wildcard", key });
  setGroupError(state, "");
  renderGroupOptions(state);
  updateGroupResultButtons(state);
}

function addGroupText(state) {
  const edit = state.groupEdit;
  const refs = state.groupRefs;
  if (!edit || !refs) return;
  const value = refs.text.value.trim();
  if (!value) {
    refs.text.focus();
    return;
  }
  if (edit.options.some((option) => option.type === "text" && option.text === value)) {
    setGroupError(state, "That text option is already in the group.");
    refs.text.focus();
    refs.text.select();
    return;
  }
  edit.options.push({ type: "text", text: value });
  refs.text.value = "";
  setGroupError(state, "");
  renderGroupOptions(state);
  refs.text.focus();
}

function removeGroupOption(state, index) {
  const edit = state.groupEdit;
  if (!edit || index < 0 || index >= edit.options.length) return;
  edit.options.splice(index, 1);
  setGroupError(state, "");
  renderGroupOptions(state);
  updateGroupResultButtons(state);
}

function openGroupEditor(state, existingGroup = null, prefillKey = null) {
  if (state.groupEdit || state.folderPicker || state.savedOpen) return;
  syncEditorToState(state, { preview: false });
  let source = null;
  if (existingGroup) {
    source = state.doc.sequence.find((piece) => piece.type === "group" && piece.id === existingGroup.id);
    if (!source) return;
  }
  const edit = {
    mode: existingGroup ? "edit" : "new",
    id: existingGroup?.id || makeGroupId(),
    name: source?.name || "",
    options: source ? cloneGroup(source).options : [],
  };
  if (prefillKey && state.library?.byKey.has(prefillKey) && !edit.options.some((option) => option.type === "wildcard" && option.key === prefillKey)) {
    edit.options.push({ type: "wildcard", key: prefillKey });
  }
  state.groupEdit = edit;
  state.groupSearchQuery = "";
  closeAutocomplete(state);

  const overlay = state.refs.overlay;
  overlay.innerHTML = GROUP_SHEET_TEMPLATE;
  overlay.hidden = false;
  const sheet = overlay.querySelector(".wfs-sheet");
  const refs = {
    root: overlay,
    sheet,
    name: overlay.querySelector(".wfs-group-name"),
    options: overlay.querySelector(".wfs-group-options"),
    count: overlay.querySelector(".wfs-group-count"),
    text: overlay.querySelector(".wfs-group-text"),
    search: overlay.querySelector(".wfs-group-search"),
    results: overlay.querySelector(".wfs-group-results"),
    resultCount: overlay.querySelector(".wfs-group-result-count"),
    error: overlay.querySelector(".wfs-sheet-error"),
  };
  state.groupRefs = refs;
  refs.name.value = edit.name;
  state.groupResults = [];
  state.groupSearchTotal = 0;
  state.groupSearchShown = 0;

  renderGroupOptions(state);
  resetGroupResults(state);

  refs.name.addEventListener("input", () => {
    if (state.groupEdit) state.groupEdit.name = refs.name.value;
  });
  refs.name.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      refs.search.focus();
    }
  });
  refs.search.disabled = !state.library || !normalizeFolder(state.folder);
  refs.search.placeholder = state.library
    ? "Search the wildcard library…"
    : normalizeFolder(state.folder)
      ? "Loading wildcard library…"
      : "Choose a folder in the main panel first";
  refs.search.addEventListener("input", () => {
    state.groupSearchQuery = refs.search.value;
    resetGroupResults(state);
  });
  refs.search.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const first = refs.results.querySelector(".wfs-result:not(.is-added):not(:disabled)");
      if (first?.dataset.addKey) addGroupWildcard(state, first.dataset.addKey);
    }
  });
  refs.results.addEventListener("scroll", () => {
    if (refs.results.scrollTop + refs.results.clientHeight >= refs.results.scrollHeight - 48) {
      appendGroupResults(state);
    }
  });
  refs.text.addEventListener("input", () => setGroupError(state, ""));
  refs.text.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addGroupText(state);
    }
  });
  refs.sheet.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeGroupEditor(state, { restoreFocus: true });
    } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      applyGroupEditor(state);
    }
  });
  overlay.onclick = (event) => {
    if (event.target === overlay) {
      closeGroupEditor(state, { restoreFocus: true });
      return;
    }
    const actionButton = event.target.closest("[data-group-action]");
    if (actionButton) {
      const action = actionButton.dataset.groupAction;
      if (action === "cancel") closeGroupEditor(state, { restoreFocus: true });
      else if (action === "add-text") addGroupText(state);
      else if (action === "done") applyGroupEditor(state);
      return;
    }
    const removeButton = event.target.closest("[data-remove-option]");
    if (removeButton) {
      removeGroupOption(state, Number(removeButton.dataset.removeOption));
      return;
    }
    const resultButton = event.target.closest("[data-add-key]");
    if (resultButton && !resultButton.disabled) {
      addGroupWildcard(state, resultButton.dataset.addKey);
    }
  };

  requestAnimationFrame(() => {
    if (!state.groupEdit) return;
    setGroupError(state, "");
    refs.search.focus();
  });
}

function closeGroupEditor(state, options = {}) {
  const overlay = state.refs.overlay;
  if (overlay) {
    overlay.hidden = true;
    overlay.replaceChildren();
    overlay.onclick = null;
  }
  state.groupEdit = null;
  state.groupRefs = null;
  state.groupSearchQuery = "";
  state.groupResults = [];
  state.groupSearchTotal = 0;
  state.groupSearchShown = 0;
  if (options.restoreFocus !== false) {
    state.refs.editor.focus({ preventScroll: true });
    if (!restoreSavedSelection(state)) setCaretAtEnd(state, true);
  }
}

function applyGroupEditor(state) {
  const edit = state.groupEdit;
  if (!edit) return;
  if (!edit.options.length) {
    setGroupError(state, "Add at least one option — a wildcard or some text.");
    return;
  }
  const group = {
    type: "group",
    id: edit.id,
    name: String(edit.name || "").trim().slice(0, 60),
    options: edit.options.map(cloneOption),
  };
  const wasEdit = edit.mode === "edit";
  closeGroupEditor(state, { restoreFocus: false });
  if (wasEdit) {
    let found = false;
    state.doc = {
      version: 1,
      sequence: state.doc.sequence.map((piece) => {
        if (piece.type === "group" && piece.id === group.id) {
          found = true;
          return group;
        }
        return piece;
      }),
    };
    if (found) {
      renderEditor(state, { focus: "group", groupId: group.id });
      syncEditorToState(state);
      return;
    }
  }
  insertNodesAtSelection(state, [createGroupChip(group)]);
  syncEditorToState(state);
  state.refs.editor.focus({ preventScroll: true });
}

/* ------------------------------------------------------------------ */
/* Preview                                                              */
/* ------------------------------------------------------------------ */

function setPreviewStatus(state, text, title = "") {
  state.refs.previewStatus.textContent = text || "";
  state.refs.previewStatus.title = title || "";
}

function setResolvedPlaceholder(state) {
  const { resolved, picked, warnings } = state.refs;
  resolved.replaceChildren(el("span", "wfs-placeholder", "Your resolved prompt will appear here."));
  picked.hidden = true;
  picked.replaceChildren();
  warnings.hidden = true;
  warnings.replaceChildren();
  state.lastResolvedPrompt = "";
  state.lastPreviewSeed = null;
  setPreviewStatus(state, "");
}

function renderWarnings(state, warnings) {
  const box = state.refs.warnings;
  box.replaceChildren();
  if (!warnings || !warnings.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  for (const warning of warnings) {
    const row = el("div", "wfs-warning");
    row.append(el("span", "wfs-warning-badge", "!"), el("span", "", warning));
    box.append(row);
  }
}

function renderPicked(state, selections) {
  const box = state.refs.picked;
  box.replaceChildren();
  const groups = (selections || []).filter((selection) => selection.kind === "group");
  if (!groups.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.append(el("span", "wfs-picked-label", "Rolled"));
  for (const pick of groups.slice(0, 4)) {
    const pill = el("span", "wfs-pick", `${pick.group || "Group"} → ${pick.chosen || "(empty)"}`);
    pill.title = `${pick.group || "Group"}: ${pick.chosen || "(empty)"}`;
    box.append(pill);
  }
  if (groups.length > 4) {
    box.append(el("span", "", `+${groups.length - 4} more`));
  }
}

function schedulePreview(state, immediate = false) {
  if (state.destroyed) return;
  clearTimeout(state.previewTimer);
  state.previewTimer = setTimeout(() => resolvePreview(state), immediate ? 0 : PREVIEW_DEBOUNCE_MS);
}

async function resolvePreview(state) {
  if (state.destroyed) return;
  const seedWidget = getSeedWidget(state);
  const seed = Number(seedWidget?.value ?? 0) || 0;
  if (!documentHasContent(state.doc)) {
    state.previewSeq += 1;
    setResolvedPlaceholder(state);
    return;
  }
  const token = (state.previewSeq = (state.previewSeq || 0) + 1);
  setPreviewStatus(state, "Resolving…");
  try {
    const data = await apiJson("/wildcard_studio/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt_json: JSON.stringify(state.doc), seed, folder: state.folder || "" }),
    });
    if (state.destroyed || token !== state.previewSeq) return;
    state.lastResolvedPrompt = data.prompt || "";
    state.lastPreviewSeed = seed;
    const resolved = state.refs.resolved;
    resolved.replaceChildren();
    if (data.prompt) resolved.append(document.createTextNode(data.prompt));
    else resolved.append(el("span", "wfs-placeholder", "(The selected options resolved to empty text.)"));
    renderPicked(state, data.selections || []);
    renderWarnings(state, data.warnings || []);
    setPreviewStatus(state, `Seed ${seed}`, `Preview generated with seed ${seed}`);
  } catch (error) {
    if (state.destroyed || token !== state.previewSeq) return;
    state.lastResolvedPrompt = "";
    state.lastPreviewSeed = null;
    setPreviewStatus(state, "Preview failed");
    const resolved = state.refs.resolved;
    resolved.replaceChildren(el("span", "wfs-placeholder", "Could not resolve the preview."));
    state.refs.picked.hidden = true;
    renderWarnings(state, [error.message]);
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.left = "-9999px";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

async function handleCopy(state) {
  if (!state.lastResolvedPrompt) {
    setPreviewStatus(state, "Nothing to copy yet");
    return;
  }
  const ok = await copyText(state.lastResolvedPrompt);
  if (ok) {
    setPreviewStatus(state, "Copied");
    clearTimeout(state.statusTimer);
    state.statusTimer = setTimeout(() => {
      if (state.destroyed) return;
      if (state.lastPreviewSeed !== null) setPreviewStatus(state, `Seed ${state.lastPreviewSeed}`);
    }, 1500);
  } else {
    setPreviewStatus(state, "Copy failed");
  }
}

function rerollSeed(state) {
  const seedWidget = getSeedWidget(state);
  if (!seedWidget) return;
  const next = Math.floor(Math.random() * 0xFFFFFFFF);
  seedWidget.value = next;
  state.lastSeed = next;
  try {
    seedWidget.callback?.(next, app.canvas, state.node);
  } catch {
    // A native seed callback is optional; the value is already updated.
  }
  state.node.setDirtyCanvas?.(true, true);
  schedulePreview(state, true);
}

/* ------------------------------------------------------------------ */
/* Wiring                                                               */
/* ------------------------------------------------------------------ */

function bindPanelEvents(state) {
  const { panel, editor, editorShell, search, searchClear, results, overlay } = state.refs;

  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") return;
    if (!(event.ctrlKey || event.metaKey)) event.stopPropagation();
  });
  panel.addEventListener("keyup", (event) => {
    if (event.key === "Escape") return;
    if (!(event.ctrlKey || event.metaKey)) event.stopPropagation();
  });
  panel.addEventListener("wheel", (event) => event.stopPropagation(), { passive: true });

  panel.addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-action]");
    if (!actionButton) return;
    const action = actionButton.dataset.action;
    if (action === "choose-folder") {
      openFolderPicker(state);
    } else if (action === "save-prompt") {
      openSavedPrompts(state, { focusName: true });
    } else if (action === "open-saved") {
      openSavedPrompts(state, { focusName: false });
    } else if (action === "refresh") {
      refreshLibrary(state);
    } else if (action === "clear-search") {
      search.value = "";
      state.searchQuery = "";
      state.activeResultIndex = -1;
      searchClear.hidden = true;
      renderResults(state);
      search.focus();
    } else if (action === "new-group") {
      openGroupEditor(state, null);
    } else if (action === "clear") {
      if (state.clearArmed) {
        state.clearArmed = false;
        actionButton.textContent = "Clear";
        actionButton.title = "Clear the prompt";
        closeAutocomplete(state);
        state.doc = emptyDocument();
        renderEditor(state, { focus: "end" });
        syncEditorToState(state);
      } else {
        state.clearArmed = true;
        actionButton.textContent = "Confirm?";
        actionButton.title = "Click again to clear the whole prompt";
        clearTimeout(state.clearTimer);
        state.clearTimer = setTimeout(() => {
          if (state.destroyed) return;
          state.clearArmed = false;
          const button = panel.querySelector('[data-action="clear"]');
          if (button) {
            button.textContent = "Clear";
            button.title = "Clear the prompt";
          }
        }, 2600);
      }
    } else if (action === "reroll") {
      rerollSeed(state);
    } else if (action === "copy") {
      handleCopy(state);
    } else if (action === "insert-selected") {
      if (state.groupEdit) {
        const key = state.selectedKey;
        if (key) addGroupWildcard(state, key);
      } else if (state.selectedKey) {
        insertWildcardFromLibrary(state, state.selectedKey);
      }
    } else if (action === "group-selected") {
      if (state.groupEdit) {
        closeGroupEditor(state, { restoreFocus: true });
      } else if (state.selectedKey) {
        openGroupEditor(state, null, state.selectedKey);
      }
    }
  });

  // Group chips are opened from the editor.
  editor.addEventListener("mousedown", (event) => {
    const chip = event.target.closest(".wfs-chip");
    if (chip && (event.target.closest(".wfs-chip-x") || chip.dataset.chipType === "group")) {
      event.preventDefault();
    }
  });
  editor.addEventListener("click", (event) => {
    handleEditorClick(state, event);
    saveSelection(state);
  });
  editor.addEventListener("keydown", (event) => handleEditorKeydown(state, event));
  editor.addEventListener("input", (event) => {
    if (event.isComposing) return;
    handleEditorInput(state);
  });
  editor.addEventListener("keyup", () => {
    saveSelection(state);
  });
  editor.addEventListener("mouseup", () => saveSelection(state));
  editor.addEventListener("focus", () => saveSelection(state));
  editor.addEventListener("blur", () => {
    setTimeout(() => {
      if (state.destroyed) return;
      if (document.activeElement !== editor && !overlay.contains(document.activeElement)) closeAutocomplete(state);
    }, 140);
  });
  editor.addEventListener("paste", (event) => handleEditorPaste(state, event));
  editor.addEventListener("drop", (event) => event.preventDefault());
  editor.addEventListener("compositionstart", () => {
    state.composing = true;
  });
  editor.addEventListener("compositionend", () => {
    state.composing = false;
    handleEditorInput(state);
  });

  const ac = state.refs.autocomplete;
  ac.addEventListener("mousedown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const row = event.target.closest(".wfs-ac-item");
    if (!row) return;
    chooseAutocomplete(state, Number(row.dataset.index));
  });
  ac.addEventListener("mousemove", (event) => {
    const row = event.target.closest(".wfs-ac-item");
    if (!row) return;
    const index = Number(row.dataset.index);
    if (index === state.autocompleteActive) return;
    state.autocompleteActive = index;
    ac.querySelectorAll(".wfs-ac-item").forEach((item, itemIndex) => {
      item.classList.toggle("is-active", itemIndex === index);
    });
  });

  search.addEventListener("input", () => {
    state.searchQuery = search.value;
    state.activeResultIndex = -1;
    searchClear.hidden = state.searchQuery === "";
    renderResults(state);
  });
  search.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!state.results?.length) return;
      event.preventDefault();
      let index;
      if (event.key === "ArrowDown") {
        index = state.activeResultIndex < 0 ? 0 : Math.min(state.results.length - 1, state.activeResultIndex + 1);
      } else {
        index = state.activeResultIndex < 0 ? 0 : Math.max(0, state.activeResultIndex - 1);
      }
      const item = state.results[index];
      selectWildcard(state, item.key, { index, scroll: true });
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (!state.results?.length) return;
      const index = state.activeResultIndex >= 0 ? state.activeResultIndex : 0;
      const item = state.results[index];
      selectWildcard(state, item.key, { index, scroll: true });
      insertWildcardFromLibrary(state, item.key);
    } else if (event.key === "Escape") {
      if (search.value) {
        event.preventDefault();
        search.value = "";
        state.searchQuery = "";
        state.activeResultIndex = -1;
        searchClear.hidden = true;
        renderResults(state);
      }
    }
  });

  results.addEventListener("click", (event) => {
    const button = event.target.closest(".wfs-result");
    if (!button?.dataset.key) return;
    const index = Number(button.dataset.index ?? -1);
    selectWildcard(state, button.dataset.key, { index: index >= 0 ? index : undefined });
  });
  results.addEventListener("dblclick", (event) => {
    const button = event.target.closest(".wfs-result");
    if (!button?.dataset.key) return;
    selectWildcard(state, button.dataset.key);
    insertWildcardFromLibrary(state, button.dataset.key);
  });
  results.addEventListener("scroll", () => {
    if (results.scrollTop + results.clientHeight >= results.scrollHeight - 48) {
      appendMainResults(state);
    }
  });

  state.abortController = new AbortController();
  document.addEventListener(
    "selectionchange",
    () => {
      if (state.destroyed) return;
      const selection = document.getSelection();
      if (!selection || !selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      if (editor.contains(range.startContainer) && editor.contains(range.endContainer)) {
        state.savedRange = range.cloneRange();
      }
    },
    { signal: state.abortController.signal }
  );
}

function createState(node, hiddenWidget, folderWidget) {
  const panel = document.createElement("div");
  panel.className = "wfs-host";
  panel.style.flex = "0 0 auto";
  const root = document.createElement("div");
  root.className = "wfs-panel";
  root.innerHTML = PANEL_TEMPLATE;
  panel.append(root);

  const refs = {
    panel: root,
    host: panel,
    refresh: root.querySelector(".wfs-refresh"),
    libCount: root.querySelector(".wfs-lib-count"),
    editorShell: root.querySelector(".wfs-editor-shell"),
    editor: root.querySelector(".wfs-editor"),
    autocomplete: root.querySelector(".wfs-autocomplete"),
    editorCount: root.querySelector(".wfs-editor-count"),
    previewStatus: root.querySelector(".wfs-preview-status"),
    resolved: root.querySelector(".wfs-resolved"),
    picked: root.querySelector(".wfs-picked"),
    warnings: root.querySelector(".wfs-warnings"),
    libMeta: root.querySelector(".wfs-lib-meta"),
    folderButton: root.querySelector(".wfs-folder-btn"),
    folderName: root.querySelector(".wfs-folder-name"),
    folderPath: root.querySelector(".wfs-folder-path"),
    savedButton: root.querySelector(".wfs-saved-prompts-btn"),
    search: root.querySelector(".wfs-search"),
    searchClear: root.querySelector(".wfs-search-clear"),
    results: root.querySelector(".wfs-results"),
    detailEmpty: root.querySelector(".wfs-detail-empty"),
    detailBody: root.querySelector(".wfs-detail-body"),
    detailName: root.querySelector(".wfs-detail-name"),
    detailMeta: root.querySelector(".wfs-detail-meta"),
    detailSample: root.querySelector(".wfs-detail-sample"),
    insertSelected: root.querySelector('[data-action="insert-selected"]'),
    groupSelected: root.querySelector('[data-action="group-selected"]'),
    overlay: root.querySelector(".wfs-overlay"),
  };

  const state = {
    node,
    hiddenWidget,
    folderWidget,
    folder: normalizeFolder(folderWidget?.value ?? ""),
    folderPicker: null,
    folderPickerRefs: null,
    focusSearchAfterFolder: false,
    savedOpen: false,
    savedRefs: null,
    savedPrompts: [],
    savedPendingOverwrite: "",
    savedPendingDelete: "",
    lastSavedPromptName: "",
    refs,
    doc: normalizeDocument(hiddenWidget?.value ?? ""),
    library: null,
    libraryError: null,
    searchQuery: "",
    results: [],
    resultsShown: 0,
    activeResultIndex: -1,
    selectedKey: null,
    selectedPreview: null,
    previewCache: new Map(),
    previewToken: 0,
    previewSeq: 0,
    previewTimer: null,
    statusTimer: null,
    clearTimer: null,
    clearArmed: false,
    lastResolvedPrompt: "",
    lastPreviewSeed: null,
    lastSeed: null,
    savedRange: null,
    autocomplete: null,
    autocompleteActive: 0,
    composing: false,
    groupEdit: null,
    groupRefs: null,
    groupSearchQuery: "",
    groupResults: [],
    groupSearchTotal: 0,
    groupSearchShown: 0,
    refreshing: false,
    destroyed: false,
    abortController: null,
    seedTimer: null,
  };
  return state;
}

function updatePanelHeight(state) {
  if (!state?.refs?.host) return;
  const host = state.refs.host;
  const nodeElement = host.closest(".lg-node");
  const hasCssNodeHeight = Boolean(nodeElement?.style.getPropertyValue("--node-height"));
  if (hasCssNodeHeight) {
    // The Vue node renderer exposes --node-height on the node element. Let the
    // stylesheet derive the panel height from it so ComfyUI can measure and
    // shrink the node freely while dragging the resize handles.
    if (host.style.height) host.style.removeProperty("height");
    state.panelHeight = null;
    return;
  }
  // Fallback for the legacy canvas renderer, which has no --node-height property.
  const node = state.node;
  const domWidget = state.domWidget;
  const total = Number(node.size?.[1] || 0);
  const widgetY = Number(domWidget?.last_y ?? 72);
  const height = Math.max(PANEL_MIN_HEIGHT, Math.floor(total - widgetY - 10));
  if (state.panelHeight === height) return;
  state.panelHeight = height;
  host.style.height = `${height}px`;
}

function attachStudio(node) {
  if (node.__wildcardStudio) return node.__wildcardStudio;
  const hidden = getWidget(node, PROMPT_WIDGET);
  const hiddenFolder = getWidget(node, FOLDER_WIDGET);
  hideInternalWidget(hidden);
  hideInternalWidget(hiddenFolder);
  const state = createState(node, hidden, hiddenFolder);
  node.__wildcardStudio = state;

  const domWidget = node.addDOMWidget("wildcard_studio_ui", "wildcard-studio", state.refs.host, {
    serialize: false,
    hideOnZoom: false,
    getMinHeight: () => PANEL_MIN_HEIGHT,
    getValue: () => "",
    setValue: () => {},
  });
  domWidget.computeSize = function computeSize(width) {
    const nodeWidth = Math.max(MIN_WIDTH, node.size?.[0] || width || DEFAULT_WIDTH);
    return [nodeWidth, PANEL_DEFAULT_HEIGHT];
  };
  state.domWidget = domWidget;

  const onResize = node.onResize;
  node.onResize = function () {
    const result = onResize?.apply(this, arguments);
    requestAnimationFrame(() => updatePanelHeight(state));
    return result;
  };

  bindPanelEvents(state);
  updatePanelHeight(state);
  updateFolderUi(state);
  updateSavedBadge(state);
  renderEditor(state);
  syncEditorToState(state, { preview: false });
  loadCurrentFolderLibrary(state);
  schedulePreview(state, true);

  const seedWidget = getSeedWidget(state);
  if (seedWidget) {
    state.lastSeed = seedWidget.value;
    state.seedTimer = setInterval(() => {
      if (state.destroyed) return;
      const current = seedWidget.value;
      if (current !== state.lastSeed) {
        state.lastSeed = current;
        schedulePreview(state);
      }
    }, 500);
  }
  return state;
}

function reloadConfiguredStudio(state) {
  if (!state || state.destroyed) return;
  closeAutocomplete(state);
  if (state.groupEdit) closeGroupEditor(state, { restoreFocus: false });
  if (state.folderPicker) closeFolderPicker(state, { restoreFocus: false });
  if (state.savedOpen) closeSavedPrompts(state, { restoreFocus: false });
  updateSavedBadge(state);
  state.doc = normalizeDocument(state.hiddenWidget?.value ?? "");
  renderEditor(state);
  syncBackingWidget(state);
  const folder = normalizeFolder(state.folderWidget?.value ?? "");
  state.folder = folder;
  state.searchQuery = "";
  state.refs.search.value = "";
  state.refs.searchClear.hidden = true;
  state.activeResultIndex = -1;
  state.focusSearchAfterFolder = false;
  setDetailEmpty(state);
  if (folder) {
    loadCurrentFolderLibrary(state);
  } else {
    state.library = null;
    state.libraryError = null;
    renderFolderEmpty(state);
  }
  schedulePreview(state, true);
}

/* ------------------------------------------------------------------ */
/* Extension registration                                               */
/* ------------------------------------------------------------------ */

function injectStyles() {
  const href = new URL("./wildcard_studio.css", import.meta.url).href;
  if (document.querySelector('link[data-wildcard-studio-style="1"]')) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.wildcardStudioStyle = "1";
  document.head.append(link);
}

app.registerExtension({
  name: "WildcardStudio",
  setup() {
    injectStyles();
  },
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== NODE_TYPE) return;

    const onNodeCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      const result = onNodeCreated?.apply(this, arguments);
      attachStudio(this);
      requestAnimationFrame(() => {
        if (!this.size) return;
        const width = Math.max(this.size[0] || DEFAULT_WIDTH, MIN_WIDTH);
        const computed = this.computeSize?.() || [width, PANEL_MIN_HEIGHT];
        this.setSize?.([width, Math.max(this.size[1] || 0, computed[1] || PANEL_MIN_HEIGHT)]);
        updatePanelHeight(this.__wildcardStudio);
        requestAnimationFrame(() => updatePanelHeight(this.__wildcardStudio));
      });
      return result;
    };

    const onConfigure = nodeType.prototype.onConfigure;
    nodeType.prototype.onConfigure = function () {
      const result = onConfigure?.apply(this, arguments);
      if (!this.__wildcardStudio) attachStudio(this);
      reloadConfiguredStudio(this.__wildcardStudio);
      requestAnimationFrame(() => updatePanelHeight(this.__wildcardStudio));
      return result;
    };

    const onRemoved = nodeType.prototype.onRemoved;
    nodeType.prototype.onRemoved = function () {
      const state = this.__wildcardStudio;
      if (state) {
        state.destroyed = true;
        clearTimeout(state.previewTimer);
        clearTimeout(state.statusTimer);
        clearTimeout(state.clearTimer);
        clearInterval(state.seedTimer);
        state.abortController?.abort();
        state.__removed = true;
        this.__wildcardStudio = null;
      }
      return onRemoved?.apply(this, arguments);
    };
  },
});
