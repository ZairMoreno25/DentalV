import { emailPattern, phonePattern, uuidPattern } from '../../validation.ts'

export const patientIdPattern = uuidPattern

export const patientFields = ['givenNames', 'firstLastName', 'secondLastName', 'birthDate', 'phone', 'email'] as const
export type PatientField = typeof patientFields[number]

export interface PatientFields {
  givenNames: string
  firstLastName: string
  secondLastName: string | null
  birthDate: string | null
  phone: string | null
  email: string | null
}

function parsePatientFields(body: Record<string, unknown>, current?: PatientFields) {
  const fieldErrors: Record<string, string> = {}
  const omitted = (field: PatientField) => current !== undefined && !Object.hasOwn(body, field)

  function readText(field: PatientField, maxLength: number, required = false) {
    if (omitted(field)) return null
    const value = body[field]
    if (!required && (value === undefined || value === null)) return null
    if (typeof value !== 'string') {
      fieldErrors[field] = 'Indica un valor de texto'
      return null
    }

    const text = value.trim()
    if (!text || text.includes('\0') || Array.from(text).length > maxLength) {
      fieldErrors[field] = 'Indica un valor de 1 a ' + maxLength + ' caracteres'
      return null
    }
    return text
  }

  const givenNames = readText('givenNames', 120, true)?.replace(/\s+/gu, ' ')
  const firstLastName = readText('firstLastName', 120, true)?.replace(/\s+/gu, ' ')
  const secondLastName = readText('secondLastName', 120)?.replace(/\s+/gu, ' ') ?? null
  const birthDate = readText('birthDate', 10)
  const phone = readText('phone', 120)?.replace(/[\s-]/gu, '') ?? null
  const email = readText('email', 254)

  if (birthDate !== null) {
    const date = new Date(birthDate + 'T00:00:00Z')
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate.startsWith('0000-') ||
      Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== birthDate ||
      birthDate > new Date().toISOString().slice(0, 10)
    ) {
      fieldErrors.birthDate = 'Indica una fecha válida que no sea futura'
    }
  }
  if (phone !== null && !phonePattern.test(phone)) {
    fieldErrors.phone = 'Indica un teléfono con + y entre 8 y 15 dígitos'
  }
  if (email !== null && !emailPattern.test(email)) {
    fieldErrors.email = 'Indica un correo válido'
  }

  const fields = {
    givenNames: omitted('givenNames') ? current?.givenNames : givenNames,
    firstLastName: omitted('firstLastName') ? current?.firstLastName : firstLastName,
    secondLastName: omitted('secondLastName') ? current?.secondLastName ?? null : secondLastName,
    birthDate: omitted('birthDate') ? current?.birthDate ?? null : birthDate,
    phone: omitted('phone') ? current?.phone ?? null : phone,
    email: omitted('email') ? current?.email ?? null : email,
  }

  if (!fields.givenNames || !fields.firstLastName || Object.keys(fieldErrors).length) return { fieldErrors }
  const input: PatientFields = { ...fields, givenNames: fields.givenNames, firstLastName: fields.firstLastName }
  return { input, fieldErrors }
}

export function parsePatientRegistration(body: Record<string, unknown>) {
  const { input, fieldErrors } = parsePatientFields(body)
  let confirmDistinctFrom: string[] = []
  if (body.confirmDistinctFrom !== undefined) {
    const ids = body.confirmDistinctFrom
    if (Array.isArray(ids) && ids.length && ids.every((id): id is string => typeof id === 'string' && patientIdPattern.test(id))) {
      confirmDistinctFrom = ids.map(id => id.toLowerCase())
      if (new Set(confirmDistinctFrom).size !== ids.length) fieldErrors.confirmDistinctFrom = 'Indica identificadores distintos'
    } else {
      fieldErrors.confirmDistinctFrom = 'Indica los identificadores de las fichas revisadas'
    }
  }

  if (!input || Object.keys(fieldErrors).length) return { fieldErrors }

  return { input: { ...input, confirmDistinctFrom } }
}

export function parsePatientEdit(body: Record<string, unknown>, current: PatientFields) {
  return parsePatientFields(body, current)
}

export type PatientRegistration = NonNullable<ReturnType<typeof parsePatientRegistration>['input']>
