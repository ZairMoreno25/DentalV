import { apiRequest } from "@/lib/api"

export type DentistStatus = "active" | "inactive"

export interface DirectorySite {
  id: string
  name: string
}

export interface DentistSummary {
  id: string
  fullName: string
  specialty: string | null
  status: DentistStatus
  activeSites: DirectorySite[]
}

export interface DentistInput {
  givenNames: string
  firstLastName: string
  secondLastName: string | null
  specialty: string | null
  licenseNumber: string | null
  phone: string | null
  email: string | null
}

export interface DentistDetail extends DentistSummary, DentistInput {
  accountId: string | null
  createdAt: string
  siteAssignments: { siteId: string; siteName: string; siteActive: boolean; status: DentistStatus }[]
}

export interface DirectoryFilters {
  q: string
  siteId: string
  status: DentistStatus
  offset: number
}

export type DentistChanges = Partial<DentistInput> & { status?: DentistStatus }

const profilePath = (id: string) => `/dentists/${encodeURIComponent(id)}`

export const dentistApi = {
  sites: (expectedSiteId: string, signal: AbortSignal) =>
    apiRequest<{ sites: DirectorySite[] }>("/dentists/sites", { expectedSiteId, signal }),
  search: ({ q, siteId, status, offset }: DirectoryFilters, limit: number, expectedSiteId: string, signal: AbortSignal) => {
    const params = new URLSearchParams({ status, limit: String(limit), offset: String(offset) })
    if (q) params.set("q", q)
    if (siteId) params.set("siteId", siteId)
    return apiRequest<{ dentists: DentistSummary[]; offset: number }>(`/dentists?${params}`, { expectedSiteId, signal })
  },
  detail: (id: string, expectedSiteId: string, signal: AbortSignal) =>
    apiRequest<DentistSummary | DentistDetail>(profilePath(id), { expectedSiteId, signal }),
  self: (expectedSiteId: string, signal: AbortSignal) =>
    apiRequest<DentistDetail>("/dentists/me", { expectedSiteId, signal }),
  create: (fields: DentistInput, expectedSiteId: string, signal: AbortSignal) =>
    apiRequest<DentistDetail>("/dentists", { method: "POST", body: fields, expectedSiteId, signal }),
  edit: (id: string, fields: DentistChanges, expectedSiteId: string, signal: AbortSignal) =>
    apiRequest<DentistDetail>(profilePath(id), { method: "PATCH", body: fields, expectedSiteId, signal }),
  assign: (id: string, siteId: string, status: DentistStatus, expectedSiteId: string, signal: AbortSignal) =>
    apiRequest<DentistDetail>(`${profilePath(id)}/sites/${encodeURIComponent(siteId)}`, { method: "PUT", body: { status }, expectedSiteId, signal }),
}
