'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface CodeSnippetProps {
  code: string;
  language?: string;
  label?: string;
}

export function CodeSnippet({ code, label }: CodeSnippetProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="rounded-md border">
      {label && (
        <div className="flex items-center justify-between border-b bg-muted/50 px-4 py-2">
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={copy}>
            {copied ? <Check className="h-3 w-3 text-green-600" /> : <Copy className="h-3 w-3" />}
          </Button>
        </div>
      )}
      <div className="relative">
        {!label && (
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-2 top-2 h-6 w-6"
            onClick={copy}
          >
            {copied ? <Check className="h-3 w-3 text-green-600" /> : <Copy className="h-3 w-3" />}
          </Button>
        )}
        <pre className={cn('overflow-x-auto p-4 text-xs', label && 'pt-3')}>
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}

interface TabSnippetsProps {
  tabs: { label: string; code: string }[];
}

export function TabSnippets({ tabs }: TabSnippetsProps) {
  const [active, setActive] = useState(0);
  return (
    <div className="rounded-md border">
      <div className="flex border-b bg-muted/50">
        {tabs.map((tab, i) => (
          <button
            key={tab.label}
            onClick={() => setActive(i)}
            className={cn(
              'px-4 py-2 text-xs font-medium transition-colors',
              i === active
                ? 'border-b-2 border-primary text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <CodeSnippet code={tabs[active]?.code ?? ''} />
    </div>
  );
}
