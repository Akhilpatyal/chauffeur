import { Booking } from '../src/models/Booking.js';
import { runRetention } from '../src/services/retention.js';
import { Departure } from '../src/models/Departure.js';
import { createAdmin, signIn, startTestApp, stopTestApp } from './helpers/app.js';

let app;
beforeAll(async () => { app = await startTestApp(); });
afterAll(async () => { await stopTestApp(app); });

const slug = 'bir-billing-trek';
const day = (offset) => new Date(Date.now() + offset * 86400000 + 330 * 60000).toISOString().slice(0, 10);

async function staff(role, email) {
  await createAdmin({ role, email });
  return (await signIn(app, { email })).authHeader;
}

async function traveller(email) {
  const response = await app.inject({
    method: 'POST', url: '/api/v1/account/auth/register',
    payload: { name: 'Test Traveller', email, password: 'correct-horse-battery' },
  });
  expect(response.statusCode).toBe(201);
  const { customer, accessToken } = response.json().data;
  return { customer, headers: { authorization: 'Bearer ' + accessToken } };
}

function call(method, path, headers, payload) {
  return app.inject({ method, url: '/api/v1/' + path, headers, payload });
}

it('connects guide claims, private traveller prep, and operator follow-up', async () => {
  const desk = await staff('super_admin', 'desk@treks.test');
  const guide = await staff('guide', 'guide@treks.test');
  const otherGuide = await staff('guide', 'other@treks.test');
  const owner = await traveller('owner@treks.test');
  const stranger = await traveller('stranger@treks.test');
  const publish = await call('POST', 'admin/treks/operations', desk, {
    startDate: day(1), endDate: day(3), capacity: 12, pickupPoint: 'Bir meeting point',
  });
  expect(publish.statusCode).toBe(201);
  const { id } = publish.json().data;
  const other = await Departure.create({
    tripSlug: slug, startDate: day(2), endDate: day(4), capacity: 10,
  });
  const booking = await Booking.create({
    reference: 'TEST-TREK', customer: owner.customer.id ?? owner.customer._id,
    kind: 'fixed_departure', departure: id, trip: { slug }, travellerCount: 2,
    status: 'CONFIRMED',
  });
  const prepPath = 'account/bookings/' + booking.reference + '/trip-prep';
  const prep = {
    members: [{ name: 'Adult name', childAge: null }, { name: 'Child name', childAge: 8 }],
    callback: true,
    guardianConfirmed: true,
    emergency: { name: 'Emergency Contact', phone: '+91 9876543210' },
  };
  expect((await call('PUT', prepPath, stranger.headers, prep)).statusCode).toBe(404);
  expect((await call('PUT', prepPath, owner.headers, { ...prep, members: prep.members.slice(0, 1) })).statusCode).toBe(400);
  expect((await call('PUT', prepPath, owner.headers, { ...prep, guardianConfirmed: false })).statusCode).toBe(422);
  expect((await call('PUT', prepPath, owner.headers, prep)).statusCode).toBe(200);
  expect((await call('GET', prepPath, owner.headers)).json().data.prep.members).toEqual(prep.members);
  expect((await call('GET', 'admin/treks/operations', guide)).statusCode).toBe(403);
  expect((await call('GET', 'admin/treks/guide', guide)).json().data.available).toEqual([]);
  for (const runId of [id, other.id]) {
    expect((await call('PATCH', 'admin/treks/operations/' + runId, desk, { action: 'offer' })).statusCode).toBe(200);
  }

  const claim = (runId, headers) => call('POST', 'admin/treks/guide/' + runId + '/accept', headers);
  const claims = await Promise.all([claim(id, guide), claim(id, otherGuide)]);
  expect(claims.map((response) => response.statusCode).sort()).toEqual([200, 409]);
  const [winner, loser] = claims[0].statusCode === 200 ? [guide, otherGuide] : [otherGuide, guide];
  expect((await claim(other.id, winner)).statusCode).toBe(409);

  const assigned = (await call('GET', 'admin/treks/guide', winner)).json().data.mine[0];
  expect(assigned).toMatchObject({ id, prepared: 2, headcount: 2 });
  expect(JSON.stringify(assigned)).not.toMatch(/Adult name|Child name|TEST-TREK/);
  const roster = (headers) => call('GET', 'admin/treks/guide/' + id + '/roster', headers);
  expect((await roster(loser)).statusCode).toBe(404);
  expect((await roster(winner)).json().data).toEqual([{ members: prep.members, emergency: prep.emergency }]);
  const follow = (headers) => call('PATCH', 'admin/treks/guide/' + id, headers, {
    action: 'brief', brief: 'Meet at the Bir meeting point.',
  });
  expect((await follow(loser)).statusCode).toBe(409);
  expect((await follow(winner)).statusCode).toBe(200);
  expect((await call('GET', prepPath, owner.headers)).json().data.brief).toMatch(/Bir meeting point/);
  const deskRuns = (await call('GET', 'admin/treks/operations', desk)).json().data;
  expect(deskRuns.find((run) => run.id === id).callbacks).toEqual([booking.reference]);
  expect((await call('POST', 'admin/treks/operations/callbacks/' + booking.reference, desk)).statusCode).toBe(200);
  expect((await call('PATCH', 'admin/treks/operations/' + id, desk, { action: 'release' })).statusCode).toBe(200);
  expect((await follow(winner)).statusCode).toBe(409);
  expect((await roster(winner)).statusCode).toBe(404);
  expect((await claim(other.id, winner)).statusCode).toBe(200);

  await Departure.updateOne({ _id: other.id }, { $set: { startDate: day(-2), endDate: day(-1), status: 'departed' } });
  const closeout = (action, fields = {}) => call('PATCH', 'admin/treks/guide/' + other.id, winner, { action, ...fields });
  expect((await closeout('complete')).statusCode).toBe(409);
  expect((await closeout('attendance', { attendance: 2 })).statusCode).toBe(200);
  expect((await closeout('complete')).statusCode).toBe(200);
  expect((await closeout('issue')).statusCode).toBe(200);
  expect((await call('PATCH', 'admin/treks/operations/' + other.id, desk, { action: 'resolve' })).statusCode).toBe(200);

  await Booking.updateOne({ _id: booking.id }, { $set: { endDate: day(-31) } });
  expect((await runRetention({ dryRun: true })).tripPrepCleared).toBe(1);
  expect((await runRetention()).tripPrepCleared).toBe(1);
  expect((await call('GET', prepPath, owner.headers)).json().data.prep).toBeNull();
});
