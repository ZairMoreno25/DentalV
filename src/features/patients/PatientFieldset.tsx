import { useId } from "react"
import { Input } from "@/components/ui/input"
import type { PatientFieldErrors, PatientFields } from "./api"

const fields: { name: keyof PatientFields; label: string; type: string; required?: boolean; placeholder?: string }[] = [
  { name: "givenNames", label: "Nombres", type: "text", required: true },
  { name: "firstLastName", label: "Primer apellido", type: "text", required: true },
  { name: "secondLastName", label: "Segundo apellido", type: "text" },
  { name: "birthDate", label: "Fecha de nacimiento", type: "date" },
  { name: "phone", label: "Teléfono", type: "tel", placeholder: "+525512345678" },
  { name: "email", label: "Correo electrónico", type: "email" },
]

interface PatientFieldsetProps {
  values: PatientFields
  errors?: PatientFieldErrors
  disabled: boolean
  onChange: (field: keyof PatientFields, value: string) => void
}

export default function PatientFieldset({ values, errors, disabled, onChange }: PatientFieldsetProps) {
  const prefix = useId()

  return (
    <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
      {fields.map(({ name, label, type, required, placeholder }) => {
        const id = `${prefix}-${name}`
        const error = errors?.[name]
        return (
          <div key={name} className="min-w-0 space-y-1.5">
            <label htmlFor={id} className="text-sm font-medium text-slate-800">{label}{required && " *"}</label>
            <Input id={id} type={type} required={required} value={values[name]} placeholder={placeholder} className="h-10"
              aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}
              onChange={event => onChange(name, event.target.value)} />
            {error && <p id={`${id}-error`} className="text-sm text-red-700">{error}</p>}
          </div>
        )
      })}
    </fieldset>
  )
}
