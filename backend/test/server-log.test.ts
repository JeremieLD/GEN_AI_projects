// R3 / P3 security finding: the startup log must not print the RPC URL's secret part.
// Starts the REAL server process with a canary key in RPC_URL and inspects its stdout.
// See docs/SECURITY_REVIEW.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const CANARY = 'CANARY_KEY_123';

function startupLine(rpcUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['src/server.ts'], {
      cwd: new URL('..', import.meta.url),
      env: {
        ...process.env,
        RPC_URL: rpcUrl,
        CHAIN_ID: '11155111',
        POSITION_A: '0x5FbDB2315678afecb367f032d93F642f64180aa3',
        POSITION_B: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
        POSITION_C: '0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0',
        PORT: '0', // random free port: a running dev API on 3001 must not hide the log line
      },
    });
    let out = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error(`no startup line; output: ${out}`)); }, 10_000);
    const onData = (d: Buffer) => {
      out += d.toString();
      if (out.includes('API listening')) {
        clearTimeout(timer);
        child.kill();
        resolve(out);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
  });
}

test('startup log hides an API key in the RPC URL path (Alchemy/Infura style)', async () => {
  const out = await startupLine(`https://sepolia.example.invalid/v2/${CANARY}`);
  assert.ok(!out.includes(CANARY), `key leaked in: ${out.trim()}`);
  assert.match(out, /RPC https:\/\/sepolia\.example\.invalid\b/);
});

test('startup log hides credentials and query-string keys too', async () => {
  const out = await startupLine(`https://user:${CANARY}@rpc.example.invalid/path?apikey=${CANARY}`);
  assert.ok(!out.includes(CANARY), `key leaked in: ${out.trim()}`);
});

// Second leak path, checked while verifying P3 (not raised by the AI): viem error messages
// contain the request URL. They must never reach the HTTP client.
test('when the node is unreachable, the API error response does not contain the RPC URL', async () => {
  const { createViemReader } = await import('../src/chain.ts');
  const { startApi } = await import('./helpers.ts');
  const api = await startApi({
    reader: createViemReader(`http://127.0.0.1:9/v2/${CANARY}`), // closed port
    chainId: 31337,
    networkName: 'test',
    positions: {
      A: '0x5FbDB2315678afecb367f032d93F642f64180aa3',
      B: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
      C: '0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0',
    },
  });
  try {
    const { status, body } = await api.get('/api/scenario?id=A&price=750');
    assert.equal(status, 503);
    assert.ok(!JSON.stringify(body).includes(CANARY), JSON.stringify(body));
  } finally {
    await api.close();
  }
});
