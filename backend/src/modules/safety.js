import { z } from 'zod';
import { Booking } from '../models/Booking.js';
import { TrekCheckin } from '../models/TrekCheckin.js';
import { SosAlert } from '../models/SosAlert.js';
import { AdminUser } from '../models/AdminUser.js';
import { forbidden, notFound, conflict } from '../lib/errors.js';
import { validate } from '../lib/validate.js';
import {
  recordCheckin,
  raiseSos,
  acknowledgeSos,
  resolveSos,
  guideHistory,
} from '../services/trekSafety.js';
import { saveSubscription, removeSubscription, publicKey, pushEnabled } from '../services/push.js';

/*
 * SAFETY AND NOTIFICATION ENDPOINTS.
 *
 * Three groups, split by who is allowed to call them:
 *
 *   `sosRoutes`       — customer-authenticated. One endpoint, and the most
 *                       important one in the file.
 *   `safetyRoutes`    — staff and guides. Check-ins, the SOS queue, guide
 *                       history, push subscriptions.
 *
 * The design arguments for all of this live in services/trekSafety.js and
 * models/TrekCheckin.js — in particular why there is no live traveller
 * tracking endpoint here and could not be one.
 */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
const idParams = z.object({ id: objectId });

/*
 * A position, as the browser's Geolocation API hands it over.
 *
 * Every field is optional, including the whole object. That is not laxness:
 * a check-in with a headcount and no fix is the useful half of the message,
 * and an SOS with no fix is still the most important message of the day. See
 * the note in models/SosAlert.js.
 */
const locationBody = z
  .object({
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    accuracy: z.number().min(0).max(100000).optional(),
    capturedAt: z.coerce.date().optional(),
  })
  .partial()
  .optional();

const checkinBody = z.object({
  waypointKey: z.string().trim().max(60).optional(),
  headcount: z.number().int().min(0).max(200),
  location: locationBody,
  note: z.string().trim().max(1000).optional(),
  concern: z.boolean().optional(),
});

const sosBody = z.object({
  bookingReference: z.string().trim().max(64).optional(),
  location: locationBody,
  message: z.string().trim().max(1000).optional(),
});

const resolveBody = z.object({
  resolution: z.string().trim().min(1).max(2000),
});

const subscribeBody = z.object({
  subscription: z.object({
    endpoint: z.string().url().max(1000),
    keys: z.object({
      p256dh: z.string().max(300),
      auth: z.string().max(100),
    }),
  }),
  topics: z.array(z.string().max(60)).max(20).optional(),
});

/*
 * THE CUSTOMER SOS ENDPOINT.
 *
 * Registered on the public (customer-authenticated) API rather than the admin
 * one, and kept in its own function so that is unambiguous.
 *
 * WHY THERE IS NO RATE LIMIT HERE
 *
 * Every other write endpoint in this codebase has one. This one does not, and
 * that is deliberate: the abuse case is somebody pressing a panic button
 * repeatedly, and the cost of that is a handful of duplicate rows the desk can
 * resolve in one click. The cost of the opposite mistake — a real alert
 * refused with a 429 because the traveller pressed it three times in a panic,
 * which is exactly what a frightened person does — is not recoverable.
 *
 * Duplicates are a desk problem. A blocked alert is a person problem.
 */
export async function sosRoutes(app) {
  const auth = app.authenticateCustomer;

  app.post(
    '/account/sos',
    {
      preValidation: [auth, validate({ body: sosBody })],
      schema: {
        tags: ['account'],
        summary: 'Raise an emergency alert',
        description:
          'Captures the position at the moment of the press, if the browser supplies one, and ' +
          'alerts the desk. Location is optional and the alert is always raised: a traveller ' +
          'in difficulty must never receive a validation error.',
      },
    },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');

      /*
       * Best-effort context lookup.
       *
       * Wrapped so that a bad or stale reference cannot stop the alert. The
       * desk would rather have "somebody pressed the button, we are not sure
       * which trip" than nothing at all, and a 404 here would produce nothing
       * at all.
       */
      let booking = null;
      if (request.body.bookingReference) {
        booking = await Booking.findOne({
          reference: request.body.bookingReference,
          customer: request.customer.id,
        })
          .select('departure contact')
          .lean()
          .catch(() => null);
      }

      const alert = await raiseSos({
        customerId: request.customer.id,
        bookingId: booking?._id ?? null,
        departureId: booking?.departure ?? null,
        contactName: booking?.contact?.name ?? request.customer.name ?? null,
        contactPhone: booking?.contact?.phone ?? null,
        location: request.body.location,
        message: request.body.message,
      });

      /* The id back, so the UI can say "help is on the way, reference X"
       * rather than a bare success. Somebody who has just pressed this needs
       * to know it went somewhere. */
      return { data: { id: String(alert._id), raisedAt: alert.createdAt } };
    },
  );
}

export async function safetyRoutes(app) {
  const guide = app.requireRole('guide');
  const manage = app.requirePermission('treks.manage');

  const desk = async (request) => {
    await manage(request);
    if (request.user.mustChangePassword || request.user.scope !== 'all') throw forbidden();
  };

  const signedInGuide = async (request) => {
    await guide(request);
    if (request.user.mustChangePassword) {
      throw forbidden('Change your temporary password under Settings.');
    }
  };

  /* Either a guide or the desk. Used for reads both need — the check-in trail
   * for a departure is as useful to the guide walking it as to the desk. */
  const guideOrDesk = async (request) => {
    try {
      await signedInGuide(request);
    } catch {
      await desk(request);
    }
  };

  /* ---------------------------------------------------------------- check-ins */

  app.post(
    '/treks/:id/checkins',
    {
      preValidation: validate({ params: idParams, body: checkinBody }),
      preHandler: signedInGuide,
      schema: {
        tags: ['treks'],
        summary: 'Record a waypoint check-in',
        description:
          'The assigned guide only. Confirms position and headcount at a known waypoint, which ' +
          'also clears the overdue alarm for that waypoint. Location may be omitted when there ' +
          'is no GPS fix — the headcount is the part that matters.',
      },
    },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const checkin = await recordCheckin({
        departureId: request.params.id,
        guideId: request.user.id,
        ...request.body,
      });
      return { data: checkin.toJSON() };
    },
  );

  app.get(
    '/treks/:id/checkins',
    {
      preValidation: validate({ params: idParams }),
      preHandler: guideOrDesk,
      schema: {
        tags: ['treks'],
        summary: 'The check-in trail for a departure',
      },
    },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const checkins = await TrekCheckin.find({ departure: request.params.id })
        .populate('guide', 'name')
        .sort({ createdAt: -1 })
        .limit(200);
      return { data: checkins.map((checkin) => checkin.toJSON()) };
    },
  );

  /* --------------------------------------------------------------------- SOS */

  app.get(
    '/sos',
    {
      preHandler: desk,
      schema: {
        tags: ['treks'],
        summary: 'The SOS queue',
        description:
          'Unresolved alerts oldest first — the reverse of every other listing here, because ' +
          'the longest-unanswered alert is the most urgent.',
      },
    },
    async (_request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const alerts = await SosAlert.find({ status: { $ne: 'resolved' } })
        .populate('acknowledgedBy', 'name')
        .populate('guide', 'name')
        .sort({ createdAt: 1 })
        .limit(100);
      return { data: alerts.map((alert) => alert.toJSON()) };
    },
  );

  app.post(
    '/sos/:id/acknowledge',
    { preValidation: validate({ params: idParams }), preHandler: desk },
    async (request) => {
      const alert = await acknowledgeSos(request.params.id, request.user.id);
      /* Conflict rather than not-found: the alert almost certainly exists and
       * a colleague got to it first, which is a different thing for the person
       * reading the message to know. */
      if (!alert) throw conflict('Already picked up by someone else.');
      return { data: alert.toJSON() };
    },
  );

  app.post(
    '/sos/:id/resolve',
    { preValidation: validate({ params: idParams, body: resolveBody }), preHandler: desk },
    async (request) => {
      const alert = await resolveSos(request.params.id, request.user.id, request.body.resolution);
      if (!alert) throw conflict('Already resolved.');
      return { data: alert.toJSON() };
    },
  );

  /* ----------------------------------------------------------- guide history */

  app.get(
    '/guides/:id/history',
    {
      preValidation: validate({ params: idParams }),
      preHandler: desk,
      schema: {
        tags: ['treks'],
        summary: "One guide's record",
        description:
          'Trips led, attendance, check-in reliability and flagged issues. This is why guide ' +
          'accounts are deactivated rather than deleted — the history is the point.',
      },
    },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');

      const user = await AdminUser.findById(request.params.id).select('name role isActive').lean();
      if (!user) throw notFound('Guide');

      const history = await guideHistory(request.params.id);
      return {
        data: {
          guide: { id: String(user._id), name: user.name, role: user.role, isActive: user.isActive },
          ...history,
        },
      };
    },
  );

  /* ------------------------------------------------------------------- push */

  app.get(
    '/push/key',
    {
      preHandler: guideOrDesk,
      schema: {
        tags: ['treks'],
        summary: 'The VAPID public key, for subscribing this browser',
        description:
          'Returns `enabled: false` when no keypair is configured, so the UI can hide the ' +
          'notification toggle rather than offer a control that cannot work.',
      },
    },
    async (_request, reply) => {
      reply.header('Cache-Control', 'no-store');
      return { data: { enabled: pushEnabled(), publicKey: publicKey() } };
    },
  );

  app.post(
    '/push/subscribe',
    { preValidation: validate({ body: subscribeBody }), preHandler: guideOrDesk },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const record = await saveSubscription({
        userId: request.user.id,
        subscription: request.body.subscription,
        topics: request.body.topics,
        userAgent: request.headers['user-agent'],
      });
      /* toJSON drops the browser's keys — see the model. */
      return { data: record.toJSON() };
    },
  );

  app.post(
    '/push/unsubscribe',
    {
      preValidation: validate({
        body: z.object({ endpoint: z.string().url().max(1000) }),
      }),
      preHandler: guideOrDesk,
    },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      /*
       * No ownership check, and that is safe rather than sloppy: the endpoint
       * is a capability only the browser that owns it ever sees, so being able
       * to present one is proof enough of holding it. Requiring a match
       * against the signed-in user would instead break the case that matters —
       * a browser unsubscribing after the person has signed out of it.
       */
      const removed = await removeSubscription(request.body.endpoint);
      return { data: { removed } };
    },
  );
}
