'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Activity, ArrowLeft, KeyRound, LogOut, Webhook, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { clearTokens } from '@/lib/auth';
import { Button } from '@/components/ui/button';

interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
}

interface SidebarProps {
  projectId?: string;
  projectName?: string;
}

export function Sidebar({ projectId, projectName }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();

  const projectNav: NavItem[] = projectId
    ? [
        { href: `/projects/${projectId}`, label: 'Overview', icon: Activity },
        { href: `/projects/${projectId}/endpoints`, label: 'Endpoints', icon: Webhook },
        { href: `/projects/${projectId}/events`, label: 'Events', icon: Zap },
        { href: `/projects/${projectId}/api-keys`, label: 'API Keys', icon: KeyRound },
      ]
    : [];

  const logout = () => {
    clearTokens();
    router.push('/login');
  };

  return (
    <aside className="flex h-screen w-56 flex-col border-r bg-background">
      <div className="flex h-14 items-center border-b px-4">
        <span className="font-semibold text-sm">Webhook Platform</span>
      </div>

      <nav className="flex-1 overflow-y-auto p-2 space-y-1">
        {projectId ? (
          <>
            <Link
              href="/projects"
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              All Projects
            </Link>

            {projectName && (
              <div className="px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider truncate">
                {projectName}
              </div>
            )}

            {projectNav.map(({ href, label, icon: Icon }) => {
              const active = pathname === href || (href !== `/projects/${projectId}` && pathname.startsWith(href));
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    'flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </Link>
              );
            })}
          </>
        ) : (
          <Link
            href="/projects"
            className={cn(
              'flex items-center gap-2 rounded-md px-3 py-2 text-sm',
              pathname === '/projects'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
            )}
          >
            <Activity className="h-4 w-4" />
            Projects
          </Link>
        )}
      </nav>

      <div className="border-t p-2">
        <Button variant="ghost" size="sm" className="w-full justify-start gap-2 text-muted-foreground" onClick={logout}>
          <LogOut className="h-4 w-4" />
          Sign out
        </Button>
      </div>
    </aside>
  );
}
