import { z } from 'zod';
import { Booking } from '../models/Booking.js';
import { Departure } from '../models/Departure.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { validate } from '../lib/validate.js';

const slug = 'bir-billing-trek';
const active = ['open', 'guaranteed', 'full'];
const idParams = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i) });
const referenceParams = z.object({ reference: z.string().max(64) });
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(value);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}, 'Enter a valid date.');
const departureBody = z.object({
  startDate: calendarDate,
  endDate: calendarDate,
  capacity: z.number().int().min(1).max(200),
  pickupPoint: z.string().trim().min(1).max(200),
});
const prepBody = z.object({
  members: z.array(z.object({
    name: z.string().trim().min(1).max(120),
    childAge: z.number().int().min(0).max(17).nullable(),
    adultAge: z.number().int().min(18).max(125).nullable().optional(),
  })).min(1).max(40),
  callback: z.boolean(),
  emergency: z.object({
    name: z.string().trim().min(1).max(120),
    phone: z.string().trim().regex(/^\+?[\d ()-]{7,24}$/).refine((value) => value.replace(/\D/g, '').length >= 7),
  }),
  guardianConfirmed: z.boolean(),
}).refine((body) => body.guardianConfirmed || body.members.every((member) => member.childAge == null), {
  message: 'Confirm permission from a parent or legal guardian.', path: ['guardianConfirmed'],
}).refine((body) => body.members.every(({ childAge, adultAge }) => childAge == null || adultAge == null), {
  message: 'Choose one age group per traveller.', path: ['members'],
});
const stageBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('brief'), brief: z.string().trim().min(1).max(600) }),
  z.object({ action: z.literal('attendance'), attendance: z.number().int().min(0).max(200) }),
  z.object({ action: z.literal('complete') }),
  z.object({ action: z.literal('issue') }),
]);
const today = () => new Date(new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10));
const dayMs = 86400000;
const runFilter = () => ({
  tripSlug: slug,
  status: { $in: active },
  endDate: { $gte: today() },
});
const followUpFilter = () => ({
  ...runFilter(), status: { $in: [...active, 'departed'] },
  endDate: { $gte: new Date(+today() - 7 * dayMs) },
});

async function customerBooking(request) {
  const booking = await Booking.findOne({
    customer: request.customer.id,
    reference: request.params.reference.toUpperCase(),
    'trip.slug': slug,
    departure: { $type: 'objectId' },
    status: 'CONFIRMED',
  }).select('departure travellerCount tripPrep').lean();
  if (!booking) throw notFound('Confirmed Bir Billing booking');
  return booking;
}

export async function tripPrepRoutes(app) {
  const auth = app.authenticateCustomer;
  app.get('/account/bookings/:reference/trip-prep', {
    preValidation: [auth, validate({ params: referenceParams })],
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const booking = await customerBooking(request);
    const run = booking.departure
      ? await Departure.findOne({ ...runFilter(), _id: booking.departure }).select('+trekOps').lean()
      : null;
    return { data: { prep: booking.tripPrep ?? null, brief: run?.trekOps?.brief ?? '', editable: Boolean(run) } };
  });

  app.put('/account/bookings/:reference/trip-prep', {
    preValidation: [auth, validate({ params: referenceParams, body: prepBody })],
  }, async (request) => {
    const booking = await customerBooking(request);
    if (!await Departure.exists({ ...runFilter(), _id: booking.departure })) {
      throw conflict('Trip prep is closed for this departure.');
    }
    if (request.body.members.length !== booking.travellerCount) {
      throw badRequest('Fill in one card per booked traveller.');
    }
    const updated = await Booking.updateOne(
      { _id: booking._id, status: 'CONFIRMED', travellerCount: booking.travellerCount },
      { $set: {
        'tripPrep.members': request.body.members,
        'tripPrep.callback': request.body.callback,
        'tripPrep.emergency': request.body.emergency,
        'tripPrep.guardianConfirmed': request.body.guardianConfirmed,
        'tripPrep.submittedAt': new Date(),
        ...(!request.body.callback ? { 'tripPrep.callbackHandled': false } : {}),
      } },
    );
    if (!updated.matchedCount) throw conflict('This booking has changed. Reload and try again.');
    return { data: { saved: true } };
  });
}

export async function trekOpsRoutes(app) {
  const guide = app.requireRole('guide');
  const manage = app.requirePermission('treks.manage');
  const desk = async (request) => {
    await manage(request);
    if (request.user.mustChangePassword || request.user.scope !== 'all') throw forbidden();
  };
  let guideIndex;
  const signedInGuide = async (request) => {
    await guide(request);
    if (request.user.mustChangePassword) throw forbidden('Change your temporary password under Settings.');
  };

  async function listRuns(filter, forDesk) {
    const runs = await Departure.find(filter)
      .select('startDate endDate status pickupPoint trekOps')
      .sort({ startDate: 1 }).limit(100).lean();
    const guideIds = new Set(runs.filter((run) => run.trekOps?.guide).map((run) => String(run._id)));
    if (forDesk) await Departure.populate(runs, { path: 'trekOps.guide', select: 'name' });
    const bookings = await Booking.find({
      departure: { $in: runs.map((run) => run._id) },
      status: { $in: ['CONFIRMED', 'COMPLETED'] },
    }).select('departure reference travellerCount tripPrep.callback tripPrep.callbackHandled tripPrep.members.childAge').lean();
    const byRun = bookings.reduce((map, booking) => {
        const key = String(booking.departure);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(booking);
        return map;
      }, new Map());

    return runs.map((run) => {
      const ops = run.trekOps ?? {};
      const group = byRun.get(String(run._id)) ?? [];
      return {
        id: run._id,
        startDate: run.startDate,
        endDate: run.endDate,
        pickupPoint: run.pickupPoint,
        headcount: group.reduce((total, booking) => total + booking.travellerCount, 0),
        prepared: group.reduce((total, booking) => total + (booking.tripPrep?.members?.length ?? 0), 0),
        offered: ops.offered ?? false,
        canOffer: active.includes(run.status) && run.startDate >= today(),
        onTrail: active.includes(run.status) && run.endDate >= today(),
        canComplete: run.endDate <= today(),
        assigned: guideIds.has(String(run._id)),
        brief: ops.brief ?? '',
        attendance: ops.attendance ?? null,
        completed: ops.completed ?? false,
        issue: ops.issue ?? false,
        ...(forDesk ? { guideName: ops.guide?.name, callbacks: group.filter((booking) => booking.tripPrep?.callback && !booking.tripPrep.callbackHandled).map((booking) => booking.reference) } : {}),
      };
    });
  }

  app.get('/treks/operations', { preHandler: desk }, async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    return { data: await listRuns(followUpFilter(), true) };
  });

  app.post('/treks/operations', {
    preValidation: validate({ body: departureBody }), preHandler: desk,
  }, async (request, reply) => {
    const { capacity, pickupPoint } = request.body;
    const startDate = new Date(request.body.startDate);
    const endDate = new Date(request.body.endDate);
    if (startDate < today() || endDate < startDate || endDate - startDate > 30 * dayMs) {
      throw badRequest('Choose an upcoming departure lasting 1 to 31 days.');
    }
    let run;
    try {
      run = await Departure.create({
        tripSlug: slug, startDate, endDate, capacity, pickupPoint,
        confirmationMode: 'on_request', createdBy: request.user.id,
      });
    } catch (error) {
      if (error.code === 11000) throw conflict('A Bir Billing departure already starts on that date.');
      throw error;
    }
    return reply.code(201).send({ data: { id: run.id } });
  });

  app.get('/treks/guide', { preHandler: signedInGuide }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const filter = runFilter();
    const [available, mine] = await Promise.all([
      listRuns({ ...filter, 'trekOps.offered': true, 'trekOps.guide': null, startDate: { $gte: today() } }, false),
      listRuns({ ...followUpFilter(), 'trekOps.guide': request.user.id }, false),
    ]);
    return { data: { available, mine } };
  });

  app.post('/treks/operations/callbacks/:reference', {
    preValidation: validate({ params: referenceParams }), preHandler: desk,
  }, async (request) => {
    const result = await Booking.updateOne({
      reference: request.params.reference.toUpperCase(),
      'trip.slug': slug,
      'tripPrep.callback': true,
      status: { $in: ['CONFIRMED', 'COMPLETED'] },
    }, { $set: { 'tripPrep.callbackHandled': true } });
    if (!result.matchedCount) throw notFound('Callback request');
    return { data: { saved: true } };
  });

  app.patch('/treks/operations/:id', {
    preValidation: validate({
      params: idParams,
      body: z.object({ action: z.enum(['offer', 'close', 'release', 'resolve']) }),
    }),
    preHandler: desk,
  }, async (request) => {
    const { action } = request.body;
    const filter = { ...(action === 'resolve' ? followUpFilter() : runFilter()), _id: request.params.id };
    const updates = {
      offer: { $set: { 'trekOps.offered': true } },
      close: { $set: { 'trekOps.offered': false } },
      resolve: { $set: { 'trekOps.issue': false } },
      release: {
        $set: { 'trekOps.offered': false },
        $unset: {
          'trekOps.guide': '', 'trekOps.brief': '', 'trekOps.attendance': '', guideDayKeys: '',
        },
      },
    };
    if (action === 'offer') {
      filter.startDate = { $gte: today() };
      filter['trekOps.guide'] = null;
      filter['trekOps.completed'] = { $ne: true };
    }
    if (action === 'release') filter['trekOps.completed'] = { $ne: true };
    const result = await Departure.updateOne(filter, updates[action]);
    if (!result.matchedCount) throw notFound('Editable departure');
    return { data: { saved: true } };
  });

  app.post('/treks/guide/:id/accept', {
    preValidation: validate({ params: idParams }), preHandler: signedInGuide,
  }, async (request) => {
    const guideId = request.user.id;
    const filter = {
      ...runFilter(), _id: request.params.id,
      startDate: { $gte: today() },
      'trekOps.offered': true, 'trekOps.guide': null,
    };
    const run = await Departure.findOne(filter).select('startDate endDate').lean();
    if (!run) throw conflict('This departure is no longer available.');
    const days = [];
    const day = new Date(run.startDate.toISOString().slice(0, 10));
    const lastDay = new Date(run.endDate.toISOString().slice(0, 10));
    while (day <= lastDay && days.length <= 31) {
      days.push(guideId + ':' + day.toISOString().slice(0, 10));
      day.setUTCDate(day.getUTCDate() + 1);
    }
    if (!days.length || days.length > 31) throw badRequest('Check the dates with operations.');
    try {
      guideIndex ??= Departure.collection.createIndex({ guideDayKeys: 1 }, { unique: true, sparse: true }).catch((error) => {
        guideIndex = undefined;
        throw error;
      });
      await guideIndex;
      const result = await Departure.updateOne(
        { ...filter, startDate: run.startDate, endDate: run.endDate },
        { $set: { 'trekOps.guide': guideId, 'trekOps.offered': false, guideDayKeys: days } },
      );
      if (!result.matchedCount) throw conflict('This departure is no longer available.');
    } catch (error) {
      if (error.code === 11000) throw conflict('You already have an assignment on these dates.');
      throw error;
    }
    return { data: { accepted: true } };
  });

  app.get('/treks/guide/:id/roster', {
    preValidation: validate({ params: idParams }), preHandler: signedInGuide,
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const run = await Departure.exists({
      ...runFilter(), _id: request.params.id, 'trekOps.guide': request.user.id,
    });
    if (!run) throw notFound('Assigned departure');
    const bookings = await Booking.find({
      departure: run._id, status: 'CONFIRMED', 'tripPrep.submittedAt': { $exists: true },
    }).select('tripPrep.members.name tripPrep.members.childAge tripPrep.emergency').lean();
    return { data: bookings.map(({ tripPrep }) => ({
      members: tripPrep.members.map(({ name, childAge }) => ({ name, childAge })),
      emergency: tripPrep.emergency,
    })) };
  });

  app.patch('/treks/guide/:id', {
    preValidation: validate({ params: idParams, body: stageBody }), preHandler: signedInGuide,
  }, async (request) => {
    const { action, brief, attendance } = request.body;
    const filter = {
      ...(action === 'brief' ? runFilter() : followUpFilter()),
      _id: request.params.id, 'trekOps.guide': request.user.id,
    };
    const changes = {
      brief: { 'trekOps.brief': brief },
      attendance: { 'trekOps.attendance': attendance },
      complete: { 'trekOps.completed': true },
      issue: { 'trekOps.issue': true },
    };
    if (action !== 'issue') filter['trekOps.completed'] = { $ne: true };
    if (action === 'attendance' || action === 'complete') filter.startDate = { $lte: today() };
    if (action === 'complete') {
      filter['trekOps.attendance'] = { $gte: 0 };
      filter.endDate.$lte = today();
    }
    const result = await Departure.updateOne(filter, { $set: changes[action] });
    if (!result.matchedCount) throw conflict('This assignment changed or still needs attendance.');
    return { data: { saved: true } };
  });
}
