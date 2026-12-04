import { startTestApp, stopTestApp, clearCollections, createAdmin } from './helpers/app.js';
import { Departure } from '../src/models/Departure.js';
import { AdminUser } from '../src/models/AdminUser.js';
import { TrekCheckin } from '../src/models/TrekCheckin.js';
import { SosAlert } from '../src/models/SosAlert.js';
import {
  recordCheckin,
  sweepOverdueCheckins,
  raiseSos,
  acknowledgeSos,
  resolveSos,
  guideHistory,
} from '../src/services/trekSafety.js';

/*
 * Trek safety.
 *
 * The three behaviours that actually carry the safety promise, and each one is
 * here because getting it wrong fails quietly:
 *
 *   - The alarm fires once per waypoint. Firing repeatedly is how an on-call
 *     phone gets silenced, and a silenced alarm is worse than no alarm because
 *     everyone still believes it works.
 *   - A check-in clears its waypoint. If it did not, a guide who checked in on
 *     time would still trigger an alert, and the desk would learn to ignore
 *     those too.
 *   - An SOS is raised with no location, no message and no booking. A
 *     traveller in difficulty must never get a validation error.
 */
let app;
let counter = 0;

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60 * 1000);

async function makeGuide() {
  counter += 1;
  return AdminUser.create({
    name: `Guide ${counter}`,
    email: `guide${counter}-${Date.now()}@example.com`,
    role: 'guide',
    /* The model stores a hash, not a password — `password` is silently
     * ignored and validation then fails on the missing hash. */
    passwordHash: await AdminUser.hashPassword('Correct-Horse-Battery-9'),
  });
}

async function makeDeparture(guide, waypoints = [], overrides = {}) {
  counter += 1;
  return Departure.create({
    tripSlug: 'bir-billing-trek',
    startDate: minutesAgo(600),
    endDate: new Date(Date.now() + 6 * 60 * 60 * 1000),
    capacity: 10,
    seatsBooked: 8,
    status: 'open',
    trekOps: { guide: guide._id, offered: true, waypoints },
    ...overrides,
  });
}

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(async () => {
  await stopTestApp(app);
});

beforeEach(async () => {
  await clearCollections();
  await createAdmin();
});

describe('recording a check-in', () => {
  it('stores the headcount and freezes what it should have been', async () => {
    const guide = await makeGuide();
    const departure = await makeDeparture(guide, [
      { key: 'ridge', label: 'Billing ridge', dueAt: minutesAgo(30) },
    ]);

    const checkin = await recordCheckin({
      departureId: departure._id,
      guideId: guide._id,
      waypointKey: 'ridge',
      headcount: 8,
      location: { lat: 32.0, lng: 76.7, accuracy: 12 },
    });

    expect(checkin.headcount).toBe(8);
    /* Captured at the time, not derived later: seat counts change and "was
     * anybody missing at 11am" has to stay answerable. */
    expect(checkin.expectedHeadcount).toBe(8);
    expect(checkin.waypointLabel).toBe('Billing ridge');
    expect(checkin.isShort).toBe(false);
  });

  it('accepts a check-in with no GPS fix', async () => {
    const guide = await makeGuide();
    const departure = await makeDeparture(guide);

    /* A guide in a valley with no lock must still be able to say everybody is
     * fine. The headcount is the useful half. */
    const checkin = await recordCheckin({
      departureId: departure._id,
      guideId: guide._id,
      headcount: 8,
    });

    expect(checkin.location.lat).toBeNull();
    expect(checkin.headcount).toBe(8);
  });

  it('flags a short count without the guide having to', async () => {
    const guide = await makeGuide();
    const departure = await makeDeparture(guide);

    const checkin = await recordCheckin({
      departureId: departure._id,
      guideId: guide._id,
      headcount: 7,
    });

    expect(checkin.isShort).toBe(true);
    /* `concern` stays the guide's own judgement — two people turning back by
     * agreement is a short count and not an incident. */
    expect(checkin.concern).toBe(false);
  });

  it('refuses a check-in from a guide who is not assigned', async () => {
    const assigned = await makeGuide();
    const other = await makeGuide();
    const departure = await makeDeparture(assigned);

    await expect(
      recordCheckin({ departureId: departure._id, guideId: other._id, headcount: 8 }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('the overdue alarm', () => {
  it('raises an alert for a waypoint past its grace period', async () => {
    const guide = await makeGuide();
    await makeDeparture(guide, [
      /* Default grace is 45 minutes, so 90 minutes late is unambiguous. */
      { key: 'ridge', label: 'Billing ridge', dueAt: minutesAgo(90) },
    ]);

    const result = await sweepOverdueCheckins();
    expect(result.raised).toHaveLength(1);
    expect(result.raised[0].waypoint).toBe('Billing ridge');
  });

  it('does not alert inside the grace period', async () => {
    const guide = await makeGuide();
    await makeDeparture(guide, [
      /* Twenty minutes late. Groups run late for ordinary reasons and an
       * alarm that fires on all of them gets switched off. */
      { key: 'ridge', label: 'Billing ridge', dueAt: minutesAgo(20) },
    ]);

    const result = await sweepOverdueCheckins();
    expect(result.raised).toHaveLength(0);
  });

  it('alerts once, not on every sweep', async () => {
    const guide = await makeGuide();
    await makeDeparture(guide, [
      { key: 'ridge', label: 'Billing ridge', dueAt: minutesAgo(90) },
    ]);

    const first = await sweepOverdueCheckins();
    const second = await sweepOverdueCheckins();

    expect(first.raised).toHaveLength(1);
    /* The sweep runs every ten minutes. Without this, one overdue group would
     * produce six alerts an hour until somebody muted the channel. */
    expect(second.raised).toHaveLength(0);
  });

  it('is silenced for a waypoint the guide checked in at', async () => {
    const guide = await makeGuide();
    const departure = await makeDeparture(guide, [
      { key: 'ridge', label: 'Billing ridge', dueAt: minutesAgo(90) },
    ]);

    await recordCheckin({
      departureId: departure._id,
      guideId: guide._id,
      waypointKey: 'ridge',
      headcount: 8,
    });

    const result = await sweepOverdueCheckins();
    /* A guide who checks in on time must not trigger an alert, or the desk
     * stops trusting the ones that mean something. */
    expect(result.raised).toHaveLength(0);
  });

  it('ignores a departure that finished last week', async () => {
    const guide = await makeGuide();
    await makeDeparture(
      guide,
      [{ key: 'ridge', label: 'Billing ridge', dueAt: minutesAgo(60 * 24 * 8) }],
      {
        startDate: minutesAgo(60 * 24 * 9),
        endDate: minutesAgo(60 * 24 * 8),
      },
    );

    const result = await sweepOverdueCheckins();
    /* A finished trek has overdue waypoints forever. Alerting on them is pure
     * noise and would bury a live incident. */
    expect(result.raised).toHaveLength(0);
  });

  it('has nothing to alert on for a departure with no waypoints', async () => {
    const guide = await makeGuide();
    await makeDeparture(guide, []);

    const result = await sweepOverdueCheckins();
    /* Correct for a day trip: with no expected time there is nothing to be
     * late for, and "we have not heard from the guide" is indistinguishable
     * from "the guide has nothing to report". */
    expect(result.raised).toHaveLength(0);
  });
});

describe('raising an SOS', () => {
  it('is raised with no location, no message and no booking', async () => {
    const alert = await raiseSos({ customerId: null, contactName: 'A traveller' });

    /* The single most important assertion in this file. A press that arrives
     * with nothing attached — permission denied, no signal, a panic — is still
     * the most important message of the day, and must not be refused. */
    expect(alert.status).toBe('open');
    expect(alert.location.lat).toBeNull();
    expect(alert.raisedByRole).toBe('customer');
  });

  it('records a guide press as a guide press', async () => {
    const guide = await makeGuide();
    const alert = await raiseSos({ guideId: guide._id });
    /* The desk's first action differs, so the distinction has to survive. */
    expect(alert.raisedByRole).toBe('guide');
  });

  it('keeps acknowledged separate from resolved', async () => {
    const admin = await AdminUser.findOne({ role: { $in: ['super_admin', 'admin'] } });
    const alert = await raiseSos({ contactName: 'A traveller' });

    const acknowledged = await acknowledgeSos(alert._id, admin._id);
    expect(acknowledged.status).toBe('acknowledged');
    expect(acknowledged.resolvedAt).toBeNull();

    const resolved = await resolveSos(alert._id, admin._id, 'Reached by phone, all well.');
    expect(resolved.status).toBe('resolved');
    expect(resolved.resolution).toBe('Reached by phone, all well.');
  });

  it('will not let a second person overwrite who picked it up first', async () => {
    const admin = await AdminUser.findOne({ role: { $in: ['super_admin', 'admin'] } });
    const alert = await raiseSos({ contactName: 'A traveller' });

    await acknowledgeSos(alert._id, admin._id);
    /* Null rather than a silent overwrite: who got there first is the one
     * fact an incident review needs. */
    expect(await acknowledgeSos(alert._id, admin._id)).toBeNull();
  });

  it('refuses to close an alert with no account of what happened', async () => {
    const admin = await AdminUser.findOne({ role: { $in: ['super_admin', 'admin'] } });
    const alert = await raiseSos({ contactName: 'A traveller' });

    await expect(resolveSos(alert._id, admin._id, '   ')).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe("a guide's history", () => {
  it('summarises trips led, concerns and alerts', async () => {
    const guide = await makeGuide();
    const departure = await makeDeparture(guide);

    await recordCheckin({ departureId: departure._id, guideId: guide._id, headcount: 8 });
    await recordCheckin({
      departureId: departure._id,
      guideId: guide._id,
      headcount: 7,
      concern: true,
    });
    await raiseSos({ guideId: guide._id, departureId: departure._id });

    const history = await guideHistory(guide._id);

    expect(history.summary.tripsLed).toBe(1);
    expect(history.summary.concerns).toBe(1);
    expect(history.summary.sosAlerts).toBe(1);
    expect(history.trips[0].checkins).toBe(2);
  });

  it('is empty, not broken, for a guide who has led nothing', async () => {
    const guide = await makeGuide();
    const history = await guideHistory(guide._id);

    /* A newly invited guide opens this screen before their first trip. */
    expect(history.trips).toEqual([]);
    expect(history.summary.tripsLed).toBe(0);
  });

  it('survives the departure records it describes being reassigned', async () => {
    const guide = await makeGuide();
    const departure = await makeDeparture(guide);
    await recordCheckin({ departureId: departure._id, guideId: guide._id, headcount: 8 });

    /* Reassignment mid-trip is a real operational event. The trail must still
     * say who was actually standing there, which is why TrekCheckin stores the
     * guide rather than looking it up through the departure. */
    const other = await makeGuide();
    departure.trekOps.guide = other._id;
    await departure.save();

    const trail = await TrekCheckin.find({ departure: departure._id });
    expect(String(trail[0].guide)).toBe(String(guide._id));
  });
});

describe('what is deliberately not built', () => {
  it('has no continuous location store', async () => {
    /*
     * A guard rather than a behaviour test, and worth the line.
     *
     * The recurring request is "track the traveller live on a map". It cannot
     * work in a browser — `watchPosition` is suspended when the tab is
     * backgrounded or the screen locks, completely so on iOS — meaning a
     * walker with their phone in a pocket reports nothing, and the desk would
     * come to trust a dot that had stopped moving for reasons unrelated to the
     * walker.
     *
     * If somebody later adds a location-stream collection, this fails and they
     * read models/TrekCheckin.js before going further.
     */
    const checkin = await TrekCheckin.findOne();
    expect(checkin).toBeNull();

    /* One fix per deliberate press or check-in. No track, no history, no
     * background collection. */
    const paths = Object.keys(TrekCheckin.schema.paths).filter((path) => path.startsWith('location'));
    expect(paths.sort()).toEqual(['location.accuracy', 'location.lat', 'location.lng']);

    const sosPaths = Object.keys(SosAlert.schema.paths).filter((path) => path.startsWith('location'));
    expect(sosPaths).toContain('location.capturedAt');
  });
});
