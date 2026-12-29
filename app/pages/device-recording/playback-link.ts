/** Playback API supplies WebRTC URLs, which Player converts to the HTTP signalling endpoint.
 * Preserve the scheme once; construct absolute addresses for deployments serving relative paths.
 */
export function devicePlaybackLink(raw: string | undefined, base: string): string {
  const value = raw?.trim();
  if (!value) return "";
  if (/^webrtc:\/\//i.test(value)) return value;
  try {
    const url = new URL(value, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.href.replace(/^https?:/i, "webrtc:");
  } catch {
    return "";
  }
}
