export function Metrics({ items }) {
  return (
    <dl className="metrics">
      {items.map(({ label, value }) => (
        <div className="metric" key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
