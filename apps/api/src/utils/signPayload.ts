import crypto from 'crypto';

export function signPayload(
  secret: string,
  timestamp: string,
  rawBody: string,
): string {
  const signedPayload = `${timestamp}.${rawBody}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signedPayload)
    .digest('hex');
  return signature;
}
