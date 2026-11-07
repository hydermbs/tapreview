import type { ClientEventRequest } from '@tapreview/shared';

// crypto.randomUUID only exists on HTTPS/localhost; field tests over LAN HTTP still need IDs.
export function newEventId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Fire-and-forget analytics that survives the page navigating away.
 * Reuse one eventId per user choice: the server stores each ID once, so double taps are not double counted.
 */
export function sendEvent(event: ClientEventRequest): void {
  const body = JSON.stringify(event);
  const blob = new Blob([body], { type: 'application/json' });
  if (navigator.sendBeacon?.('/api/events', blob)) return;
  // Analytics must never interrupt the customer: a failed send is dropped on purpose.
  void fetch('/api/events', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => undefined);
}
