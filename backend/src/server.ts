// Entry point: npm start (reads backend/.env).
import { createServer } from 'node:http';
import { createHandler } from './app.ts';
import { createViemReader } from './chain.ts';
import { loadConfig, redactRpcUrl } from './config.ts';

const config = loadConfig();
const handler = createHandler({
  reader: createViemReader(config.rpcUrl),
  chainId: config.chainId,
  networkName: config.chainId === 31337 ? 'Anvil (local)' : `Chain ${config.chainId}`,
  positions: config.positions,
});

// Bind to localhost only: the API is for the local frontend, not the network.
createServer(handler).listen(config.port, '127.0.0.1', () => {
  // Never print the full RPC URL: a provider URL contains its API key (P3, docs/SECURITY_REVIEW.md).
  console.log(`API listening on http://127.0.0.1:${config.port} (chain ${config.chainId}, RPC ${redactRpcUrl(config.rpcUrl)})`);
});
