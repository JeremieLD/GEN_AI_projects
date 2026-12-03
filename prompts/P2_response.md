# P2: Raw model response (unedited)

- Prompt: `prompts/P2_interface_prompt.md`, sent verbatim (from "## Instruction" on)
- Model: Claude Opus 5.5 (`claude-opus-5-5`), through a Claude Code sub-agent with no prior conversation context and no tools
- Date: 2026-12-01
- Our review of this response: `prompts/P2_review.md`

---

## 1. Assumptions and ambiguities

**Assumptions**
- `src/main.tsx` (Vite template) already renders `<App />` (default export) and stays unchanged.
- `/api/scenario` responses have the shape of your example (position fields + `scenario` object); `healthFactor`/`boundaryPrice` are strings or `null`.
- Values are rendered exactly as the API returns them. The only presentation additions are a `$` prefix on money fields and a `%` suffix on `thresholdPercent` — no parsing, rounding or arithmetic. The price shown in a result is `scenario.price` from the response, not the typed text.
- The price input is sent verbatim (no trimming, no client-side validation); the backend is the single validator and its 400 message is displayed.
- `blockNumber` is kept as the returned string and sent back unchanged as `block=`.
- Selecting a different position or reloading clears the comparison, because older results belong to a different snapshot and would violate check 4.
- If the dashboard backend itself is down, Vite's proxy returns a non-JSON error; the UI then shows a generic message with the HTTP code. A network-level failure (no response) also gets a Retry button, like a 503.
- Responses from superseded requests (e.g. user switched position mid-request) are ignored.

**Ambiguities (chosen, please confirm)**
- **Currency.** The API gives `"1200.00"` without a currency; I prefix `$` because your example says "$749.99".
- **Status colours.** The API doesn't say which status is dangerous. From the example (adjusted value 1199.98 < debt 1200.00 → "Below threshold") I treat *Below threshold* as red, *At boundary* amber, *Above threshold* green, *No debt* grey. Status text is always shown; colour is only a secondary cue.
- **"Clears any previous result"** — I clear both the latest result and the comparison on any error (400, 409, 503, other).
- **409 after Anvil restart** — the exact code depends on the backend; if Anvil restarts empty it may return 409 (block not served) or 404 (no contract). The UI shows whatever message arrives.
- **Initial selection** — the prompt doesn't say a position is preselected; I start with none selected until Sam picks one.

## 2. Files

### `src/api.ts`
```ts
export type PositionId = "A" | "B" | "C";
export type Status = "Below threshold" | "At boundary" | "Above threshold" | "No debt";

export interface PositionResponse {
  network: string;
  chainId: number;
  blockNumber: string;
  positionId: PositionId;
  address: string;
  source: string;
  position: { quantity: string; debtCents: string; thresholdPercent: string; debt: string };
}

export interface ScenarioResponse extends PositionResponse {
  scenario: {
    source: string;
    priceCents: string;
    price: string;
    status: Status;
    adjustedValue: string;
    healthFactor: string | null;
    boundaryPrice: string | null;
  };
}

export class ApiError extends Error {
  status: number; // 0 = network failure (no HTTP response)
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function getJson<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: "application/json" } });
  } catch {
    throw new ApiError(0, "Cannot reach the dashboard server. Check that it is running, then retry.");
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON body, handled below */
  }
  if (!res.ok) {
    const msg = (body as { error?: unknown } | null)?.error;
    throw new ApiError(res.status, typeof msg === "string" ? msg : `Unexpected server response (HTTP ${res.status}).`);
  }
  if (body === null) throw new ApiError(res.status, "The server returned an unreadable response.");
  return body as T;
}

export const fetchPosition = (id: PositionId) =>
  getJson<PositionResponse>(`/api/position?${new URLSearchParams({ id })}`);

export const fetchScenario = (id: PositionId, price: string, block: string) =>
  getJson<ScenarioResponse>(`/api/scenario?${new URLSearchParams({ id, price, block })}`);
```

### `src/ResultCard.tsx`
```tsx
import type { ScenarioResponse, Status } from "./api";

const STATUS_CLASS: Record<Status, string> = {
  "Below threshold": "st-below",
  "At boundary": "st-boundary",
  "Above threshold": "st-above",
  "No debt": "st-nodebt",
};

// Display only: prefixes a currency sign to the API string; null stays blank.
const usd = (v: string | null) => (v === null ? "" : `$${v}`);

export function ResultCard({ r, label }: { r: ScenarioResponse; label: string }) {
  const s = r.scenario;
  return (
    <article className="card">
      <h3>{label}</h3>
      <dl className="grid">
        <dt>Scenario price (hypothetical)</dt>
        <dd>{usd(s.price)}</dd>
        <dt>Status</dt>
        <dd>
          <span className={`status ${STATUS_CLASS[s.status] ?? ""}`}>{s.status}</span>
        </dd>
        <dt>Adjusted collateral value</dt>
        <dd>{usd(s.adjustedValue)}</dd>
        <dt>Health factor</dt>
        <dd>{s.healthFactor ?? ""}</dd>
        <dt>Boundary price</dt>
        <dd>{usd(s.boundaryPrice)}</dd>
      </dl>
      <p className="meta">
        Position {r.positionId} · {r.network} · chain ID {r.chainId} · block {r.blockNumber} ·{" "}
        <span className="mono">{r.address}</span>
      </p>
      <p className="meta">Price: {s.source}. Position: {r.source}.</p>
    </article>
  );
}
```

### `src/App.tsx`
```tsx
import { useRef, useState, type FormEvent } from "react";
import { ApiError, fetchPosition, fetchScenario } from "./api";
import type { PositionId, PositionResponse, ScenarioResponse } from "./api";
import { ResultCard } from "./ResultCard";
import "./App.css";

type Req =
  | { kind: "position"; id: PositionId }
  | { kind: "scenario"; id: PositionId; price: string; block: string };
type UiError = { status: number; message: string; req: Req };

const IDS: PositionId[] = ["A", "B", "C"];

export default function App() {
  const [positionId, setPositionId] = useState<PositionId | "">("");
  const [snapshot, setSnapshot] = useState<PositionResponse | null>(null);
  const [price, setPrice] = useState("");
  const [results, setResults] = useState<ScenarioResponse[]>([]); // oldest first, max 2
  const [error, setError] = useState<UiError | null>(null);
  const [pending, setPending] = useState(false);
  const seq = useRef(0); // ignores responses from superseded requests

  async function run(req: Req) {
    const mine = ++seq.current;
    setPending(true);
    setError(null);
    if (req.kind === "position") {
      setSnapshot(null); // new snapshot: old results are not comparable
      setResults([]);
    }
    try {
      if (req.kind === "position") {
        const p = await fetchPosition(req.id);
        if (mine === seq.current) setSnapshot(p);
      } else {
        const s = await fetchScenario(req.id, req.price, req.block);
        if (mine === seq.current) setResults((prev) => [...prev, s].slice(-2));
      }
    } catch (e) {
      if (mine !== seq.current) return;
      const err = e instanceof ApiError ? e : new ApiError(0, "Unexpected error. Please retry.");
      setResults([]); // never leave stale numbers on screen
      setError({ status: err.status, message: err.message, req });
    } finally {
      if (mine === seq.current) setPending(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!snapshot || pending) return;
    run({ kind: "scenario", id: snapshot.positionId, price, block: snapshot.blockNumber });
  }

  const reloadLatest = () => positionId && run({ kind: "position", id: positionId });
  const priceError = error && error.status === 400 && error.req.kind === "scenario" ? error : null;
  const otherError = error && !priceError ? error : null;

  return (
    <main className="app">
      <h1>Borrowing risk dashboard</h1>

      <div className="row">
        <label htmlFor="position">Position</label>
        <select
          id="position"
          value={positionId}
          onChange={(e) => {
            const id = e.target.value as PositionId;
            setPositionId(id);
            run({ kind: "position", id });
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
          <h2 id="onchain-h">On-chain data ({snapshot.source})</h2>
          <dl className="grid">
            <dt>Network</dt><dd>{snapshot.network}</dd>
            <dt>Chain ID</dt><dd>{snapshot.chainId}</dd>
            <dt>Block number</dt><dd>{snapshot.blockNumber}</dd>
            <dt>Contract address</dt><dd className="mono">{snapshot.address}</dd>
            <dt>Collateral quantity</dt><dd>{snapshot.position.quantity}</dd>
            <dt>Debt</dt><dd>${snapshot.position.debt}</dd>
            <dt>Liquidation threshold</dt><dd>{snapshot.position.thresholdPercent}%</dd>
          </dl>
        </section>
      )}

      <form className="row" onSubmit={onSubmit} noValidate>
        <label htmlFor="price">Scenario price (hypothetical)</label>
        <input
          id="price"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          aria-invalid={priceError ? true : undefined}
          aria-describedby={priceError ? "price-error" : undefined}
        />
        <button type="submit" disabled={!snapshot || pending}>
          {pending ? "Loading…" : "Run scenario"}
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
            {(otherError.status === 503 || otherError.status === 0) && (
              <button type="button" onClick={() => run(otherError.req)}>Retry</button>
            )}
            {otherError.status === 409 && (
              <button type="button" onClick={reloadLatest}>Reload position at latest block</button>
            )}
          </div>
        )}
        {results.length > 0 && (
          <>
            <h2>{results.length === 2 ? "Comparison (same snapshot)" : "Scenario result"}</h2>
            <div className="compare">
              {results.map((r, i) => (
                <ResultCard key={i} r={r} label={i === results.length - 1 ? "Latest" : "Previous"} />
              ))}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
```

### `src/App.css`
```css
:root {
  font-family: system-ui, sans-serif;
  color: #1a1a1a;
  background: #f6f7f9;
}
body { margin: 0; background: #f6f7f9; }
.app { max-width: 960px; margin: 0 auto; padding: 16px; }
.row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 16px 0; }
label { font-weight: 600; }
input, select, button { font: inherit; padding: 6px 10px; }
button { cursor: pointer; }
button:disabled { opacity: 0.55; cursor: not-allowed; }
:focus-visible { outline: 3px solid #2563eb; outline-offset: 2px; }

.card { background: #fff; border: 1px solid #d0d4da; border-radius: 8px; padding: 12px 16px; }
.card h2, .card h3 { margin: 0 0 8px; font-size: 1rem; }
.grid { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0; }
.grid dt { color: #4b5563; }
.grid dd { margin: 0; font-variant-numeric: tabular-nums; min-height: 1.2em; }
.mono { font-family: ui-monospace, monospace; word-break: break-all; }
.meta { font-size: 0.85rem; color: #4b5563; margin: 8px 0 0; }

.compare { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }

/* Status is always text; colour is a secondary cue only. */
.status { display: inline-block; padding: 1px 8px; border: 1px solid; border-radius: 4px; font-weight: 600; }
.st-below { background: #fde8e8; border-color: #b42318; color: #7a1610; }
.st-boundary { background: #fef3c7; border-color: #b45309; color: #78350f; }
.st-above { background: #dcfce7; border-color: #15803d; color: #14532d; }
.st-nodebt { background: #f3f4f6; border-color: #6b7280; color: #374151; }

.error { color: #b42318; flex-basis: 100%; margin: 0; font-weight: 600; }
.error-box { border: 1px solid #b42318; background: #fde8e8; color: #7a1610; padding: 8px 12px; border-radius: 8px; margin-bottom: 12px; }
.error-box p { margin: 0 0 8px; }
.loading { font-style: italic; }
```

## 3. Manual test script

**Setup:** start Anvil with a state file so restarts keep the chain (`anvil --state ./anvil-state.json`), deploy, start the backend on :3001, then `npm run dev`. Keep DevTools → Network open (filter `api`). Expected values can be confirmed by `curl`-ing the same URL.

**Check 1 — snapshot block is kept**
1. Select "Position A". Expect one `GET /api/position?id=A`; On-chain panel shows Block number `3` (whatever the response says).
2. Enter `749.99`, Run scenario; then `800`, Run scenario. Expect both requests to carry `block=3`.
3. Mine a block (`cast rpc anvil_mine`), submit `700`. Expect the request still carries `block=3`.
4. Click "Reload position". Expect a new `/api/position?id=A`, block number increases, results clear, and the next scenario uses the new block.

**Check 2 — labels and values**
1. With A loaded at block 3, submit `749.99`. Expect: Scenario price (hypothetical) `$749.99`, Status `Below threshold`, Adjusted collateral value `$1199.98`, Health factor `1.00`, Boundary price `$750.00`; the card and On-chain panel show Anvil (local), chain ID 31337, block 3, address `0x5FbD…0aa3`. Each value matches the Network tab JSON exactly.

**Check 3 — No debt**
1. Select "Position C", submit `750`. Expect Status `No debt`; Health factor and Boundary price cells empty (no "null", no "0", no "$"); Adjusted collateral value `$1200.00`.

**Check 4 — comparison**
1. Select A; submit `749.99`, then `750.00`. Expect two cards side by side, "Previous" (749.99) and "Latest" (750.00); both meta lines show identical position A, chain ID 31337 and block number; only the price-dependent fields differ and match each response.
2. Submit `751`: 750.00 moves to "Previous", 751 is "Latest". Switch to B: comparison clears.

**Check 5 — 400**
1. With a result on screen, enter `-5` (also try `1.234`, `abc`), submit. Expect red text next to the input: "Enter a positive price with at most 2 decimals", input marked `aria-invalid`, and no result cards remain.
2. Enter a valid price and submit: message disappears, single result shown.

**Check 6 — 503, 409 and loading**
1. Load A, submit `749.99` (result visible). Stop Anvil (Ctrl+C; state is saved to the file). Submit `760`. Expect "Loading…" and a disabled submit button while pending, then "Position unavailable. Check that the node is running, then retry." with a Retry button; the result cards are gone.
2. Click Retry while Anvil is still down: Network tab shows an identical URL (`id=A&price=760&block=3`) and the same 503 message.
3. Restart `anvil --state ./anvil-state.json`, click Retry: the same URL now succeeds and the 760 result appears at block 3.
4. (Optional, wrong chain) Restart Anvil with `--chain-id 1234`: next request shows the 503 wrong-network message.
5. 409: with A loaded at block 3, stop Anvil and start a fresh one without the state file and without deploying (latest block 0), submit a price. Expect "The node cannot serve block 3. Reload the position to use the latest block." and a "Reload position at latest block" button. (If your backend returns 404 here instead, that is backend behaviour, see ambiguities.)
6. Deploy, then click "Reload position at latest block": a new `/api/position` request and new block number appear.

**Check 7 — accessibility**
1. Inspect: the results `<section>` has `aria-live="polite"`; the price input has a visible `<label for="price">` reading "Scenario price (hypothetical)".
2. DevTools → Rendering → "Emulate vision deficiency: Achromatopsia": every status is still readable as text.
3. With a screen reader (NVDA/VoiceOver), submit a price: the new result is announced.
4. Keyboard only (Tab/Enter): select a position, type a price, submit, use Retry/Reload.
