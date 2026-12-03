# Diagrams (R1)

The brief asks for two diagrams:
- the workflow of our feature, from the user's first action to the result, with the endpoint, the network call, the decision and the recovery path;
- the internal logic of the contract we implemented.

GitHub renders the Mermaid sources below. PNG exports for the report are in [`diagrams/`](diagrams/).

## 1. Feature workflow: borrowing risk scenario

![Feature workflow](diagrams/1-feature-workflow.png)

```mermaid
flowchart TD
  U([Sam picks a position A, B or C]) --> P["GET /api/position?id=A"]
  P --> C1{"eth_chainId == 31337?"}
  C1 -- "no" --> E503w["503 WRONG_NETWORK<br/>UI: message + Retry"]
  C1 -- "node unreachable" --> E503["503 NODE_UNAVAILABLE<br/>UI: message + Retry, no stale data"]
  C1 -- "yes" --> R1["eth_blockNumber → N<br/>eth_call position() at block N"]
  R1 --> S["UI shows the on-chain snapshot<br/>quantity, debt, threshold · chain 31337 · block N · address"]
  S --> IN([Sam enters a hypothetical price])
  IN --> Q["GET /api/scenario?id=A&price=749.99&block=N"]
  Q --> V{"price matches ^\d+(\.\d{1,2})?$ and > 0?"}
  V -- "no" --> E400["400 INVALID_PRICE<br/>UI: message under the input, results cleared<br/>(the node is not called)"]
  V -- "yes" --> B{"N ≤ latest block?"}
  B -- "no" --> E400b["400 BLOCK_NOT_MINED<br/>UI: Reload position"]
  B -- "yes" --> R2["eth_call position() at block N"]
  R2 -- "node cannot serve N" --> E409["409 BLOCK_UNAVAILABLE<br/>UI: Reload position at latest block"]
  R2 -- "node down" --> E503
  R2 -- "ok: (q, debtCents, t)" --> D{"debtCents == 0?"}
  D -- "yes" --> ND["Status: No debt<br/>HF and boundary left blank"]
  D -- "no" --> K{"compare q·p·t with debtCents·100<br/>(integers, before rounding)"}
  K -- "lower" --> BT[Below threshold]
  K -- "equal" --> AB[At boundary]
  K -- "higher" --> AT[Above threshold]
  BT & AB & AT & ND --> OUT["UI shows the result card<br/>price labelled 'hypothetical' · same block N<br/>last two results side by side"]
  E503 -. "Retry" .-> Q
  E409 -. "Reload" .-> P
  E400b -. "Reload" .-> P
```

## 2. Contract logic: `Position.sol`

![Contract logic](diagrams/2-contract-logic.png)

```mermaid
flowchart LR
  D(["Deployment<br/>constructor(quantity, debtCents, thresholdPercent)"]) --> Q{"quantity > 0?"}
  Q -- "no" --> RQ["revert 'Empty collateral'"]
  Q -- "yes" --> T{"1 ≤ thresholdPercent ≤ 100?<br/>(checked as uint256, before the uint8 cast)"}
  T -- "no (0, 101, 336…)" --> RT["revert 'Invalid threshold'"]
  T -- "yes" --> ST["Store as immutable:<br/>quantity · debtCents (may be 0) · uint8 thresholdPercent"]
  ST --> V["position() view<br/>returns (quantity, debtCents, thresholdPercent)"]
  V --> API(["API reads it at one block<br/>(no state change, no funds held)"])
```
