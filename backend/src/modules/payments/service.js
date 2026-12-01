import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { Payment } from '../../models/Payment.js';
import { Customer } from '../../models/Customer.js';
import { Quotation } from '../../models/Quotation.js';
import { Booking } from '../../models/Booking.js';
import { findCustomerBooking } from '../quotations/service.js';
import { recordBookingEvent } from '../../services/bookingEvents.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';

const isRazorpayConfigured = () =>
  Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);

function timingSafeEqualHex(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  if (left.length === 0 || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function demoSignature(orderId, paymentId) {
  return crypto
    .createHmac('sha256', env.JWT_CUSTOMER_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function razorpaySignature(orderId, paymentId) {
  return crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function computeDueAmount(booking, purpose) {
  const total = booking.totalAmount ?? 0;
  const paid = booking.paidAmount ?? 0;
  const balance = Math.max(0, total - paid);
  if (balance <= 0) return 0;

  if (purpose === 'advance' && booking.advanceAmount > 0 && paid < booking.advanceAmount) {
    return Math.min(balance, booking.advanceAmount - paid);
  }
  return balance;
}

async function createRazorpayOrder({ amount, currency, receipt, notes }) {
  const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ amount, currency, receipt, notes }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw badRequest(`Could not create payment order with gateway (${response.status}). ${errText}`.trim());
  }
  return response.json();
}

export async function createOrderForBooking({ bookingId, customerId, purpose, methodHint }) {
  const booking = await findCustomerBooking(bookingId, customerId);
  if (!booking) throw notFound('Booking');

  if (['REJECTED', 'CANCELLED', 'EXPIRED', 'COMPLETED'].includes(booking.status)) {
    throw conflict('This booking is closed and cannot accept payments.');
  }

  const amount = computeDueAmount(booking, purpose);
  if (amount <= 0) {
    throw conflict('There is no outstanding balance on this booking.');
  }

  const currency = booking.currency || 'INR';
  const live = isRazorpayConfigured();
  if (!live && env.NODE_ENV === 'production') {
    throw conflict('Online payment gateway is not configured yet.');
  }

  const latestAcceptedQuote = await Quotation.findOne({
    booking: booking._id,
    status: 'accepted',
  })
    .sort({ version: -1 })
    .lean();

  let providerOrderId;
  if (live) {
    const order = await createRazorpayOrder({
      amount,
      currency,
      receipt: booking.reference,
      notes: {
        bookingReference: booking.reference,
        purpose,
      },
    });
    providerOrderId = order.id;
  } else {
    providerOrderId = `order_demo_${crypto.randomBytes(8).toString('hex')}`;
  }

  const payment = await Payment.create({
    booking: booking._id,
    customer: customerId,
    quotation: latestAcceptedQuote?._id ?? null,
    purpose,
    status: 'created',
    currency,
    amount,
    provider: live ? 'razorpay' : 'demo',
    providerOrderId,
    methodLabel: methodHint ? methodHint.toUpperCase() : null,
  });

  const customer = await Customer.findById(customerId).select('name email phone').lean();

  return {
    paymentId: String(payment._id),
    mode: live ? 'razorpay' : 'demo',
    keyId: live ? env.RAZORPAY_KEY_ID : null,
    orderId: providerOrderId,
    amount,
    currency,
    purpose,
    bookingReference: booking.reference,
    tripTitle: booking.trip?.title ?? 'Taifer Journey',
    prefill: {
      name: booking.contact?.name || customer?.name || '',
      email: booking.contact?.email || customer?.email || '',
      contact: booking.contact?.phone || customer?.phone || '',
    },
  };
}

async function applyVerifiedPayment({ payment, providerPaymentId, methodLabel, verificationMethod }) {
  if (payment.status === 'succeeded') {
    const existingBooking = await Booking.findById(payment.booking);
    return { payment, booking: existingBooking, alreadyVerified: true };
  }

  payment.status = 'succeeded';
  payment.providerPaymentId = providerPaymentId;
  payment.amountReceived = payment.amount;
  payment.verifiedAt = new Date();
  payment.verificationMethod = verificationMethod;
  if (methodLabel) payment.methodLabel = methodLabel;
  await payment.save();

  const booking = await Booking.findById(payment.booking);
  if (!booking) throw notFound('Booking');

  const previousStatus = booking.status;
  booking.paidAmount = (booking.paidAmount ?? 0) + payment.amount;
  const total = booking.totalAmount ?? 0;

  if (total > 0 && booking.paidAmount >= total) {
    booking.paymentStatus = 'PAID';
  } else if (booking.paidAmount > 0) {
    booking.paymentStatus = 'PARTIALLY_PAID';
  }

  if (booking.status === 'AWAITING_PAYMENT') {
    booking.status = 'CONFIRMED';
    booking.confirmedAt = booking.confirmedAt ?? new Date();
  }

  await booking.save();

  await recordBookingEvent({
    bookingId: booking._id,
    type: previousStatus !== booking.status ? 'status_changed' : 'payment_received',
    actorKind: 'customer',
    fromStatus: previousStatus !== booking.status ? previousStatus : null,
    toStatus: previousStatus !== booking.status ? booking.status : null,
    summary: `Payment of ₹${Math.round(payment.amount / 100).toLocaleString('en-IN')} verified (${payment.provider})`,
    payload: {
      paymentId: String(payment._id),
      providerOrderId: payment.providerOrderId,
      providerPaymentId,
      amount: payment.amount,
    },
  });

  return { payment, booking, alreadyVerified: false };
}

export async function verifyCustomerPayment({
  bookingId,
  customerId,
  providerOrderId,
  providerPaymentId,
  signature,
  methodLabel,
}) {
  const booking = await findCustomerBooking(bookingId, customerId);
  if (!booking) throw notFound('Booking');

  const payment = await Payment.findOne({
    booking: booking._id,
    customer: customerId,
    providerOrderId,
  });
  if (!payment) throw notFound('Payment order');

  if (payment.provider === 'razorpay') {
    const expected = razorpaySignature(providerOrderId, providerPaymentId);
    if (!timingSafeEqualHex(signature, expected)) {
      payment.status = 'failed';
      payment.failureReason = 'Invalid gateway signature';
      await payment.save();
      throw badRequest('Payment signature verification failed.');
    }
  } else {
    if (env.NODE_ENV === 'production') {
      throw conflict('Demo payments are disabled in production.');
    }
    /* Accept either a matching HMAC demo signature or a valid demo_* client token in dev. */
    const expected = demoSignature(providerOrderId, providerPaymentId);
    const isDemoClient = signature.startsWith('demo_sig_');
    if (!isDemoClient && !timingSafeEqualHex(signature, expected)) {
      throw badRequest('Invalid demo payment signature.');
    }
  }

  return applyVerifiedPayment({
    payment,
    providerPaymentId,
    methodLabel,
    verificationMethod: 'server_fetch',
  });
}

export async function handleRazorpayWebhook({ rawBody, signature }) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) {
    return { ignored: true, reason: 'Webhook secret not configured' };
  }
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');

  if (!timingSafeEqualHex(signature, expected)) {
    throw badRequest('Invalid webhook signature.');
  }

  const event = JSON.parse(rawBody);
  const entity = event?.payload?.payment?.entity;
  if (!entity?.order_id || !entity?.id) {
    return { ignored: true, reason: 'No payment entity' };
  }

  if (event.event === 'payment.captured' || event.event === 'order.paid') {
    const payment = await Payment.findOne({ providerOrderId: entity.order_id });
    if (!payment) return { ignored: true, reason: 'Unknown order' };

    await applyVerifiedPayment({
      payment,
      providerPaymentId: entity.id,
      methodLabel: entity.method ? String(entity.method).toUpperCase() : undefined,
      verificationMethod: 'webhook_signature',
    });
    return { processed: true };
  }

  return { ignored: true, reason: `Unhandled event ${event.event}` };
}
