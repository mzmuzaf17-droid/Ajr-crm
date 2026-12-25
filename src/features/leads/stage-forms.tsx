'use client';
import { useState } from 'react';
import { DateField } from '@/components/date-time-fields';
import { Button, cx, Field, Textarea } from '@/components/ui';
import { ClaimWarning } from '@/features/claims/claim-warning';
import { fromLocal, localDateISO } from '@/lib/format';
import { INVALID_REASONS, REASON_LABEL, REFUSE_REASONS, type LostReason } from '@/lib/labels';
import { DuePicker, quickDue } from './due-picker';
import { allowedActions, type Action } from './stage-rules';

export { allowedActions, type Action };
type Submit = (p: Record<string, unknown>) => void;

/**
 * The details a stage needs (docs/loyiha.md 11.2). "Ko‘tarmadi" needs none and is sent directly;
 * "Tasdiqladi" has its own window (OrderWindow).
 */
export function StageForm({ stage, pending, onSubmit }: { stage: Action; pending: boolean; onSubmit: Submit }) {
  if (stage === 'consulting')
    return (
      <DueForm
        pending={pending}
        onSubmit={onSubmit}
        label="Qachon qayta qo‘ng‘iroq qilamiz?"
        noteLabel="Kim bilan maslahatlashadi? (ixtiyoriy)"
      />
    );
  if (stage === 'callback')
    return <DueForm pending={pending} onSubmit={onSubmit} label="Mijoz aytgan vaqt" noteLabel="Izoh (ixtiyoriy)" />;
  if (stage === 'almost') return <AlmostForm pending={pending} onSubmit={onSubmit} />;
  if (stage === 'refused') return <ReasonForm reasons={REFUSE_REASONS} pending={pending} onSubmit={onSubmit} />;
  if (stage === 'invalid') return <ReasonForm reasons={INVALID_REASONS} pending={pending} onSubmit={onSubmit} />;
  return null;
}

function Box({ children, onSubmit }: { children: React.ReactNode; onSubmit: () => void }) {
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      noValidate
    >
      {children}
    </form>
  );
}

function DueForm({
  pending,
  onSubmit,
  label,
  noteLabel,
}: {
  pending: boolean;
  onSubmit: Submit;
  label: string;
  noteLabel: string;
}) {
  const [note, setNote] = useState('');
  const [due, setDue] = useState(() => quickDue('tomorrow'));
  const [error, setError] = useState<string | null>(null);
  return (
    <Box onSubmit={() => (due ? onSubmit({ note, due_at: due }) : setError('Sana va vaqtni tanlang'))}>
      <DuePicker
        value={due}
        onChange={(v) => {
          setDue(v);
          setError(null);
        }}
        label={label}
      />
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <Field label={noteLabel} htmlFor="stage-note">
        <Textarea id="stage-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <ClaimWarning text={note} />
      <Button type="submit" disabled={pending} className="self-start">
        Saqlash
      </Button>
    </Box>
  );
}

function AlmostForm({ pending, onSubmit }: { pending: boolean; onSubmit: Submit }) {
  const [day, setDay] = useState(() => localDateISO(new Date(Date.now() + 7 * 86400_000)));
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Box
      onSubmit={() => {
        if (!day) return setErr('Sanani tanlang');
        onSubmit({ note, due_at: fromLocal(day, '10:00').toISOString() });
      }}
    >
      <Field label="Mijoz qachon oladi? (o‘sha kuni 10:00 da qo‘ng‘iroq)" htmlFor="almost-day" error={err}>
        <DateField
          id="almost-day"
          min={localDateISO()}
          value={day}
          aria-invalid={!!err}
          onChange={(d) => {
            setDay(d);
            setErr(null);
          }}
        />
      </Field>
      <Field label="Nima uchun keyinroq? (masalan: pensiyadan keyin)" htmlFor="almost-note">
        <Textarea id="almost-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <ClaimWarning text={note} />
      <Button type="submit" disabled={pending} className="self-start">
        Saqlash
      </Button>
    </Box>
  );
}

function ReasonForm({ reasons, pending, onSubmit }: { reasons: LostReason[]; pending: boolean; onSubmit: Submit }) {
  const [reason, setReason] = useState<LostReason | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Box
      onSubmit={() => {
        if (!reason) return setErr('Sababni tanlang');
        if (reason === 'other' && !note.trim()) return setErr('"Boshqa" sabab uchun izoh yozing');
        onSubmit({ reason, note });
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-semibold text-subtle">Sabab</legend>
        <div className="flex flex-wrap gap-1.5">
          {reasons.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={reason === r}
              onClick={() => {
                setReason(r);
                setErr(null);
              }}
              className={cx(
                'min-h-9 rounded-full border px-3 text-sm font-semibold',
                reason === r
                  ? 'border-primary bg-primary-soft text-primary-strong'
                  : 'border-line bg-card hover:bg-muted',
              )}
            >
              {REASON_LABEL[r]}
            </button>
          ))}
        </div>
      </fieldset>
      <Field label={reason === 'other' ? 'Izoh (majburiy)' : 'Izoh (ixtiyoriy)'} htmlFor="reason-note">
        <Textarea
          id="reason-note"
          rows={2}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setErr(null);
          }}
        />
      </Field>
      <ClaimWarning text={note} />
      {err && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {err}
        </p>
      )}
      <Button type="submit" disabled={pending} className="self-start">
        Saqlash
      </Button>
    </Box>
  );
}
