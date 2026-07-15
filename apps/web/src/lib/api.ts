const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

// ---------- types ----------

export type Project = {
  id: string; name: string; orgId: string; createdAt: string;
};

export type Endpoint = {
  id: string; projectId: string; url: string; description?: string;
  secret: string; eventTypes: string[]; enabled: boolean; rateLimit: number;
  createdAt: string; circuitState: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  circuitOpenedAt?: string;
};

export type ApiKeyInfo = {
  id: string; name: string; keyPrefix: string; createdAt: string; lastUsedAt?: string;
};

export type WebhookEvent = {
  id: string; projectId: string; eventType: string; payload: unknown;
  idempotencyKey?: string; receivedAt: string;
};

export type DeliveryAttempt = {
  id: string; eventId: string; endpointId: string; attemptNumber: number;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'RETRYING' | 'DEAD_LETTERED';
  statusCode?: number; responseBody?: string; responseHeaders?: unknown;
  errorMessage?: string; durationMs?: number; attemptedAt: string;
};

export type EventDetail = WebhookEvent & { attempts: DeliveryAttempt[] };
export type EndpointDetail = Endpoint & { attempts: DeliveryAttempt[] };

export type CreateEndpointDto = {
  url: string; description?: string; eventTypes: string[]; enabled?: boolean; rateLimit?: number;
};

// ---------- core fetch ----------

async function req<T>(path: string, init: RequestInit = {}, authHeader?: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(authHeader ? { Authorization: authHeader } : {}),
      ...(init.headers as Record<string, string> | undefined ?? {}),
    },
  });

  if (res.status === 401 && typeof window !== 'undefined') {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    window.location.href = '/login';
    throw new Error('Unauthorized');
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { message?: string };
    throw new Error(body.message ?? `HTTP ${res.status}`);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

function jwt<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
  return req<T>(path, init, token ? `Bearer ${token}` : undefined);
}

function withKey<T>(path: string, key: string, init: RequestInit = {}): Promise<T> {
  return req<T>(path, init, `Bearer ${key}`);
}

// ---------- auth ----------

export const auth = {
  login: (email: string, password: string) =>
    req<{ accessToken: string; refreshToken: string }>('/auth/login', {
      method: 'POST', body: JSON.stringify({ email, password }),
    }),
  register: (orgName: string, email: string, password: string) =>
    req<{ id: string; email: string }>('/auth/register', {
      method: 'POST', body: JSON.stringify({ orgName, email, password }),
    }),
};

// ---------- projects ----------

export const projects = {
  list: () => jwt<Project[]>('/projects'),
  get: (id: string) => jwt<Project>(`/projects/${id}`),
  create: (name: string) => jwt<Project>('/projects', { method: 'POST', body: JSON.stringify({ name }) }),
};

// ---------- endpoints ----------

export const endpoints = {
  list: (projectId: string) => jwt<Endpoint[]>(`/projects/${projectId}/endpoints`),
  get: (projectId: string, endpointId: string) =>
    jwt<EndpointDetail>(`/projects/${projectId}/endpoints/${endpointId}`),
  create: (projectId: string, data: CreateEndpointDto) =>
    jwt<Endpoint>(`/projects/${projectId}/endpoints`, { method: 'POST', body: JSON.stringify(data) }),
  update: (projectId: string, endpointId: string, data: Partial<CreateEndpointDto> & { enabled?: boolean; rateLimit?: number }) =>
    jwt<Endpoint>(`/projects/${projectId}/endpoints/${endpointId}`, { method: 'PATCH', body: JSON.stringify(data) }),
};

// ---------- api keys ----------

export const apiKeys = {
  list: (projectId: string) => jwt<ApiKeyInfo[]>(`/api-keys?projectId=${projectId}`),
  create: (projectId: string, name: string) =>
    jwt<{ id: string; name: string; prefix: string; createdAt: string; key: string }>('/api-keys', {
      method: 'POST', body: JSON.stringify({ projectId, name }),
    }),
  revoke: (keyId: string) => jwt<void>(`/api-keys/${keyId}`, { method: 'DELETE' }),
};

// ---------- events (API key auth) ----------

export type EventFilters = {
  limit?: number; cursor?: string; eventType?: string; from?: string; to?: string;
};

export const events = {
  list: (key: string, filters: EventFilters = {}) => {
    const qs = new URLSearchParams(
      Object.entries(filters)
        .filter(([, v]) => v != null)
        .map(([k, v]) => [k, String(v)]),
    );
    return withKey<{ data: WebhookEvent[]; nextCursor: string | null }>(`/events?${qs}`, key);
  },
  get: (key: string, id: string) => withKey<EventDetail>(`/events/${id}`, key),
  replay: (key: string, id: string) =>
    withKey<{ queued: number }>(`/events/${id}/replay`, key, { method: 'POST' }),
};

// ---------- attempts (API key auth) ----------

export const attempts = {
  retry: (key: string, id: string) =>
    withKey<{ jobId: string }>(`/attempts/${id}/retry`, key, { method: 'POST' }),
};
