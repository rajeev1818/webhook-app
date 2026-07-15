'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Edit2, Eye, EyeOff } from 'lucide-react';
import { endpoints as endpointsApi } from '@/lib/api';
import { formatDate, formatRelative } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CircuitStateBadge, DeliveryStatusBadge } from '@/components/shared/status-badge';
import { SkeletonTable } from '@/components/shared/skeleton-table';

const schema = z.object({
  url: z.string().url(),
  description: z.string().optional(),
  eventTypes: z.string().min(1),
  enabled: z.boolean(),
  rateLimit: z.coerce.number().int().min(1).max(1000),
});
type FormData = z.infer<typeof schema>;

export default function EndpointDetailPage() {
  const { id: projectId, endpointId } = useParams<{ id: string; endpointId: string }>();
  const qc = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [showSecret, setShowSecret] = useState(false);

  const { data: ep, isLoading } = useQuery({
    queryKey: ['endpoint', projectId, endpointId],
    queryFn: () => endpointsApi.get(projectId, endpointId),
  });

  const { register, handleSubmit, watch, setValue, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    values: ep ? {
      url: ep.url,
      description: ep.description ?? '',
      eventTypes: ep.eventTypes.join(', '),
      enabled: ep.enabled,
      rateLimit: ep.rateLimit,
    } : undefined,
  });

  const update = useMutation({
    mutationFn: (data: FormData) => endpointsApi.update(projectId, endpointId, {
      url: data.url,
      description: data.description || undefined,
      eventTypes: data.eventTypes.split(',').map((s) => s.trim()).filter(Boolean),
      enabled: data.enabled,
      rateLimit: data.rateLimit,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['endpoint', projectId, endpointId] });
      qc.invalidateQueries({ queryKey: ['endpoints', projectId] });
      setEditOpen(false);
      toast.success('Endpoint updated');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <div className="p-8"><SkeletonTable rows={3} cols={3} /></div>;
  if (!ep) return <div className="p-8 text-muted-foreground">Endpoint not found</div>;

  return (
    <div className="p-8 space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold break-all">{ep.url}</h1>
          {ep.description && <p className="text-sm text-muted-foreground mt-1">{ep.description}</p>}
        </div>
        <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
          <Edit2 className="h-4 w-4" />Edit
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">Status</CardTitle></CardHeader>
          <CardContent><CircuitStateBadge state={ep.circuitState} /></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">Enabled</CardTitle></CardHeader>
          <CardContent><span className="font-medium">{ep.enabled ? 'Yes' : 'No'}</span></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">Rate limit</CardTitle></CardHeader>
          <CardContent><span className="font-medium">{ep.rateLimit}/min</span></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-xs text-muted-foreground">Created</CardTitle></CardHeader>
          <CardContent><span className="text-sm">{formatDate(ep.createdAt)}</span></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-sm">Signing secret</CardTitle></CardHeader>
        <CardContent>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded bg-muted px-3 py-2 text-xs font-mono">
              {showSecret ? ep.secret : '••••••••••••••••••••••••'}
            </code>
            <Button variant="ghost" size="icon" onClick={() => setShowSecret((v) => !v)}>
              {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Verify incoming requests using the <code>X-Webhook-Signature</code> header.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-sm">Event types</CardTitle></CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {ep.eventTypes.map((t) => (
              <code key={t} className="rounded bg-muted px-2 py-1 text-xs">{t}</code>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-sm">Recent attempts</CardTitle></CardHeader>
        <CardContent className="p-0">
          {!ep.attempts?.length ? (
            <p className="p-6 text-sm text-muted-foreground">No delivery attempts yet.</p>
          ) : (
            <div className="divide-y">
              {ep.attempts.map((a) => (
                <div key={a.id} className="flex items-center justify-between px-6 py-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <DeliveryStatusBadge status={a.status} />
                      {a.statusCode && <span className="text-xs text-muted-foreground">HTTP {a.statusCode}</span>}
                      {a.durationMs && <span className="text-xs text-muted-foreground">{a.durationMs}ms</span>}
                    </div>
                    {a.errorMessage && <p className="mt-1 text-xs text-muted-foreground">{a.errorMessage}</p>}
                  </div>
                  <span className="text-xs text-muted-foreground">{formatRelative(a.attemptedAt)}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit endpoint</DialogTitle></DialogHeader>
          <form onSubmit={handleSubmit((d) => update.mutate(d))} className="space-y-4">
            <div className="space-y-2">
              <Label>URL</Label>
              <Input {...register('url')} />
              {errors.url && <p className="text-xs text-destructive">{errors.url.message}</p>}
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea {...register('description')} />
            </div>
            <div className="space-y-2">
              <Label>Event types</Label>
              <Input {...register('eventTypes')} />
            </div>
            <div className="flex items-center justify-between">
              <Label>Rate limit (req/min)</Label>
              <Input type="number" className="w-24" {...register('rateLimit')} />
            </div>
            <div className="flex items-center gap-3">
              <Switch checked={watch('enabled')} onCheckedChange={(v) => setValue('enabled', v)} />
              <Label>Enabled</Label>
            </div>
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : 'Save changes'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
