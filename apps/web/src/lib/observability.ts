/**
 * Product analytics with a minimal, fixed event set (MASTER §4 Phase 10). No PII, and no amounts in event names
 * or properties. When NEXT_PUBLIC_POSTHOG_KEY is not set, every call is a no-op.
 */
export const ALLOWED_EVENTS = [
  'onboarding_completed',
  'purchase_decided',
  'approval_decided',
  'kill_switch_used',
] as const;

export type AnalyticsEvent = (typeof ALLOWED_EVENTS)[number];

const PROPERTY_ALLOWLIST: Record<AnalyticsEvent, readonly string[]> = {
  onboarding_completed: [],
  purchase_decided: ['tier'],
  approval_decided: ['decision'],
  kill_switch_used: [],
};

export interface Sink {
  capture(event: string, properties: Record<string, string>): void;
}

let sink: Sink | null = null;

/** Called once at startup with the PostHog client. Tests pass a fake sink. */
export function setSink(next: Sink | null): void {
  sink = next;
}

/** Records an event. Unknown events and unlisted properties are dropped, never sent. */
export function track(event: AnalyticsEvent, properties: Record<string, string> = {}): void {
  if (!(ALLOWED_EVENTS as readonly string[]).includes(event)) return;
  if (sink === null) return;
  const allowed = PROPERTY_ALLOWLIST[event];
  const clean: Record<string, string> = {};
  for (const key of allowed) {
    const value = properties[key];
    if (value !== undefined) clean[key] = value;
  }
  sink.capture(event, clean);
}
