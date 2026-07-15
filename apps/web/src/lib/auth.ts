export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('access_token');
}

export function setTokens(accessToken: string, refreshToken: string) {
  localStorage.setItem('access_token', accessToken);
  localStorage.setItem('refresh_token', refreshToken);
}

export function clearTokens() {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
}

export function isAuthenticated(): boolean {
  return !!getToken();
}

export function getApiKey(projectId: string): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(`apikey_${projectId}`);
}

export function setApiKey(projectId: string, key: string) {
  localStorage.setItem(`apikey_${projectId}`, key);
}
