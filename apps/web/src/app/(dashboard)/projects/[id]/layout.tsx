'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { isAuthenticated } from '@/lib/auth';
import { projects as projectsApi } from '@/lib/api';
import { Sidebar } from '@/components/layout/sidebar';

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  useEffect(() => {
    if (!isAuthenticated()) router.replace('/login');
  }, [router]);

  const { data: project } = useQuery({
    queryKey: ['project', id],
    queryFn: () => projectsApi.get(id),
  });

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar projectId={id} projectName={project?.name} />
      <main className="flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}
