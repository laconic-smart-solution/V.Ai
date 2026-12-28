import { useMutation, useQueryClient } from '@tanstack/react-query';
import { sessionsApi } from '@/api/endpoints';
import { queryKeys } from '@/api/queryKeys';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/ui';
import type { ChatMode } from './permissions';

/** Save another permission mode for a chat; `apply` also tells a chat that is running on this computer. */
export function useSwitchMode(sessionId: string | null | undefined, apply?: (mode: ChatMode) => Promise<unknown>) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);
  return useMutation({
    mutationFn: async (mode: ChatMode) => {
      const session = await sessionsApi.update(sessionId!, { permission_mode: mode });
      await apply?.(mode);
      return session;
    },
    onSuccess: (session) => {
      queryClient.setQueryData(queryKeys.session(session.id), session);
      void queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (err) => {
      addToast({
        title: t('permissions.failed'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });
}
