import { useQuery } from '@tanstack/react-query';
import { getDesktop } from './desktop';

export const THIS_DEVICE = ['desktop', 'device-info'] as const;

/** This computer as the account knows it. Its id is null until the first chat on this computer. */
export function useThisDevice(enabled = true) {
  const localAgent = getDesktop()?.localAgent;
  return useQuery({
    queryKey: THIS_DEVICE,
    enabled: enabled && Boolean(localAgent),
    queryFn: () => localAgent!.deviceInfo(),
  });
}
