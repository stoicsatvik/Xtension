// Opt-in counters. This module neither collects nor examines browsing history.
export const USAGE_TYPE = "xtension:usage:v1";
export const USAGE_KEY = "xtension.usage.v1";
export const USAGE_KINDS = ["popup-open", "feature-use"];
const ID = /^[a-p]{32}$/;
const MAX_PAIRS = 24;
const MAX_COUNT = 1_000_000;

export function registerUsage(api, now = Date.now) {
  let queue = Promise.resolve();

  function serialize(work) {
    const pending = queue.then(work);
    queue = pending.catch(() => {});
    return pending;
  }

  function reply(work, respond) {
    serialize(work).then(respond, () => respond({ ok: false, error: "Could not update local usage." }));
    return true;
  }

  async function read() {
    return (await api.storage.local.get(USAGE_KEY))[USAGE_KEY] ?? {};
  }

  function write(entries) {
    return api.storage.local.set({ [USAGE_KEY]: entries });
  }

  api.runtime.onMessageExternal.addListener((message, sender, respond) => {
    if (message?.type !== USAGE_TYPE) return false;
    // Source identity is set by Chrome, never taken from the message payload.
    if (!ID.test(sender.id ?? "") ||
        !sender.url?.startsWith("chrome-extension://" + sender.id + "/") ||
        sender.id === api.runtime.id ||
        !USAGE_KINDS.includes(message.kind) ||
        Object.keys(message).length !== 2) {
      respond({ ok: false, error: "Unsupported usage event." });
      return false;
    }
    return reply(async () => {
      const entries = await read();
      const entry = entries[sender.id];
      if (!entry) return { ok: false, error: "Pair this extension in Xtension first." };
      entries[sender.id] = {
        ...entry,
        counts: {
          ...entry.counts,
          [message.kind]: Math.min(MAX_COUNT, (entry.counts[message.kind] ?? 0) + 1)
        },
        lastUsedAt: now()
      };
      await write(entries);
      return { ok: true };
    }, respond);
  });

  api.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.type !== "usage:pair" && message?.type !== "usage:forget") return false;
    if (sender.id !== api.runtime.id || sender.url !== api.runtime.getURL("dashboard.html") ||
        !ID.test(message.extensionId ?? "") || message.extensionId === api.runtime.id) {
      respond({ ok: false, error: "This control must be used from the Xtension dashboard." });
      return false;
    }

    return reply(async () => {
      const id = message.extensionId;
      const entries = await read();
      if (message.type === "usage:forget") {
        delete entries[id];
      } else if (!entries[id]) {
        const extension = await api.management.get(id).catch(() => null);
        if (extension?.type !== "extension") return { ok: false, error: "Choose an installed extension." };
        if (Object.keys(entries).length >= MAX_PAIRS) return { ok: false, error: "Unpair one extension first (24 maximum)." };
        entries[id] = { pairedAt: now(), lastUsedAt: null, counts: { "popup-open": 0, "feature-use": 0 } };
      }
      await write(entries);
      return { ok: true };
    }, respond);
  });

  api.management.onUninstalled.addListener((id) => {
    serialize(async () => {
      const entries = await read();
      if (!entries[id]) return;
      delete entries[id];
      await write(entries);
    }).catch(() => {});
  });
}
