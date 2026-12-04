const input = document.querySelector("#agentId");
const status = document.querySelector("#status");
const connect = document.querySelector("#connect");
const disconnect = document.querySelector("#disconnect");
let agentId;

async function report(kind) {
  if (!agentId) return;
  try {
    const response = await chrome.runtime.sendMessage(agentId, { type: "xtension:usage:v1", kind });
    status.textContent = response?.ok ? "Activity counted locally." : "Reporting enabled. Pair this demo from the Xtension dashboard.";
  } catch {
    status.textContent = "Reporting enabled, but Xtension is unavailable.";
  }
}

connect.addEventListener("click", async () => {
  const id = input.value.trim();
  if (!/^[a-p]{32}$/.test(id) || id === chrome.runtime.id) {
    status.textContent = "Enter the Xtension Agent ID from chrome://extensions.";
    return;
  }
  try {
    await chrome.storage.local.set({ agentId: id });
    agentId = id;
    status.textContent = "Reporting enabled. Use Copy snippet or reopen the popup.";
  } catch {
    status.textContent = "Could not save reporting settings.";
  }
});
disconnect.addEventListener("click", async () => {
  agentId = undefined;
  input.value = "";
  try {
    await chrome.storage.local.remove("agentId");
    status.textContent = "Reporting stopped. To erase past counts, unpair in Xtension.";
  } catch {
    status.textContent = "Reporting stopped for this popup. Could not clear saved settings.";
  }
});
document.querySelector("#copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(document.querySelector("#snippet").value);
    status.textContent = "Snippet copied.";
    await report("feature-use");
  } catch {
    status.textContent = "Could not copy the snippet.";
  }
});

async function start() {
  ({ agentId } = await chrome.storage.local.get("agentId"));
  if (agentId) {
    input.value = agentId;
    await report("popup-open");
  }
}
start().catch(() => { status.textContent = "Could not load saved reporting settings."; });
