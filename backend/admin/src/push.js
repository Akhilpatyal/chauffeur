/*
 * TURNING STAFF NOTIFICATIONS ON, FROM THE BROWSER SIDE.
 *
 * Three things have to line up before a notification can arrive: a registered
 * service worker, granted permission, and a subscription stored on the server.
 * This module does all three in one call and reports which step failed, which
 * matters because the failures are not interchangeable and two of them are
 * permanent.
 *
 * WHY "DENIED" IS TREATED AS FINAL
 *
 * Once somebody has refused the permission prompt, the browser will not show
 * it again — `requestPermission` returns 'denied' immediately, forever, with
 * no prompt. The only way back is through browser settings, which we cannot
 * open for them. So a denial has to produce an explanation rather than a retry
 * button, or the person clicks a button that is guaranteed to do nothing.
 *
 * WHY THE SERVER'S KEY IS FETCHED RATHER THAN BUILT IN
 *
 * The VAPID public key is configuration, not code, and the same admin bundle
 * is served against staging and production. Fetching it also gives a clean
 * answer for the case where push is simply not configured: the UI hides the
 * toggle instead of offering a control that cannot work.
 */

const API = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

/*
 * The base64url the server sends has to become the Uint8Array that
 * `subscribe()` wants. There is no browser helper for this and passing the
 * string directly fails with an opaque InvalidCharacterError.
 */
function urlBase64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalised = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(normalised);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export function pushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/* What the UI should show, without asking for anything. Called on render, so
 * it must never trigger a permission prompt as a side effect. */
export async function pushState(token) {
  if (!pushSupported()) return { supported: false, enabled: false, permission: 'unsupported' };

  const response = await fetch(`${API}/admin/push/key`, {
    headers: { authorization: `Bearer ${token}` },
  }).catch(() => null);

  const body = response?.ok ? await response.json() : null;
  const configured = Boolean(body?.data?.enabled);

  const registration = await navigator.serviceWorker.getRegistration('/sw.js').catch(() => null);
  const subscription = registration ? await registration.pushManager.getSubscription() : null;

  return {
    supported: true,
    /* Whether the server has keys at all. Without them there is nothing to
     * offer and the toggle should not appear. */
    configured,
    permission: Notification.permission,
    subscribed: Boolean(subscription),
    publicKey: body?.data?.publicKey ?? null,
  };
}

/*
 * Register, ask, subscribe, store.
 *
 * Returns `{ ok, reason }` rather than throwing. Every failure here is
 * something to explain to a person — not configured, permission refused,
 * unsupported browser — and none of them is exceptional enough to deserve a
 * stack trace.
 */
export async function enablePush(token) {
  if (!pushSupported()) return { ok: false, reason: 'unsupported' };

  const state = await pushState(token);
  if (!state.configured || !state.publicKey) return { ok: false, reason: 'not-configured' };

  /* Check before asking. Calling `requestPermission` on an already-denied
   * origin returns 'denied' with no prompt, which looks to the user like the
   * button is broken rather than like a decision they made earlier. */
  if (Notification.permission === 'denied') return { ok: false, reason: 'denied' };

  const permission =
    Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();

  if (permission !== 'granted') return { ok: false, reason: 'denied' };

  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  /* `register` resolves before the worker is active, and subscribing against
   * an installing worker fails intermittently — the kind of bug that only
   * shows up on a slow machine. */
  await navigator.serviceWorker.ready;

  /*
   * `userVisibleOnly: true` is not optional. Chrome rejects a subscription
   * without it, and the promise it returns is the right behaviour anyway: we
   * are committing to showing the person something for every push, which is
   * what the service worker's push handler guarantees.
   */
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(state.publicKey),
  });

  const response = await fetch(`${API}/admin/push/subscribe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });

  if (!response.ok) {
    /*
     * Roll the browser subscription back when the server will not store it.
     *
     * Otherwise the browser believes it is subscribed and the server has never
     * heard of it, so the UI shows notifications as on and none ever arrive —
     * and because the browser reports a live subscription, re-enabling appears
     * to succeed without fixing anything.
     */
    await subscription.unsubscribe().catch(() => {});
    return { ok: false, reason: 'save-failed' };
  }

  return { ok: true };
}

/*
 * Unsubscribe here and on the server.
 *
 * The server call goes first. If the order were reversed and the request
 * failed, the browser would be unsubscribed while the server kept sending —
 * every notification silently discarded, with nothing on either side to
 * indicate why. This way a failed server call leaves both ends subscribed,
 * which is a state the person can see and retry.
 */
export async function disablePush(token) {
  if (!pushSupported()) return { ok: true };

  const registration = await navigator.serviceWorker.getRegistration('/sw.js').catch(() => null);
  const subscription = registration ? await registration.pushManager.getSubscription() : null;
  if (!subscription) return { ok: true };

  const response = await fetch(`${API}/admin/push/unsubscribe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  }).catch(() => null);

  if (!response?.ok) return { ok: false, reason: 'server' };

  await subscription.unsubscribe().catch(() => {});
  return { ok: true };
}
