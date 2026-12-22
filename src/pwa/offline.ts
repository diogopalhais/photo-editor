/** Saves the app on the device, so it opens without a connection. An installed app also saves every look. */
export function workOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const saveLooks = async () => (await navigator.serviceWorker.ready).active?.postMessage('save-looks');
  addEventListener('appinstalled', () => void saveLooks());
  addEventListener('load', () => {
    // Without it the app still works, but only with a connection.
    navigator.serviceWorker.register('./sw.js').catch(() => {});
    if (matchMedia('(display-mode: standalone)').matches) void saveLooks();
  });
}
