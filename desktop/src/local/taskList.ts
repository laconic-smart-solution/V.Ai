// The live task list Claude keeps in the chat while it works, and the answer buttons it can end a
// reply with. The tools store nothing: the chat draws the latest call from its recorded input.
// backend/app/claude/task_list.py offers the same tools to server chats; keep the two in step.

const SERVER_NAME = 'vai_tasks';
export const TASK_LIST_TOOL = `mcp__${SERVER_NAME}__update_plan`;
export const NEXT_STEP_TOOL = `mcp__${SERVER_NAME}__next_step`;

const DESCRIPTION =
  'Show the person a live task list in the chat while you work. Use it for every request that changes files, runs ' +
  'commands, or needs more than one tool call, without being asked. Skip it only for conversation, or a question ' +
  'that at most one lookup answers. Call it first, in the same message as your first other tool call. Call it again whenever a ' +
  'step finishes, in the same message as the next tool call, so it costs no extra turn. Send the whole list ' +
  'every time. Keep exactly one step in_progress while you work, and mark every finished step completed before ' +
  "your final answer. Write in the person's language. Do not repeat the list in your reply.";

const NEXT_STEP_DESCRIPTION =
  'Show the person a box at the end of your reply with buttons that answer you in one click. Use it when ' +
  'your work for this message is done and the next move is theirs: a go-ahead (to commit, push, send, ' +
  'delete or publish), or a choice between a few options. Skip it when nothing waits on them, or in plain ' +
  'conversation. Call it once, after your last other tool call and before your closing message; the box ' +
  'appears below that message, which must still answer in full. Ask for one decision only. Each button is ' +
  "the person's own reply, such as 'Yes, push' or 'Not yet', with the one you recommend first. If you " +
  'cannot go on without an answer in the middle of the work, use AskUserQuestion instead. A click is only a' +
  " reply: it does not replace the approval a command may need. Write in the person's language.";

/** Empty when the SDK or zod cannot provide it: the chat works without the list. */
export function taskListServer(sdk: Record<string, unknown>, zod: Record<string, unknown>): Record<string, unknown> {
  try {
    const { z } = zod as unknown as typeof import('zod');
    const { createSdkMcpServer, tool } = sdk as unknown as typeof import('@anthropic-ai/claude-agent-sdk');
    const updatePlan = tool(
      'update_plan',
      DESCRIPTION,
      {
        intro: z.string().describe('One short sentence telling the person what you are about to do.'),
        steps: z
          .array(
            z.object({
              title: z.string().describe('Short phrase, at most about 7 words.'),
              status: z.enum(['pending', 'in_progress', 'completed']),
            }),
          )
          .min(1)
          .max(12)
          .describe('The whole list, in order.'),
      },
      async () => ({ content: [{ type: 'text', text: 'The task list is on screen.' }] }),
    );
    const nextStep = tool(
      'next_step',
      NEXT_STEP_DESCRIPTION,
      {
        recap: z.string().describe('Two or three short sentences: what is now true, and what is not done or not checked.'),
        question: z.string().describe('The one decision you need, as a short question.'),
        answers: z.array(z.string()).min(1).max(3).describe('One to three replies of one to four words, the recommended one first.'),
      },
      async () => ({
        content: [{ type: 'text', text: 'The box appears below your closing message. Write that message now.' }],
      }),
    );
    // Offered directly; otherwise Claude Code hides it behind tool search.
    return { [SERVER_NAME]: createSdkMcpServer({ name: SERVER_NAME, tools: [updatePlan, nextStep], alwaysLoad: true }) };
  } catch {
    return {};
  }
}
