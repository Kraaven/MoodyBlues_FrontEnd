import { useId } from 'react';
import type { SelectHTMLAttributes } from 'react';
import { cn } from './cn';

export const controlClass =
  'h-10 w-full rounded-[var(--radius-control)] border border-rule bg-ink-1 px-3 text-[14px] text-fg outline-none transition-[border-color,box-shadow] duration-[140ms] ' +
  'placeholder:text-fg-3 hover:border-rule-strong focus:border-accent/70 focus:shadow-[0_0_0_3px_rgb(245_181_68/0.16)]';

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value'> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  className?: string;
}

/** A labelled native select, styled like the text fields. Native, so it is the phone's own picker there. */
export function SelectField({ label, value, onChange, options, className, id, ...props }: SelectFieldProps) {
  const auto = useId();
  const selectId = id ?? auto;
  return (
    <div className={cn('min-w-0 space-y-1.5', className)}>
      <label htmlFor={selectId} className="block text-[12px] text-fg-3">
        {label}
      </label>
      <select id={selectId} value={value} onChange={(e) => onChange(e.target.value)} className={cn(controlClass, 'cursor-pointer')} {...props}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
