import { Badge } from '@/components/ui/badge';

type DeliveryStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'RETRYING' | 'DEAD_LETTERED';
type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export function DeliveryStatusBadge({ status }: { status: DeliveryStatus }) {
  const map: Record<DeliveryStatus, { label: string; variant: 'success' | 'destructive' | 'warning' | 'secondary' | 'outline' }> = {
    SUCCESS: { label: 'Success', variant: 'success' },
    FAILED: { label: 'Failed', variant: 'destructive' },
    RETRYING: { label: 'Retrying', variant: 'warning' },
    PENDING: { label: 'Pending', variant: 'secondary' },
    DEAD_LETTERED: { label: 'Dead lettered', variant: 'destructive' },
  };
  const { label, variant } = map[status] ?? { label: status, variant: 'outline' };
  return <Badge variant={variant}>{label}</Badge>;
}

export function CircuitStateBadge({ state }: { state: CircuitState }) {
  const map: Record<CircuitState, { label: string; variant: 'success' | 'destructive' | 'warning' }> = {
    CLOSED: { label: 'Healthy', variant: 'success' },
    OPEN: { label: 'Open', variant: 'destructive' },
    HALF_OPEN: { label: 'Recovering', variant: 'warning' },
  };
  const { label, variant } = map[state] ?? { label: state, variant: 'warning' };
  return <Badge variant={variant}>{label}</Badge>;
}
