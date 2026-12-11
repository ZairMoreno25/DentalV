import { apiRequest } from "@/lib/api"

export interface Session {
  account: { id: string; email: string; name: string }
  expiresAt: string
}

export interface OperatingContext {
  companyId: string
  companyName: string
  siteId: string
  siteName: string
  roles: string[]
}

export const accessApi = {
  session: (signal?: AbortSignal) => apiRequest<Session>("/auth/session", { signal }),
  login: (email: string, password: string, signal: AbortSignal) =>
    apiRequest<Session>("/auth/login", { method: "POST", body: { email, password }, signal }),
  logout: (signal: AbortSignal) => apiRequest<void>("/auth/logout", { method: "POST", signal }),
  contexts: (signal: AbortSignal) => apiRequest<{ contexts: OperatingContext[] }>("/auth/contexts", { signal }),
  currentContext: (signal: AbortSignal) => apiRequest<OperatingContext>("/auth/context", { signal }),
  selectContext: ({ companyId, siteId }: OperatingContext, signal: AbortSignal) =>
    apiRequest<OperatingContext>("/auth/context", { method: "POST", body: { companyId, siteId }, signal }),
}
