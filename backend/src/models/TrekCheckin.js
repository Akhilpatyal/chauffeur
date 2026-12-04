import mongoose from 'mongoose';

const { Schema } = mongoose;

/*
 * WHERE THE GROUP IS, AND HOW MANY OF THEM THERE ARE.
 *
 * This is the safety record for a departure in progress, and it is worth
 * being explicit about what it is NOT, because the obvious feature request is
 * the other thing.
 *
 * WHY THIS IS NOT LIVE TRACKING
 *
 * The request that leads here is usually "show the traveller's live location
 * on a map". That cannot be built on the web and should not be promised:
 * `watchPosition` is suspended the moment the tab is backgrounded or the
 * screen locks — completely on iOS Safari, aggressively on Android — so a
 * walker with their phone in a pocket reports nothing. A tracking feature that
 * goes silent exactly when somebody is walking is worse than none, because the
 * desk would come to trust the dot on the map.
 *
 * Continuous location is also the most sensitive thing we could collect. Under
 * India's DPDP Act it needs explicit, purpose-limited consent and a retention
 * limit, and that obligation never goes away.
 *
 * So the model is the one mountain operators actually use: the guide — one
 * person, awake, with the app in the foreground, who has agreed to this as
 * part of the job — confirms a known waypoint and a headcount. One position,
 * one timestamp, one number that says everybody is still there.
 *
 * WHY THE HEADCOUNT IS THE POINT
 *
 * A position tells you where the group was. The headcount is what tells you
 * something is wrong, and it is the field this record exists for: 7 of 8 at
 * Billing ridge is an incident, and no amount of location precision would
 * have surfaced it.
 *
 * APPEND-ONLY
 *
 * Nothing here is ever edited. A check-in is a statement somebody made at a
 * time, and the value of the trail is that it cannot be tidied up afterwards —
 * the same reason BookingEvent is append-only. A correction is a new check-in
 * with a note, not an overwrite.
 */

const checkinSchema = new Schema(
  {
    departure: { type: Schema.Types.ObjectId, ref: 'Departure', required: true, index: true },

    /* The guide who sent it. Not the assigned guide by lookup: if the
     * assignment is released and reoffered mid-trip, the trail must still say
     * who was actually standing there. */
    guide: { type: Schema.Types.ObjectId, ref: 'AdminUser', required: true, index: true },

    /*
     * Which waypoint this answers, matching a key in the departure's
     * `trekOps.waypoints`. Null is allowed and means an unscheduled check-in —
     * a guide reporting position between waypoints, which is exactly the thing
     * you want them able to do without first asking the desk to add a row.
     */
    waypointKey: { type: String, trim: true, maxlength: 60, default: null },
    /* Denormalised so the trail stays readable after the desk edits or removes
     * the waypoint it referred to. */
    waypointLabel: { type: String, trim: true, maxlength: 160, default: null },

    headcount: { type: Number, required: true, min: 0, max: 200 },
    /* What it should have been, captured at the time. Stored rather than
     * derived because the booking count changes and the question "was anybody
     * missing at 11am" has to stay answerable. */
    expectedHeadcount: { type: Number, min: 0, max: 200, default: null },

    /*
     * Where the guide was when they pressed the button.
     *
     * Optional throughout: a check-in with a headcount and no fix is still
     * the useful half, and requiring a position would mean a guide in a valley
     * with no GPS lock cannot tell the desk that everybody is fine.
     */
    location: {
      lat: { type: Number, min: -90, max: 90, default: null },
      lng: { type: Number, min: -180, max: 180, default: null },
      /* Metres, as the browser reports it. Kept because a 2km fix and a 5m
       * fix mean very different things on a ridge and the desk should see
       * which one it has. */
      accuracy: { type: Number, min: 0, default: null },
    },

    note: { type: String, trim: true, maxlength: 1000, default: null },

    /*
     * Set by the guide when the count is short.
     *
     * A separate flag rather than inferring it from headcount < expected,
     * because the guide knows things the arithmetic does not — two people
     * turned back at the trailhead by agreement is a short count and not an
     * incident. Inferring it would cry wolf on every legitimate variation and
     * the desk would learn to ignore the alert.
     */
    concern: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);

/* The trail for one departure, newest first — the desk view and the guide's
 * own history both run this. */
checkinSchema.index({ departure: 1, createdAt: -1 });

/* Open concerns across all live departures, for the dashboard. */
checkinSchema.index({ concern: 1, createdAt: -1 });

/*
 * Whether the count came up short.
 *
 * Exposed as a virtual so the dashboard does not reimplement the comparison,
 * and kept separate from `concern`, which is the guide's judgement. Both are
 * shown: "short count, guide says expected" is a different row from "short
 * count, guide has flagged it".
 */
checkinSchema.virtual('isShort').get(function isShort() {
  if (typeof this.expectedHeadcount !== 'number') return false;
  return this.headcount < this.expectedHeadcount;
});

checkinSchema.set('toJSON', { virtuals: true });

export const TrekCheckin =
  mongoose.models.TrekCheckin ?? mongoose.model('TrekCheckin', checkinSchema);
export default TrekCheckin;
