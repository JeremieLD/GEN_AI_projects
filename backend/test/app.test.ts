// T8 (part 1): HTTP layer with a fake chain reader. No node needed, fully deterministic.
// Covers the API design in docs/PLAN.md §3 and the error mapping from ISSUES_LOG I-6.
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Address } from 'viem';
import { ChainReadError, type ChainErrorKind, type ChainReader } from '../src/chain.ts';
import type { PositionId } from '../src/config.ts';
import type { PositionData } from '../src/risk.ts';
import { startApi, type Api } from './helpers.ts';

const ADDR: Record<PositionId, Address> = {
  A: '0x00000000000000000000000000000000000000A1',
  B: '0x00000000000000000000000000000000000000B2',
  C: '0x00000000000000000000000000000000000000C3',
};
const STORED: Record<Address, PositionData> = {
  [ADDR.A]: { quantity: 2n, debtCents: 120_000n, thresholdPercent: 80n },
  [ADDR.B]: { quantity: 7n, debtCents: 280_000n, thresholdPercent: 80n },
  [ADDR.C]: { quantity: 2n, debtCents: 0n, thresholdPercent: 80n },
};

/** A controllable fake node: records every read, can fail in each of the three ways. */
const fake = {
  chainId: 31337,
  latest: 10n,
  failReadWith: null as ChainErrorKind | null,
  nodeDown: false,
  reads: [] as { address: Address; block: bigint }[],
  reset() {
    Object.assign(this, { chainId: 31337, latest: 10n, failReadWith: null, nodeDown: false, reads: [] });
  },
};

const reader: ChainReader = {
  async getChainId() {
    if (fake.nodeDown) throw new ChainReadError('unreachable');
    return fake.chainId;
  },
  async getBlockNumber() {
    if (fake.nodeDown) throw new ChainReadError('unreachable');
    return fake.latest;
  },
  async readPosition(address, block) {
    fake.reads.push({ address, block });
    if (fake.failReadWith) throw new ChainReadError(fake.failReadWith);
    return STORED[address];
  },
};

let api: Api;
before(async () => {
  api = await startApi({ reader, chainId: 31337, networkName: 'Anvil (local)', positions: ADDR });
});
after(() => api.close());
beforeEach(() => fake.reset());

describe('GET /api/position', () => {
  test('returns the on-chain fields as strings, with chain, block and source', async () => {
    const { status, body } = await api.get('/api/position?id=A');
    assert.equal(status, 200);
    assert.equal(body.chainId, 31337);
    assert.equal(body.blockNumber, '10');
    assert.equal(body.address, ADDR.A);
    assert.deepEqual(body.position, { quantity: '2', debtCents: '120000', thresholdPercent: '80', debt: '1200.00' });
    assert.match(body.source, /on-chain/);
  });
});

describe('GET /api/scenario: acceptance checks through HTTP', () => {
  test('Check 1: $750.00 → At boundary, $749.99 → Below threshold, both HF 1.00', async () => {
    const at = await api.get('/api/scenario?id=A&price=750.00');
    const below = await api.get('/api/scenario?id=A&price=749.99');
    assert.equal(at.body.scenario.status, 'At boundary');
    assert.equal(below.body.scenario.status, 'Below threshold');
    assert.equal(at.body.scenario.healthFactor, '1.00');
    assert.equal(below.body.scenario.healthFactor, '1.00');
    assert.match(at.body.scenario.source, /hypothetical/); // the price is labelled as a scenario
  });

  test('Check 2: 7 tokens, $2,800, 80 % at $500.00 → At boundary', async () => {
    const { body } = await api.get('/api/scenario?id=B&price=500');
    assert.equal(body.scenario.status, 'At boundary');
    assert.equal(body.scenario.boundaryPrice, '500.00');
  });

  test('Check 3: zero debt → "No debt", health factor and boundary are null', async () => {
    const { status, body } = await api.get('/api/scenario?id=C&price=750');
    assert.equal(status, 200);
    assert.equal(body.scenario.status, 'No debt');
    assert.equal(body.scenario.healthFactor, null);
    assert.equal(body.scenario.boundaryPrice, null);
  });

  test('Check 4: two prices pinned to block 3 read block 3, not latest; only the price changes', async () => {
    const first = await api.get('/api/scenario?id=A&price=750.00&block=3');
    const second = await api.get('/api/scenario?id=A&price=749.99&block=3');
    assert.deepEqual(fake.reads.map((r) => r.block), [3n, 3n]); // latest is 10
    for (const key of ['chainId', 'blockNumber', 'address', 'position'] as const) {
      assert.deepEqual(first.body[key], second.body[key], key);
    }
    assert.notEqual(first.body.scenario.price, second.body.scenario.price);
  });

  test('Check 5: invalid prices → 400 with the message, and the node is never called', async () => {
    for (const price of ['0', '-1', '', 'abc', '1.001', '749,99']) {
      const { status, body } = await api.get(`/api/scenario?id=A&price=${encodeURIComponent(price)}`);
      assert.equal(status, 400, `price ${JSON.stringify(price)}`);
      assert.equal(body.error, 'Enter a positive price with at most 2 decimals');
      assert.equal(body.code, 'INVALID_PRICE');
    }
    assert.equal(fake.reads.length, 0);
  });

  test('Check 6: node unreachable → 503 with a retry message and no data; retry succeeds', async () => {
    fake.nodeDown = true;
    const down = await api.get('/api/scenario?id=A&price=750');
    assert.equal(down.status, 503);
    assert.match(down.body.error, /retry/i);
    assert.equal(down.body.scenario, undefined); // no stale result
    fake.nodeDown = false;
    const retry = await api.get('/api/scenario?id=A&price=750');
    assert.equal(retry.status, 200);
    assert.equal(retry.body.scenario.status, 'At boundary');
  });
});

describe('Error mapping (PLAN.md §3, ISSUES_LOG I-6)', () => {
  // [name, setup, path, HTTP status, message, code]. The frontend acts on `code` (ISSUES_LOG I-8).
  const cases: [string, () => void, string, number, RegExp, string][] = [
    ['unknown id', () => {}, '/api/scenario?id=Z&price=750', 400, /Unknown position/, 'UNKNOWN_POSITION'],
    ['block not an integer', () => {}, '/api/scenario?id=A&price=750&block=abc', 400, /non-negative integer/, 'INVALID_BLOCK'],
    ['block in the future', () => {}, '/api/scenario?id=A&price=750&block=11', 400, /not mined yet \(latest is 10\)/, 'BLOCK_NOT_MINED'],
    ['wrong chain', () => { fake.chainId = 1; }, '/api/position?id=A', 503, /Wrong network.*chain 1.*31337/, 'WRONG_NETWORK'],
    ['read: unreachable', () => { fake.failReadWith = 'unreachable'; }, '/api/position?id=A', 503, /retry/, 'NODE_UNAVAILABLE'],
    ['read: block unavailable', () => { fake.failReadWith = 'block-unavailable'; }, '/api/position?id=A&block=2', 409, /Reload the position/, 'BLOCK_UNAVAILABLE'],
    ['read: no contract', () => { fake.failReadWith = 'no-contract'; }, '/api/position?id=A', 404, /Check the deployment/, 'NO_CONTRACT'],
    ['unknown route', () => {}, '/api/nothing', 404, /Unknown route/, 'NOT_FOUND'],
  ];
  for (const [name, setup, path, status, message, code] of cases) {
    test(`${name} → ${status} ${code}`, async () => {
      setup();
      const response = await api.get(path);
      assert.equal(response.status, status);
      assert.match(response.body.error, message);
      assert.equal(response.body.code, code);
    });
  }

  test('a non-ChainReadError from the reader is treated as unreachable (503), not a crash', async () => {
    const original = reader.readPosition;
    reader.readPosition = async () => { throw new Error('boom'); };
    try {
      const { status } = await api.get('/api/position?id=A');
      assert.equal(status, 503);
    } finally {
      reader.readPosition = original;
    }
  });
});
