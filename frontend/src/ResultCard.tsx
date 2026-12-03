import type { ScenarioResponse, Status } from './api';

const STATUS_CLASS: Record<Status, string> = {
  'Below threshold': 'st-below',
  'At boundary': 'st-boundary',
  'Above threshold': 'st-above',
  'No debt': 'st-nodebt',
};

// Display only: prefixes a currency sign to the API string; null stays blank (check 3).
const usd = (v: string | null) => (v === null ? '' : `$${v}`);

export function ResultCard({ r, label }: { r: ScenarioResponse; label: string }) {
  const s = r.scenario;
  return (
    <article className="card" aria-label={`${label} scenario: ${s.status} at $${s.price}`}>
      <h3>{label}</h3>
      <dl className="grid">
        <dt>Scenario price (hypothetical)</dt>
        <dd>{usd(s.price)}</dd>
        <dt>Status</dt>
        <dd>
          <span className={`status ${STATUS_CLASS[s.status] ?? ''}`}>{s.status}</span>
        </dd>
        <dt>Adjusted collateral value</dt>
        <dd>{usd(s.adjustedValue)}</dd>
        <dt>Health factor</dt>
        <dd>{s.healthFactor ?? ''}</dd>
        <dt>Boundary price</dt>
        <dd>{usd(s.boundaryPrice)}</dd>
      </dl>
      <p className="meta">
        Position {r.positionId} · {r.network} · chain ID {r.chainId} · block {r.blockNumber} ·{' '}
        <span className="mono">{r.address}</span>
      </p>
      <p className="meta">Price: {s.source}. Position: {r.source}.</p>
    </article>
  );
}
