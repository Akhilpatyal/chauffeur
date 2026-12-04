import React, { useState } from 'react';
import { ShieldAlert, Loader2, Check } from 'lucide-react';

/*
 * THE PANIC BUTTON.
 *
 * The one control in this codebase that has to work when everything else has
 * gone wrong, pressed by somebody who is frightened, in a hurry, on a bad
 * connection, possibly one-handed.
 *
 * WHY THERE IS A CONFIRMATION STEP
 *
 * Because a button that fires an emergency alert on a single accidental tap
 * trains the desk to treat alerts as probably-accidental, which is the end of
 * the feature's usefulness. One deliberate confirmation is the price of every
 * subsequent alert being believed.
 *
 * It is one tap, not a form. Nobody in difficulty should have to type.
 *
 * WHY THE FIX IS RACED AGAINST A TIMER AND NOT AWAITED
 *
 * `getCurrentPosition` can hang for a long time, and on a device with no
 * recent lock it sometimes never calls back at all. Awaiting it would mean the
 * alert is sent when the GPS feels like it, which on a bad day is never — so a
 * position is worth at most a few seconds of delay and never a blocked alert.
 * Six seconds, then send regardless.
 *
 * This is also the only place on the site where location collection is
 * appropriate: a single fix, in the foreground, at the moment of a deliberate
 * press. Continuous tracking is neither possible in a browser nor
 * proportionate; see backend models/TrekCheckin.js.
 */

const LOCATION_TIMEOUT_MS = 6000;

/*
 * Resolves with a position or with null. Never rejects.
 *
 * Every failure mode — permission refused, no signal, a browser with no
 * geolocation at all, the timeout above — produces null, because the caller's
 * behaviour is identical in all of them: send the alert anyway.
 */
function currentPosition() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    /* Our own timer as well as the API's. The browser's `timeout` option is
     * not always honoured, and the whole point here is that nothing can make
     * this hang. */
    const timer = setTimeout(() => finish(null), LOCATION_TIMEOUT_MS);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        clearTimeout(timer);
        finish({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          /* When the device took the fix, which can be meaningfully earlier
           * than when the server receives it on a slow connection. */
          capturedAt: new Date(position.timestamp).toISOString(),
        });
      },
      () => {
        clearTimeout(timer);
        finish(null);
      },
      { enableHighAccuracy: true, timeout: LOCATION_TIMEOUT_MS, maximumAge: 30000 },
    );
  });
}

export default function SosButton({ bookingReference, onRaise }) {
  const [stage, setStage] = useState('idle');
  const [reference, setReference] = useState(null);
  const [error, setError] = useState(null);

  const send = async () => {
    setStage('sending');
    setError(null);

    const location = await currentPosition();

    try {
      const response = await fetch('/api/v1/account/sos', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          bookingReference: bookingReference ?? undefined,
          location: location ?? undefined,
        }),
      });

      if (!response.ok) throw new Error('Request failed');

      const body = await response.json();
      setReference(body?.data?.id ?? null);
      setStage('sent');
      onRaise?.(body?.data);
    } catch {
      /*
       * A failure here needs a phone number, not an error code.
       *
       * Somebody who has pressed this and seen it fail is in the worst
       * position this interface can put them in, and "something went wrong"
       * would be worse than useless. The fallback is the thing that has always
       * worked.
       */
      setStage('failed');
      setError('We could not send the alert. Please call us on +91 98765 43210.');
    }
  };

  if (stage === 'sent') {
    return (
      <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4">
        <div className="flex items-center gap-2 font-semibold text-emerald-900">
          <Check className="h-5 w-5" aria-hidden="true" />
          Alert sent
        </div>
        <p className="mt-1 text-sm text-emerald-900/80">
          Our team has been notified and will call you. Keep your phone on.
          {/* The reference is shown because somebody who has just done this
              needs evidence it went somewhere, and because it is the first
              thing the desk will ask for on the phone. */}
          {reference && (
            <>
              {' '}
              Reference <span className="font-mono">{reference.slice(-6)}</span>.
            </>
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
      {stage === 'idle' && (
        <button
          type="button"
          onClick={() => setStage('confirming')}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-3 font-semibold text-white transition-colors hover:bg-red-700"
        >
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          Get emergency help
        </button>
      )}

      {stage === 'confirming' && (
        <div>
          <p className="text-sm font-semibold text-red-900">
            Send an emergency alert to our team?
          </p>
          <p className="mt-1 text-xs text-red-900/70">
            We will be sent your location and will call you straight away.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={send}
              /* The larger, primary target of the two. A frightened person
                 pressing roughly should hit confirm, not cancel. */
              className="flex-1 rounded-lg bg-red-600 px-4 py-3 font-semibold text-white hover:bg-red-700"
            >
              Yes, send it
            </button>
            <button
              type="button"
              onClick={() => setStage('idle')}
              className="rounded-lg border border-red-300 px-4 py-3 text-sm font-medium text-red-900"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {stage === 'sending' && (
        <div className="flex items-center justify-center gap-2 py-3 font-semibold text-red-900">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          Sending alert…
        </div>
      )}

      {stage === 'failed' && (
        <div>
          {/* `assertive`, not `polite`: this one interrupts. */}
          <p className="text-sm font-semibold text-red-900" role="alert" aria-live="assertive">
            {error}
          </p>
          <button
            type="button"
            onClick={send}
            className="mt-3 w-full rounded-lg bg-red-600 px-4 py-3 font-semibold text-white hover:bg-red-700"
          >
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
