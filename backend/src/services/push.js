import { sendNotification, setVapidDetails } from 'web-push';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { PushSubscription } from '../models/PushSubscription.js';

/*
 * WEB PUSH, FOR THE DESK AND THE GUIDES.
 *
 * Free in the literal sense: a VAPID keypair identifies us to the browser
 * vendors' push services and there is no account, quota or bill behind it. The
 * only cost is the bookkeeping in this file.
 *
 * DISABLED IS A NORMAL STATE, NOT AN ERROR
 *
 * Without VAPID keys configured, every function here returns a count of zero
 * and logs once. Nothing throws, nothing retries, and no caller has to guard.
 *
 * This matters because of what calls it: a booking is created and a push is
 * attempted. Push is the least important thing happening in that request, and
 * a misconfigured notification channel must not be able to fail a booking.
 * Every send is therefore best-effort by construction rather than by each
 * caller remembering a try/catch.
 *
 * GENERATING THE KEYS
 *
 *   npx web-push generate-vapid-keys
 *
 * Put the public key in VAPID_PUBLIC_KEY (it is served to the browser and is
 * not a secret) and the private key in VAPID_PRIVATE_KEY (it is). Set
 * VAPID_SUBJECT to a mailto: or https: URL the push services can use to reach
 * us about abuse — they require one.
 *
 * The keypair is permanent. Rotating it invalidates every existing
 * subscription, because a subscription is bound to the key that created it, so
 * every browser would have to grant permission again with no prompt to tell
 * them to. Generate once, keep it.
 */

/*
 * Named imports, because web-push v4 is pure ESM and exports no default.
 *
 * Worth a note: `import webpush from 'web-push'` is what every tutorial and
 * every pre-v4 example shows, and it fails here with "does not provide an
 * export named 'default'" — taking out every test suite that transitively
 * imports this file, which is all of them. Reaching for `createRequire` as the
 * usual CJS escape hatch fails differently ("Must use import to load ES
 * Module"), because the problem was never CommonJS interop.
 */
let configured = false;
let warned = false;

function ready() {
  if (configured) return true;

  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    /* Once, not per send: this is a deliberate configuration state on a
     * developer machine and a log line per booking would be noise that
     * teaches people to ignore the log. */
    if (!warned) {
      warned = true;
      logger.info('web push disabled: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not set');
    }
    return false;
  }

  setVapidDetails(
    env.VAPID_SUBJECT ?? 'mailto:ops@chaufer.com',
    env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY,
  );
  configured = true;
  return true;
}

export const pushEnabled = () => Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

/* The public key, for the browser's `subscribe()` call. Safe to serve to
 * anyone — it is half a public keypair, and a subscription made with it is
 * still only usable by whoever holds the private half. */
export const publicKey = () => env.VAPID_PUBLIC_KEY ?? null;

/*
 * Register or refresh a browser's subscription.
 *
 * Upsert on endpoint, not insert. A browser re-granting permission in the same
 * profile hands back the same endpoint, and inserting would leave two live
 * records for one browser — which does not fail, it just delivers every
 * notification twice, and that is the kind of bug people work around rather
 * than report.
 */
export async function saveSubscription({ userId, subscription, topics, userAgent }) {
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    const error = new Error('Incomplete push subscription');
    error.statusCode = 400;
    throw error;
  }

  const record = await PushSubscription.findOneAndUpdate(
    { endpoint: subscription.endpoint },
    {
      $set: {
        user: userId,
        keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
        userAgent: userAgent ? String(userAgent).slice(0, 300) : null,
        /* Reset on re-subscribe: the browser answering again is proof that
         * whatever made it fail before is over, and leaving a stale count
         * would have the pruner delete a subscription that now works. */
        failureCount: 0,
        lastFailureAt: null,
        ...(topics ? { topics } : {}),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  return record;
}

export async function removeSubscription(endpoint) {
  if (!endpoint) return false;
  const result = await PushSubscription.deleteOne({ endpoint });
  return result.deletedCount > 0;
}

/*
 * Send one notification to one subscription.
 *
 * Returns 'sent', 'gone' or 'failed' rather than throwing, because the caller
 * is a fan-out loop and one dead browser must not stop the other nine.
 *
 * 404 and 410 are the only statuses that mean anything definite. They say the
 * subscription will never work again — permission revoked, profile wiped,
 * browser reinstalled — and they are the ONLY signal we ever get that somebody
 * has unsubscribed, since there is no webhook for it. So they delete the
 * record immediately. Every other failure is treated as transient and counted,
 * because a 500 from a push service is their outage, not our stale data, and
 * deleting on it would quietly unsubscribe the whole desk during an incident.
 */
async function sendOne(record, payload) {
  try {
    await sendNotification(
      {
        endpoint: record.endpoint,
        keys: { p256dh: record.keys.p256dh, auth: record.keys.auth },
      },
      JSON.stringify(payload),
      /* Low urgency would let a push service sit on a booking alert for
       * minutes to save battery. These are operational. */
      { TTL: 60 * 60, urgency: 'high' },
    );

    await PushSubscription.updateOne(
      { _id: record._id },
      { $set: { lastSentAt: new Date(), failureCount: 0, lastFailureAt: null } },
    );
    return 'sent';
  } catch (error) {
    const status = error?.statusCode;

    if (status === 404 || status === 410) {
      await PushSubscription.deleteOne({ _id: record._id });
      logger.debug({ subscriptionId: String(record._id) }, 'push subscription expired, removed');
      return 'gone';
    }

    await PushSubscription.updateOne(
      { _id: record._id },
      { $inc: { failureCount: 1 }, $set: { lastFailureAt: new Date() } },
    );
    /* No endpoint and no keys in the log line: the endpoint is a capability —
     * anybody holding it can send to that browser. */
    logger.warn({ status, subscriptionId: String(record._id) }, 'push send failed');
    return 'failed';
  }
}

/*
 * Notify everyone subscribed to a topic.
 *
 * `topic` doubles as the notification tag, so a second booking alert replaces
 * the first in the tray instead of stacking. A desk that has been away for an
 * hour should come back to one "3 new bookings" badge rather than a column of
 * identical rows it has to dismiss individually.
 */
export async function notifyTopic(topic, { title, body, url, data } = {}) {
  if (!ready()) return { sent: 0, enabled: false };

  const records = await PushSubscription.find({ topics: topic }).select('+keys');
  if (records.length === 0) return { sent: 0, enabled: true };

  const payload = {
    title,
    body,
    url: url ?? '/',
    tag: topic,
    /* Only SOS is allowed to override the browser's quiet handling and stay on
     * screen until dismissed. Everything else is information; this one is a
     * person in difficulty. Marking ordinary alerts this way is how a team
     * ends up turning notifications off. */
    requireInteraction: topic === 'sos.raised',
    data: data ?? {},
  };

  const results = await Promise.all(records.map((record) => sendOne(record, payload)));

  return {
    enabled: true,
    sent: results.filter((result) => result === 'sent').length,
    gone: results.filter((result) => result === 'gone').length,
    failed: results.filter((result) => result === 'failed').length,
  };
}

/*
 * Drop subscriptions that have failed repeatedly without ever returning a
 * definite 404 or 410.
 *
 * Ten is generous on purpose. These are not expired subscriptions — those
 * delete themselves on the status code — these are ones failing for reasons we
 * cannot interpret, and a push service having a bad afternoon should not cost
 * the desk their notifications. Called from the retention runner.
 */
export async function pruneDeadSubscriptions(threshold = 10) {
  const result = await PushSubscription.deleteMany({ failureCount: { $gte: threshold } });
  return result.deletedCount;
}
