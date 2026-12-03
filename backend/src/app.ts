// HTTP layer: routes, input validation, error mapping. API design: docs/PLAN.md §3.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Address } from 'viem';
import { ChainReadError, type ChainReader } from './chain.ts';
import { POSITION_IDS, type PositionId } from './config.ts';
import { computeScenario, formatHundredths, parsePriceCents, type PositionData } from './risk.ts';

export type AppDeps = {
  reader: ChainReader;
  chainId: number;
  networkName: string;
  positions: Record<PositionId, Address>;
};

// No TypeScript parameter properties here: Node's type stripping only removes types and
// rejects syntax that generates code (see docs/ISSUES_LOG.md I-5).
/** Machine-readable error codes: the frontend picks its recovery action from `code`,
 *  not from the HTTP status (a 400 can be a bad price OR a stale block). ISSUES_LOG I-8. */
export type ErrorCode =
  | 'INVALID_PRICE' | 'UNKNOWN_POSITION' | 'INVALID_BLOCK' | 'BLOCK_NOT_MINED'
  | 'NO_CONTRACT' | 'BLOCK_UNAVAILABLE' | 'WRONG_NETWORK' | 'NODE_UNAVAILABLE'
  | 'NOT_FOUND' | 'METHOD_NOT_ALLOWED' | 'INTERNAL';

class HttpError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  constructor(status: number, code: ErrorCode, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const UNAVAILABLE = 'Position unavailable. Check that the node is running, then retry.';

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function parsePositionId(raw: string | null): PositionId {
  if (raw && (POSITION_IDS as readonly string[]).includes(raw)) return raw as PositionId;
  throw new HttpError(400, 'UNKNOWN_POSITION', `Unknown position. Use one of: ${POSITION_IDS.join(', ')}.`);
}

function parseBlock(raw: string | null): bigint | null {
  if (raw === null || raw === '') return null;
  if (!/^\d+$/.test(raw)) throw new HttpError(400, 'INVALID_BLOCK', 'block must be a non-negative integer.');
  return BigInt(raw);
}

/** Checks the network, picks the block (latest or the requested one) and reads the position there. */
async function readSnapshot(deps: AppDeps, id: PositionId, requestedBlock: bigint | null) {
  let chainId: number;
  let latest: bigint;
  try {
    chainId = await deps.reader.getChainId();
    latest = await deps.reader.getBlockNumber();
  } catch {
    throw new HttpError(503, 'NODE_UNAVAILABLE', UNAVAILABLE);
  }
  if (chainId !== deps.chainId) {
    throw new HttpError(503, 'WRONG_NETWORK', `Wrong network: node is on chain ${chainId}, expected ${deps.chainId}.`);
  }
  if (requestedBlock !== null && requestedBlock > latest) {
    throw new HttpError(400, 'BLOCK_NOT_MINED', `Block ${requestedBlock} is not mined yet (latest is ${latest}).`);
  }
  const blockNumber = requestedBlock ?? latest;
  const address = deps.positions[id];

  let position: PositionData;
  try {
    position = await deps.reader.readPosition(address, blockNumber);
  } catch (error) {
    const kind = error instanceof ChainReadError ? error.kind : 'unreachable';
    if (kind === 'no-contract') {
      throw new HttpError(404, 'NO_CONTRACT', `Position ${id} has no contract at block ${blockNumber}. Check the deployment.`);
    }
    if (kind === 'block-unavailable') {
      throw new HttpError(409, 'BLOCK_UNAVAILABLE', `The node cannot serve block ${blockNumber}. Reload the position to use the latest block.`);
    }
    throw new HttpError(503, 'NODE_UNAVAILABLE', UNAVAILABLE);
  }
  return { chainId, blockNumber, address, position };
}

function positionJson(id: PositionId, s: Awaited<ReturnType<typeof readSnapshot>>, networkName: string) {
  return {
    network: networkName,
    chainId: s.chainId,
    blockNumber: s.blockNumber.toString(),
    positionId: id,
    address: s.address,
    source: 'on-chain: Position.position()',
    position: {
      quantity: s.position.quantity.toString(),
      debtCents: s.position.debtCents.toString(),
      thresholdPercent: s.position.thresholdPercent.toString(),
      debt: formatHundredths(s.position.debtCents),
    },
  };
}

export function createHandler(deps: AppDeps) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (req.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Only GET is supported.');

      if (url.pathname === '/api/position') {
        const id = parsePositionId(url.searchParams.get('id'));
        const snapshot = await readSnapshot(deps, id, parseBlock(url.searchParams.get('block')));
        return send(res, 200, positionJson(id, snapshot, deps.networkName));
      }

      if (url.pathname === '/api/scenario') {
        const id = parsePositionId(url.searchParams.get('id'));
        const price = parsePriceCents(url.searchParams.get('price') ?? '');
        if (!price.ok) throw new HttpError(400, 'INVALID_PRICE', price.error); // before any node call
        const snapshot = await readSnapshot(deps, id, parseBlock(url.searchParams.get('block')));
        const s = computeScenario(snapshot.position, price.priceCents);
        return send(res, 200, {
          ...positionJson(id, snapshot, deps.networkName),
          scenario: {
            source: 'user input (hypothetical price)',
            priceCents: price.priceCents.toString(),
            price: formatHundredths(price.priceCents),
            status: s.status,
            adjustedValue: formatHundredths(s.adjustedValueCents),
            healthFactor: s.healthFactorX100 === null ? null : formatHundredths(s.healthFactorX100),
            boundaryPrice: s.boundaryPriceCents === null ? null : formatHundredths(s.boundaryPriceCents),
          },
        });
      }

      throw new HttpError(404, 'NOT_FOUND', 'Unknown route.');
    } catch (error) {
      if (error instanceof HttpError) return send(res, error.status, { error: error.message, code: error.code });
      console.error(error);
      return send(res, 500, { error: 'Internal error.', code: 'INTERNAL' });
    }
  };
}
