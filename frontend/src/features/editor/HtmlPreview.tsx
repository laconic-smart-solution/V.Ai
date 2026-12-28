import { useQuery } from '@tanstack/react-query';
import { buildApiUrl } from '@/api/client';
import { filesApi } from '@/api/endpoints';
import { LoadingState } from '@/components/shared/LoadingState';
import { useI18n } from '@/i18n';

/**
 * Runs a project's page. Project HTML is untrusted: without allow-same-origin it can run its
 * scripts but cannot reach this app, its storage or the user's sign-in.
 */
export function HtmlPreview({
  projectId,
  path,
  title,
  content,
  dirty,
}: {
  projectId: string;
  path: string;
  title: string;
  content: string;
  dirty: boolean;
}) {
  const { t } = useI18n();
  const isPage = !/\.svg$/i.test(path);
  const link = useQuery({
    queryKey: ['preview-link', projectId],
    queryFn: () => filesApi.previewLink(projectId),
    enabled: isPage,
    // A new address restarts the page, so only ask for one when the preview is opened or refreshed.
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (isPage && link.isPending) return <LoadingState />;
  const frame = 'min-h-0 w-full flex-1 border-0 bg-white';
  // Drawings need no scripts; neither can run on a server from before this feature.
  const still = !isPage || !link.data;
  const note = !isPage ? null : still ? t('preview.noScripts') : dirty ? t('preview.unsaved') : null;
  return (
    <div className="flex h-full flex-col">
      {note && (
        <p role="status" className="shrink-0 border-b border-border bg-muted/60 px-3 py-1.5 text-xs text-muted-foreground">
          {note}
        </p>
      )}
      {still ? (
        <iframe title={`Preview of ${title}`} sandbox="" srcDoc={content} className={frame} />
      ) : (
        <iframe
          title={`Preview of ${title}`}
          sandbox="allow-scripts allow-forms allow-modals allow-pointer-lock"
          allow="fullscreen; autoplay"
          src={buildApiUrl(link.data.path) + path.split('/').map(encodeURIComponent).join('/')}
          className={frame}
        />
      )}
    </div>
  );
}
