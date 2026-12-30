import { ensureFreshAccessToken } from '@/auth/refresh';
import { buildWsUrl } from './agentSocket';

const PING_MS = 25_000;
const FIRST_RETRY_MS = 2_000;
const MAX_RETRY_MS = 5 * 60_000;

/** Calls back with the newest desktop build of each platform, now and whenever one is published. */
export function listenForBuilds(onBuilds: (builds: Record<string, number>) => void): () => void {
  let closed = false;
  let socket: WebSocket | null = null;
  let ping: ReturnType<typeof setInterval> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let wait = FIRST_RETRY_MS;

  const again = () => {
    clearInterval(ping);
    if (closed) return;
    // An older server does not know this address, so the pauses grow long.
    retry = setTimeout(open, wait + Math.random() * wait * 0.25);
    wait = Math.min(MAX_RETRY_MS, wait * 2);
  };

  const open = () => {
    void ensureFreshAccessToken()
      .catch(() => null)
      .then(() => {
        if (closed) return;
        const ws = new WebSocket(buildWsUrl('/updates'));
        socket = ws;
        ws.onopen = () => {
          ping = setInterval(() => ws.send('{"type":"ping"}'), PING_MS);
        };
        ws.onmessage = (ev) => {
          let frame: { type?: string; data?: unknown };
          try {
            frame = JSON.parse(String(ev.data)) as typeof frame;
          } catch {
            return;
          }
          if (frame.type === 'ws.error') return;
          wait = FIRST_RETRY_MS;
          if (frame.type === 'desktop.builds' && frame.data) onBuilds(frame.data as Record<string, number>);
        };
        ws.onclose = again;
      });
  };
  open();

  return () => {
    closed = true;
    clearInterval(ping);
    clearTimeout(retry);
    if (socket) {
      socket.onclose = null;
      socket.close();
    }
  };
}
