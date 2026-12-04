import React, { useEffect, useState } from 'react';
import api, { getToken } from '../api.js';
import { Banner, formatDate } from '../components/ui.jsx';
import { pushState, enablePush, disablePush, pushSupported } from '../push.js';

export default function Settings({ user, onPasswordChanged }) {
  const [flags, setFlags] = useState([]);
  const [audit, setAudit] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const [busy, setBusy] = useState(false);

  /*
   * Notification state, read on mount without asking for anything.
   *
   * `pushState` must not trigger the permission prompt as a side effect:
   * a prompt nobody asked for is the fastest way to get a permanent denial,
   * and a denial cannot be undone from here — the browser never shows the
   * prompt again. So the prompt only ever happens on a deliberate click.
   */
  const [push, setPush] = useState(null);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    if (!pushSupported()) {
      setPush({ supported: false });
      return;
    }
    pushState(getToken())
      .then(setPush)
      .catch(() => setPush({ supported: false }));
  }, []);

  async function togglePush() {
    setPushBusy(true);
    setError(null);

    const result = push?.subscribed ? await disablePush(getToken()) : await enablePush(getToken());

    if (!result.ok) {
      /* Each reason needs its own sentence. "Denied" in particular has to
       * explain that the only way back is browser settings, because the
       * button will never work again otherwise and retrying looks sensible. */
      setError(
        {
          unsupported: 'This browser cannot show notifications.',
          'not-configured': 'Notifications are not set up on the server yet (VAPID keys missing).',
          denied:
            'This browser has blocked notifications. Allow them for this site in your browser settings — we cannot ask again from here.',
          'save-failed': 'The browser allowed it but we could not save the subscription. Try again.',
          server: 'Could not reach the server. Nothing has changed.',
        }[result.reason] ?? 'Could not change notification settings.',
      );
    } else {
      setNotice(push?.subscribed ? 'Notifications turned off for this browser.' : 'Notifications on for this browser.');
    }

    setPush(await pushState(getToken()).catch(() => push));
    setPushBusy(false);
  }

  const canReadFlags = user.permissions.includes('content.view');
  const canToggleFlags = user.permissions.includes('flags.write');
  const canReadAudit = user.permissions.includes('audit.view');

  useEffect(() => {
    if (canReadFlags) {
      api.flags.list().then((response) => setFlags(response.data)).catch((caught) => setError(caught.message));
    }
    if (canReadAudit) {
      api.audit({ limit: 25 }).then((response) => setAudit(response.data)).catch(() => setAudit([]));
    }
  }, [canReadAudit, canReadFlags]);

  async function toggle(flag) {
    setError(null);
    try {
      await api.flags.set(flag.key, { value: !flag.value });
      const refreshed = await api.flags.list();
      setFlags(refreshed.data);
      setNotice(
        !flag.value
          ? `${flag.key} is now on.`
          : `${flag.key} is now off. Visitors will see the message below instead of a silent failure.`,
      );
    } catch (caught) {
      setError(caught.message);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.changePassword(passwords);
      // The server invalidates every session on a password change, so the only
      // correct next step is to sign in again.
      onPasswordChanged();
    } catch (caught) {
      const details = caught.details;
      setError(
        Array.isArray(details) && details.length > 0
          ? details.map((issue) => issue.message).join(' ')
          : caught.message,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h2>Settings</h2>
          <p>{canReadFlags || canReadAudit ? 'Operational switches, your password, and a record of who changed what.' : 'Manage your password.'}</p>
        </div>
      </div>

      <Banner onDismiss={() => setError(null)}>{error}</Banner>
      <Banner kind="ok" onDismiss={() => setNotice(null)}>{notice}</Banner>

      <div className="grid cols-2">
        {/*
          Only shown where it can actually work.

          Hidden entirely when the browser cannot do push or the server has no
          VAPID keys, rather than shown disabled: a greyed-out toggle with no
          explanation invites someone to file a bug, and there is nothing they
          could do about either cause.
         */}
        {push?.supported && push?.configured && (
          <div className="card">
            <strong>Notifications on this browser</strong>
            <p className="muted small">
              Alerts for new bookings, payments received, trek issues and SOS presses. Per
              browser, not per account — turn it on where you actually work, and your other
              machines stay quiet.
            </p>
            <div className="row" style={{ marginTop: 10 }}>
              <button
                type="button"
                className={push.subscribed ? '' : 'primary'}
                disabled={pushBusy}
                onClick={togglePush}
              >
                {pushBusy ? 'Working…' : push.subscribed ? 'Turn off' : 'Turn on'}
              </button>
              <span className="muted small">
                {push.subscribed ? 'On for this browser' : 'Off'}
              </span>
            </div>
          </div>
        )}

        {canReadFlags && <div className="card">
          <strong>Feature flags</strong>
          <p className="muted small">
            Turning submissions off makes the public forms return a clear message rather than
            appearing to work. Use it during maintenance, never as a way to stem volume.
          </p>
          <div className="stack" style={{ marginTop: 10 }}>
            {flags.map((flag) => (
              <div key={flag.key} style={{ borderTop: '1px solid #eee7d8', paddingTop: 10 }}>
                <div className="row" style={{ alignItems: 'center' }}>
                  <div>
                    <div className="mono">{flag.key}</div>
                    <div className="muted small">{flag.description}</div>
                  </div>
                  <div className="shrink">
                    <span className={`badge ${flag.value ? 'published' : 'lost'}`}>
                      {flag.value ? 'on' : 'off'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="shrink"
                    disabled={!canToggleFlags}
                    onClick={() => toggle(flag)}
                  >
                    Turn {flag.value ? 'off' : 'on'}
                  </button>
                </div>
                {!flag.value && flag.message && (
                  <div className="muted small" style={{ marginTop: 6 }}>
                    Visitors see: “{flag.message}”
                  </div>
                )}
              </div>
            ))}
            {!canToggleFlags && (
              <p className="muted small">Only a super admin can change these.</p>
            )}
          </div>
        </div>}

        <form className="card stack" onSubmit={changePassword}>
          <strong>Your password</strong>
          <p className="muted small" style={{ margin: 0 }}>
            At least 12 characters. Changing it signs you out everywhere, including this tab.
          </p>
          <div>
            <label htmlFor="current">Current password</label>
            <input
              id="current"
              type="password"
              autoComplete="current-password"
              required
              value={passwords.currentPassword}
              onChange={(event) => setPasswords((c) => ({ ...c, currentPassword: event.target.value }))}
            />
          </div>
          <div>
            <label htmlFor="next">New password</label>
            <input
              id="next"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              value={passwords.newPassword}
              onChange={(event) => setPasswords((c) => ({ ...c, newPassword: event.target.value }))}
            />
          </div>
          <button className="primary" type="submit" disabled={busy}>
            {busy ? 'Saving...' : 'Change password'}
          </button>
        </form>
      </div>

      {canReadAudit && (
        <div className="card" style={{ marginTop: 14 }}>
          <strong>Recent activity</strong>
          <div className="table-wrap" style={{ marginTop: 10, maxHeight: '40vh' }}>
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>What</th>
                </tr>
              </thead>
              <tbody>
                {audit.length === 0 && (
                  <tr>
                    <td colSpan={4} className="muted">Nothing recorded yet.</td>
                  </tr>
                )}
                {audit.map((entry) => (
                  <tr key={entry._id}>
                    <td className="small">{formatDate(entry.createdAt)}</td>
                    <td className="small">{entry.actorName ?? '—'}</td>
                    <td className="small mono">{entry.action}</td>
                    <td className="small">
                      {entry.entityLabel ?? entry.entityId ?? entry.entity}
                      <div className="muted">{entry.entity}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
