import { getAddress, isAddress, type Address } from 'viem';

export type PositionId = 'A' | 'B' | 'C';
export const POSITION_IDS: readonly PositionId[] = ['A', 'B', 'C'];

export type Config = {
  rpcUrl: string;
  chainId: number;
  port: number;
  positions: Record<PositionId, Address>;
};

/**
 * Safe-to-print form of an RPC URL: scheme + host + port only. Providers put API keys in the
 * path (/v2/<KEY>), the query string or user:pass@, and URL.origin drops all three.
 * Security finding from P3 (docs/SECURITY_REVIEW.md).
 */
export function redactRpcUrl(rpcUrl: string): string {
  try {
    return new URL(rpcUrl).origin;
  } catch {
    return '<invalid RPC_URL>';
  }
}

/** Reads and validates the environment (backend/.env). Fails fast with a clear message. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const missing: string[] = [];
  const rpcUrl = env.RPC_URL ?? '';
  if (!rpcUrl) missing.push('RPC_URL');
  const chainId = Number(env.CHAIN_ID);
  if (!Number.isInteger(chainId) || chainId <= 0) missing.push('CHAIN_ID');

  const positions = {} as Record<PositionId, Address>;
  for (const id of POSITION_IDS) {
    const value = env[`POSITION_${id}`] ?? '';
    if (isAddress(value)) positions[id] = getAddress(value);
    else missing.push(`POSITION_${id}`);
  }
  if (missing.length > 0) {
    throw new Error(
      `Missing or invalid in backend/.env: ${missing.join(', ')}. ` +
        'Run the deploy script (see README) or copy .env.example.',
    );
  }
  return { rpcUrl, chainId, port: Number(env.PORT ?? 3001), positions };
}
