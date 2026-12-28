import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ExternalLink, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useChatPreview } from '@/features/preview/ChatPreviewContext';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import type { MergedToolItem, TimelineItem } from '@/stores/sessionEvents';
import { ImageLightbox } from './ImageLightbox';
import { hasFailed, isAgentTool, isEditingTool, isShellTool, toolFilePath, toolLabel, toolOutput } from './toolSteps';

export interface ToolCardProps {
  tool: MergedToolItem;
  /** False once the turn ended, so a step that never reported back stops spinning. */
  active?: boolean;
  onOpenFile?: (path: string) => void;
  renderChildItem?: (item: TimelineItem) => React.ReactNode;
}

function ToolImage({ id, path }: { id: string; path: string }) {
  const { t } = useI18n();
  const { loadImage } = useChatPreview();
  const [open, setOpen] = useState(false);
  const name = path.split(/[\\/]/).pop() || path;
  const { data, isError } = useQuery({
    queryKey: ['tool-image', id, path],
    queryFn: () => loadImage!(path),
    enabled: Boolean(loadImage),
    staleTime: Infinity,
    retry: false,
  });
  if (!loadImage || isError) return <p className="text-muted-foreground">{t('steps.noImage')}</p>;
  if (!data) return <div className="h-40 animate-pulse rounded-md bg-muted/60 motion-reduce:animate-none" />;
  return (
    <>
      <button
        type="button"
        aria-label={t('steps.viewImage', { name })}
        onClick={() => setOpen(true)}
        className="block cursor-zoom-in rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <img src={data} alt={name} className="max-h-72 max-w-full rounded-md border border-border object-contain" />
      </button>
      <ImageLightbox src={data} alt={name} open={open} onOpenChange={setOpen} />
    </>
  );
}

/** One thing Claude did, as one line. Opening it shows the command, the change or the output. */
export function ToolCard({ tool, active = true, onOpenFile, renderChildItem }: ToolCardProps) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const isShell = isShellTool(tool);
  const isEdit = isEditingTool(tool);
  const isAgent = isAgentTool(tool);
  const failed = hasFailed(tool);
  const running = active && tool.status === 'running';

  const filePath = toolFilePath(tool.input);
  const command = typeof tool.input.command === 'string' ? tool.input.command : null;
  const oldStr = typeof tool.input.old_string === 'string' ? tool.input.old_string : null;
  const newStr = typeof tool.input.new_string === 'string' ? tool.input.new_string : null;
  const output = tool.result === undefined ? null : toolOutput(tool.result);
  const imagePath = tool.imagePath ?? (tool.name === 'Read' ? filePath : null);
  const Chevron = expanded ? ChevronDown : ChevronRight;

  return (
    <div className="text-[13px]">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-3 py-2 text-left text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {running && (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          )}
          <span className="truncate">{toolLabel(tool, running, t)}</span>
          {failed && <span className="shrink-0 text-xs text-destructive">{t('steps.failed')}</span>}
          <Chevron className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </button>
        {isAgent && tool.children.length > 0 && (
          <Badge variant="secondary" className="mr-2 text-[10px]">
            {tool.children.length} steps
          </Badge>
        )}
        {isEdit && filePath && onOpenFile && (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            className="mr-2 h-6 px-1.5 text-[11px]"
            onClick={() => onOpenFile(filePath)}
          >
            <ExternalLink className="h-3 w-3" />
            Open
          </Button>
        )}
      </div>

      {expanded && (
        <div className="space-y-2 px-3 pb-3 text-xs">
          {isShell && command && (
            <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/60 p-2.5 font-mono text-[11px] text-foreground">
              <span className="select-none text-muted-foreground">$ </span>
              {command}
            </pre>
          )}

          {isEdit && (oldStr !== null || newStr !== null) && (
            <div className="overflow-x-auto rounded-md border border-border font-mono text-[11px]">
              {oldStr !== null && (
                <div className="bg-red-500/10 px-2 py-1 text-red-700 dark:text-red-300">
                  {oldStr.split('\n').map((line, i) => (
                    <div key={`o-${i}`} className="whitespace-pre-wrap">
                      - {line}
                    </div>
                  ))}
                </div>
              )}
              {newStr !== null && (
                <div className="bg-emerald-500/10 px-2 py-1 text-emerald-700 dark:text-emerald-300">
                  {newStr.split('\n').map((line, i) => (
                    <div key={`n-${i}`} className="whitespace-pre-wrap">
                      + {line}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* A read shows its file; the other tools show what they were asked. */}
          {tool.name === 'Read' && filePath && (
            <p className="break-all font-mono text-[11px] text-muted-foreground">{filePath}</p>
          )}
          {!isShell && !isEdit && !isAgent && tool.name !== 'Read' && Object.keys(tool.input).length > 0 && (
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/60 p-2.5 font-mono text-[11px] text-muted-foreground">
              {JSON.stringify(tool.input, null, 2)}
            </pre>
          )}

          {isAgent && tool.children.length > 0 && renderChildItem && (
            <div className="border-l-2 border-border pl-2">
              {tool.children.map((child) => (
                <div key={child.key}>{renderChildItem(child)}</div>
              ))}
            </div>
          )}

          {output?.image &&
            (imagePath ? (
              <ToolImage id={tool.tool_use_id} path={imagePath} />
            ) : (
              <p className="text-muted-foreground">{t('steps.noImage')}</p>
            ))}
          {output && (output.text || !output.image) && (
            <pre
              className={cn(
                'max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-md p-2.5 font-mono text-[11px]',
                failed ? 'bg-destructive/10 text-destructive' : 'bg-muted/60 text-foreground',
              )}
            >
              {output.text || t('steps.noOutput')}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
