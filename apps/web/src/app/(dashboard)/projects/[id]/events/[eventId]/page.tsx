'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RotateCcw } from 'lucide-react';
import { events as eventsApi, attempts as attemptsApi } from '@/lib/api';
import { getApiKey } from '@/lib/auth';
import { formatDate, formatRelative } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DeliveryStatusBadge } from '@/components/shared/status-badge';
import { CodeSnippet } from '@/components/shared/code-snippet';
import { SkeletonTable } from '@/components/shared/skeleton-table';

export default function EventDetailPage() {
  const { id: projectId, eventId } = useParams<{ id: string; eventId: string }>();
  const apiKey = getApiKey(projectId);

  const { data: ev, isLoading } = useQuery({
    queryKey: ['event', eventId],
    queryFn: () => eventsApi.get(apiKey!, eventId),
    enabled: !!apiKey,
  });

  const replay = useMutation({
    mutationFn: () => eventsApi.replay(apiKey!, eventId),
    onSuccess: (r) => toast.success(`Replayed to ${r.queued} endpoint(s)`),
    onError: (e: Error) => toast.error(e.message),
  });

  if (!apiKey) return (
    <div className="p-8 text-muted-foreground">
      API key required to view event details. Set one up in the API Keys tab.
    </div>
  );

  if (isLoading) return <div className="p-8"><SkeletonTable rows={4} cols={3} /></div>;
  if (!ev) return <div className="p-8 text-muted-foreground">Event not found</div>;

  return (
    <div className="p-8 space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold font-mono">{ev.eventType}</h1>
          <p className="text-xs text-muted-foreground font-mono mt-1">{ev.id}</p>
          <p className="text-sm text-muted-foreground mt-1">Received {formatDate(ev.receivedAt)}</p>
        </div>
        <Button
          variant="outline"
          onClick={() => replay.mutate()}
          disabled={replay.isPending}
        >
          <RotateCcw className="h-4 w-4" />
          {replay.isPending ? 'Replaying…' : 'Replay'}
        </Button>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-sm">Payload</CardTitle></CardHeader>
        <CardContent>
          <CodeSnippet code={JSON.stringify(ev.payload, null, 2)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Delivery attempts ({ev.attempts.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!ev.attempts.length ? (
            <p className="p-6 text-sm text-muted-foreground">No delivery attempts.</p>
          ) : (
            <div className="divide-y">
              {ev.attempts.map((a) => (
                <AttemptRow key={a.id} attempt={a} apiKey={apiKey} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function AttemptRow({ attempt: a, apiKey }: {
  attempt: {
    id: string; attemptNumber: number; status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'RETRYING' | 'DEAD_LETTERED';
    statusCode?: number; durationMs?: number; errorMessage?: string;
    responseBody?: string; attemptedAt: string; endpointId: string;
  };
  apiKey: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const retry = useMutation({
    mutationFn: () => attemptsApi.retry(apiKey, a.id),
    onSuccess: () => toast.success('Re-queued for delivery'),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="px-6 py-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-5">#{a.attemptNumber}</span>
          <DeliveryStatusBadge status={a.status} />
          {a.statusCode && <span className="text-xs text-muted-foreground">HTTP {a.statusCode}</span>}
          {a.durationMs && <span className="text-xs text-muted-foreground">{a.durationMs}ms</span>}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{formatRelative(a.attemptedAt)}</span>
          {(a.status === 'FAILED' || a.status === 'DEAD_LETTERED') && (
            <Button variant="ghost" size="sm" onClick={() => retry.mutate()} disabled={retry.isPending}>
              <RotateCcw className="h-3 w-3" />Retry
            </Button>
          )}
          {(a.responseBody || a.errorMessage) && (
            <Button variant="ghost" size="sm" onClick={() => setExpanded((v) => !v)}>
              {expanded ? 'Hide' : 'Details'}
            </Button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="mt-3 space-y-2">
          {a.errorMessage && (
            <p className="text-xs text-destructive">{a.errorMessage}</p>
          )}
          {a.responseBody && (
            <CodeSnippet code={a.responseBody} label="Response body" />
          )}
        </div>
      )}
    </div>
  );
}

