import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebsiteUpdateButton } from '@/components/shared/DesktopUpdateButton';
import type { DesktopBridge } from './desktop';
import { useDesktopBuildNews } from './useUpdateNews';

const sockets: FakeSocket[] = [];
class FakeSocket {
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  send = vi.fn();
  close = vi.fn();
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    sockets.push(this);
  }
}

const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  sockets.length = 0;
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete window.laconicDesktop;
  document.head.innerHTML = '';
});

describe('desktop app', () => {
  function Shell() {
    useDesktopBuildNews();
    return null;
  }

  it('passes on the build of its own platform, and connects again', async () => {
    const announced = vi.fn();
    window.laconicDesktop = { platform: 'win32', serverUrl: 'https://ctu.example', updates: { announced } } as unknown as DesktopBridge;
    const { unmount } = render(<Shell />);
    await settle();
    expect(sockets[0]!.url).toContain('wss://ctu.example/api/v1/updates');
    sockets[0]!.onmessage!({ data: '{"type":"desktop.builds","data":{"win32":7,"darwin":9}}' });
    sockets[0]!.onmessage!({ data: '{"type":"desktop.builds","data":{"darwin":10}}' });
    expect(announced.mock.calls).toEqual([[7]]);
    sockets[0]!.onclose!();
    await settle(3_000);
    expect(sockets).toHaveLength(2);
    unmount();
    expect(sockets[1]!.close).toHaveBeenCalled();
  });

  it('does not connect from an older desktop app or the website', async () => {
    window.laconicDesktop = { platform: 'win32', updates: {} } as unknown as DesktopBridge;
    render(<Shell />);
    await settle();
    expect(sockets).toHaveLength(0);
  });
});

describe('website', () => {
  const page = (name: string) => `<script type="module" src="/assets/index-${name}.js"></script>`;

  it('offers to refresh only when the site has changed', async () => {
    const script = document.createElement('script');
    script.type = 'module';
    script.setAttribute('src', '/assets/index-old.js');
    document.head.append(script);
    const get = vi.fn().mockImplementation(async () => new Response(page('old')));
    vi.stubGlobal('fetch', get);
    render(<WebsiteUpdateButton />);
    await settle(60_000);
    get.mockImplementation(async () => new Response('Bad gateway', { status: 502 }));
    await settle(60_000);
    // Another page without the app's script says nothing about the version.
    get.mockImplementation(async () => new Response('<link rel="stylesheet" href="/assets/other.css">'));
    await settle(60_000);
    get.mockRejectedValueOnce(new TypeError('offline'));
    await settle(60_000);
    expect(screen.queryByRole('button')).toBeNull();
    get.mockImplementation(async () => new Response(page('new')));
    await settle(60_000);
    expect(get.mock.calls[0]![0]).toBe('/login');
    expect(screen.getByRole('button')).toHaveTextContent('Refresh');
    const asked = get.mock.calls.length;
    await settle(120_000);
    expect(get).toHaveBeenCalledTimes(asked);
  });
});
