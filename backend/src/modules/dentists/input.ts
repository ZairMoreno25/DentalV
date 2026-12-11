import { emailPattern, phonePattern } from '../../validation.ts'

export const dentistStatuses = ['active', 'inactive'] as const
export type DentistStatus = typeof dentistStatuses[number]

const textFields = {
  givenNames: 120,
  firstLastName: 120,
  secondLastName: 120,
  specialty: 120,
  licenseNumber: 40,
  phone: 120,
  email: 254,
} as const

type TextField = keyof typeof textFields
export type DentistFields = Partial<Record<TextField, string | null>> & { status?: DentistStatus }
export const dentistTextFields = Object.keys(textFields) as TextField[]

export function isDentistStatus(value: unknown): value is DentistStatus {
  return value === 'active' || value === 'inactive'
}

export function parseDentistFields(body: Record<string, unknown>, creating: boolean) {
  const fields: DentistFields = {}
  const fieldErrors: Record<string, string> = {}

  for (const field of dentistTextFields) {
    const required = field === 'givenNames' || field === 'firstLastName'
    if (!Object.hasOwn(body, field) && !(creating && required)) continue
    const value = body[field]
    if (value === null && !required) {
      fields[field] = null
      continue
    }
    if (typeof value !== 'string') {
      fieldErrors[field] = 'Indica un valor de texto'
      continue
    }
    const text = value.trim()
    if (!text || text.includes('\0') || Array.from(text).length > textFields[field]) {
      fieldErrors[field] = `Indica un valor de 1 a ${textFields[field]} caracteres`
      continue
    }
    fields[field] = field === 'phone' ? text.replace(/[\s-]/gu, '') : text
  }

  if (typeof fields.phone === 'string' && !phonePattern.test(fields.phone)) {
    fieldErrors.phone = 'Indica un teléfono con + y entre 8 y 15 dígitos'
  }
  if (typeof fields.email === 'string' && !emailPattern.test(fields.email)) {
    fieldErrors.email = 'Indica un correo válido'
  }
  if (Object.hasOwn(body, 'status')) {
    if (isDentistStatus(body.status)) fields.status = body.status
    else fieldErrors.status = 'Indica un estado válido'
  }

  return { fields, fieldErrors }
}
