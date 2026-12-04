/*
 * SERVICE WORKER FOR STAFF NOTIFICATIONS.
 *
 * The only reason this file exists is that a browser will not deliver a push
 * message to a page — it delivers it to a service worker, which may not even
 * have a page open. That is the whole point: the desk finds out a booking
 * arrived without the admin tab being focused, or open at all.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO
 *
 * It does not cache anything, and there is no `fetch` handler. A service
 * worker that caches an admin dashboard is a service worker that one day
 * serves a stale build to somebody confirming a payment, and the debugging
 * story for that is miserable. This one handles two events and is otherwise
 * inert.
 *
 * It is also deliberately not registered on the customer site. See
 * models/PushSubscription.js: on iOS, web push only works for a site installed
 * to the home screen, so a customer-facing channel would reach Android
 * visitors and silently skip iPhone ones.
 */

/*
 * Take over immediately on install rather than waiting for every old tab to
 * close.
 *
 * The default lifecycle is right for a caching worker, where an abrupt swap
 * can mismatch assets. Here there is nothing to mismatch, and the default
 * means a freshly granted permission does nothing until the person happens to
 * close every admin tab — which looks exactly like a broken feature.
 */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  /*
   * A push with no data, or with a body that is not the JSON we sent, still
   * has to show something.
   *
   * Browsers enforce this: a push event that resolves without calling
   * `showNotification` can cost the site its push permission entirely. So a
   * malformed payload becomes a generic notification rather than an early
   * return — being vague is recoverable, being silently unsubscribed is not.
   */
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }

  const title = payload.title || 'Chaufer';
  const options = {
    body: payload.body || 'You have a new notification.',
    /* Tagged by topic, so a second booking alert replaces the first instead
     * of stacking. A desk returning after an hour should find one badge, not
     * a column of identical rows to dismiss one at a time. */
    tag: payload.tag || 'chaufer',
    renotify: true,
    /* Only SOS sets this. It keeps the notification on screen until somebody
     * dismisses it, and using it for routine alerts is how a team ends up
     * turning notifications off altogether. */
    requireInteraction: Boolean(payload.requireInteraction),
    data: { url: payload.url || '/', ...(payload.data || {}) },
    icon: '/icon-192.png',
    badge: '/icon-192.png',
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const target = event.notification.data?.url || '/';

  /*
   * Focus an admin tab that is already open rather than opening another.
   *
   * Somebody clicking three alerts should not end up with three dashboards,
   * and more importantly the tab they already have may hold unsaved work in a
   * drawer. Only open a new window when there is genuinely nothing to focus.
   */
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          /* Navigation can fail — a cross-origin client, or a browser that
           * disallows it — and the focus is the part that matters. */
          if ('navigate' in client) client.navigate(target).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
