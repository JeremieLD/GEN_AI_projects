// Typed fetch helpers. Based on the P2 response (prompts/P2_response.md); changes in prompts/P2_review.md.
// The browser never computes a financial value: everything shown comes from the API as-is.

export type PositionId = 'A' | 'B' | 'C';
export type Status = 'Below threshold' | 'At boundary' | 'Above threshold' | 'No debt';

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

/** API error codes (backend/src/app.ts), plus two client-side ones for when the API itself is unreachable. */
export type ErrorCode =
  | 'INVALID_PRICE' | 'UNKNOWN_POSITION' | 'INVALID_BLOCK' | 'BLOCK_NOT_MINED'
  | 'NO_CONTRACT' | 'BLOCK_UNAVAILABLE' | 'WRONG_NETWORK' | 'NODE_UNAVAILABLE'
  | 'NOT_FOUND' | 'METHOD_NOT_ALLOWED' | 'INTERNAL'
  | 'API_UNREACHABLE' | 'UNEXPECTED';

export class ApiError extends Error {
  readonly status: number; // 0 = no HTTP response at all
  readonly code: ErrorCode;
  constructor(status: number, code: ErrorCode, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const API_DOWN = 'Cannot reach the dashboard API. Check that it is running (npm start in backend/), then retry.';

async function getJson<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError(0, 'API_UNREACHABLE', API_DOWN);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON body: handled below */
  }
  if (!res.ok) {
    const { error, code } = (body ?? {}) as { error?: unknown; code?: unknown };
    if (typeof error === 'string' && typeof code === 'string') {
      throw new ApiError(res.status, code as ErrorCode, error);
    }
    // No JSON error body: the Vite proxy answers like this when the backend is not running.
    if (res.status >= 500) throw new ApiError(res.status, 'API_UNREACHABLE', API_DOWN);
    throw new ApiError(res.status, 'UNEXPECTED', `Unexpected server response (HTTP ${res.status}).`);
  }
  if (body === null) throw new ApiError(res.status, 'UNEXPECTED', 'The server returned an unreadable response.');
  return body as T;
}

export const fetchPosition = (id: PositionId) =>
  getJson<PositionResponse>(`/api/position?${new URLSearchParams({ id })}`);

export const fetchScenario = (id: PositionId, price: string, block: string) =>
  getJson<ScenarioResponse>(`/api/scenario?${new URLSearchParams({ id, price, block })}`);
