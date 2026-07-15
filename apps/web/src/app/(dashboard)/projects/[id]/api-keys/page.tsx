'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Copy, KeyRound, Trash2 } from 'lucide-react';
import { apiKeys as apiKeysApi } from '@/lib/api';
import { getApiKey, setApiKey } from '@/lib/auth';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/shared/empty-state';
import { SkeletonTable } from '@/components/shared/skeleton-table';

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={copy}>
      {copied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
    </Button>
  );
}

export default function ApiKeysPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [keyName, setKeyName] = useState('');
  const [open, setOpen] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['api-keys', id],
    queryFn: () => apiKeysApi.list(id),
  });

  const create = useMutation({
    mutationFn: () => apiKeysApi.create(id, keyName.trim()),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['api-keys', id] });
      setApiKey(id, res.key);
      setNewKey(res.key);
      setKeyName('');
      toast.success('API key created — copy it now, it won\'t be shown again');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const revoke = useMutation({
    mutationFn: (keyId: string) => apiKeysApi.revoke(keyId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['api-keys', id] });
      toast.success('API key revoked');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const storedKey = getApiKey(id);

  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">API Keys</h1>
          <p className="text-sm text-muted-foreground">Used to send events and authenticate API calls</p>
        </div>
        <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setNewKey(null); }}>
          <DialogTrigger asChild>
            <Button><KeyRound className="h-4 w-4" />Create key</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>{newKey ? 'Your new API key' : 'Create API key'}</DialogTitle></DialogHeader>

            {newKey ? (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Copy this key now — it will not be shown again. We've already saved it locally for this browser session.
                </p>
                <div className="flex items-center gap-2 rounded-md border bg-muted p-3">
                  <code className="flex-1 break-all text-xs font-mono">{newKey}</code>
                  <CopyButton text={newKey} />
                </div>
                <Button className="w-full" onClick={() => { setOpen(false); setNewKey(null); }}>
                  Done
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Key name</Label>
                  <Input
                    placeholder="Production, CI, Testing…"
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && keyName.trim() && create.mutate()}
                  />
                </div>
                <Button
                  className="w-full"
                  disabled={!keyName.trim() || create.isPending}
                  onClick={() => create.mutate()}
                >
                  {create.isPending ? 'Creating…' : 'Create key'}
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>

      {storedKey && (
        <Card className="border-green-200 bg-green-50">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-green-800">Key stored in this browser</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <code className="flex-1 break-all text-xs font-mono text-green-900">{storedKey}</code>
              <CopyButton text={storedKey} />
            </div>
            <p className="mt-2 text-xs text-green-700">
              This is used automatically when viewing events and delivery logs.
            </p>
          </CardContent>
        </Card>
      )}

      {isLoading ? (
        <SkeletonTable rows={3} cols={3} />
      ) : !data?.length ? (
        <EmptyState
          icon={KeyRound}
          title="No API keys yet"
          description="Create an API key to start sending events to this project."
        />
      ) : (
        <div className="rounded-md border">
          <div className="divide-y">
            {data.map((k) => (
              <div key={k.id} className="flex items-center justify-between px-6 py-4">
                <div>
                  <p className="font-medium">{k.name}</p>
                  <p className="text-xs text-muted-foreground font-mono">{k.keyPrefix}…</p>
                  <p className="text-xs text-muted-foreground">
                    Created {formatDate(k.createdAt)}
                    {k.lastUsedAt && ` · Last used ${formatDate(k.lastUsedAt)}`}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:text-destructive"
                  onClick={() => revoke.mutate(k.id)}
                  disabled={revoke.isPending}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
