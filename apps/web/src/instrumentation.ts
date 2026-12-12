export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.JOURNAL_HOSTED === "1" && process.env.METAAPI_TOKEN) {
    const { pollCloud } = await import("./server/mt5-cloud");
    const state = globalThis as typeof globalThis & { __journalMt5Poll?: ReturnType<typeof setInterval> };
    if (!state.__journalMt5Poll) {
      state.__journalMt5Poll = setInterval(() => { void pollCloud().catch(() => undefined); }, 300000);
      state.__journalMt5Poll.unref();
    }
  }
}
