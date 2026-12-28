import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import type { PendingApproval } from '@/stores/sessionEvents';

/** "session" also allows the same kind of command for the rest of the chat. */
export type ApprovalScope = 'once' | 'session';

export interface ApprovalDialogProps {
  approval: PendingApproval | null;
  submitting?: boolean;
  onDecide: (approvalId: string, decision: 'approve' | 'deny', message?: string, scope?: ApprovalScope) => void;
}

type QuestionOption = { label: string; description?: string };
type Question = { question: string; header?: string; options: QuestionOption[]; multiSelect?: boolean };

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** What Claude wants to do, in one question, with the exact command or file below it. */
function describeRequest(tool: string, input: Record<string, unknown>, t: ReturnType<typeof useI18n>['t']) {
  const path = text(input.file_path) || text(input.notebook_path) || text(input.path);
  if (tool === 'Bash' || tool === 'PowerShell') return { title: t('approval.command'), detail: text(input.command) };
  if (/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(tool)) {
    return { title: t('approval.edit', { name: path.split(/[\\/]/).pop() || tool }), detail: path };
  }
  const detail = path || text(input.url) || text(input.query);
  return {
    title: t('approval.tool', { name: tool.replace(/^mcp__(.+?)__/, '$1: ').replace(/_/g, ' ') }),
    detail: detail || (Object.keys(input).length ? JSON.stringify(input, null, 2) : ''),
  };
}

function readQuestions(input: Record<string, unknown>): Question[] {
  if (!Array.isArray(input.questions)) return [];
  return input.questions.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    if (typeof row.question !== 'string' || !Array.isArray(row.options)) return [];
    const options = row.options.flatMap((option) => {
      if (!option || typeof option !== 'object') return [];
      const choice = option as Record<string, unknown>;
      if (typeof choice.label !== 'string') return [];
      return [{ label: choice.label, description: typeof choice.description === 'string' ? choice.description : undefined }];
    });
    return [{
      question: row.question,
      header: typeof row.header === 'string' ? row.header : undefined,
      options,
      multiSelect: Boolean(row.multiSelect),
    }];
  });
}

function useExpired(expiresAt: string): boolean {
  const end = Date.parse(expiresAt);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return end <= now;
}

function ApprovalCard({
  approval,
  submitting,
  onDecide,
}: {
  approval: PendingApproval;
  submitting: boolean;
  onDecide: ApprovalDialogProps['onDecide'];
}) {
  const { t } = useI18n();
  const expired = useExpired(approval.expires_at);
  const questions = useMemo(() => readQuestions(approval.tool_input), [approval.tool_input]);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});

  const isQuestion = approval.tool_name === 'AskUserQuestion' && questions.length > 0;
  const answered = questions.every((question) => (answers[question.question] ?? []).length > 0);
  const risky = /^(high|critical)$/i.test(approval.risk_level || '');
  const rules = approval.session_rules ?? [];
  const request = describeRequest(approval.tool_name, approval.tool_input, t);
  const about = text(approval.tool_input.description);

  const toggle = (question: Question, label: string) => {
    setAnswers((current) => {
      const picked = current[question.question] ?? [];
      if (!question.multiSelect) return { ...current, [question.question]: [label] };
      const next = picked.includes(label) ? picked.filter((item) => item !== label) : [...picked, label];
      return { ...current, [question.question]: next };
    });
  };

  const decide = (decision: 'approve' | 'deny', scope?: ApprovalScope) => {
    if (decision === 'approve' && isQuestion) {
      const picked = questions.map((question) => [question.question, (answers[question.question] ?? []).join(', ')]);
      onDecide(approval.approval_id, 'approve', JSON.stringify(Object.fromEntries(picked)));
    } else if (scope === 'session') {
      onDecide(approval.approval_id, decision, undefined, scope);
    } else {
      onDecide(approval.approval_id, decision);
    }
  };

  return (
    <section
      aria-label={isQuestion ? t('approval.question') : request.title}
      className="rounded-2xl border border-border bg-card p-4 text-sm shadow-sm"
    >
      {isQuestion ? (
        <div className="space-y-4">
          {questions.map((question) => (
            <div key={question.question} role="group" aria-label={question.question} className="space-y-2">
              <p className="font-medium text-foreground">{question.question}</p>
              <div className="flex flex-col gap-1.5">
                {question.options.map((option) => {
                  const selected = (answers[question.question] ?? []).includes(option.label);
                  return (
                    <button
                      key={option.label}
                      type="button"
                      aria-pressed={selected}
                      disabled={submitting || expired}
                      onClick={() => toggle(question, option.label)}
                      className={cn(
                        'cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
                        selected ? 'border-primary bg-primary/10' : 'border-border hover:bg-accent',
                      )}
                    >
                      <span className="font-medium">{option.label}</span>
                      {option.description ? (
                        <span className="mt-0.5 block text-xs text-muted-foreground">{option.description}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          <p className="font-medium text-foreground">{request.title}</p>
          {about && <p className="mt-0.5 text-muted-foreground">{about}</p>}
          {request.detail && (
            <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-muted px-3 py-2.5 font-mono text-xs leading-5">
              {request.detail}
            </pre>
          )}
          {risky && <p className="mt-2 text-xs text-destructive">{t('approval.risky')}</p>}
        </>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {expired && <span className="mr-auto text-xs text-muted-foreground">{t('approval.expired')}</span>}
        <Button variant="ghost" size="sm" disabled={submitting} onClick={() => decide('deny')}>
          {t(isQuestion ? 'approval.skip' : 'approval.deny')}
        </Button>
        {!isQuestion && rules.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            disabled={submitting || expired}
            title={t('approval.always.hint', { rules: rules.join(', ') })}
            onClick={() => decide('approve', 'session')}
          >
            {t('approval.always')}
          </Button>
        )}
        <Button size="sm" disabled={submitting || expired || (isQuestion && !answered)} onClick={() => decide('approve')}>
          {t(isQuestion ? 'approval.answer' : 'approval.once')}
        </Button>
      </div>
    </section>
  );
}

export function ApprovalDialog({ approval, submitting = false, onDecide }: ApprovalDialogProps) {
  if (!approval) return null;
  return <ApprovalCard key={approval.approval_id} approval={approval} submitting={submitting} onDecide={onDecide} />;
}
