import React, { useCallback, useEffect, useState } from 'react';
import api from '../api.js';

const date = (day) => new Date(day).toLocaleDateString('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
});

function DepartureCard({ run, mode, busy, perform }) {
  const [roster, setRoster] = useState(null);
  const [rosterError, setRosterError] = useState('');
  async function toggleRoster() {
    if (roster) {
      setRoster(null);
      return;
    }
    setRosterError('');
    try {
      setRoster(await api.treks.roster(run.id));
    } catch (error) {
      setRosterError(error.message);
    }
  }
  const [brief, setBrief] = useState(run.brief);
  const [attendance, setAttendance] = useState(run.attendance ?? '');
  const operate = (action) => perform(() => api.treks.operate(run.id, action));
  const started = run.startDate.slice(0, 10) <= new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const follow = (body) => perform(() => api.treks.followUp(run.id, body));
  return (
    <article className="card" style={{ padding: 16, marginBottom: 12 }}>
      <h4>{date(run.startDate)} to {date(run.endDate)}</h4>
      <p>{run.pickupPoint || 'Pickup to be confirmed'} · {run.headcount} travellers</p>
      {mode === 'available' ? (
        <button disabled={busy} onClick={() => perform(() => api.treks.accept(run.id))}>Accept departure</button>
      ) : (
        <p>{run.prepared} of {run.headcount} prepared · {run.brief ? 'Pickup brief posted' : 'Pickup brief pending'}
          {run.attendance != null && ' · ' + run.attendance + ' checked in'}
          {run.completed && ' · Completed'}{run.issue && ' · Issue needs attention'}</p>
      )}
      {mode === 'desk' && <>
        <p>{run.guideName ? 'Guide: ' + run.guideName : run.assigned ? 'Guide assigned' : run.offered ? 'Open to guides' : 'Needs a guide'}</p>
        {!run.assigned && !run.completed && (run.canOffer || run.offered) && (
          <button disabled={busy} onClick={() => operate(run.offered ? 'close' : 'offer')}>
            {run.offered ? 'Close offer' : 'Open to guides'}
          </button>
        )}
        {run.assigned && run.onTrail && !run.completed && <button disabled={busy} onClick={() => operate('release')}>Release assignment</button>}
        {run.issue && <button disabled={busy} onClick={() => operate('resolve')}>Resolve issue</button>}
        {run.callbacks.map((reference) => (
          <p key={reference}>Private callback for {reference}{' '}
            <button disabled={busy} onClick={() => perform(() => api.treks.resolveCallback(reference))}>Mark handled</button>
          </p>
        ))}
      </>}
      {mode === 'mine' && <>
        {run.onTrail && <button type="button" aria-expanded={Boolean(roster)} onClick={toggleRoster}>
          {roster ? 'Hide roster' : 'View prepared travellers'}
        </button>}
        {rosterError && <p role="alert">{rosterError}</p>}
        {roster?.length === 0 && <p>No traveller records submitted yet.</p>}
        {run.onTrail && roster?.map(({ members, emergency }, index) => (
          <div key={index}>
            <p>{members.map(({ name, childAge }) => childAge == null ? name : name + ' (age ' + childAge + ')').join(', ')}</p>
            {emergency?.phone && <p>Emergency contact {emergency.name} <a href={'tel:' + emergency.phone}>{emergency.phone}</a></p>}
          </div>
        ))}
        {!run.completed && <>
          <form onSubmit={(e) => { e.preventDefault(); follow({ action: 'brief', brief }); }}>
            <label>Pickup brief for travellers
              <textarea required maxLength={600} value={brief} onChange={(e) => setBrief(e.target.value)} />
            </label>
            <button disabled={busy || !run.onTrail}>Post pickup brief</button>
          </form>
          <form onSubmit={(e) => { e.preventDefault(); follow({ action: 'attendance', attendance: Number(attendance) }); }}>
            <label>Number checked in
              <input type="number" min={0} max={200} required value={attendance} onChange={(e) => setAttendance(e.target.value)} />
            </label>
            <button disabled={busy || !started}>Save attendance</button>
          </form>
          <button disabled={busy || run.attendance == null || !run.canComplete} onClick={() => follow({ action: 'complete' })}>Mark completed</button>{' '}
        </>}
        <button disabled={busy || run.issue} onClick={() => follow({ action: 'issue' })}>Flag issue for operations</button>
      </>}
    </article>
  );
}

function PublishDeparture({ busy, perform }) {
  return (
    <details>
      <summary>Publish a Bir Billing departure</summary>
      <form onSubmit={(event) => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        perform(() => api.treks.create({ ...fields, capacity: Number(fields.capacity) }));
      }}>
        <label>Start date<input name="startDate" type="date" required /></label>
        <label>End date<input name="endDate" type="date" required /></label>
        <label>Capacity<input name="capacity" type="number" min={1} max={200} required /></label>
        <label>Pickup point<input name="pickupPoint" maxLength={200} required /></label>
        <button disabled={busy}>Publish for booking requests</button>
      </form>
    </details>
  );
}

export default function Treks({ user }) {
  const guide = user.role === 'guide';
  const [runs, setRuns] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => setRuns(await (guide ? api.treks.guide() : api.treks.operations())), [guide]);
  useEffect(() => { refresh().catch((err) => setError(err.message)); }, [refresh]);

  async function perform(operation) {
    setError('');
    setBusy(true);
    try {
      await operation();
    } catch (err) {
      setError(err.message);
    } finally {
      try {
        await refresh();
      } catch (err) {
        setError((previous) => previous || err.message);
      }
      setBusy(false);
    }
  }

  const groups = guide
    ? [['Available departures', runs?.available, 'available'], ['My departures', runs?.mine, 'mine']]
    : [['Upcoming and recent departures', runs, 'desk']];
  return (
    <section>
      <h2>Bir Billing trek</h2>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} onClick={() => perform(async () => {})}>Refresh departures</button>
      {!guide && <PublishDeparture busy={busy} perform={perform} />}
      {groups.map(([title, items, mode]) => (
        <section key={mode}>
          <h3>{title}</h3>
          {items?.map((run) => <DepartureCard key={run.id} run={run} mode={mode} perform={perform} busy={busy} />)}
          {items?.length === 0 && <p>No departures to show.</p>}
          {!items && !error && <p role="status">Loading departures...</p>}
        </section>
      ))}
    </section>
  );
}
