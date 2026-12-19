import { useEffect, useRef, useState } from 'react';

/**
 * Themed replacement for the native <select>.
 *
 * The OS-rendered option popup cannot be styled with CSS, so this component
 * renders its own pill trigger and dropdown menu in the app theme. Options may
 * carry a `dot` key (a status or priority) to show the same colored indicator
 * the badges use.
 */
export default function Select({
  value,
  onChange,
  options,
  ariaLabel,
  name,
  disabled = false,
  align = 'start',
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const btnRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = options.find((o) => o.value === value) || options[0];

  function pick(next) {
    onChange(next);
    setOpen(false);
    btnRef.current?.focus();
  }

  return (
    <div className="select" ref={wrapRef}>
      <button
        ref={btnRef}
        type="button"
        className="select__btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="select__value">{current?.label}</span>
        <span className="select__caret" aria-hidden="true" />
      </button>

      {open && (
        <ul
          className={`select__menu${align === 'end' ? ' select__menu--end' : ''}`}
          role="listbox"
          aria-label={ariaLabel}
        >
          {options.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                role="option"
                aria-selected={o.value === value}
                className={`select__opt${o.value === value ? ' is-selected' : ''}`}
                onClick={() => pick(o.value)}
              >
                {o.dot && (
                  <span className={`select__dot select__dot--${o.dot}`} aria-hidden="true" />
                )}
                {o.label}
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Keep the value reachable for any form that reads it by name. */}
      {name && <input type="hidden" name={name} value={value} readOnly />}
    </div>
  );
}
