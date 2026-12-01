# Taifer / Chofer — Bir Billing & Payment Gateway Roadmap (`TODO.md`)

## 1. Bir Billing Trek (Solo & Group) — Implemented
- [x] Add full `bir-billing-trek` journey record (`3 Days · 2 Nights`, `₹8,999` solo / `₹7,999` pp for groups of 4+, 3-day itinerary, highlights, and inclusions) in `frontend/src/data/journeys.js`.
- [x] Add real Kangra Valley coordinates (`Bir`, `Chokling Monastery`, `Billing Ridge`, `Rajgundha`) in `frontend/src/data/places.js` for the route map.
- [x] Add weekly departure schedule (`Mar – Jun`, `Sep – Dec`) in `frontend/src/data/departures.js`.
- [x] Open `bir-billing-trek` in both `frontend/src/data/availability.js` and `backend/src/config/catalogue.js`.
- [x] Add **Solo & Group Options** card on `JourneyPage.jsx` and per-journey inclusions in `IncludedCard.jsx`.
- [x] Add **Booking for: Single / Solo vs. Group** toggle in `BookingPanel.jsx` and **Travelling As** selector in `PlanMyTripModal.jsx`.
- [x] Point homepage CTAs (`HandpickedJourneys.jsx`, `CampaignBanner.jsx`, `App.jsx`) directly to `/journeys/bir-billing-trek`.

---

## 2. Payment Gateway Integration (Razorpay + Sandbox Demo Mode)
### Backend (`backend/src/modules/payments/`)
- [x] Add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` to `backend/src/config/env.js` and `backend/.env.example`.
- [x] Create `backend/src/modules/payments/schemas.js`, `service.js`, and `routes.js`:
  - `POST /api/v1/account/bookings/:reference/payments/order` — Creates a Razorpay order (via Razorpay Orders API when keys are set, or a signed sandbox demo order in non-production when keys are unset) and persists a `Payment` document (`status: 'created'`).
  - `POST /api/v1/account/bookings/:reference/payments/verify` — Verifies HMAC-SHA256 signature (`razorpay_order_id|razorpay_payment_id`) with `crypto.timingSafeEqual`, marks `Payment` as `succeeded` with `verifiedAt` and `verificationMethod`, updates `Booking.paidAmount`, `Booking.paymentStatus` (`PARTIALLY_PAID` / `PAID`), transitions `Booking.status` from `AWAITING_PAYMENT` to `CONFIRMED`, and logs a `BookingEvent`.
  - `POST /api/v1/webhooks/razorpay` — Verifies `x-razorpay-signature` header and processes `payment.captured` / `order.paid` idempotently.
- [x] Register `paymentRoutes` and `razorpayWebhookRoutes` in `backend/src/app.js`.

### Frontend (`frontend/src/components/booking/PaymentModal.jsx` & Account UI)
- [x] Add `account.bookings.createPaymentOrder` and `account.bookings.verifyPayment` in `frontend/src/lib/account.js`.
- [x] Build animated `PaymentModal.jsx` powered by `framer-motion` featuring:
  - Animated 4-step progress rail (`Review` → `Pay` → `Verify` → `Confirmed!`).
  - Interactive payment method cards (`UPI / QR`, `Card`, `Netbanking`, `Wallets`) with spring transitions and amount selector (`Deposit` vs `Full Balance`).
  - Seamless Razorpay Checkout SDK loader (`https://checkout.razorpay.com/v1/checkout.js`) when live keys are configured, plus a rich interactive sandbox checkout simulation when running locally without keys.
  - Joyful **Confirmed & Celebration** screen with animated confetti particles, mountain pass / boarding-pass summary, transaction ID, and quick navigation.
- [x] Wire **Pay Now** CTA and animated payment progress bar into `BookingDetail.jsx` (and `QuotationCard.jsx` after accepting a quote).

---

## 3. Production Launch Checklist (Action Items for Operator)
- [ ] **Razorpay Keys**: Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in `backend/.env`.
- [ ] **Webhook Setup**: In the Razorpay Dashboard, point webhooks to `https://<api-domain>/api/v1/webhooks/razorpay` and subscribe to `payment.captured` and `order.paid`.
- [ ] **Real Photography**: Replace placeholder `/img/banner2-1600.webp` and `/img/banner3-1600.webp` in `frontend/src/data/journeys.js` and `frontend/src/data/destinations.js` with original Bir Billing trek photos.
- [ ] **Operational Facts**: Fill in pickup coordinates, homestay/camp names, and refund policy for `bir-billing-trek` in `frontend/src/data/tripOperations.js`.
- [ ] **Backend Test Suite**: Run `npm test` in `backend/` with network/MongoDB available to verify `tests/catalogue.test.js` and payment flows end-to-end.
