import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ApiError, errorMessage, isAccessError } from "@/lib/api"
import { dentistApi, type DentistChanges, type DentistDetail, type DentistInput, type DentistStatus } from "./api"

const fields: { name: keyof DentistInput; label: string; type?: string; required?: boolean }[] = [
  { name: "givenNames", label: "Nombres", required: true },
  { name: "firstLastName", label: "Primer apellido", required: true },
  { name: "secondLastName", label: "Segundo apellido" },
  { name: "specialty", label: "Especialidad" },
  { name: "licenseNumber", label: "Cédula profesional" },
  { name: "phone", label: "Teléfono", type: "tel" },
  { name: "email", label: "Correo electrónico", type: "email" },
]

interface DentistFormProps {
  dentist?: DentistDetail
  siteId: string
  onSaved: (record: DentistDetail) => void
  onCancel: () => void
  onAccessChange: (error: unknown) => void
}

export default function DentistForm({ dentist, siteId, onSaved, onCancel, onAccessChange }: DentistFormProps) {
  const prefix = useId()
  const [values, setValues] = useState(() => ({
    givenNames: dentist?.givenNames ?? "", firstLastName: dentist?.firstLastName ?? "", secondLastName: dentist?.secondLastName ?? "",
    specialty: dentist?.specialty ?? "", licenseNumber: dentist?.licenseNumber ?? "", phone: dentist?.phone ?? "", email: dentist?.email ?? "",
  }))
  const [status, setStatus] = useState<DentistStatus>(dentist?.status ?? "active")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const request = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
    return () => request.current?.abort()
  }, [])

  const input: DentistInput = {
    givenNames: values.givenNames.trim(), firstLastName: values.firstLastName.trim(),
    secondLastName: values.secondLastName.trim() || null, specialty: values.specialty.trim() || null,
    licenseNumber: values.licenseNumber.trim() || null, phone: values.phone.trim() || null, email: values.email.trim() || null,
  }
  const changes: DentistChanges = dentist ? Object.fromEntries(
    fields.filter(({ name }) => dentist[name] !== input[name]).map(({ name }) => [name, input[name]]),
  ) : {}
  if (dentist && status !== dentist.status) changes.status = status
  const canSave = !busy && (!dentist || Object.keys(changes).length > 0)
  const fieldErrors = error instanceof ApiError ? error.body.fieldErrors : undefined

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current || !canSave) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError(null)
    try {
      const record = dentist
        ? await dentistApi.edit(dentist.id, changes, siteId, controller.signal)
        : await dentistApi.create(input, siteId, controller.signal)
      if (!controller.signal.aborted) onSaved(record)
    } catch (problem) {
      if (controller.signal.aborted) return
      if (isAccessError(problem)) onAccessChange(problem)
      else setError(problem)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <form className="space-y-4" aria-labelledby={`${prefix}-heading`} noValidate autoComplete="off" onSubmit={submit}>
      <h2 id={`${prefix}-heading`} className="text-xl font-semibold text-slate-900" ref={heading} tabIndex={-1}>
        {dentist ? "Editar perfil" : "Nuevo dentista"}
      </h2>
      <fieldset className="grid gap-4 sm:grid-cols-2" disabled={busy}>
        {fields.map(({ name, label, type, required }) => {
          const id = `${prefix}-${name}`
          const message = fieldErrors?.[name]
          return (
            <div key={name} className="min-w-0 space-y-1.5">
              <label htmlFor={id} className="text-sm font-medium text-slate-800">{label}{required && " *"}</label>
              <Input id={id} type={type} required={required} className="h-10" value={values[name]}
                aria-invalid={message ? true : undefined} aria-describedby={message ? `${id}-error` : undefined}
                onChange={event => { setValues({ ...values, [name]: event.target.value }); setError(null) }} />
              {message && <p id={`${id}-error`} className="text-sm text-red-700">{message}</p>}
            </div>
          )
        })}
        {dentist && (
          <div className="space-y-1.5">
            <label htmlFor={`${prefix}-status`} className="text-sm font-medium text-slate-800">Estado del perfil</label>
            <select id={`${prefix}-status`} className="h-10 w-full rounded-lg border border-input bg-white px-2.5 text-sm" value={status}
              onChange={event => { setStatus(event.target.value === "inactive" ? "inactive" : "active"); setError(null) }}>
              <option value="active">Activo</option>
              <option value="inactive">Inactivo</option>
            </select>
          </div>
        )}
      </fieldset>
      {error !== null && <p role="alert" className="text-sm text-red-700">{errorMessage(error)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" className="bg-blue-700 text-white hover:bg-blue-800" disabled={!canSave}>
          {busy ? "Guardando…" : dentist ? "Guardar cambios" : "Registrar dentista"}
        </Button>
        <Button size="lg" variant="outline" disabled={busy} onClick={onCancel}>Cancelar</Button>
      </div>
    </form>
  )
}
