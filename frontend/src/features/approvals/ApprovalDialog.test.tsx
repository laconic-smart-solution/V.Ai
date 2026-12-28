import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApprovalDialog } from '@/features/approvals/ApprovalDialog';
import type { PendingApproval } from '@/stores/sessionEvents';

const command: PendingApproval = {
  approval_id: 'a1',
  session_id: 's1',
  tool_name: 'Bash',
  tool_input: { command: 'npm test', description: 'Run the tests' },
  risk_level: 'medium',
  reason: 'Policy text (cwd: D:/demo)',
  session_rules: ['npm test *'],
  expires_at: new Date(Date.now() + 90_000).toISOString(),
};

function show(approval: PendingApproval) {
  const onDecide = vi.fn();
  render(<ApprovalDialog approval={approval} onDecide={onDecide} />);
  return onDecide;
}

describe('ApprovalDialog', () => {
  it('asks one question and allows once or always', async () => {
    const onDecide = show(command);
    expect(screen.getByText('Allow Claude to run this command?')).toBeInTheDocument();
    expect(screen.getByText('Run the tests')).toBeInTheDocument();
    expect(screen.getByText('npm test')).toBeInTheDocument();
    expect(screen.queryByText(/policy/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Allow once' }));
    expect(onDecide).toHaveBeenLastCalledWith('a1', 'approve');
    const always = screen.getByRole('button', { name: 'Always allow' });
    expect(always).toHaveAttribute('title', expect.stringContaining('npm test *'));
    await userEvent.click(always);
    expect(onDecide).toHaveBeenLastCalledWith('a1', 'approve', undefined, 'session');
  });

  it('warns about risky commands and never offers to always allow them', async () => {
    const onDecide = show({ ...command, tool_input: { command: 'git push' }, risk_level: 'high', session_rules: undefined });
    expect(screen.getByText(/can delete files/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Always allow' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Deny' }));
    expect(onDecide).toHaveBeenCalledWith('a1', 'deny');
  });

  it('names the file of an edit without its folder', () => {
    show({ ...command, tool_name: 'Edit', tool_input: { file_path: 'D:\\demo\\app.py' }, session_rules: undefined });
    expect(screen.getByText('Allow Claude to edit app.py?')).toBeInTheDocument();
    expect(screen.getByText('D:\\demo\\app.py')).toBeInTheDocument();
  });

  it('cannot be allowed after it timed out', () => {
    show({ ...command, expires_at: new Date(Date.now() - 5_000).toISOString() });
    expect(screen.getByText('This request timed out.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Allow once' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Always allow' })).toBeDisabled();
  });

  it('sends the answers to a question', async () => {
    const onDecide = show({
      ...command,
      tool_name: 'AskUserQuestion',
      tool_input: { questions: [{ question: 'Which color?', options: [{ label: 'Red' }, { label: 'Blue' }] }] },
      session_rules: undefined,
    });
    expect(screen.getByRole('button', { name: 'Send answer' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Blue' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send answer' }));
    expect(onDecide).toHaveBeenCalledWith('a1', 'approve', '{"Which color?":"Blue"}');
  });
});
