import { useEffect, useState } from 'react';
import { isValidAlertEmail } from '../lib/flagAlerts';
import { CUISINES, DIETARY_OPTIONS, PRICE_LEVELS, priceLabel, type PreferencesDraft } from '../lib/restaurants';
import type { PriceLevel } from '../types';

export function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

interface BrowserAlertsProps {
  supported: boolean;
  permission: NotificationPermission;
  enabled: boolean;
  onToggle: () => Promise<void>;
}

export default function Preferences({
  preferences,
  userEmail,
  browserAlerts,
  onSave,
}: {
  preferences: PreferencesDraft;
  userEmail?: string;
  browserAlerts?: BrowserAlertsProps;
  onSave: (draft: PreferencesDraft) => Promise<void>;
}) {
  const [draft, setDraft] = useState(preferences);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(preferences), [preferences]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(preferences);
  const alertEmail = draft.alertEmail ?? '';
  const emailInvalid = alertEmail.trim().length > 0 && !isValidAlertEmail(alertEmail);
  const alertsEnabled = draft.flagAlertsEnabled ?? true;

  return (
    <>
      <div className="page-title">
        <h1>Preferences</h1>
        <p className="muted">These shape what Safe Diner recommends.</p>
      </div>

      <section className="group">
        <h2 className="group-title">Minimum health score</h2>
        <div className="card pad">
          <div className="slider-row">
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={draft.minHealthScore}
              onChange={(e) => setDraft({ ...draft, minHealthScore: Number(e.target.value) })}
              aria-label="Minimum health score"
            />
            <span className="slider-value">{draft.minHealthScore}</span>
          </div>
          <p className="fine">Restaurants below this score won't be recommended.</p>
        </div>
      </section>

      <section className="group">
        <h2 className="group-title">Budget</h2>
        <div className="segmented" role="radiogroup" aria-label="Maximum price">
          {PRICE_LEVELS.map((level) => (
            <button
              key={level}
              role="radio"
              aria-checked={draft.maxPriceLevel === level}
              className={draft.maxPriceLevel === level ? 'segment segment-active' : 'segment'}
              onClick={() => setDraft({ ...draft, maxPriceLevel: level as PriceLevel })}
            >
              {priceLabel(level)}
            </button>
          ))}
        </div>
        <p className="fine">Pricier places rank lower but aren't hidden.</p>
      </section>

      <section className="group">
        <h2 className="group-title">Dietary needs</h2>
        <div className="chips">
          {DIETARY_OPTIONS.map((option) => (
            <button
              key={option}
              className={draft.dietaryNeeds.includes(option) ? 'chip chip-on' : 'chip'}
              aria-pressed={draft.dietaryNeeds.includes(option)}
              onClick={() => setDraft({ ...draft, dietaryNeeds: toggle(draft.dietaryNeeds, option) })}
            >
              {option}
            </button>
          ))}
        </div>
        <p className="fine">Restaurants missing any of these won't be recommended.</p>
      </section>

      <section className="group">
        <h2 className="group-title">Favorite cuisines</h2>
        <div className="chips">
          {CUISINES.map((cuisine) => (
            <button
              key={cuisine}
              className={draft.favoriteCuisines.includes(cuisine) ? 'chip chip-on' : 'chip'}
              aria-pressed={draft.favoriteCuisines.includes(cuisine)}
              onClick={() => setDraft({ ...draft, favoriteCuisines: toggle(draft.favoriteCuisines, cuisine) })}
            >
              {cuisine}
            </button>
          ))}
        </div>
      </section>

      <section className="group">
        <h2 className="group-title">Flag alerts</h2>
        <div className="form-list">
          <div className="form-row form-row-toggle">
            <span className="form-label-wide">Email alerts</span>
            <button
              type="button"
              role="switch"
              aria-checked={alertsEnabled}
              className={`chip${alertsEnabled ? ' chip-on' : ''}`}
              onClick={() => setDraft({ ...draft, flagAlertsEnabled: !alertsEnabled })}
            >
              {alertsEnabled ? 'On' : 'Off'}
            </button>
          </div>
          <label className="form-row">
            <span>Email</span>
            <input
              type="email"
              value={alertEmail}
              onChange={(e) => setDraft({ ...draft, alertEmail: e.target.value })}
              placeholder={userEmail || 'you@example.com'}
              disabled={!alertsEnabled}
              aria-invalid={emailInvalid}
            />
          </label>
          {browserAlerts?.supported && (
            <div className="form-row form-row-toggle">
              <span className="form-label-wide">Browser alerts</span>
              <button
                type="button"
                className={`chip${browserAlerts.enabled ? ' chip-on' : ''}`}
                onClick={() => {
                  void browserAlerts.onToggle();
                }}
                disabled={browserAlerts.permission === 'denied'}
              >
                {browserAlerts.permission === 'denied'
                  ? 'Blocked'
                  : browserAlerts.enabled
                    ? 'On'
                    : 'Enable'}
              </button>
            </div>
          )}
        </div>
        {emailInvalid && <p className="field-error">Enter a valid email address.</p>}
        <p className="fine">
          Get notified when a saved restaurant gets a priority violation, required reinspection, repeat violation, or
          suspended permit.
        </p>
      </section>

      <button
        className="btn btn-primary btn-block"
        disabled={!dirty || saving || emailInvalid}
        onClick={async () => {
          setSaving(true);
          await onSave(draft);
          setSaving(false);
        }}
      >
        {saving ? 'Saving…' : 'Save preferences'}
      </button>
    </>
  );
}
