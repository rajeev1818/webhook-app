'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { toast } from 'sonner';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Webhook } from 'lucide-react';
import { endpoints as endpointsApi, type CreateEndpointDto } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/shared/empty-state';
import { SkeletonTable } from '@/components/shared/skeleton-table';
import { CircuitStateBadge } from '@/components/shared/status-badge';

const schema = z.object({
  url: z.string().url('Must be a valid URL'),
  description: z.string().optional(),
  eventTypes: z.string().min(1, 'At least one event type required'),
  enabled: z.boolean().default(true),
  rateLimit: z.coerce.number().int().min(1).max(1000).default(100),
});
type FormData = z.infer<typeof schema>;

function EndpointForm({ onSave, defaultValues, label }: {
  onSave: (data: CreateEndpointDto) => Promise<void>;
  defaultValues?: Partial<FormData>;
  label: string;
}) {
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { enabled: true, rateLimit: 100, ...defaultValues },
  });

  const onSubmit = async (data: FormData) => {
    await onSave({
      url: data.url,
      description: data.description || undefined,
      eventTypes: data.eventTypes.split(',').map((s) => s.trim()).filter(Boolean),
      enabled: data.enabled,
      rateLimit: data.rateLimit,
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="space-y-2">
        <Label>URL</Label>
        <Input placeholder="https://your-server.com/webhooks" {...register('url')} />
        {errors.url && <p className="text-xs text-destructive">{errors.url.message}</p>}
      </div>
      <div className="space-y-2">
        <Label>Description <span className="text-muted-foreground">(optional)</span></Label>
        <Textarea placeholder="What is this endpoint for?" {...register('description')} />
      </div>
      <div className="space-y-2">
        <Label>Event types</Label>
        <Input placeholder="order.created, user.*, payment.**" {...register('eventTypes')} />
        <p className="text-xs text-muted-foreground">Comma-separated. Use * for single segment, ** for any depth.</p>
        {errors.eventTypes && <p className="text-xs text-destructive">{errors.eventTypes.message}</p>}
      </div>
      <div className="flex items-center justify-between">
        <Label>Rate limit (req/min)</Label>
        <Input type="number" className="w-24" {...register('rateLimit')} />
      </div>
      <div className="flex items-center gap-3">
        <Switch
          checked={watch('enabled')}
          onCheckedChange={(v) => setValue('enabled', v)}
        />
        <Label>Enabled</Label>
      </div>
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? 'Saving…' : label}
      </Button>
    </form>
  );
}

export default function EndpointsPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['endpoints', id],
    queryFn: () => endpointsApi.list(id),
  });

  const create = useMutation({
    mutationFn: (dto: CreateEndpointDto) => endpointsApi.create(id, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['endpoints', id] });
      setOpen(false);
      toast.success('Endpoint created');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Endpoints</h1>
          <p className="text-sm text-muted-foreground">Where webhooks are delivered</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4" />Add endpoint</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New endpoint</DialogTitle></DialogHeader>
            <EndpointForm onSave={async (dto) => { await create.mutateAsync(dto); }} label="Create endpoint" />
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <SkeletonTable rows={4} cols={4} />
      ) : !data?.length ? (
        <EmptyState
          icon={Webhook}
          title="No endpoints yet"
          description="Endpoints receive your webhook events. Add one to start delivering events to your server."
          action={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add your first endpoint</Button>}
        />
      ) : (
        <div className="rounded-md border">
          <div className="divide-y">
            {data.map((ep) => (
              <Link
                key={ep.id}
                href={`/projects/${id}/endpoints/${ep.id}`}
                className="flex items-center justify-between px-6 py-4 hover:bg-muted/50 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate">{ep.url}</p>
                  {ep.description && <p className="text-sm text-muted-foreground truncate">{ep.description}</p>}
                  <p className="text-xs text-muted-foreground mt-1">
                    {ep.eventTypes.join(', ')} · Created {formatDate(ep.createdAt)}
                  </p>
                </div>
                <div className="ml-4 flex items-center gap-3">
                  <CircuitStateBadge state={ep.circuitState} />
                  {!ep.enabled && (
                    <span className="text-xs text-muted-foreground">Disabled</span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
