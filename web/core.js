export function normalizeKey(value) {
  return String(value ?? "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/ /g, "-")
    .toLowerCase();
}

export function emptyDocument() {
  return { version: 1, sequence: [] };
}

function normalizePiece(piece, index) {
  if (!piece || typeof piece !== "object") return null;
  const type = String(piece.type ?? "").trim().toLowerCase();
  if (type === "text") {
    const text = piece.text == null ? "" : String(piece.text);
    return text === "" ? null : { type: "text", text };
  }
  if (type === "wildcard") {
    const key = normalizeKey(piece.key ?? piece.wildcard ?? "");
    return key ? { type: "wildcard", key } : null;
  }
  if (type === "group") {
    const options = [];
    for (const option of Array.isArray(piece.options) ? piece.options : []) {
      if (typeof option === "string") {
        const raw = option.trim();
        if (!raw) continue;
        if (raw.startsWith("__") && raw.endsWith("__") && raw.length > 4) {
          options.push({ type: "wildcard", key: normalizeKey(raw.slice(2, -2)) });
        } else {
          options.push({ type: "text", text: raw });
        }
        continue;
      }
      if (!option || typeof option !== "object") continue;
      const optionType = String(option.type ?? "").trim().toLowerCase();
      if (optionType === "wildcard") {
        const key = normalizeKey(option.key ?? option.wildcard ?? "");
        if (key) options.push({ type: "wildcard", key });
      } else if (optionType === "text") {
        const text = option.text == null ? "" : String(option.text);
        if (text.trim()) options.push({ type: "text", text });
      }
    }
    if (!options.length) return null;
    const id = String(piece.id || `group-${index}`).trim() || `group-${index}`;
    return { type: "group", id, name: String(piece.name ?? "").trim(), options };
  }
  return null;
}

export function normalizeDocument(value) {
  let data = value;
  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return emptyDocument();
    try {
      data = JSON.parse(raw);
    } catch {
      return { version: 1, sequence: [{ type: "text", text: value }] };
    }
  }
  if (Array.isArray(data)) data = { version: 1, sequence: data };
  if (!data || typeof data !== "object" || !Array.isArray(data.sequence)) {
    return emptyDocument();
  }
  const sequence = [];
  data.sequence.forEach((piece, index) => {
    const item = normalizePiece(piece, index);
    if (!item) return;
    if (item.type === "text" && sequence.length && sequence[sequence.length - 1].type === "text") {
      sequence[sequence.length - 1].text += item.text;
    } else {
      sequence.push(item);
    }
  });
  return { version: 1, sequence };
}

export function cloneGroup(group) {
  return {
    type: "group",
    id: group.id,
    name: group.name || "",
    options: (group.options || []).map((option) =>
      option.type === "wildcard"
        ? { type: "wildcard", key: option.key }
        : { type: "text", text: option.text }
    ),
  };
}

export function optionLabel(option) {
  return option.type === "wildcard" ? `__${option.key}__` : option.text || "";
}

export function makeGroupId() {
  const bytes = new Uint8Array(6);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return `g-${Array.from(bytes, (byte) => byte.toString(36).padStart(2, "0")).join("").slice(0, 10)}`;
}

export function documentHasContent(doc) {
  return (doc?.sequence || []).some((piece) => {
    if (piece.type !== "text") return true;
    return String(piece.text || "").trim() !== "";
  });
}

function decorateItem(raw) {
  return {
    ...raw,
    _key: String(raw.key || "").toLowerCase(),
    _name: String(raw.name || raw.key || "").toLowerCase(),
    _folder: String(raw.folder || "").toLowerCase(),
    _path: String(raw.path || "").toLowerCase(),
    _source: String(raw.source || "").toLowerCase(),
    _sample: String(raw.sample || "").toLowerCase(),
  };
}

export function prepareLibrary(data) {
  const items = (Array.isArray(data?.items) ? data.items : []).map(decorateItem);
  return {
    count: Number(data?.count ?? items.length) || 0,
    signature: data?.signature || "",
    built_at: data?.built_at || 0,
    folders: Array.isArray(data?.folders) ? data.folders : [],
    items,
    byKey: new Map(items.map((item) => [item.key, item])),
  };
}

function scoreItem(item, query, terms) {
  let total = 0;
  for (const term of terms) {
    let score = -1;
    if (item._key === term) score = 130;
    else if (item._name === term) score = 122;
    else if (item._key.startsWith(term)) score = 88;
    else if (item._name.startsWith(term)) score = 96;
    else if (item._name.includes(term)) score = 68;
    else if (item._key.includes(term)) score = 58;
    else if (item._folder.includes(term)) score = 36;
    else if (item._path.includes(term)) score = 30;
    else if (item._source.includes(term)) score = 17;
    else if (item._sample.includes(term)) score = 11;
    if (score < 0) return -1;
    total += score;
  }
  if (item._key === query) total += 320;
  else if (item._name === query) total += 260;
  else if (item._key.startsWith(query)) total += 36;
  total -= Math.min(14, item._key.length / 45);
  return total;
}

export function searchItems(library, rawQuery, limit = 60) {
  const items = library?.items || [];
  const query = String(rawQuery ?? "").trim().toLowerCase();
  if (!query) {
    return { results: items.slice(0, limit), total: items.length };
  }
  const terms = query.split(/\s+/).filter(Boolean);
  const ranked = [];
  for (const item of items) {
    const score = scoreItem(item, query, terms);
    if (score >= 0) ranked.push({ item, score });
  }
  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.item._key.length !== b.item._key.length) return a.item._key.length - b.item._key.length;
    return a.item._key < b.item._key ? -1 : a.item._key > b.item._key ? 1 : 0;
  });
  return {
    results: ranked.slice(0, limit).map((entry) => entry.item),
    total: ranked.length,
  };
}
