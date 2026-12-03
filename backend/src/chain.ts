// Blockchain access through viem. The HTTP layer (app.ts) only sees the ChainReader interface,
// so tests can replace it with a fake one (e.g. a node that is down).
import {
  BaseError,
  ContractFunctionZeroDataError,
  createPublicClient,
  http,
  HttpRequestError,
  parseAbi,
  RpcRequestError,
  TimeoutError,
  type Address,
} from 'viem';
import type { PositionData } from './risk.ts';

export const positionAbi = parseAbi([
  'function position() view returns (uint256, uint256, uint8)',
]);

/**
 * Why a chain read failed. Each kind needs a different message for the user (ISSUES_LOG I-6):
 * - unreachable:       no answer from the node (down, wrong URL, timeout)  → "retry"
 * - block-unavailable: the node answered but cannot serve that block's state → "reload at latest"
 * - no-contract:       no contract code at this address at this block     → "check deployment"
 */
export type ChainErrorKind = 'unreachable' | 'block-unavailable' | 'no-contract';

export class ChainReadError extends Error {
  readonly kind: ChainErrorKind;
  constructor(kind: ChainErrorKind, cause?: unknown) {
    super(`Chain read failed: ${kind}`, { cause });
    this.kind = kind;
  }
}

export function classifyChainError(error: unknown): ChainErrorKind {
  if (!(error instanceof BaseError)) return 'unreachable';
  if (error.walk((e) => e instanceof ContractFunctionZeroDataError)) return 'no-contract';
  if (error.walk((e) => e instanceof HttpRequestError || e instanceof TimeoutError)) return 'unreachable';
  if (error.walk((e) => e instanceof RpcRequestError)) return 'block-unavailable';
  return 'unreachable';
}

export interface ChainReader {
  getChainId(): Promise<number>;
  getBlockNumber(): Promise<bigint>;
  /** Reads position() at an exact block, so every value comes from one snapshot. */
  readPosition(address: Address, blockNumber: bigint): Promise<PositionData>;
}

export function createViemReader(rpcUrl: string): ChainReader {
  // retryCount 0: if the node is down we want the error now, not after several retries.
  const client = createPublicClient({ transport: http(rpcUrl, { retryCount: 0, timeout: 5_000 }) });
  const wrap = async <T>(call: () => Promise<T>): Promise<T> => {
    try {
      return await call();
    } catch (error) {
      throw new ChainReadError(classifyChainError(error), error);
    }
  };
  return {
    getChainId: () => wrap(() => client.getChainId()),
    getBlockNumber: () => wrap(() => client.getBlockNumber({ cacheTime: 0 })),
    readPosition: (address, blockNumber) =>
      wrap(async () => {
        const [quantity, debtCents, threshold] = await client.readContract({
          address,
          abi: positionAbi,
          functionName: 'position',
          blockNumber,
        });
        return { quantity, debtCents, thresholdPercent: BigInt(threshold) };
      }),
  };
}
