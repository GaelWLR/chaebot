/**
 * Run the check at once, then again after the end of each one, until stopped
 */
export function poll(check: () => Promise<void>, intervalMs = 60_000): { stop: () => void } {
  let isStopped = false;
  let timer: NodeJS.Timeout | undefined;

  async function run(): Promise<void> {
    try {
      await check();
    } catch (error) {
      console.error('Announcements check failed:', error);
    }

    if (!isStopped) {
      timer = setTimeout(run, intervalMs);
    }
  }

  void run();

  return {
    stop: () => {
      isStopped = true;
      clearTimeout(timer);
    },
  };
}
