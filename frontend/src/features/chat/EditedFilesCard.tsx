import { Download, FileText, FolderOpen } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import type { MergedToolItem } from '@/stores/sessionEvents';
import { formatEditCount, summarizeEdits, toolEditStats } from './editSummary';

const PREVIEW_COUNT = 3;

/** What the page can do with a file Claude saved: download it, or show it on this computer. */
export interface FileAction {
  kind: 'download' | 'show';
  run: (path: string) => void;
}

/** A document that is not text has no lines to count. */
function Counts({ added, removed, className }: { added: number; removed: number; className: string }) {
  if (!added && !removed) return null;
  return (
    <>
      <span className={cn('font-mono text-emerald-500', className)}>+{formatEditCount(added)}</span>
      <span className={cn('font-mono text-red-400', className)}>-{formatEditCount(removed)}</span>
    </>
  );
}

export function EditedFilesCard({
  tools,
  onOpenFile,
  fileAction,
}: {
  tools: MergedToolItem[];
  onOpenFile?: (path: string) => void;
  fileAction?: FileAction;
}) {
  const { t } = useI18n();
  const summary = summarizeEdits(tools);
  const [showAll, setShowAll] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  const visible = showAll ? summary.files : summary.files.slice(0, PREVIEW_COUNT);
  const hidden = Math.max(0, summary.files.length - PREVIEW_COUNT);
  const fileWord = summary.files.length === 1 ? 'file' : 'files';

  return (
    <div className="rounded-xl border border-border/80 bg-card/40 px-3 py-2 text-sm">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-[13px]">
          <span className="font-medium text-foreground">
            {summary.running ? 'Editing' : 'Edited'} {summary.files.length} {fileWord}
          </span>
          <Counts added={summary.added} removed={summary.removed} className="text-xs" />
        </div>
        <button
          type="button"
          className="shrink-0 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => setShowChanges((open) => !open)}
        >
          {showChanges ? 'Hide changes' : 'View changes'}
        </button>
      </div>

      <ul className="mt-2 space-y-1">
        {visible.map((file) => (
          <li key={file.path} className="flex items-center gap-1">
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-0.5 text-left hover:bg-accent/60"
              onClick={() => onOpenFile?.(file.path)}
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-[13px] text-foreground">
                {file.path.split(/[\\/]/).pop() || file.path}
              </span>
              <Counts added={file.added} removed={file.removed} className="text-[11px]" />
            </button>
            {fileAction && file.saved && (
              <button
                type="button"
                className="flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs text-foreground hover:bg-accent"
                onClick={() => fileAction.run(file.path)}
              >
                {fileAction.kind === 'download' ? (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {t(fileAction.kind === 'download' ? 'file.download' : 'file.showInFolder')}
              </button>
            )}
          </li>
        ))}
      </ul>

      {hidden > 0 && !showAll && (
        <button
          type="button"
          className="mt-1 px-1 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => setShowAll(true)}
        >
          Show {hidden} more
        </button>
      )}

      {showChanges && (
        <div className="mt-2 space-y-2 border-t border-border/70 pt-2">
          {tools.map((tool) => {
            const stats = toolEditStats(tool);
            const oldStr = typeof tool.input.old_string === 'string' ? tool.input.old_string : null;
            const newStr =
              typeof tool.input.new_string === 'string'
                ? tool.input.new_string
                : typeof tool.input.content === 'string'
                  ? tool.input.content
                  : null;
            return (
              <div key={tool.key} className="overflow-hidden rounded-md border border-border font-mono text-[11px]">
                <div className="bg-muted/50 px-2 py-1 text-muted-foreground">{stats?.path || tool.name}</div>
                {oldStr !== null && (
                  <pre className="whitespace-pre-wrap bg-red-500/10 px-2 py-1 text-red-700 dark:text-red-300">
                    {oldStr}
                  </pre>
                )}
                {newStr !== null && (
                  <pre
                    className={cn(
                      'whitespace-pre-wrap px-2 py-1',
                      oldStr !== null
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'text-foreground',
                    )}
                  >
                    {newStr}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
