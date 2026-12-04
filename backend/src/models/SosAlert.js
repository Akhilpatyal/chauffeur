import mongoose from 'mongoose';

const { Schema } = mongoose;

export const SOS_STATUSES = ['open', 'acknowledged', 'resolved'];

/*
 * SOMEBODY PRESSED THE BUTTON.
 *
 * The companion to TrekCheckin, and the reason that model does not need to do
 * live tracking. A check-in is the guide's routine confirmation; this is a
 * traveller, or a guide, saying something is wrong right now.
 *
 * WHY THE LOCATION HERE IS TRUSTWORTHY AND CONTINUOUS TRACKING IS NOT
 *
 * Because it is captured in the foreground, at the moment of the press, by
 * somebody looking at the screen. That is the one circumstance in which the
 * browser's geolocation API reliably answers: no backgrounding, no screen
 * lock, no suspended tab. The precise technical reason background tracking
 * cannot work is also the reason this can.
 *
 * It is also the one circumstance in which collecting a position is
 * unambiguously proportionate. A single fix, taken on a deliberate press,
 * consented to by the act itself.
 *
 * NO LOCATION IS NOT A FAILURE
 *
 * `location` is optional and the alert is raised regardless. A press that
 * arrives with no fix — permission denied, no signal, a slow lock — is still
 * the most important message the system will carry that day. Making the fix
 * mandatory would mean a traveller in trouble gets a validation error, which
 * is the single worst thing this model could do.
 *
 * ACKNOWLEDGED IS A SEPARATE STATE FROM RESOLVED, DELIBERATELY
 *
 * The question the desk needs answered in the first minute is "has a human
 * seen this", which is not the same as "is it over". Collapsing the two would
 * mean an alert somebody is actively working looks identical to one nobody has
 * opened.
 */
const sosSchema = new Schema(
  {
    /* Who raised it. Either a customer from their account or a guide from the
     * trek screens — both go here, and `raisedByRole` distinguishes them,
     * because the desk's first action differs. */
    customer: { type: Schema.Types.ObjectId, ref: 'Customer', default: null, index: true },
    guide: { type: Schema.Types.ObjectId, ref: 'AdminUser', default: null, index: true },
    raisedByRole: { type: String, enum: ['customer', 'guide'], required: true },

    /* Context, where we have it. A press from a booking's page knows which
     * trip; a press from the account home may not. */
    booking: { type: Schema.Types.ObjectId, ref: 'Booking', default: null, index: true },
    departure: { type: Schema.Types.ObjectId, ref: 'Departure', default: null, index: true },

    /*
     * Contact details copied in at the time of the press.
     *
     * Denormalised on purpose, against the usual rule. The desk needs a phone
     * number in the first ten seconds, and making that a populate across two
     * collections means an outage in the wrong place leaves somebody unable to
     * ring a person in trouble.
     */
    contactName: { type: String, trim: true, maxlength: 160, default: null },
    contactPhone: { type: String, trim: true, maxlength: 40, default: null },

    location: {
      lat: { type: Number, min: -90, max: 90, default: null },
      lng: { type: Number, min: -180, max: 180, default: null },
      accuracy: { type: Number, min: 0, default: null },
      /* When the browser took the fix, which can be meaningfully earlier than
       * when we received it on a bad connection. */
      capturedAt: { type: Date, default: null },
    },

    /* Optional, and it must stay optional: nobody in difficulty should have to
     * fill in a form. */
    message: { type: String, trim: true, maxlength: 1000, default: null },

    status: { type: String, enum: SOS_STATUSES, default: 'open', index: true },

    acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser', default: null },
    acknowledgedAt: { type: Date, default: null },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser', default: null },
    resolvedAt: { type: Date, default: null },
    /* What was done. Required by the service when resolving, not by the schema,
     * so that raising an alert can never fail on a missing field. */
    resolution: { type: String, trim: true, maxlength: 2000, default: null },
  },
  { timestamps: true },
);

/* The desk's queue: anything not resolved, oldest first — because the oldest
 * unanswered alert is the most urgent, which is the reverse of every other
 * listing in this codebase. */
sosSchema.index({ status: 1, createdAt: 1 });

/*
 * How long this has been waiting, in seconds.
 *
 * On the record rather than computed in the dashboard so that every surface —
 * the admin list, an email, a push notification — reports the same number.
 */
sosSchema.virtual('ageSeconds').get(function ageSeconds() {
  const end = this.resolvedAt ?? new Date();
  return Math.max(0, Math.round((end - this.createdAt) / 1000));
});

sosSchema.set('toJSON', { virtuals: true });

export const SosAlert = mongoose.models.SosAlert ?? mongoose.model('SosAlert', sosSchema);
export default SosAlert;
