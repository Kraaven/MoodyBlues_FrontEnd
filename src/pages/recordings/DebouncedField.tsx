import { useEffect, useId, useRef, useState } from 'react';
import type { InputHTMLAttributes } from 'react';
import { controlClass } from '../../ui/SelectField';
import { cn } from '../../ui/cn';

interface DebouncedFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  label: string;
  /** The committed value (the URL's). */
  value: string;
  onCommit: (value: string) => void;
  delay?: number;
  className?: string;
}

/**
 * A labelled text field that tells its owner what was typed only when typing pauses, so the URL and
 * the request do not change on every key. It follows the committed value when that changes from
 * elsewhere (Clear filters, a tag chip).
 */
export function DebouncedField({ label, value, onCommit, delay = 350, className, id, ...props }: DebouncedFieldProps) {
  const auto = useId();
  const inputId = id ?? auto;
  const [text, setText] = useState(value);
  const committed = useRef(value);
  const commit = useRef(onCommit);
  commit.current = onCommit;

  useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      setText(value);
    }
  }, [value]);

  useEffect(() => {
    if (text === committed.current) return;
    const timer = setTimeout(() => {
      committed.current = text;
      commit.current(text);
    }, delay);
    return () => clearTimeout(timer);
  }, [text, delay]);

  return (
    <div className={cn('min-w-0 space-y-1.5', className)}>
      <label htmlFor={inputId} className="block text-[12px] text-fg-3">
        {label}
      </label>
      <input id={inputId} value={text} onChange={(e) => setText(e.target.value)} className={controlClass} {...props} />
    </div>
  );
}
