import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { HtmlPreview } from './HtmlPreview';

const show = (props: { path?: string; dirty?: boolean } = {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HtmlPreview projectId="p1" path="my game/index.html" title="index.html" content="<p>hi</p>" dirty={false} {...props} />
    </QueryClientProvider>,
  );

describe('HTML preview', () => {
  it('runs the page from its own address, without access to the app', async () => {
    server.use(http.post('/api/v1/files/preview-link', () => HttpResponse.json({ path: '/files/preview/tok/' })));
    show({ dirty: true });
    const frame = await screen.findByTitle('Preview of index.html');
    expect(frame).toHaveAttribute('src', '/api/v1/files/preview/tok/my%20game/index.html');
    expect(frame.getAttribute('sandbox')).toContain('allow-scripts');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(screen.getByRole('status')).toHaveTextContent('Save to see your changes');
  });

  it('still shows the page, and says why it is still, when the server is older', async () => {
    server.use(http.post('/api/v1/files/preview-link', () => new HttpResponse(null, { status: 404 })));
    show();
    const frame = await screen.findByTitle('Preview of index.html');
    expect(frame).toHaveAttribute('sandbox', '');
    expect(frame).toHaveAttribute('srcdoc', '<p>hi</p>');
    expect(screen.getByRole('status')).toHaveTextContent('JavaScript is off here');
  });
});
