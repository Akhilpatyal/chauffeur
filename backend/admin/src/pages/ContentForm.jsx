import React, { useState } from 'react';
import api from '../api.js';
import { Banner } from '../components/ui.jsx';
import { FIELDS } from '../contentFields.js';

/* Lists are edited as one-per-line text, which is far faster for a content
 * editor than a repeater with add/remove buttons. */
const toLines = (value) => (Array.isArray(value) ? value.join('\n') : '');
const fromLines = (value) =>
  value.split('\n').map((line) => line.trim()).filter(Boolean);

/*
 * Reads a dotted path such as "availability.state". Fields without a dot are
 * unaffected, so every existing definition keeps working.
 */
const readPath = (record, name) =>
  String(name).split('.').reduce((node, key) => (node == null ? undefined : node[key]), record);

/* Writes a dotted path into a payload, creating the objects on the way. */
function writePath(target, name, value) {
  const keys = String(name).split('.');
  const last = keys.pop();
  let node = target;
  for (const key of keys) {
    node[key] = node[key] ?? {};
    node = node[key];
  }
  node[last] = value;
}

function initialValues(type, record) {
  const values = {};
  for (const field of FIELDS[type]) {
    const current = readPath(record, field.name);
    switch (field.kind) {
      case 'list':
        values[field.name] = toLines(current);
        break;
      case 'money':
        values[field.name] = current?.display ?? (current?.amount ?? '');
        break;
      case 'boolean':
        values[field.name] = Boolean(current);
        break;
      case 'multiselect':
        values[field.name] = Array.isArray(current) ? current : [];
        break;
      case 'date':
        /* <input type="date"> wants YYYY-MM-DD; the API returns an ISO
           timestamp. */
        values[field.name] = current ? String(current).slice(0, 10) : '';
        break;
      case 'sections':
        /* Copied rather than referenced: the editor replaces section objects
           on every keystroke and mutating the loaded record would make
           "discard changes" discard nothing. */
        values[field.name] = Array.isArray(current)
          ? current.map((section) => ({ ...section }))
          : [];
        break;
      default:
        values[field.name] = current ?? '';
    }
  }
  // Latitude and longitude are stored inside a GeoJSON point, which is
  // [lng, lat] — the reverse of how the form reads.
  if (type === 'destinations' && record?.coordinates?.coordinates) {
    const [lng, lat] = record.coordinates.coordinates;
    values.lat = lat;
    values.lng = lng;
  }
  return values;
}

/* Parses "Rs 14,999" or "14999" into the { amount, display } shape the API
 * expects, preserving whatever the editor typed for display. */
function parseMoney(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return undefined;
  const amount = Number.parseFloat(raw.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(amount)) return undefined;
  return { amount, currency: 'INR', display: /^[\d.]+$/.test(raw) ? undefined : raw };
}

function buildPayload(type, values) {
  const payload = {};

  for (const field of FIELDS[type]) {
    const value = values[field.name];

    switch (field.kind) {
      case 'list':
        writePath(payload, field.name, fromLines(value ?? ''));
        break;
      case 'money': {
        const money = parseMoney(value);
        if (money) writePath(payload, field.name, money);
        break;
      }
      case 'number':
        // An empty number field means "leave unset", not zero.
        if (value !== '' && value !== null && value !== undefined) {
          writePath(payload, field.name, Number(value));
        }
        break;
      case 'boolean':
        writePath(payload, field.name, Boolean(value));
        break;
      case 'multiselect':
        writePath(payload, field.name, value ?? []);
        break;
      case 'sections':
        /*
         * Blank inputs become null, not "".
         *
         * The frontend treats null as "no override, use the compiled-in copy"
         * and would treat an empty string as an override to nothing — which
         * renders a band with no heading. Clearing a field is how an editor
         * reverts, so this conversion is the difference between an undo and a
         * blank section.
         */
        writePath(
          payload,
          field.name,
          (value ?? []).map((section) => ({
            key: section.key,
            label: section.label ?? null,
            eyebrow: section.eyebrow?.trim() ? section.eyebrow : null,
            heading: section.heading?.trim() ? section.heading : null,
            subheading: section.subheading?.trim() ? section.subheading : null,
            ctaLabel: section.ctaLabel?.trim() ? section.ctaLabel : null,
            visible: section.visible !== false,
          })),
        );
        break;
      case 'date':
        /* Empty clears the date rather than leaving the old one in place —
           "this no longer opens on a schedule" is a real edit, and the API
           accepts null for exactly that. */
        writePath(payload, field.name, value ? new Date(value).toISOString() : null);
        break;
      default:
        if (value !== '' && value !== null && value !== undefined) {
          writePath(payload, field.name, value);
        }
    }
  }

  return payload;
}

/*
 * THE SECTION LIST FOR A PAGE.
 *
 * Every other field here is one input. This one edits an array of objects, and
 * the shape is fixed by the server — the editor can change a band's wording
 * and switch it off, but cannot add, delete or reorder one, because the bands
 * are React components and a list the code cannot render is not an edit, it is
 * a broken page.
 *
 * So there is no "add section" button, and that absence is the design rather
 * than an omission.
 *
 * WHY EACH BAND IS A BLOCK RATHER THAN A ROW
 *
 * The obvious build is a table: one row per section, a column per field. At
 * the width this drawer actually gets, five columns leaves roughly 90px each,
 * which truncates every heading to about nine characters — the same mistake
 * the quotation builder made before it was rebuilt as stacked blocks. A band
 * whose heading you cannot read is a band you cannot edit.
 *
 * THE EMPTY-STRING RULE
 *
 * An empty input means "use the wording the site ships with", not "render
 * nothing". buildPayload turns it back into null for exactly that reason, so
 * clearing a field is how an editor reverts their own change — there is
 * otherwise no undo, and asking a developer to restore a headline is not one.
 */
function SectionsEditor({ sections, onChange }) {
  const update = (index, key, value) => {
    const next = sections.map((section, position) =>
      position === index ? { ...section, [key]: value } : section,
    );
    onChange(next);
  };

  if (sections.length === 0) {
    return (
      <div className="muted small">
        This page has no editable sections yet. Run the seed to create them.
      </div>
    );
  }

  return (
    <div className="stack">
      {sections.map((section, index) => (
        <div
          key={section.key}
          style={{
            border: '1px solid #e2ddd4',
            borderRadius: 8,
            padding: 12,
            /* Switched-off bands are dimmed rather than hidden or moved: an
             * editor needs to see that a section exists in order to switch it
             * back on, and a list that reorders itself as you toggle is a list
             * you lose your place in. */
            opacity: section.visible === false ? 0.55 : 1,
          }}
        >
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{section.label || section.key}</strong>
            <label className="row shrink" style={{ gap: 6, alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={section.visible !== false}
                onChange={(event) => update(index, 'visible', event.target.checked)}
              />
              <span className="small">{section.visible === false ? 'Hidden' : 'Shown'}</span>
            </label>
          </div>

          <div className="stack" style={{ marginTop: 8 }}>
            <input
              placeholder="Small label above the heading"
              value={section.eyebrow ?? ''}
              onChange={(event) => update(index, 'eyebrow', event.target.value)}
            />
            <input
              placeholder="Heading"
              value={section.heading ?? ''}
              onChange={(event) => update(index, 'heading', event.target.value)}
            />
            <textarea
              rows={2}
              placeholder="Supporting text"
              value={section.subheading ?? ''}
              onChange={(event) => update(index, 'subheading', event.target.value)}
            />
            <input
              placeholder="Button text"
              value={section.ctaLabel ?? ''}
              onChange={(event) => update(index, 'ctaLabel', event.target.value)}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function Field({ field, value, onChange, onUpload, uploading }) {
  const id = `field-${field.name}`;
  const common = { id, value: value ?? '', onChange: (event) => onChange(field.name, event.target.value) };

  return (
    <div style={{ gridColumn: ['textarea', 'list', 'sections'].includes(field.kind) ? '1 / -1' : undefined }}>
      <label htmlFor={id}>
        {field.label}
        {field.required && <span style={{ color: '#d65a3a' }}> *</span>}
      </label>

      {field.kind === 'textarea' && <textarea rows={field.rows ?? 3} {...common} />}

      {field.kind === 'list' && (
        <textarea rows={field.rows ?? 4} placeholder="One per line" {...common} />
      )}

      {field.kind === 'select' && (
        <select {...common}>
          {field.options.map((option) => (
            <option key={option} value={option}>{option || '—'}</option>
          ))}
        </select>
      )}

      {field.kind === 'multiselect' && (
        <div className="row" style={{ gap: 12 }}>
          {field.options.map((option) => (
            <label
              key={option}
              className="shrink"
              style={{ display: 'flex', gap: 6, alignItems: 'center', textTransform: 'none', letterSpacing: 0, fontWeight: 400, color: 'inherit', fontSize: 13 }}
            >
              <input
                type="checkbox"
                style={{ width: 'auto' }}
                checked={(value ?? []).includes(option)}
                onChange={(event) => {
                  const next = new Set(value ?? []);
                  if (event.target.checked) next.add(option);
                  else next.delete(option);
                  onChange(field.name, [...next]);
                }}
              />
              {option.replace(/_/g, ' ')}
            </label>
          ))}
        </div>
      )}

      {field.kind === 'date' && <input type="date" {...common} />}
      {field.kind === 'boolean' && (
        <input
          id={id}
          type="checkbox"
          style={{ width: 'auto' }}
          checked={Boolean(value)}
          onChange={(event) => onChange(field.name, event.target.checked)}
        />
      )}

      {field.kind === 'number' && (
        <input id={id} type="number" step={field.step ?? '1'} value={value ?? ''} onChange={(event) => onChange(field.name, event.target.value)} />
      )}

      {field.kind === 'image' && (
        <div className="stack">
          <input {...common} placeholder="https://… or upload" />
          <div className="row">
            <input
              className="shrink"
              type="file"
              accept="image/*"
              disabled={uploading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onUpload(field, file);
                event.target.value = '';
              }}
            />
            {value && (
              <img
                src={value}
                alt=""
                className="shrink"
                style={{ height: 44, width: 68, objectFit: 'cover', borderRadius: 6 }}
              />
            )}
          </div>
        </div>
      )}

      {field.kind === 'sections' && (
        <SectionsEditor
          sections={Array.isArray(value) ? value : []}
          onChange={(next) => onChange(field.name, next)}
        />
      )}

      {['text', 'money'].includes(field.kind) && <input {...common} />}

      {field.hint && <div className="muted small">{field.hint}</div>}
    </div>
  );
}

export default function ContentForm({ type, record, canPublish, onSaved, onCancel }) {
  const [values, setValues] = useState(() => initialValues(type, record));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const setValue = (name, value) => setValues((current) => ({ ...current, [name]: value }));

  async function upload(field, file) {
    setUploading(true);
    setError(null);
    try {
      const result = await api.upload(file, field.folder ?? 'misc');
      setValue(field.name, result.url);
    } catch (caught) {
      // Image storage is optional per environment, so say so plainly instead of
      // showing a bare 503.
      setError(
        caught.code === 'STORAGE_DISABLED'
          ? 'Image storage is not configured on this environment. Paste a URL instead.'
          : caught.message,
      );
    } finally {
      setUploading(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = buildPayload(type, values);
      const saved = record
        ? await api.content.update(type, record._id, payload)
        : await api.content.create(type, payload);
      onSaved(saved.data);
    } catch (caught) {
      // Field-level messages from the server are far more useful than a generic
      // "validation failed".
      const details = caught.details;
      setError(
        Array.isArray(details) && details.length > 0
          ? details.map((issue) => `${issue.field}: ${issue.message}`).join(' · ')
          : caught.message,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <Banner onDismiss={() => setError(null)}>{error}</Banner>

      {record && (
        <p className="muted small" style={{ margin: 0 }}>
          Slug <span className="mono">{record.slug}</span> — kept stable so existing links keep
          working.
        </p>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        {FIELDS[type].map((field) => (
          <Field
            key={field.name}
            field={field}
            value={values[field.name]}
            onChange={setValue}
            onUpload={upload}
            uploading={uploading}
          />
        ))}
      </div>

      <div className="row">
        <button className="shrink primary" type="submit" disabled={busy || uploading}>
          {busy ? 'Saving...' : record ? 'Save changes' : 'Create'}
        </button>
        <button className="shrink" type="button" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        {!canPublish && (
          <span className="muted small">
            Your role can edit content but not delete it.
          </span>
        )}
      </div>
    </form>
  );
}
