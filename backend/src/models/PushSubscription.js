import mongoose from 'mongoose';

const { Schema } = mongoose;

/*
 * A BROWSER THAT HAS AGREED TO BE INTERRUPTED.
 *
 * Web push costs nothing: a VAPID keypair we generate ourselves and direct
 * calls to the browser vendors' push services. There is no provider, no
 * per-message price and no account to open — which is why this is the right
 * channel for internal alerts and why it is worth the subscription bookkeeping
 * below.
 *
 * WHO THIS IS FOR, AND WHO IT IS NOT FOR
 *
 * Staff and guides. Not customers, and that is a product decision rather than
 * a technical limit: on iOS, web push only works if the visitor has installed
 * the site to their home screen, which almost nobody does, so a customer-
 * facing push channel would reach Android users and silently skip iPhone
 * users. Promising a booking confirmation through a channel that reaches half
 * the audience is worse than not offering it. Customer messages go by email
 * and WhatsApp, which is where people in India actually read them.
 *
 * Staff are on desktop Chrome, where it works properly, and the problem it
 * solves is real: at present nobody knows a booking has arrived until they
 * think to look.
 *
 * ONE RECORD PER BROWSER, NOT PER USER
 *
 * A subscription identifies a browser profile, so one person with a laptop and
 * a desktop is two records, and `endpoint` is the natural key — the browser
 * reissues the same endpoint for the same profile. Keying on the user instead
 * would silently log them out of push on every machine but the last one they
 * granted permission on.
 *
 * SUBSCRIPTIONS EXPIRE AND THE SERVER FINDS OUT BY BEING REJECTED
 *
 * There is no "unsubscribed" webhook. A browser that has revoked permission,
 * been reinstalled or simply gone stale responds 404 or 410 to the next send,
 * and that response is the only notification we get. So `failureCount` and
 * `lastFailureAt` exist and the sender deletes on those two statuses — without
 * that, the collection grows forever and every send wastes a request on a
 * browser that will never answer again.
 */
const pushSubscriptionSchema = new Schema(
  {
    /* The staff or guide account this browser is signed in as. */
    user: { type: Schema.Types.ObjectId, ref: 'AdminUser', required: true, index: true },

    /*
     * The push service URL for this browser. Unique, because re-granting
     * permission in the same profile returns the same endpoint and we want
     * that to update the record rather than create a duplicate that doubles
     * every notification.
     */
    endpoint: { type: String, required: true, unique: true, maxlength: 1000 },

    /*
     * The browser's public key and auth secret, used to encrypt the payload so
     * the push service relaying it cannot read it.
     *
     * These are the browser's own values, not ours and not a credential of the
     * user's: they authorise encrypting a message to this browser and nothing
     * else. They are still never logged, on the general rule that a secret
     * named in a log is a secret in a log aggregator.
     */
    keys: {
      p256dh: { type: String, required: true, maxlength: 300 },
      auth: { type: String, required: true, maxlength: 100 },
    },

    /* Which alerts this browser wants. Kept per subscription rather than per
     * user so somebody can take booking alerts on their desk machine without
     * their laptop buzzing in the evening. */
    topics: {
      type: [String],
      default: ['booking.created', 'payment.received', 'trek.issue', 'sos.raised'],
    },

    /* For the admin list, so a person with three subscriptions can tell which
     * is which when revoking one. Truncated: a full UA string is long, and
     * only the browser and platform are legible to a human. */
    userAgent: { type: String, maxlength: 300, default: null },

    lastSentAt: { type: Date, default: null },
    failureCount: { type: Number, default: 0 },
    lastFailureAt: { type: Date, default: null },
  },
  { timestamps: true },
);

/* Fan-out query: every live browser that wants a given topic. */
pushSubscriptionSchema.index({ topics: 1, user: 1 });

/*
 * Never serialise the keys.
 *
 * They are not ours to hand out, and an admin screen listing subscriptions has
 * no use for them. The transform is here rather than in each route because a
 * route that forgets is a route that leaks, and there will be more routes.
 */
pushSubscriptionSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.keys;
    delete ret.__v;
    return ret;
  },
});

export const PushSubscription =
  mongoose.models.PushSubscription ?? mongoose.model('PushSubscription', pushSubscriptionSchema);
export default PushSubscription;
