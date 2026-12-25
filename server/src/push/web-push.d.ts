// Types for the parts of the web-push package (4.0.0, which ships none) that
// src/jobs/push.ts uses. Written from its source (src/web-push-lib.js,
// src/vapid-helper.js); @types/web-push describes 3.x.

declare module 'web-push' {
  /** A browser's subscription: its push service address and its two keys (base64url). */
  export interface PushSubscription {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }

  /** The VAPID keys (base64url) and the subject (an https: or mailto: address). */
  export interface VapidDetails {
    subject: string;
    publicKey: string;
    privateKey: string;
  }

  /** The options of {@link sendNotification} that we use. */
  export interface RequestOptions {
    vapidDetails?: VapidDetails;
    /** Seconds the push service keeps the message for an offline device (default four weeks). */
    TTL?: number;
    /** Replaces an undelivered message with the same topic (url-safe base64, at most 32 characters). */
    topic?: string;
    urgency?: 'very-low' | 'low' | 'normal' | 'high';
    /** Milliseconds before the request gives up. */
    timeout?: number;
    headers?: Record<string, string>;
  }

  /** What the push service answered to a message it took. */
  export interface SendResult {
    statusCode: number;
    body: string;
    headers: Record<string, string>;
  }

  /** A push service's refusal: its status, headers and body (and the endpoint, which we never log). */
  export class WebPushError extends Error {
    statusCode: number;
    headers: Record<string, string>;
    body: string;
    endpoint: string;
  }

  /**
   * Encrypts `payload` for the subscription, signs the request with the
   * VAPID key and POSTs it to the push service.
   * @param subscription - the browser's subscription
   * @param payload - the text to deliver (our JSON)
   * @param options - VAPID details, TTL, topic, urgency, timeout
   * @throws WebPushError when the push service answers with an error status
   */
  export function sendNotification(subscription: PushSubscription, payload?: string | Buffer | null, options?: RequestOptions): Promise<SendResult>;

  /** A new VAPID key pair (base64url), as `npx web-push generate-vapid-keys` prints. */
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
}
