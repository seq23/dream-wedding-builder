'use client';

import { useEffect, useState, type InputHTMLAttributes } from 'react';

// A date box reports every half-typed year while she types it ("0002", "0020", "0202"),
// and the plan read each one as a date that does not exist. So the date goes up only when
// the year has four digits or the box is emptied; on leaving the box, whatever is there
// goes up. A day the month does not have (30 February) reaches no one as a value, so the
// box says so itself once she leaves it.
const finished = (date: string) => !date.startsWith('0');

type Props = { value: string; onDate: (date: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur' | 'type'>;

export function DateInput({ value, onDate, ...rest }: Props) {
  const [draft, setDraft] = useState(value);
  const [unreadable, setUnreadable] = useState(false);
  useEffect(() => setDraft(value), [value]);
  return <>
    <input {...rest} type="date" value={draft}
      onChange={e => { setDraft(e.target.value); setUnreadable(false); if (finished(e.target.value)) onDate(e.target.value); }}
      onBlur={e => { setUnreadable(e.target.validity.badInput); if (e.target.value !== value) onDate(e.target.value); }} />
    {unreadable ? <span role="alert" data-testid="date-unreadable" className="text-sm font-semibold">That date does not exist, or part of it is missing. Check the day, month and year.</span> : null}
  </>;
}
