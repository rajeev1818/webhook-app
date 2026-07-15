'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { endpoints as endpointsApi, events as eventsApi } from '@/lib/api';
import { getApiKey } from '@/lib/auth';
import { formatRelative } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DeliveryStatusBadge } from '@/components/shared/status-badge';
import { Skeleton } from '@/components/ui/skeleton';
import { KeyRound, Webhook, Zap } from 'lucide-react';

export default function ProjectOverviewPage() {
  const { id } = useParams<{ id: string }>();
  const apiKey = getApiKey(id);

  const { data: epList, isLoading: epLoading } = useQuery({
    queryKey: ['endpoints', id],
    queryFn: () => endpointsApi.list(id),
  });

  const { data: eventData, isLoading: evLoading } = useQuery({
    queryKey: ['events', id, 'recent'],
    queryFn: () => eventsApi.list(apiKey!, { limit: 20 }),
    enabled: !!apiKey,
    refetchInterval: 10_000,
  });

  // Build per-day event count from recent events
  const chartData = (() => {
    if (!eventData?.data) return [];
    const counts: Record<string, { date: string; events: number; success: number }> = {};
    for (const ev of eventData.data) {
      const day = ev.receivedAt.slice(0, 10);
      if (!counts[day]) counts[day] = { date: day, events: 0, success: 0 };
      counts[day].events++;
    }
    return Object.values(counts).sort((a, b) => a.date.localeCompare(b.date)).slice(-7);
  })();

  const enabledCount = epList?.filter((e) => e.enabled).length ?? 0;
  const recentEvents = eventData?.data?.slice(0, 5) ?? [];

  return (
    <div className="p-8 space-y-6">
      <h1 className="text-2xl font-bold">Overview</h1>

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <Webhook className="h-4 w-4" />Endpoints
            </CardTitle>
          </CardHeader>
          <CardContent>
            {epLoading ? <Skeleton className="h-8 w-12" /> : (
              <span className="text-3xl font-bold">{epList?.length ?? 0}</span>
            )}
            <p className="text-xs text-muted-foreground mt-1">{enabledCount} active</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <Zap className="h-4 w-4" />Recent events
            </CardTitle>
          </CardHeader>
          <CardContent>
            {evLoading ? <Skeleton className="h-8 w-12" /> : (
              <span className="text-3xl font-bold">{eventData?.data?.length ?? '—'}</span>
            )}
            <p className="text-xs text-muted-foreground mt-1">last 20</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <KeyRound className="h-4 w-4" />API Key
            </CardTitle>
          </CardHeader>
          <CardContent>
            <span className="text-sm font-medium">{apiKey ? 'Configured' : 'Not set'}</span>
            {!apiKey && (
              <Link href={`/projects/${id}/api-keys`}>
                <Button variant="link" size="sm" className="h-auto p-0 ml-2 text-xs">Set up →</Button>
              </Link>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Chart */}
      {apiKey && chartData.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Event volume (last 7 days)</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Area type="monotone" dataKey="events" stroke="hsl(var(--primary))" fill="hsl(var(--primary) / 0.1)" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* No API key placeholder */}
      {!apiKey && (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-sm text-muted-foreground mb-3">
              Create an API key to start viewing event data in this dashboard.
            </p>
            <Link href={`/projects/${id}/api-keys`}>
              <Button variant="outline"><KeyRound className="h-4 w-4" />Go to API Keys</Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Recent events */}
      {recentEvents.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Recent events</CardTitle>
            <Link href={`/projects/${id}/events`}>
              <Button variant="ghost" size="sm">View all</Button>
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {recentEvents.map((ev) => (
                <Link
                  key={ev.id}
                  href={`/projects/${id}/events/${ev.id}`}
                  className="flex items-center justify-between px-6 py-3 hover:bg-muted/50 transition-colors"
                >
                  <div>
                    <span className="font-mono text-sm">{ev.eventType}</span>
                    <p className="text-xs text-muted-foreground">{ev.id}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{formatRelative(ev.receivedAt)}</span>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
