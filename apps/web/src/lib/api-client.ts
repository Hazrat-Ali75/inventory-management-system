export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details: unknown;
}

export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details: unknown;

  constructor(body: ApiErrorBody) {
    super(body.message);
    this.name = 'ApiError';
    this.statusCode = body.statusCode;
    this.code = body.code;
    this.details = body.details;
  }
}

export function getApiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '') ??
    'http://localhost:3001/api/v1'
  );
}

export function getApiOrigin(): string {
  const baseUrl = getApiBaseUrl();
  return baseUrl.replace(/\/api\/v1$/, '');
}

const NO_REFRESH_PATHS = new Set([
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
]);

let activeRefreshPromise: Promise<boolean> | null = null;

async function tryRefreshSession(): Promise<boolean> {
  if (!activeRefreshPromise) {
    activeRefreshPromise = fetch(`${getApiBaseUrl()}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        activeRefreshPromise = null;
      });
  }

  return activeRefreshPromise;
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  let errorBody: ApiErrorBody = {
    statusCode: response.status,
    code: 'HTTP_ERROR',
    message: response.statusText || 'Request failed',
    details: null,
  };

  try {
    const parsed = (await response.json()) as Partial<ApiErrorBody>;
    if (parsed.message) {
      errorBody = {
        statusCode: parsed.statusCode ?? response.status,
        code: parsed.code ?? 'HTTP_ERROR',
        message: parsed.message,
        details: parsed.details ?? null,
      };
    }
  } catch {
    // Ignore non-JSON error payloads
  }

  return new ApiError(errorBody);
}

export async function apiFetch<T>(
  path: string,
  init?: RequestInit & { skipAutoRefresh?: boolean },
): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;
  const { skipAutoRefresh, ...fetchInit } = init ?? {};

  const isFormData =
    typeof FormData !== 'undefined' && fetchInit.body instanceof FormData;

  const performRequest = () =>
    fetch(url, {
      ...fetchInit,
      credentials: 'include',
      headers: {
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...fetchInit.headers,
      },
    });

  let response = await performRequest();

  if (
    response.status === 401 &&
    !skipAutoRefresh &&
    !NO_REFRESH_PATHS.has(normalizedPath)
  ) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      response = await performRequest();
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
