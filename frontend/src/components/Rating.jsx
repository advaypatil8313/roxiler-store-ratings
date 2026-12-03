import { useId } from 'react';

const scores = [1, 2, 3, 4, 5];
const formatRating = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

export function RatingDisplay({ value }) {
  return value == null ? (
    <span className="muted">Not rated</span>
  ) : (
    <span className="rating-display">
      <span aria-hidden="true">★</span> {formatRating.format(value)} / 5
    </span>
  );
}

export function RatingInput({
  value,
  onChange,
  label = 'Your rating',
  name,
  disabled = false,
}) {
  const id = useId();
  return (
    <fieldset className="rating-input" disabled={disabled}>
      <legend>{label}</legend>
      {scores.map((score) => (
        <label key={score}>
          <input
            className="sr-only"
            type="radio"
            name={name ?? id}
            value={score}
            checked={score === value}
            onChange={() => onChange(score)}
            aria-label={`${score} ${score === 1 ? 'star' : 'stars'}`}
          />
          <span className={score <= value ? 'rated' : ''} aria-hidden="true">
            {score <= value ? '★' : '☆'}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
