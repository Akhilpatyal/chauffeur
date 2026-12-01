import { validate, docSchema } from '../../lib/validate.js';
import { perAccountKey } from '../../lib/rateLimitKeys.js';
import { bookingIdParams, createOrderBody, verifyPaymentBody } from './schemas.js';
import {
  createOrderForBooking,
  verifyCustomerPayment,
  handleRazorpayWebhook,
} from './service.js';

export default async function paymentRoutes(fastify) {
  fastify.post(
    '/account/bookings/:id/payments/order',
    {
      config: {
        rateLimit: {
          max: 20,
          timeWindow: '10 minutes',
          keyGenerator: (request) => perAccountKey('pay-order', request),
        },
      },
      preValidation: [
        fastify.authenticateCustomer,
        validate({ params: bookingIdParams, body: createOrderBody }),
      ],
      schema: {
        tags: ['account'],
        summary: 'Create a payment order for a booking',
        security: [{ bearerAuth: [] }],
        params: docSchema(bookingIdParams, 'BookingIdParams'),
        body: docSchema(createOrderBody, 'CreatePaymentOrder'),
        response: { 201: { description: 'Payment order created', type: 'object' } },
      },
    },
    async (request, reply) => {
      const order = await createOrderForBooking({
        bookingId: request.params.id,
        customerId: request.customer.id,
        purpose: request.body.purpose,
        methodHint: request.body.methodHint,
      });

      return reply.status(201).send({ data: order });
    },
  );

  fastify.post(
    '/account/bookings/:id/payments/verify',
    {
      config: {
        rateLimit: {
          max: 20,
          timeWindow: '10 minutes',
          keyGenerator: (request) => perAccountKey('pay-verify', request),
        },
      },
      preValidation: [
        fastify.authenticateCustomer,
        validate({ params: bookingIdParams, body: verifyPaymentBody }),
      ],
      schema: {
        tags: ['account'],
        summary: 'Verify a completed payment',
        security: [{ bearerAuth: [] }],
        params: docSchema(bookingIdParams, 'BookingIdParams'),
        body: docSchema(verifyPaymentBody, 'VerifyPayment'),
        response: { 200: { description: 'Payment verified', type: 'object' } },
      },
    },
    async (request) => {
      const result = await verifyCustomerPayment({
        bookingId: request.params.id,
        customerId: request.customer.id,
        ...request.body,
      });

      return {
        data: {
          booking: result.booking.toCustomerJSON(),
          paymentId: String(result.payment._id),
          alreadyVerified: result.alreadyVerified,
        },
      };
    },
  );

  fastify.post(
    '/webhooks/razorpay',
    {
      schema: {
        tags: ['webhooks'],
        summary: 'Razorpay webhook receiver',
        response: { 200: { description: 'Webhook processed', type: 'object' } },
      },
    },
    async (request) => {
      const rawBody =
        typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? {});
      const signature = request.headers['x-razorpay-signature'];
      const result = await handleRazorpayWebhook({ rawBody, signature });
      return { data: result };
    },
  );
}
