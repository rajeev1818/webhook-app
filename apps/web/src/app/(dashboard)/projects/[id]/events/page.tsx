'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { RefreshCw, Zap } from 'lucide-react';
import { events as eventsApi } from '@/lib/api';
import { getApiKey } from '@/lib/auth';
import { formatRelative } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/shared/empty-state';
import { SkeletonTable } from '@/components/shared/skeleton-table';
import { TabSnippets } from '@/components/shared/code-snippet';

function NoApiKey({ projectId }: { projectId: string }) {
  return (
    <EmptyState
      icon={Zap}
      title="API key required"
      description="To view events, this page needs your project's API key. Create one in the API Keys tab and it will be remembered here."
      action={
        <Link href={`/projects/${projectId}/api-keys`}>
          <Button>Go to API Keys</Button>
        </Link>
      }
    />
  );
}

function SendingGuide({ apiKey }: { apiKey: string }) {
  const tabs = [
    {
      label: 'curl',
      code: `curl -X POST http://localhost:3000/events \\
  -H "Authorization: Bearer ${apiKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"eventType":"order.created","payload":{"orderId":"123"}}'`,
    },
    {
      label: 'Node.js',
      code: `await fetch('http://localhost:3000/events', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer ${apiKey}',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    eventType: 'order.created',
    payload: { orderId: '123' },
  }),
});`,
    },
    {
      label: 'Python',
      code: `import httpx
httpx.post('http://localhost:3000/events',
  headers={'Authorization': 'Bearer ${apiKey}'},
  json={'eventType': 'order.created', 'payload': {'orderId': '123'}},
)`,
    },
  ];
  return (
    <div className="mt-6 rounded-md border p-4">
      <p className="mb-3 text-sm font-medium">How to send your first event</p>
      <TabSnippets tabs={tabs} />
    </div>
  );
}

export default function EventsPage() {
  const { id } = useParams<{ id: string }>();
  const apiKey = getApiKey(id);
  const [eventType, setEventType] = useState('');
  const [cursor, setCursor] = useState<string | undefined>();

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['events', id, eventType, cursor],
    queryFn: () => eventsApi.list(apiKey!, { limit: 25, cursor, eventType: eventType || undefined }),
    enabled: !!apiKey,
    refetchInterval: 10_000,
  });

  if (!apiKey) return (
    <div className="p-8">
      <h1 className="text-2xl font-bold mb-6">Events</h1>
      <NoApiKey projectId={id} />
    </div>
  );

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Events</h1>
          <p className="text-sm text-muted-foreground">Live event log — refreshes every 10s</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="mb-4 flex gap-2">
        <Input
          placeholder="Filter by event type (e.g. order.created)"
          value={eventType}
          onChange={(e) => { setEventType(e.target.value); setCursor(undefined); }}
          className="max-w-xs"
        />
      </div>

      {isLoading ? (
        <SkeletonTable rows={5} cols={4} />
      ) : !data?.data?.length ? (
        <div>
          <EmptyState
            icon={Zap}
            title="No events yet"
            description="Events appear here once you start sending them to the API."
          />
          <SendingGuide apiKey={apiKey} />
        </div>
      ) : (
        <>
          <div className="rounded-md border">
            <div className="divide-y">
              {data.data.map((ev) => (
                <Link
                  key={ev.id}
                  href={`/projects/${id}/events/${ev.id}`}
                  className="flex items-center justify-between px-6 py-3 hover:bg-muted/50 transition-colors"
                >
                  <div>
                    <span className="font-mono text-sm">{ev.eventType}</span>
                    <p className="text-xs text-muted-foreground font-mono">{ev.id}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{formatRelative(ev.receivedAt)}</span>
                </Link>
              ))}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <Button
              variant="outline"
              size="sm"
              disabled={!cursor}
              onClick={() => setCursor(undefined)}
            >
              First page
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!data.nextCursor}
              onClick={() => data.nextCursor && setCursor(data.nextCursor)}
            >
              Next page
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
