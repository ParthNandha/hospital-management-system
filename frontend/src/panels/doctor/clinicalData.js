import { useEffect, useState } from 'react';
import api from '../../shared/api';

/** Frequency presets accepted by the API (pattern 1-0-1 style or OD/BD/TDS/QID/SOS/HS/STAT/WEEKLY). */
export const FREQUENCY_OPTIONS = [
  { value: '1-0-1', label: '1-0-1 (morning & night)' },
  { value: '1-1-1', label: '1-1-1 (three times)' },
  { value: '1-0-0', label: '1-0-0 (morning)' },
  { value: '0-0-1', label: '0-0-1 (night)' },
  { value: '0-1-0', label: '0-1-0 (afternoon)' },
  { value: '1-1-0', label: '1-1-0' },
  { value: '0-1-1', label: '0-1-1' },
  { value: 'OD', label: 'OD – once daily' },
  { value: 'BD', label: 'BD – twice daily' },
  { value: 'TDS', label: 'TDS – thrice daily' },
  { value: 'QID', label: 'QID – four times daily' },
  { value: 'HS', label: 'HS – at bedtime' },
  { value: 'SOS', label: 'SOS – when required' },
  { value: 'STAT', label: 'STAT – single dose now' },
  { value: 'WEEKLY', label: 'WEEKLY – once a week' },
];

export const FREQ_RE = /^([0-9](\.5)?-){2}[0-9](\.5)?$|^(OD|BD|TDS|QID|SOS|HS|STAT|WEEKLY)$/i;

export const MEAL_OPTIONS = [
  { value: 'AFTER_MEAL', label: 'After meal' },
  { value: 'BEFORE_MEAL', label: 'Before meal' },
];

/** Quantity = doses per day × days (rounded up). STAT = 1, WEEKLY = one per started week. */
export function calcQuantity(frequency, days) {
  const f = String(frequency || '').trim().toUpperCase();
  const d = Number(days);
  if (!f || !FREQ_RE.test(f) || !(d > 0)) return null;
  if (f === 'STAT') return 1;
  if (f === 'WEEKLY') return Math.max(1, Math.ceil(d / 7));
  const perDay = { OD: 1, BD: 2, TDS: 3, QID: 4, HS: 1, SOS: 1 }[f] ?? f.split('-').reduce((s, x) => s + Number(x), 0);
  return Math.max(1, Math.ceil(perDay * d));
}

/** Prescribable medicines (API returns only active / in-stock / non-expired for doctors) and active hospital lab tests. */
export function useClinicalMasters() {
  const [medicines, setMedicines] = useState([]);
  const [labTests, setLabTests] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    Promise.all([
      api.get('/medicines').then((r) => r.data).catch(() => []),
      api.get('/hospital/lab-tests', { params: { active: 1 } }).then((r) => r.data.filter((t) => Number(t.price) > 0)).catch(() => []),
    ]).then(([m, l]) => { if (alive) { setMedicines(m); setLabTests(l); setLoading(false); } });
    return () => { alive = false; };
  }, []);
  return { medicines, labTests, loading };
}

/** Normalise the prescription rows of a form into the API payload. */
export function rxPayload(rows) {
  return (rows || []).filter((r) => r && r.medicine_id).map((r) => ({
    medicine_id: r.medicine_id,
    frequency: String(r.frequency).trim().toUpperCase(),
    duration_days: Number(r.duration_days),
    meal_timing: r.meal_timing,
    quantity: Number(r.quantity),
    instructions: r.instructions || undefined,
  }));
}
