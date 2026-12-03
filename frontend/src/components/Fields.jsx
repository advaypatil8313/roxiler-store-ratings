import { useId, useState } from 'react';

export function Field({ name, label, hint, error, children }) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({
        id,
        name,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy || undefined,
      })}
      {hint && (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({ name, label, hint, error, multiline, ...props }) {
  const Control = multiline ? 'textarea' : 'input';
  return (
    <Field name={name} label={label} hint={hint} error={error}>
      {(attributes) => (
        <Control className="control" {...attributes} {...props} />
      )}
    </Field>
  );
}

export function PasswordField({ name, label, hint, error, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <Field name={name} label={label} hint={hint} error={error}>
      {(attributes) => (
        <div className="password-control">
          <input
            className="control"
            {...attributes}
            type={visible ? 'text' : 'password'}
            {...props}
          />
          <button
            type="button"
            className="password-toggle"
            aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            aria-controls={attributes.id}
            onClick={() => setVisible(!visible)}
          >
            {visible ? 'Hide' : 'Show'}
          </button>
        </div>
      )}
    </Field>
  );
}

export function SearchField(props) {
  return <TextField type="search" {...props} />;
}

export function FilterSelect({ name, label, options, hint, error, ...props }) {
  return (
    <Field name={name} label={label} hint={hint} error={error}>
      {(attributes) => (
        <select className="control" {...attributes} {...props}>
          {options.map(({ value, label: optionLabel }) => (
            <option key={value} value={value}>
              {optionLabel}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
