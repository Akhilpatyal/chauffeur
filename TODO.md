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
- [x] Build animated `PaymentModal.jsx` featuring:
  <!-- Corrected: this said "powered by framer-motion". framer-motion is not a
       dependency of the frontend and PaymentModal does not import it. The
       transitions are CSS. -->
  - Animated 4-step progress rail (`Review` → `Pay` → `Verify` → `Confirmed!`).
  - Interactive payment method cards (`UPI / QR`, `Card`, `Netbanking`, `Wallets`) with spring transitions and amount selector (`Deposit` vs `Full Balance`).
  - Seamless Razorpay Checkout SDK loader (`https://checkout.razorpay.com/v1/checkout.js`) when live keys are configured, plus a rich interactive sandbox checkout simulation when running locally without keys.
  - Joyful **Confirmed & Celebration** screen with animated confetti particles, mountain pass / boarding-pass summary, transaction ID, and quick navigation.
- [x] Wire **Pay Now** CTA and animated payment progress bar into `BookingDetail.jsx`.
  <!-- Corrected: this also claimed QuotationCard.jsx. It has no payment path —
       accepting a quotation tells the desk to send payment details, which is
       what its own copy says. Not a defect, just an untrue line here. -->

---

## 3. Production Launch Checklist (Action Items for Operator)
- [ ] **Razorpay Keys**: Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in `backend/.env`.
- [ ] **Webhook Setup**: In the Razorpay Dashboard, point webhooks to `https://<api-domain>/api/v1/webhooks/razorpay` and subscribe to `payment.captured` and `order.paid`.
- [ ] **Real Photography**: Replace placeholder `/img/banner2-1600.webp` and `/img/banner3-1600.webp` in `frontend/src/data/journeys.js` and `frontend/src/data/destinations.js` with original Bir Billing trek photos.
- [ ] **Operational Facts**: Fill in pickup coordinates, homestay/camp names, and refund policy for `bir-billing-trek` in `frontend/src/data/tripOperations.js`.
- [x] **Backend Test Suite**: `npm test` in `backend/` passed, including `tests/catalogue.test.js`.
- [ ] **Live Payment Verification**: Verify Razorpay capture, webhook delivery and the booking confirmation flow end-to-end with the intended gateway configuration.

---

## 4. Bir Billing Guide and Traveller Operations Pilot

### Implemented

- [x] Add an invite-only Guide role through the existing staff People and sign-in screens. Guides use the Treks tab after changing their temporary password.
- [x] Let operations publish dated Bir Billing runs for booking requests, open and close guide offers, and release an assignment for reoffering.
- [x] Give guides Available departures and My departures views. Make claims atomic and prevent the same guide from taking overlapping dates with a unique guide-day index.
- [x] Add a three-step trip prep form to confirmed fixed-departure Bir Billing bookings. Collect one record per booked traveller, child age, optional adult age, guardian permission confirmation and an emergency contact. Add a step animation that respects reduced-motion preferences.
- [x] Route medication, allergy, mobility and pace discussions through a private callback request. Operations sees and can close callback tasks from the departure dashboard.
- [x] Let only the assigned guide view prepared traveller names, child ages and emergency contacts. Let guides post the customer-visible pickup brief, record attendance, mark completion and flag issues for operations.
- [x] Show group size, prep completion, assignment, pickup brief, attendance and issues in the operations dashboard. Keep closeout available for seven days after the end date.
- [x] Add trip-prep cleanup after 30 days to the existing retention runner, including dry-run reporting.
- [x] Fix a payment-service import that prevented the backend from loading. Use the existing booking event API and payment event type.
- [x] Add an integration test for ownership checks, concurrent claims, scheduling overlap, roster access, pickup briefs and callback handling.

### How to try the pilot

1. In the staff console, have an admin create a Guide account in **People**. The guide signs in, changes the temporary password, then opens **Treks**.
2. In **Treks**, publish a Bir Billing departure with its confirmed pickup point and open it to guides. Have the guide accept it from **Available departures**.
3. Open a confirmed booking for that departure in the traveller account. Submit trip prep, then check the roster and post a pickup brief from **My departures**. Use the operations view to handle callbacks and issues.

### Verification

- [x] Traveller and staff production builds passed. The traveller build reports a Tailwind sourcemap warning.
- [x] The MongoDB-backed trek integration test passed for assignment, roster visibility, trip prep, closeout and retention.
- [x] All 295 backend tests across 18 suites passed (last run 4 December 2026).

### Before a live pilot

- [ ] Verify with a real operations team and guide in a browser. Publish an accurate departure, confirm the route-specific age and suitability policy, document pickup, emergency procedures and refund terms, then verify the complete booking and payment path.
- [ ] Confirm the guardian verification approach and data retention requirements before collecting real children's details. The pilot records a permission confirmation. Schedule the retention runner for production.
- [ ] Verify the production MongoDB indexes for dated departures and guide-day keys.
- [ ] Follow up after the pilot on pre-payment suitability checks, individual adult submission links, automatic reminders and feedback, and support for private trips and other routes. Keep detailed medication information in the private follow-up process.
