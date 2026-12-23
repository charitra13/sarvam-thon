// Holds recordings from their first word, sends each one as it ends, and hands the answers over strictly in
// the order they were spoken. A clip that failed holds the ones behind it until it is retried or discarded.
// `written` gets the words as soon as they are known. `apply` and `skipped` also get the clips behind.
export function createVoiceQueue({ send, apply, written = () => {}, skipped = () => {}, changed = () => {} }) {
  let entries = [];
  let lastId = 0;

  const clipsFrom = (at) => entries.slice(at).map(({ clip }) => clip);

  function flush() {
    while (entries[0]?.status === "waiting") {
      const { clip, text } = entries.shift();
      apply(clip, text, clipsFrom(0));
    }
    changed();
  }

  async function post(entry) {
    Object.assign(entry, { status: "sending", error: null });
    changed();
    try {
      entry.text = await send(entry.clip);
      entry.status = "waiting";
    } catch (error) {
      Object.assign(entry, { status: "failed", error: error.message });
    }
    if (!entries.includes(entry)) return;
    if (entry.status === "waiting") written(entry.text);
    flush();
  }

  return {
    begin(clip) {
      entries.push({ id: (lastId += 1), clip, status: "recording", error: null });
      changed();
      return lastId;
    },
    // Also tries a failed one again.
    send(id) {
      const entry = entries.find((entry) => entry.id === id);
      if (["recording", "failed"].includes(entry?.status)) post(entry);
    },
    discard(id) {
      const at = entries.findIndex((entry) => entry.id === id);
      if (at < 0) return;
      const [{ clip, status }] = entries.splice(at, 1);
      // One that ends while still being recorded was noise, so nothing was missed.
      if (status === "failed") skipped(clip, clipsFrom(at));
      flush();
    },
    clear() {
      entries = [];
      changed();
    },
    settled: () => entries.length === 0,
    list: () => entries.map(({ id, clip, status, error }) => ({ id, clip, status, error })),
  };
}
