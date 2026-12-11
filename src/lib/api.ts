interface ApiErrorBody {
  code?: string
  message?: string
  fieldErrors?: Record<string, string>
  candidates?: unknown[]
}

export class ApiError extends Error {
  readonly status: number
  readonly body: ApiErrorBody

  constructor(status: number, body: ApiErrorBody) {
    super(body.message ?? "No se pudo completar la solicitud. Intenta de nuevo.")
    this.status = status
    this.body = body
  }
}

interface RequestOptions {
  body?: unknown
  method?: "POST" | "PATCH" | "PUT"
  signal?: AbortSignal
  expectedSiteId?: string
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, method, signal, expectedSiteId } = options
  const headers = new Headers()
  if (body !== undefined) headers.set("Content-Type", "application/json")
  if (expectedSiteId) headers.set("X-DentalV-Expected-Site", expectedSiteId)
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      credentials: "same-origin",
      cache: "no-store",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error("No se pudo conectar con la API de DentalV. Intenta de nuevo.")
  }

  if (response.status === 204) return undefined as T
  const json = response.headers.get("content-type")?.includes("application/json")
  const payload = json ? await response.json() : undefined
  if (!response.ok) throw new ApiError(response.status, payload ?? {})
  if (!json) throw new Error("La API de DentalV devolvió una respuesta inesperada.")
  return payload as T
}

export function isAccessError(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403)
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "No se pudo completar la solicitud. Intenta de nuevo."
}
