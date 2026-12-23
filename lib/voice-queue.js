// Sends recordings as they are made, and hands the answers over strictly in the order they were spoken.
// A clip that failed holds the ones behind it until it is retried or discarded.
export function createVoiceQueue({ send, apply, changed = () => {} }) {
  let entries = [];
  let lastId = 0;

  const find = (id) => entries.find((entry) => entry.id === id);

  function flush() {
    while (entries[0]?.status === "waiting") {
      const { clip, text } = entries.shift();
      apply(clip, text);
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
    flush();
  }

  return {
    add(clip) {
      const entry = { id: (lastId += 1), clip };
      entries.push(entry);
      post(entry);
    },
    retry(id) {
      const entry = find(id);
      if (entry?.status === "failed") post(entry);
    },
    discard(id) {
      entries = entries.filter((entry) => entry.id !== id);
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
