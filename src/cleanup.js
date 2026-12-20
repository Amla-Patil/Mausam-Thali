// The queue belongs to the tab, outside the disposable planner session.
// Only transient deletion capabilities survive a local data clear.
export function cleanupQueue(notify) {
  const jobs = new Set();
  let running;
  async function retry() {
    if (running) return running;
    if (!jobs.size) return;
    notify("pending");
    running = (async () => {
      for (const job of jobs) {
        try {
          await job();
          jobs.delete(job);
        } catch {
          /* retain only failed jobs for the next explicit retry */
        }
      }
      running = null;
      notify(jobs.size ? "failed" : "done");
    })();
    return running;
  }
  return {
    add(...tasks) {
      for (const task of tasks) if (task) jobs.add(task);
      return retry();
    },
    retry,
  };
}
export function auditCleanup(session, remove) {
  const id = session.token;
  if (!id) return;
  let waiting = session.inflight?.then(
    () => {},
    () => {},
  );
  return async () => {
    await waiting;
    waiting = null;
    if ((await remove(id))?.deleted !== true) throw Error();
  };
}
export function uploadCleanup(state, remove) {
  if (!state.id && !state.running) return;
  return async () => {
    await state.running;
    if (state.id) {
      await remove(state.id);
      state.id = null;
    }
  };
}
