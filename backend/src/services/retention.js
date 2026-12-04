import { Booking } from '../models/Booking.js';
import { Lead } from '../models/Lead.js';
import { NewsletterSubscriber } from '../models/NewsletterSubscriber.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { pruneDeadSubscriptions } from './push.js';
import { SosAlert } from '../models/SosAlert.js';
import { TrekCheckin } from '../models/TrekCheckin.js';

/*
 * Retention, implemented rather than promised.
 *
 * Leads are anonymised, not deleted: the row stays so that conversion history
 * and monthly figures do not change retroactively, but every field that
 * identifies a person is cleared. Converted leads are exempt, because those are
 * customer records with their own legal retention basis.
 */
export async function anonymiseLead(leadId) {
  await Lead.updateOne(
    { _id: leadId },
    {
      $set: {
        name: 'Anonymised',
        email: `anonymised-${leadId}@example.invalid`,
        contactKey: `anonymised-${leadId}`,
        phone: null,
        message: null,
        notes: [],
        anonymisedAt: new Date(),
        'context.userAgent': null,
        'context.ipHash': null,
        'context.referrer': null,
        'consent.ipHash': null,
      },
      $unset: { idempotencyKey: '' },
    },
  );
}

export async function runRetention({ dryRun = false } = {}) {
  const summary = { leadsAnonymised: 0, unconfirmedSubscribersDeleted: 0, dryRun };

  if (env.LEAD_RETENTION_DAYS > 0) {
    const cutoff = new Date(Date.now() - env.LEAD_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const stale = await Lead.find({
      anonymisedAt: null,
      status: { $nin: ['converted'] },
      updatedAt: { $lt: cutoff },
    })
      .select('_id')
      .limit(5_000)
      .lean();

    if (!dryRun) {
      for (const lead of stale) await anonymiseLead(lead._id);
    }
    summary.leadsAnonymised = stale.length;
  }

  if (env.NEWSLETTER_UNCONFIRMED_RETENTION_DAYS > 0) {
    const cutoff = new Date(
      Date.now() - env.NEWSLETTER_UNCONFIRMED_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    );
    const filter = { status: 'pending', 'consent.requestedAt': { $lt: cutoff } };

    if (dryRun) {
      summary.unconfirmedSubscribersDeleted = await NewsletterSubscriber.countDocuments(filter);
    } else {
      const result = await NewsletterSubscriber.deleteMany(filter);
      summary.unconfirmedSubscribersDeleted = result.deletedCount;
    }
  }

  const expiredTripPrep = {
    tripPrep: { $exists: true },
    endDate: { $lt: new Date(Date.now() - 30 * 86400000) },
  };
  summary.tripPrepCleared = dryRun
    ? await Booking.countDocuments(expiredTripPrep)
    : (await Booking.updateMany(expiredTripPrep, { $unset: { tripPrep: '' } })).modifiedCount;

  /*
   * Push subscriptions that keep failing for reasons we cannot interpret.
   *
   * Expired ones delete themselves the moment a send returns 404 or 410 — see
   * services/push.js. These are the rest: a browser that errors for other
   * reasons ten times running is not coming back, and leaving it costs a
   * wasted request on every single notification thereafter.
   */
  summary.pushSubscriptionsPruned = dryRun ? 0 : await pruneDeadSubscriptions();

  /*
   * Location data, deleted on a schedule rather than kept.
   *
   * This is the obligation that comes with collecting a position at all. A
   * check-in's headcount and timestamp are an operational record worth
   * keeping; the coordinates are the sensitive part and they stop being useful
   * within days of the trek ending. So the fix is unset and the rest of the
   * record stays — the trail remains readable and auditable without holding
   * anybody's location indefinitely.
   *
   * Ninety days rather than thirty, because an incident review can take that
   * long to reach the question of where somebody was. SOS alerts keep theirs
   * until resolved, for the same reason, and are then cleared on the same
   * clock.
   */
  const locationCutoff = new Date(Date.now() - 90 * 86400000);

  const staleCheckinLocations = {
    createdAt: { $lt: locationCutoff },
    'location.lat': { $ne: null },
  };
  summary.checkinLocationsCleared = dryRun
    ? await TrekCheckin.countDocuments(staleCheckinLocations)
    : (
        await TrekCheckin.updateMany(staleCheckinLocations, {
          $set: { 'location.lat': null, 'location.lng': null, 'location.accuracy': null },
        })
      ).modifiedCount;

  const staleSosLocations = {
    status: 'resolved',
    resolvedAt: { $lt: locationCutoff },
    'location.lat': { $ne: null },
  };
  summary.sosLocationsCleared = dryRun
    ? await SosAlert.countDocuments(staleSosLocations)
    : (
        await SosAlert.updateMany(staleSosLocations, {
          $set: { 'location.lat': null, 'location.lng': null, 'location.accuracy': null },
        })
      ).modifiedCount;

  logger.info(summary, 'retention run complete');
  return summary;
}
