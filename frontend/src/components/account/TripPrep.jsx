import { useEffect, useState } from 'react';
import { account } from '../../lib/account.js';

const input = 'block w-full rounded border border-[#A6B9AB] p-2';
const button = 'rounded-lg bg-[#012C18] px-4 py-2 text-white disabled:opacity-50';

export default function TripPrep({ reference, count }) {
  const [members, setMembers] = useState(() => Array.from({ length: count }, () => ({ name: '', childAge: null })));
  const [emergency, setEmergency] = useState({ name: '', phone: '' });
  const [guardianConfirmed, setGuardianConfirmed] = useState(false);
  const [editable, setEditable] = useState(false);
  const [callback, setCallback] = useState(false);
  const [brief, setBrief] = useState('');
  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    account.bookings.tripPrep(reference).then(({ data }) => {
      if (!active) return;
      setBrief(data.brief);
      setEditable(data.editable);
      if (data.prep?.members.length === count) {
        setMembers(data.prep.members);
        setCallback(data.prep.callback);
        setGuardianConfirmed(data.prep.guardianConfirmed ?? false);
        if (data.prep.emergency) setEmergency(data.prep.emergency);
        setSaved(true);
        setStep(2);
      }
      setReady(true);
    }).catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [reference, count, attempt]);

  function edit(index, fields) {
    setMembers((current) => current.map((member, i) => i === index ? { ...member, ...fields } : member));
    setSaved(false);
  }

  async function next(event) {
    event.preventDefault();
    setError('');
    if (step === 0 && members.some(({ name }) => !name.trim())) {
      setError('Enter the name of each traveller.');
      return;
    }
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      await account.bookings.saveTripPrep(reference, {
        callback, emergency, guardianConfirmed,
        members: members.map(({ name, childAge, adultAge }) => ({
          name: name.trim(), childAge: childAge === null ? null : Number(childAge),
          adultAge: childAge === null && adultAge ? Number(adultAge) : null,
        })),
      });
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-[#D9E3DA] p-4" aria-labelledby="trip-prep">
      <h2 id="trip-prep" className="font-display text-xl text-[#012C18]">Get ready for Bir Billing</h2>
      {brief && <p className="whitespace-pre-wrap"><strong>Pickup brief</strong><br />{brief}</p>}
      {error && <p role="alert">{error}</p>}
      {!ready && (error
        ? <button className={button} onClick={() => { setError(''); setAttempt(attempt + 1); }}>Retry</button>
        : <p role="status">Loading trip prep...</p>)}
      {ready && !editable && <p>Trip prep is closed for this departure.</p>}
      {ready && editable && <form onSubmit={next} className="space-y-4">
        <p aria-live="polite" className="flex items-center gap-2">
          <span key={step} aria-hidden="true" className="motion-safe:animate-[pulse_500ms_ease-out]">&#129495;</span>
          Step {step + 1} of 3 · {['Your group', 'On the trail', 'Review'][step]}
        </p>
        {step === 0 && <>
          <p>Who is coming along? Use each child's age on departure day.</p>
          {members.map(({ name, childAge, adultAge }, index) => (
            <fieldset className="space-y-2 rounded border p-3" key={index}>
              <legend>Traveller {index + 1}</legend>
              <label>Full name
                <input className={input} required maxLength={120} value={name} onChange={(e) => edit(index, { name: e.target.value })} />
              </label>
              <label className="block">Age group
                <select className={input} value={childAge === null ? 'adult' : 'child'}
                  onChange={(e) => edit(index, { childAge: e.target.value === 'adult' ? null : '' })}>
                  <option value="adult">Adult (18 or older)</option>
                  <option value="child">Child (under 18)</option>
                </select>
              </label>
              {childAge === null && <label>Age on departure day (optional)
                <input className={input} type="number" min={18} max={125} value={adultAge ?? ''}
                  onChange={(e) => edit(index, { adultAge: e.target.value })} />
              </label>}
              {childAge !== null && <label>Age on departure day
                <input className={input} type="number" required min={0} max={17} value={childAge}
                  onChange={(e) => edit(index, { childAge: e.target.value })} />
              </label>}
            </fieldset>
          ))}
          {members.some(({ childAge }) => childAge !== null) && (
            <label className="flex gap-2">
              <input type="checkbox" required checked={guardianConfirmed}
                onChange={(e) => { setGuardianConfirmed(e.target.checked); setSaved(false); }} />
              I am the parent or legal guardian, or have their permission to share these details.
            </label>
          )}
        </>}
        {step === 1 && <>
          <p>Who should the guide call in an emergency? Add someone who will be reachable during the trek.</p>
          <label>Emergency contact name
            <input className={input} required maxLength={120} value={emergency.name}
              onChange={(e) => { setEmergency({ ...emergency, name: e.target.value }); setSaved(false); }} />
          </label>
          <label>Emergency contact phone
            <input className={input} type="tel" required minLength={7} maxLength={24} value={emergency.phone}
              onChange={(e) => { setEmergency({ ...emergency, phone: e.target.value }); setSaved(false); }} />
          </label>
          <p>Would you like to talk privately about walking pace, accessibility, allergies or medication?</p>
          <label className="flex gap-2">
            <input type="checkbox" checked={callback} onChange={(e) => { setCallback(e.target.checked); setSaved(false); }} />
            Request a call from the trip team
          </label>
        </>}
        {step === 2 && <>
          <ul className="list-inside list-disc">
            {members.map(({ name, childAge, adultAge }, i) => <li key={i}>{name} · {childAge == null && !adultAge ? 'Adult' : 'Age ' + (childAge ?? adultAge)}</li>)}
          </ul>
          <p>Emergency contact: {emergency.name} {emergency.phone}</p>
          {callback && <p>Private callback requested.</p>}
        </>}
        {saved && <p role="status">Trip prep saved.</p>}
        <div className="flex gap-3">
          {step > 0 && <button type="button" disabled={busy} onClick={() => setStep(step - 1)}>Back</button>}
          <button className={button} disabled={busy || (step === 2 && saved)}>
            {step < 2 ? 'Continue' : busy ? 'Saving...' : 'Save trip prep'}
          </button>
        </div>
      </form>}
    </section>
  );
}
