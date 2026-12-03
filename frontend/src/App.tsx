// Borrowing risk dashboard. Based on the P2 response (prompts/P2_response.md); our changes are
// listed in prompts/P2_review.md. Recovery actions are chosen from the API error `code`.
import { useRef, useState, type FormEvent } from 'react';
import { ApiError, fetchPosition, fetchScenario, type ErrorCode } from './api';
import type { PositionId, PositionResponse, ScenarioResponse } from './api';
import { ResultCard } from './ResultCard';
import './App.css';

type Req =
  | { kind: 'position'; id: PositionId }
  | { kind: 'scenario'; id: PositionId; price: string; block: string };
type UiError = { code: ErrorCode; message: string; req: Req };
type Result = { key: number; data: ScenarioResponse };

const IDS: PositionId[] = ['A', 'B', 'C'];

/** What the user can do about each error (ISSUES_LOG I-8). */
const RETRY: ErrorCode[] = ['NODE_UNAVAILABLE', 'WRONG_NETWORK', 'API_UNREACHABLE', 'NO_CONTRACT', 'INTERNAL', 'UNEXPECTED'];
const RELOAD: ErrorCode[] = ['BLOCK_UNAVAILABLE', 'BLOCK_NOT_MINED'];

export default function App() {
  const [positionId, setPositionId] = useState<PositionId | ''>('');
  const [snapshot, setSnapshot] = useState<PositionResponse | null>(null);
  const [price, setPrice] = useState('');
  const [results, setResults] = useState<Result[]>([]); // oldest first, max 2
  const [error, setError] = useState<UiError | null>(null);
  const [pending, setPending] = useState(false);
  const seq = useRef(0); // ignores responses from superseded requests

  async function run(req: Req) {
    const mine = ++seq.current;
    setPending(true);
    setError(null);
    if (req.kind === 'position') {
      setSnapshot(null); // new snapshot: old results are not comparable (check 4)
      setResults([]);
    }
    try {
      if (req.kind === 'position') {
        const p = await fetchPosition(req.id);
        if (mine === seq.current) setSnapshot(p);
      } else {
        const s = await fetchScenario(req.id, req.price, req.block);
        if (mine === seq.current) setResults((prev) => [...prev, { key: mine, data: s }].slice(-2));
      }
    } catch (e) {
      if (mine !== seq.current) return;
      const err = e instanceof ApiError ? e : new ApiError(0, 'UNEXPECTED', 'Unexpected error. Please retry.');
      setResults([]); // never leave stale numbers on screen (checks 5 and 6)
      setError({ code: err.code, message: err.message, req });
    } finally {
      if (mine === seq.current) setPending(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!snapshot || pending) return;
    run({ kind: 'scenario', id: snapshot.positionId, price, block: snapshot.blockNumber });
  }

  function reloadLatest() {
    if (positionId) run({ kind: 'position', id: positionId });
  }

  const priceError = error?.code === 'INVALID_PRICE' ? error : null;
  const otherError = error && !priceError ? error : null;

  return (
    <main className="app">
      <h1>Borrowing risk dashboard</h1>
      <p className="intro">
        Pick a position read from the blockchain, then try hypothetical collateral prices to see when the loan
        reaches its liquidation boundary.
      </p>

      <div className="row">
        <label htmlFor="position">Position</label>
        <select
          id="position"
          value={positionId}
          onChange={(e) => {
            const id = e.target.value as PositionId;
            setPositionId(id);
            run({ kind: 'position', id });
          }}
        >
          <option value="" disabled>Choose a position</option>
          {IDS.map((id) => (
            <option key={id} value={id}>Position {id}</option>
          ))}
        </select>
        <button type="button" onClick={reloadLatest} disabled={!positionId || pending}>
          Reload position
        </button>
      </div>

      {snapshot && (
        <section className="card" aria-labelledby="onchain-h">
          <h2 id="onchain-h">On-chain data</h2>
          <p className="meta">Source: {snapshot.source.replace(/^on-chain: /, '')}, read at one block</p>
          <dl className="grid">
            <dt>Network</dt><dd>{snapshot.network}</dd>
            <dt>Chain ID</dt><dd>{snapshot.chainId}</dd>
            <dt>Block number</dt><dd>{snapshot.blockNumber}</dd>
            <dt>Contract address</dt><dd className="mono">{snapshot.address}</dd>
            <dt>Collateral quantity</dt><dd>{snapshot.position.quantity} tokens</dd>
            <dt>Debt</dt><dd>${snapshot.position.debt}</dd>
            <dt>Liquidation threshold</dt><dd>{snapshot.position.thresholdPercent}%</dd>
          </dl>
        </section>
      )}

      <form className="row" onSubmit={onSubmit} noValidate>
        <label htmlFor="price">Scenario price (hypothetical), USD per token</label>
        <input
          id="price"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="e.g. 749.99"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          aria-invalid={priceError ? true : undefined}
          aria-describedby={priceError ? 'price-error' : undefined}
        />
        <button type="submit" disabled={!snapshot || pending}>
          {pending ? 'Loading…' : 'Run scenario'}
        </button>
        {priceError && (
          <p id="price-error" className="error" role="alert">{priceError.message}</p>
        )}
      </form>

      <section className="results" aria-live="polite" aria-busy={pending}>
        {pending && <p className="loading">Loading…</p>}
        {otherError && (
          <div className="error-box" role="alert">
            <p>{otherError.message}</p>
            {RETRY.includes(otherError.code) && (
              <button type="button" onClick={() => run(otherError.req)}>Retry</button>
            )}
            {RELOAD.includes(otherError.code) && (
              <button type="button" onClick={reloadLatest}>Reload position at latest block</button>
            )}
          </div>
        )}
        {results.length > 0 && (
          <>
            <h2>{results.length === 2 ? 'Comparison (same snapshot)' : 'Scenario result'}</h2>
            <div className="compare">
              {results.map((r, i) => (
                <ResultCard key={r.key} r={r.data} label={i === results.length - 1 ? 'Latest' : 'Previous'} />
              ))}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
