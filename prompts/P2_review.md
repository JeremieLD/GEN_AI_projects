# P2: Review of the AI output (kept, changed or rejected)

Prompt: [P2_interface_prompt.md](P2_interface_prompt.md). Raw output: [P2_response.md](P2_response.md). Final code: `frontend/src/`.

## How we checked it

1. We read each assumption the model stated and compared it with the real API, which is already covered by 42 backend tests.
2. We compared its manual test script with the behaviour the API actually has.
3. We ran the final page in Chrome against the live Anvil and API, with a scripted check of acceptance checks 1–7: **12/12 passed**. See [docs/UI_CHECKS.md](../docs/UI_CHECKS.md).

## What we kept

| Item | Why |
|---|---|
| `api.ts` structure: typed responses, `ApiError`, `URLSearchParams` | Correct, and it matches the real JSON. `ApiError` uses an explicit field, not a parameter property, so the I-5 pitfall did not recur. |
| No arithmetic in the browser: values shown verbatim, `$` added as a prefix only | This is exactly the constraint we asked for. We checked that `1.00`, `$1199.98` and so on match the JSON byte for byte. |
| Keeping `blockNumber` as a string and sending it back as `block=` | Satisfies check 4. The browser test confirmed that both requests carry the same `block=`, even after a new block was mined. |
| Clearing the comparison when the position is (re)loaded | It is a sound reason we had not written down: results from another snapshot are not comparable. |
| The `seq` ref that ignores superseded responses | Prevents a slow old response from overwriting a new one. |
| Status always shown as text, with colour only as an extra cue; `aria-live`; a visible label | Satisfies check 7. |
| CSS | Kept almost unchanged. |

## What we changed

| AI output | Our change | Why (evidence) |
|---|---|---|
| Treats **every** HTTP 400 on a scenario request as a price error: the message goes under the price input, with no action button | The API now returns `code` on each error. The UI picks its action from the code: `INVALID_PRICE` shows the message under the input, `BLOCK_NOT_MINED` or `BLOCK_UNAVAILABLE` offer "Reload position at latest block", and `NODE_UNAVAILABLE`, `WRONG_NETWORK` or `API_UNREACHABLE` offer Retry. | Our API also returns 400 for `BLOCK_NOT_MINED`. The model's own test script (check 6, step 5) predicted a 409 for that situation, but the backend test "block in the future → 400" shows it is a 400. The original UI would have shown "Block 3 is not mined yet" as if it were a price-format error, with no way to recover. See ISSUES_LOG I-8. |
| When the backend is down, the Vite proxy returns a non-JSON 5xx, which the AI code shows as "Unexpected server response (HTTP 500)" **without a Retry button** | Any non-JSON 5xx becomes `API_UNREACHABLE`, shown as "Cannot reach the dashboard API… then retry", with a Retry button | Check 6 needs a recovery action. Verified in Chrome after stopping the API process. |
| `key={i}` on result cards | A stable key per request | With `slice(-2)` the indexes shift, so React would reuse the wrong card. |
| `reloadLatest = () => positionId && run(...)`, an expression that returns `"" \| Promise` | A plain function | Clarity. It also stops returning a value to `onClick`. |
| Heading "On-chain data (on-chain: Position.position())" | "On-chain data" plus a "Source: …" line | Repeated wording, seen on the screenshot. |
| Price label "Scenario price (hypothetical)" | "…, USD per token", with an example placeholder | The unit was missing (lesson from CM3: name the units). |
| Vite template `index.css`, which has a dark theme and a centred layout | Replaced with a minimal base | It conflicted with the dashboard styles. |

## What we rejected

| AI suggestion | Why rejected |
|---|---|
| Manual test, check 6 step 5: "fresh Anvil without state → expect 409" | Wrong for our API: a block that is not mined yet returns 400 `BLOCK_NOT_MINED`. We replaced it with a reproducible 409 case: mine a block, let the state dump, restart Anvil. The restarted node can no longer serve the pinned block. Verified in Chrome; see screenshot `4b-stale-block.png`. |
| Assumed React 18 | Not a code issue. The Vite scaffold installed React 19, and the code builds and runs on it unchanged. We record the version actually used. |

## Effect on the application

P2 produced about 80 % of the final frontend code. The most valuable part was not the code but the mismatch it exposed. Its assumption that "400 means a bad price" was reasonable from the prompt alone, but wrong for our API. Checking that assumption against the backend tests led to an API improvement (error `code`s) that the frontend and any future client can rely on.
