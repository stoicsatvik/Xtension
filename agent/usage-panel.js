import { USAGE_KEY } from "./usage.js";

const chooser = document.querySelector("#usageExtension");
const form = document.querySelector("#usagePairForm");
const list = document.querySelector("#usageList");
const status = document.querySelector("#usageStatus");
let renderVersion = 0;

function element(type, label) {
  const node = document.createElement(type);
  node.textContent = label;
  return node;
}

async function makeChange(type, extensionId) {
  try {
    const response = await chrome.runtime.sendMessage({ type, extensionId });
    if (!response?.ok) throw new Error(response?.error ?? "Usage controls unavailable.");
    status.textContent = type === "usage:pair" ? "Paired. Waiting for the extension to report activity." : "Unpaired. Its local usage counts were deleted.";
    await render();
  } catch (error) {
    status.textContent = error.message;
  }
}

async function render() {
  const version = ++renderVersion;
  const [items, stored] = await Promise.all([
    chrome.management.getAll(), chrome.storage.local.get(USAGE_KEY)
  ]);
  if (version !== renderVersion) return;
  const entries = stored[USAGE_KEY] ?? {};
  const extensions = items.filter((item) => item.type === "extension" && item.id !== chrome.runtime.id)
    .sort((a, b) => a.name.localeCompare(b.name));
  const selected = chooser.value;
  chooser.replaceChildren(new Option("Choose a compatible extension", ""));
  list.replaceChildren();

  for (const extension of extensions) {
    const entry = entries[extension.id];
    const row = document.createElement("li");
    row.append(element("strong", extension.name));
    if (!entry) {
      const option = new Option(extension.name + " · " + extension.id, extension.id);
      chooser.add(option);
      row.append(element("span", "Usage not measured"));
    } else {
      const opened = entry.counts["popup-open"];
      const used = entry.counts["feature-use"];
      const showCount = (count) => count >= 1_000_000 ? "1,000,000+" : String(count);
      const last = entry.lastUsedAt ? new Date(entry.lastUsedAt).toLocaleString() : "No events received";
      row.append(element("span", "Popup opens: " + showCount(opened) + " · Feature actions: " + showCount(used) + " · Last observed: " + last));
      const forget = element("button", "Unpair and erase");
      forget.className = "secondary mini";
      forget.addEventListener("click", () => makeChange("usage:forget", extension.id));
      row.append(forget);
    }
    list.append(row);
  }

  if ([...chooser.options].some((option) => option.value === selected)) chooser.value = selected;
  form.querySelector("button").disabled = chooser.options.length === 1;
  if (!extensions.length) list.append(element("li", "No other extensions are installed."));
}

function refresh() {
  render().catch(() => { status.textContent = "Could not load local usage."; });
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (chooser.value) makeChange("usage:pair", chooser.value);
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && USAGE_KEY in changes) refresh();
});
chrome.management.onInstalled.addListener(refresh);
chrome.management.onUninstalled.addListener(refresh);
refresh();
