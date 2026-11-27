// The desktop shell (Tauri) hands the page its unit server address and a per launch session token at load.
// In the browser none of this exists and every call goes to /api on the same origin.
type DesktopInfo = { api: string; token: string; desktop: true };
const info = (): DesktopInfo | undefined => (typeof window !== 'undefined' ? (window as unknown as { __TRINETRA__?: DesktopInfo }).__TRINETRA__ : undefined);
export const isDesktop = () => !!info();
/** The base URL for unit server calls: empty in the browser (same origin), the loopback address in the desktop app. */
export const apiBase = () => info()?.api || '';
/** Headers every unit server call carries in the desktop app. */
export const apiHeaders = (): Record<string, string> => (info() ? { 'X-Trinetra-Token': info()!.token } : {});

export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: inv } = await import('@tauri-apps/api/core');
  return inv<T>(cmd, args);
}
export async function onShell(event: string, cb: (payload: unknown) => void): Promise<() => void> {
  if (!isDesktop()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen(event, (e) => cb(e.payload));
}
/** Desktop exports go only through the macOS save dialog; returns the saved path, or null when cancelled. */
export async function saveThroughDialog(name: string, blob: Blob): Promise<string | null> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return invoke<string | null>('save_export', { name, base64: btoa(bin) });
}
export const touchId = () => invoke<boolean>('touch_id');
