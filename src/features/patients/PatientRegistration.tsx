import { useEffect, useRef, useState, type FormEvent } from "react"
import { AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ApiError, errorMessage, isAccessError } from "@/lib/api"
import type { OperatingContext } from "@/features/access/api"
import { patientApi, type PatientFieldErrors, type PatientFields, type PatientSummary } from "./api"
import PatientFieldset from "./PatientFieldset"
import PatientStatusBadge from "./PatientStatusBadge"

const initialFields: PatientFields = {
  givenNames: "", firstLastName: "", secondLastName: "", birthDate: "", phone: "", email: "",
}

interface RegistrationProps {
  context: OperatingContext
  onOpen: (id: string, created?: boolean) => void
  onCancel: () => void
  onAccessChange: (error: unknown) => void
}

export default function PatientRegistration({ context, onOpen, onCancel, onAccessChange }: RegistrationProps) {
  const [values, setValues] = useState(initialFields)
  const [fieldErrors, setFieldErrors] = useState<PatientFieldErrors>({})
  const [candidates, setCandidates] = useState<PatientSummary[] | null>(null)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  async function register(confirmDistinctFrom?: string[]) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setFieldErrors({})
    setMessage("")
    try {
      const patient = await patientApi.register(values, confirmDistinctFrom, context.siteId, controller.signal)
      if (!controller.signal.aborted) onOpen(patient.id, true)
    } catch (error) {
      if (controller.signal.aborted) return
      if (isAccessError(error)) {
        onAccessChange(error)
      } else if (error instanceof ApiError && error.status === 409 && error.body.code === "POSSIBLE_DUPLICATE") {
        setCandidates((error.body.candidates as PatientSummary[] | undefined) ?? [])
      } else {
        setFieldErrors(error instanceof ApiError ? error.body.fieldErrors ?? {} : {})
        setMessage(errorMessage(error))
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!candidates?.length) void register()
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="new-patient-heading">
      <h2 id="new-patient-heading" className="text-xl font-semibold text-slate-900">Nuevo paciente</h2>
      <p className="mt-1 text-sm text-slate-600">Sede de alta {context.siteName}</p>
      <form className="mt-5 space-y-5" onSubmit={submit} noValidate autoComplete="off">
        <PatientFieldset values={values} errors={fieldErrors} disabled={busy} onChange={(name, value) => {
          setValues({ ...values, [name]: value })
          setFieldErrors({ ...fieldErrors, [name]: undefined })
          setCandidates(null)
          setMessage("")
        }} />
        {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
        {candidates && (
          <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
            <div role="alert">
              <h3 className="flex items-center gap-2 font-semibold text-amber-950">
                <AlertTriangle aria-hidden="true" className="size-4" />
                {candidates.length ? "Posible paciente duplicado" : "La lista de coincidencias cambió"}
              </h3>
              <p className="mt-1 text-sm text-amber-950">
                {candidates.length ? "Revisa las fichas antes de confirmar que se trata de otra persona." : "Vuelve a guardar para verificar el alta con los datos actuales."}
              </p>
            </div>
            {candidates.length > 0 && (
              <>
                <ul className="divide-y divide-amber-200">
                  {candidates.map(candidate => (
                    <li key={candidate.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="break-words font-medium text-slate-900">{candidate.fullName} · {candidate.registrationSite.name}</p>
                          <PatientStatusBadge status={candidate.status} />
                        </div>
                        <p className="font-mono text-xs break-all text-slate-600">{candidate.id}</p>
                      </div>
                      <Button variant="outline" disabled={busy} onClick={() => onOpen(candidate.id)}>Abrir ficha existente</Button>
                    </li>
                  ))}
                </ul>
                <Button variant="outline" disabled={busy} onClick={() => void register(candidates.map(candidate => candidate.id))}>
                  Registrar como otra persona
                </Button>
              </>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg" className="bg-blue-700 text-white hover:bg-blue-800" disabled={busy || Boolean(candidates?.length)}>
            {busy ? "Guardando…" : "Guardar paciente"}
          </Button>
          <Button size="lg" variant="outline" disabled={busy} onClick={onCancel}>Cancelar</Button>
        </div>
      </form>
    </section>
  )
}
