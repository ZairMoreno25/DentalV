import { apiRequest } from "@/lib/api"

export type PatientStatus = "active" | "inactive"

export interface PatientSummary {
  id: string
  fullName: string
  registrationSite: { id: string; name: string }
  status: PatientStatus
}

export interface PatientDetail extends PatientSummary {
  givenNames: string
  firstLastName: string
  secondLastName: string | null
  birthDate: string | null
  phone: string | null
  email: string | null
  createdAt: string
  version: number
}

export interface PatientFields {
  givenNames: string
  firstLastName: string
  secondLastName: string
  birthDate: string
  phone: string
  email: string
}

export type PatientFieldErrors = Partial<Record<keyof PatientFields, string>>

function toPatientInput(fields: PatientFields) {
  return {
    givenNames: fields.givenNames,
    firstLastName: fields.firstLastName,
    secondLastName: fields.secondLastName.trim() || null,
    birthDate: fields.birthDate || null,
    phone: fields.phone.trim() || null,
    email: fields.email.trim() || null,
  }
}

export function patientFormValues(patient: PatientDetail): PatientFields {
  return {
    givenNames: patient.givenNames,
    firstLastName: patient.firstLastName,
    secondLastName: patient.secondLastName ?? "",
    birthDate: patient.birthDate ?? "",
    phone: patient.phone ?? "",
    email: patient.email ?? "",
  }
}

type PatientChanges = Partial<ReturnType<typeof toPatientInput>>

export function getPatientChanges(patient: PatientDetail, values: PatientFields): PatientChanges {
  const input = toPatientInput(values)
  const fields = Object.keys(input) as (keyof PatientFields)[]
  return Object.fromEntries(fields.filter(field => input[field] !== patient[field]).map(field => [field, input[field]]))
}

export const patientApi = {
  search: (q: string, status: PatientStatus, limit: number, offset: number, expectedSiteId: string, signal: AbortSignal) => {
    const query = new URLSearchParams({ q, status, limit: String(limit), offset: String(offset) })
    return apiRequest<{ patients: PatientSummary[]; limit: number; offset: number }>(`/patients?${query}`, { expectedSiteId, signal })
  },
  detail: (id: string, expectedSiteId: string, signal: AbortSignal) => apiRequest<PatientDetail>(`/patients/${encodeURIComponent(id)}`, { expectedSiteId, signal }),
  register: (fields: PatientFields, confirmDistinctFrom: string[] | undefined, expectedSiteId: string, signal: AbortSignal) =>
    apiRequest<PatientDetail>("/patients", {
      method: "POST",
      body: { ...toPatientInput(fields), confirmDistinctFrom },
      expectedSiteId,
      signal,
    }),
  edit: (patient: PatientDetail, changes: PatientChanges, expectedSiteId: string, signal: AbortSignal) =>
    apiRequest<PatientDetail>(`/patients/${encodeURIComponent(patient.id)}`, {
      method: "PATCH", body: { version: patient.version, ...changes }, expectedSiteId, signal,
    }),
  inactivate: (patient: PatientDetail, expectedSiteId: string, signal: AbortSignal) =>
    apiRequest<PatientDetail>(`/patients/${encodeURIComponent(patient.id)}/inactivate`, {
      method: "POST", body: { version: patient.version }, expectedSiteId, signal,
    }),
}
