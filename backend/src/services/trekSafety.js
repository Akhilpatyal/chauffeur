import { Departure } from '../models/Departure.js';
import { TrekCheckin } from '../models/TrekCheckin.js';
import { SosAlert } from '../models/SosAlert.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { notifyTopic } from './push.js';

/*
 * TREK SAFETY: CHECK-INS, THE OVERDUE ALARM, AND SOS.
 *
 * What this is instead of live traveller tracking, and why, is written out at
 * length in models/TrekCheckin.js. The short version: background geolocation
 * does not work in a browser, so a tracking feature would go silent exactly
 * when somebody is walking. What works is a guide confirming a waypoint and a
 * headcount in the foreground, plus an alarm when they do not.
 *
 * THE ALARM IS THE PART THAT ACTUALLY PROVIDES THE SAFETY
 *
 * Check-ins by themselves are a log, and a log only helps somebody who is
 * reading it. Nobody watches a dashboard at 3pm on a Tuesday. The value is in
 * `sweepOverdueCheckins` below, which notices the absence of a check-in
 * without anybody having to look — the one thing a human observer is worst at.
 */

/*
 * Record a check-in.
 *
 * Deliberately permissive about what may be missing. The guide may have no GPS
 * fix, may be between waypoints, may not know the expected count. None of that
 * is a reason to reject the message, because the alternative to a partial
 * check-in is no check-in — and this is the function that tells the desk
 * everybody is alive.
 *
 * The one thing it will not do is accept a check-in from somebody who is not
 * the assigned guide. That is not paperwork: a roster and a headcount for a
 * trip you are not on is noise in the one feed that has to be trustworthy.
 */
export async function recordCheckin({
  departureId,
  guideId,
  waypointKey,
  headcount,
  location,
  note,
  concern,
}) {
  const departure = await Departure.findById(departureId).select('+trekOps');
  if (!departure) {
    const error = new Error('Departure not found');
    error.statusCode = 404;
    throw error;
  }

  const assigned = departure.trekOps?.guide;
  if (!assigned || String(assigned) !== String(guideId)) {
    const error = new Error('You are not the guide assigned to this departure');
    error.statusCode = 403;
    throw error;
  }

  const waypoint = (departure.trekOps?.waypoints ?? []).find((point) => point.key === waypointKey);

  /*
   * What the count should have been, read from the booked seats at the moment
   * of the check-in and frozen onto the record.
   *
   * Not derived later. Seat counts change — a cancellation after the trek, a
   * correction by the desk — and "was anybody missing at 11am" has to stay
   * answerable from the record rather than depending on today's numbers.
   */
  const expectedHeadcount = departure.seatsBooked ?? null;

  const checkin = await TrekCheckin.create({
    departure: departure._id,
    guide: guideId,
    waypointKey: waypointKey ?? null,
    waypointLabel: waypoint?.label ?? null,
    headcount,
    expectedHeadcount,
    location: {
      lat: location?.lat ?? null,
      lng: location?.lng ?? null,
      accuracy: location?.accuracy ?? null,
    },
    note: note ?? null,
    concern: Boolean(concern),
  });

  /*
   * A check-in cancels the alarm for its waypoint by stamping `alertedAt`.
   *
   * Counter-intuitive at first reading — marking it "alerted" when nothing was
   * alerted — but it is the right mechanism: the field means "this waypoint
   * needs no further attention from the sweeper", and a check-in that arrived
   * is the best possible reason for that. The alternative is the sweeper
   * querying check-ins for every waypoint of every live departure on every
   * run, which is the same answer at more cost.
   */
  if (waypoint && !waypoint.alertedAt) {
    waypoint.alertedAt = new Date();
    await departure.save();
  }

  /* Only a flagged concern or a short count interrupts anybody. A routine
   * "8 of 8, all well" is exactly the message that must not buzz a phone, or
   * the desk stops reading the ones that matter. */
  if (checkin.concern || checkin.isShort) {
    await notifyTopic('trek.issue', {
      title: 'Check-in needs attention',
      body: `${departure.tripSlug}: ${headcount} of ${expectedHeadcount ?? '?'}${
        waypoint ? ` at ${waypoint.label}` : ''
      }`,
      url: '/treks',
      data: { departureId: String(departure._id) },
    }).catch(() => {
      /* Never let a notification failure lose a safety record that is already
       * written. The check-in is the durable thing; the push is a courtesy. */
    });
  }

  return checkin;
}

/*
 * THE OVERDUE ALARM. Runs on a schedule from the worker.
 *
 * Finds waypoints whose time has passed, plus a grace period, with no check-in
 * recorded and no alert yet raised — and tells the desk.
 *
 * WHY THE GRACE PERIOD IS LONG
 *
 * Forty-five minutes by default. Groups run late constantly and for reasons
 * that are nobody's emergency. An alarm that fires on every long lunch is one
 * the desk silences in week two, and a silenced alarm is worse than none
 * because everyone believes it is still working.
 *
 * WHY IT STAMPS BEFORE IT NOTIFIES
 *
 * `alertedAt` is written first, then the notification is sent. If the order
 * were reversed, a push failure would leave the waypoint unstamped and the
 * next sweep five minutes later would alert again, and again, for the rest of
 * the day. Alerting once and possibly failing is recoverable by a human
 * looking at the dashboard; alerting ninety times is not recoverable at all,
 * because by then nobody is looking.
 */
export async function sweepOverdueCheckins(now = new Date()) {
  const graceMs = (env.TREK_CHECKIN_GRACE_MINUTES ?? 45) * 60 * 1000;
  const cutoff = new Date(now.getTime() - graceMs);

  /* Live departures only. A trek that finished last week has overdue
   * waypoints forever and alerting on them is pure noise. The one-day tail
   * past endDate covers a group that came down after midnight. */
  const departures = await Departure.find({
    status: { $in: ['open', 'full', 'confirmed', 'in_progress'] },
    startDate: { $lte: now },
    endDate: { $gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
  }).select('+trekOps');

  const raised = [];

  for (const departure of departures) {
    const waypoints = departure.trekOps?.waypoints ?? [];
    if (waypoints.length === 0) continue;

    const overdue = waypoints.filter(
      (point) => !point.alertedAt && point.dueAt && point.dueAt <= cutoff,
    );
    if (overdue.length === 0) continue;

    for (const point of overdue) {
      point.alertedAt = now;
    }
    await departure.save();

    for (const point of overdue) {
      const minutesLate = Math.round((now - point.dueAt) / 60000);

      logger.warn(
        {
          departureId: String(departure._id),
          tripSlug: departure.tripSlug,
          waypoint: point.key,
          minutesLate,
        },
        'trek check-in overdue',
      );

      raised.push({
        departureId: String(departure._id),
        tripSlug: departure.tripSlug,
        waypoint: point.label,
        minutesLate,
      });

      await notifyTopic('trek.issue', {
        title: 'Check-in overdue',
        body: `${departure.tripSlug}: no check-in at ${point.label}, ${minutesLate} min late`,
        url: '/treks',
        data: { departureId: String(departure._id), waypoint: point.key },
      }).catch(() => {});
    }
  }

  return { checked: departures.length, raised };
}

/*
 * Raise an SOS.
 *
 * The one rule: this function must not fail for anything short of a database
 * being unreachable. No required location, no required message, no permission
 * check beyond knowing who is asking. Somebody in difficulty getting a
 * validation error is the worst outcome this codebase can produce, so every
 * optional field stays optional and the notification is fired and forgotten.
 */
export async function raiseSos({
  customerId,
  guideId,
  bookingId,
  departureId,
  contactName,
  contactPhone,
  location,
  message,
}) {
  const alert = await SosAlert.create({
    customer: customerId ?? null,
    guide: guideId ?? null,
    raisedByRole: guideId ? 'guide' : 'customer',
    booking: bookingId ?? null,
    departure: departureId ?? null,
    contactName: contactName ?? null,
    contactPhone: contactPhone ?? null,
    location: {
      lat: location?.lat ?? null,
      lng: location?.lng ?? null,
      accuracy: location?.accuracy ?? null,
      capturedAt: location?.capturedAt ?? null,
    },
    message: message ?? null,
  });

  /* Logged at error level with no personal detail beyond the record id: this
   * should page whatever is watching the logs, and the details belong in the
   * dashboard rather than in a log aggregator. */
  logger.error({ sosId: String(alert._id), raisedByRole: alert.raisedByRole }, 'SOS raised');

  await notifyTopic('sos.raised', {
    title: 'SOS raised',
    body: contactName ? `${contactName} needs help` : 'A traveller needs help',
    url: '/treks',
    data: { sosId: String(alert._id) },
  }).catch(() => {
    /* The record is written and the log line is out. A failed push must not
     * turn a raised alert into an error the caller sees. */
  });

  return alert;
}

export async function acknowledgeSos(sosId, userId) {
  return SosAlert.findOneAndUpdate(
    /* Only an open alert. Re-acknowledging would overwrite who got there
     * first, which is the one fact an incident review needs. */
    { _id: sosId, status: 'open' },
    { $set: { status: 'acknowledged', acknowledgedBy: userId, acknowledgedAt: new Date() } },
    { new: true },
  );
}

export async function resolveSos(sosId, userId, resolution) {
  if (!resolution?.trim()) {
    /* The only required field in this whole module, and it is required on the
     * way out rather than the way in. Closing an alert with no account of what
     * happened makes the record useless for the review that follows a real
     * incident. */
    const error = new Error('A resolution note is required to close an alert');
    error.statusCode = 400;
    throw error;
  }

  return SosAlert.findOneAndUpdate(
    { _id: sosId, status: { $ne: 'resolved' } },
    {
      $set: {
        status: 'resolved',
        resolvedBy: userId,
        resolvedAt: new Date(),
        resolution: resolution.trim(),
      },
    },
    { new: true },
  );
}

/*
 * ONE GUIDE'S RECORD.
 *
 * The gap that mattered more than a delete button. Guide accounts are
 * deactivated rather than deleted precisely so this history survives, and
 * until now there was nothing that read it — the history was being preserved
 * and never shown, which is the worst of both.
 *
 * Aggregated per departure rather than returning raw check-ins, because the
 * question somebody asks about a guide is "how have their trips gone", not
 * "what did they type at 11:04".
 */
export async function guideHistory(guideId, { limit = 50 } = {}) {
  const departures = await Departure.find({ 'trekOps.guide': guideId })
    .select('+trekOps')
    .sort({ startDate: -1 })
    .limit(limit);

  const ids = departures.map((departure) => departure._id);

  /* One grouped query rather than one per departure: a guide with two seasons
   * behind them would otherwise be fifty round trips to render one screen. */
  const [checkinStats, sosCount] = await Promise.all([
    TrekCheckin.aggregate([
      { $match: { departure: { $in: ids } } },
      {
        $group: {
          _id: '$departure',
          checkins: { $sum: 1 },
          concerns: { $sum: { $cond: ['$concern', 1, 0] } },
          lastAt: { $max: '$createdAt' },
        },
      },
    ]),
    SosAlert.countDocuments({ departure: { $in: ids } }),
  ]);

  const statsByDeparture = new Map(checkinStats.map((row) => [String(row._id), row]));

  const trips = departures.map((departure) => {
    const stats = statsByDeparture.get(String(departure._id));
    const waypoints = departure.trekOps?.waypoints ?? [];

    return {
      departureId: String(departure._id),
      tripSlug: departure.tripSlug,
      startDate: departure.startDate,
      endDate: departure.endDate,
      travellers: departure.seatsBooked ?? 0,
      attendance: departure.trekOps?.attendance ?? null,
      completed: Boolean(departure.trekOps?.completed),
      issueFlagged: Boolean(departure.trekOps?.issue),
      checkins: stats?.checkins ?? 0,
      concerns: stats?.concerns ?? 0,
      lastCheckinAt: stats?.lastAt ?? null,
      /*
       * Waypoints the sweeper alerted on that never got a check-in.
       *
       * The most useful number on this screen and the reason the aggregate
       * exists: a guide who checks in reliably and one who has to be chased
       * look identical in every other field here.
       */
      missedCheckins: waypoints.filter((point) => point.alertedAt && point.dueAt).length,
    };
  });

  return {
    trips,
    summary: {
      tripsLed: trips.length,
      completed: trips.filter((trip) => trip.completed).length,
      issuesFlagged: trips.filter((trip) => trip.issueFlagged).length,
      concerns: trips.reduce((total, trip) => total + trip.concerns, 0),
      sosAlerts: sosCount,
    },
  };
}
