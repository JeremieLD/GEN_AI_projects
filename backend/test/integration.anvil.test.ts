// T8 (part 2): end-to-end against a REAL node. The test starts its own Anvil on a separate port,
// deploys its own Position contracts, and never touches the dev chain on 8545.
// Skipped (not failed) if Foundry is not installed, so `npm test` still works on any machine.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createTestClient, createWalletClient, http, publicActions, type Address, type Hex } from 'viem';
import { anvil } from 'viem/chains';
import { createViemReader } from '../src/chain.ts';
import type { PositionId } from '../src/config.ts';
import { startApi, type Api } from './helpers.ts';

const PORT = 8555;
const RPC = `http://127.0.0.1:${PORT}`;
const CONTRACTS_DIR = new URL('../../contracts/', import.meta.url);
const ARTIFACT = new URL('out/Position.sol/Position.json', CONTRACTS_DIR);
const DEPLOYER: Address = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'; // Anvil dev account 0 (unlocked)

/** Finds a Foundry binary on PATH or in ~/.foundry/bin. */
function foundryBin(name: string): string | null {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  if (spawnSync(exe, ['--version']).status === 0) return exe;
  const local = join(homedir(), '.foundry', 'bin', exe);
  return existsSync(local) ? local : null;
}

const anvilBin = foundryBin('anvil');
const forgeBin = foundryBin('forge');
const skip = !anvilBin || !forgeBin ? 'Foundry (anvil, forge) not installed' : false;

let node: ChildProcess | null = null;
let api: Api;
const addresses = {} as Record<PositionId, Address>;
const client = createTestClient({ chain: anvil, mode: 'anvil', transport: http(RPC, { retryCount: 0 }) })
  .extend(publicActions);

async function startNode(): Promise<void> {
  node = spawn(anvilBin!, ['--chain-id', '31337', '--port', String(PORT), '--silent'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try {
      await client.getChainId();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error(`Anvil did not start on port ${PORT}`);
}

async function stopNode(): Promise<void> {
  if (!node) return;
  const exited = new Promise((r) => node!.once('exit', r));
  node.kill();
  await exited;
  node = null;
}

describe('Integration with a live Anvil node', { skip }, () => {
  before(async () => {
    const build = spawnSync(forgeBin!, ['build'], { cwd: CONTRACTS_DIR, encoding: 'utf8' });
    assert.equal(build.status, 0, `forge build failed:\n${build.stderr}`);
    const artifact = JSON.parse(readFileSync(ARTIFACT, 'utf8'));

    await startNode();
    const wallet = createWalletClient({ account: DEPLOYER, chain: anvil, transport: http(RPC) });
    const fixtures: [PositionId, bigint, bigint, bigint][] = [
      ['A', 2n, 120_000n, 80n],
      ['B', 7n, 280_000n, 80n],
      ['C', 2n, 0n, 80n],
    ];
    for (const [id, q, d, t] of fixtures) {
      const hash = await wallet.deployContract({
        abi: artifact.abi,
        bytecode: artifact.bytecode.object as Hex,
        args: [q, d, t],
      });
      const receipt = await client.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, 'success');
      addresses[id] = receipt.contractAddress!;
    }
    api = await startApi({
      reader: createViemReader(RPC),
      chainId: 31337,
      networkName: 'Anvil (test)',
      positions: addresses,
    });
  });

  after(async () => {
    await api?.close();
    await stopNode();
  });

  test('golden rows G1–G9 match through the real node', async () => {
    const golden: [PositionId, string, string, string, string | null, string | null][] = [
      ['A', '750.00', 'At boundary', '1200.00', '1.00', '750.00'],
      ['A', '749.99', 'Below threshold', '1199.98', '1.00', '750.00'],
      ['A', '1000', 'Above threshold', '1600.00', '1.33', '750.00'],
      ['A', '500', 'Below threshold', '800.00', '0.67', '750.00'],
      ['A', '0.01', 'Below threshold', '0.02', '0.00', '750.00'],
      ['B', '500', 'At boundary', '2800.00', '1.00', '500.00'],
      ['B', '499.99', 'Below threshold', '2799.94', '1.00', '500.00'],
      ['B', '500.01', 'Above threshold', '2800.06', '1.00', '500.00'],
      ['C', '750', 'No debt', '1200.00', null, null],
    ];
    for (const [id, price, status, adjusted, hf, boundary] of golden) {
      const { status: code, body } = await api.get(`/api/scenario?id=${id}&price=${price}`);
      assert.equal(code, 200, `${id} @ ${price}`);
      assert.equal(body.chainId, 31337);
      assert.deepEqual(
        [body.scenario.status, body.scenario.adjustedValue, body.scenario.healthFactor, body.scenario.boundaryPrice],
        [status, adjusted, hf, boundary],
        `${id} @ ${price}`,
      );
    }
  });

  test('API values equal a direct contract read (cross-check with the node)', async () => {
    const { body } = await api.get('/api/position?id=B');
    const [q, d, t] = (await client.readContract({
      address: addresses.B,
      abi: [{ type: 'function', name: 'position', stateMutability: 'view', inputs: [],
        outputs: [{ type: 'uint256' }, { type: 'uint256' }, { type: 'uint8' }] }],
      functionName: 'position',
      blockNumber: BigInt(body.blockNumber),
    })) as [bigint, bigint, number];
    assert.deepEqual(
      [body.position.quantity, body.position.debtCents, body.position.thresholdPercent],
      [q.toString(), d.toString(), t.toString()],
    );
  });

  test('Check 4: after new blocks, two prices pinned to the first block share one snapshot', async () => {
    const first = await api.get('/api/position?id=A');
    const pinned = first.body.blockNumber;
    await client.mine({ blocks: 2 });
    const latest = await api.get('/api/position?id=A');
    assert.equal(BigInt(latest.body.blockNumber), BigInt(pinned) + 2n);

    const a = await api.get(`/api/scenario?id=A&price=750.00&block=${pinned}`);
    const b = await api.get(`/api/scenario?id=A&price=749.99&block=${pinned}`);
    assert.equal(a.body.blockNumber, pinned);
    assert.equal(b.body.blockNumber, pinned);
    assert.deepEqual(a.body.position, b.body.position);
    assert.deepEqual([a.body.scenario.status, b.body.scenario.status], ['At boundary', 'Below threshold']);
  });

  test('Check 6: node stopped → 503 and no data; node back → retry succeeds', async () => {
    const state = await client.dumpState(); // keep the deployed contracts across the restart
    await stopNode();

    const down = await api.get('/api/scenario?id=A&price=750');
    assert.equal(down.status, 503);
    assert.match(down.body.error, /retry/i);
    assert.equal(down.body.scenario, undefined);

    await startNode();
    await client.loadState({ state });
    const retry = await api.get('/api/scenario?id=A&price=750');
    assert.equal(retry.status, 200);
    assert.equal(retry.body.scenario.status, 'At boundary');
  });
});
