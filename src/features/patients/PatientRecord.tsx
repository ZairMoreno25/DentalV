import { useEffect, useRef, useState, type FormEvent } from "react"
import { ArrowLeft, Pencil } from "lucide-react"
import { Link } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { ApiError, errorMessage, isAccessError } from "@/lib/api"
import type { OperatingContext } from "@/features/access/api"
import { getPatientChanges, patientApi, patientFormValues, type PatientDetail, type PatientFields, type PatientSummary } from "./api"
import PatientFieldset from "./PatientFieldset"
import PatientStatusBadge from "./PatientStatusBadge"

const dateFormat = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "UTC" })

type RecordAction = { kind: "edit"; values: PatientFields } | { kind: "inactivate" }

interface PatientRecordProps {
  patientId: string
  context: OperatingContext
  created: boolean
  onAccessChange: (error: unknown) => void
  onPatientChanged: () => void
}

export default function PatientRecord({ patientId, context, created, onAccessChange, onPatientChanged }: PatientRecordProps) {
  const { siteId, roles } = context
  const [record, setRecord] = useState<PatientDetail | null>(null)
  const [loadError, setLoadError] = useState<{ message: string; retry: boolean } | null>(null)
  const [revision, setRevision] = useState(0)
  const [action, setAction] = useState<RecordAction | null>(null)
  const [writeError, setWriteError] = useState<unknown>(null)
  const [feedback, setFeedback] = useState("")
  const [busy, setBusy] = useState(false)
  const writeRequest = useRef<AbortController | null>(null)
  const actionHeading = useRef<HTMLHeadingElement>(null)
  const actionKind = action?.kind

  useEffect(() => {
    const controller = new AbortController()
    void patientApi.detail(patientId, siteId, controller.signal).then(patient => {
      if (!controller.signal.aborted) setRecord(patient)
    }).catch(error => {
      if (controller.signal.aborted) return
      if (isAccessError(error)) onAccessChange(error)
      else setLoadError({ message: errorMessage(error), retry: !(error instanceof ApiError && [400, 404].includes(error.status)) })
    })
    return () => controller.abort()
  }, [patientId, siteId, revision, onAccessChange])

  useEffect(() => () => writeRequest.current?.abort(), [])

  useEffect(() => {
    if (actionKind) actionHeading.current?.focus()
  }, [actionKind])

  function changeAction(next: RecordAction | null) {
    setWriteError(null)
    setFeedback("")
    setAction(next)
  }

  function reloadRecord() {
    changeAction(null)
    setRecord(null)
    setLoadError(null)
    setRevision(value => value + 1)
    onPatientChanged()
  }

  async function save(operation: (signal: AbortSignal) => Promise<PatientDetail>, message: string) {
    if (writeRequest.current) return
    const controller = new AbortController()
    writeRequest.current = controller
    setBusy(true)
    setWriteError(null)
    try {
      const patient = await operation(controller.signal)
      if (controller.signal.aborted) return
      setRecord(patient)
      setAction(null)
      setFeedback(message)
      onPatientChanged()
    } catch (error) {
      if (controller.signal.aborted) return
      if (isAccessError(error)) onAccessChange(error)
      else if (error instanceof ApiError && error.status === 404) reloadRecord()
      else setWriteError(error)
    } finally {
      writeRequest.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const apiIssue = writeError instanceof ApiError ? writeError.body : null
  const needsRefresh = apiIssue?.code === "PATIENT_VERSION_CONFLICT" || apiIssue?.code === "PATIENT_INACTIVE"
  const candidates = apiIssue?.code === "POSSIBLE_DUPLICATE" ? apiIssue.candidates as PatientSummary[] | undefined : undefined
  const changes = action?.kind === "edit" && record ? getPatientChanges(record, action.values) : null
  const canSave = changes !== null && Object.keys(changes).length > 0 && !busy && !needsRefresh && !candidates?.length
  const notice = feedback || (created && record ? "Paciente registrado correctamente." : "")

  function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (record && changes && canSave) {
      void save(signal => patientApi.edit(record, changes, siteId, signal), "Cambios guardados.")
    }
  }

  const details = record && [
    { label: "Identificador", value: record.id },
    { label: "Sede de alta", value: record.registrationSite.name },
    { label: "Fecha de nacimiento", value: record.birthDate ? dateFormat.format(new Date(record.birthDate)) : null },
    { label: "Teléfono", value: record.phone },
    { label: "Correo electrónico", value: record.email },
    { label: "Fecha de alta (UTC)", value: dateFormat.format(new Date(record.createdAt)) },
  ]

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="patient-record-heading">
      <Link className="mb-4 inline-flex items-center gap-2 rounded text-sm font-medium text-blue-700 hover:underline" to="/pacientes"
        aria-disabled={busy || undefined} tabIndex={busy ? -1 : undefined} onClick={event => { if (busy) event.preventDefault() }}>
        <ArrowLeft aria-hidden="true" className="size-4" /> Volver a la búsqueda
      </Link>
      {notice && <p role="status" className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 id="patient-record-heading" className="break-words text-xl font-semibold text-slate-900">{record?.fullName ?? "Ficha del paciente"}</h2>
          {record && <PatientStatusBadge status={record.status} />}
        </div>
        {record?.status === "active" && !action && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => changeAction({ kind: "edit", values: patientFormValues(record) })}>
              <Pencil aria-hidden="true" /> Editar ficha
            </Button>
            {roles.includes("administrator") && <Button variant="destructive" onClick={() => changeAction({ kind: "inactivate" })}>Inactivar paciente</Button>}
          </div>
        )}
      </div>
      {!record && !loadError && <p role="status" className="mt-3 text-sm text-slate-600">Cargando ficha…</p>}
      {loadError && (
        <div className="mt-3 space-y-3">
          <p role="alert" className="text-sm text-red-700">{loadError.message}</p>
          {loadError.retry && <Button variant="outline" onClick={reloadRecord}>Reintentar</Button>}
        </div>
      )}
      {writeError !== null && (
        <div className="mt-4 space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p role="alert" className="text-sm font-medium text-amber-950">{errorMessage(writeError)}</p>
          {needsRefresh && <Button variant="outline" onClick={reloadRecord}>Cargar ficha actual</Button>}
          {candidates && (
            <ul className="space-y-2">
              {candidates.map(candidate => (
                <li key={candidate.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <Link className="min-w-0 break-words font-medium text-blue-800 underline" to={`/pacientes/${candidate.id}`} target="_blank" rel="noopener"
                    aria-label={`Abrir ficha de ${candidate.fullName} en otra pestaña`}>
                    {candidate.fullName} · {candidate.registrationSite.name}
                  </Link>
                  <PatientStatusBadge status={candidate.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {action?.kind === "edit" && (
        <form className="mt-5 space-y-4" onSubmit={submitEdit} noValidate autoComplete="off" aria-labelledby="edit-patient-heading">
          <h3 id="edit-patient-heading" ref={actionHeading} tabIndex={-1} className="font-semibold text-slate-900">Editar ficha</h3>
          <PatientFieldset values={action.values} errors={apiIssue?.fieldErrors} disabled={busy || needsRefresh} onChange={(name, value) => {
            setAction({ kind: "edit", values: { ...action.values, [name]: value } })
            setWriteError(null)
          }} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="lg" className="bg-blue-700 text-white hover:bg-blue-800" disabled={!canSave}>{busy ? "Guardando…" : "Guardar cambios"}</Button>
            <Button size="lg" variant="outline" disabled={busy} onClick={() => needsRefresh ? reloadRecord() : changeAction(null)}>Cancelar</Button>
          </div>
        </form>
      )}
      {action?.kind === "inactivate" && record && (
        <section className="mt-5 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4" aria-labelledby="inactivate-patient-heading">
          <h3 id="inactivate-patient-heading" ref={actionHeading} tabIndex={-1} className="font-semibold text-slate-900">Inactivar paciente</h3>
          <p className="text-sm text-slate-700">La ficha quedará en solo lectura en todas las sedes de la empresa.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" size="lg" disabled={busy || needsRefresh}
              onClick={() => void save(signal => patientApi.inactivate(record, siteId, signal), "Paciente inactivado.")}>
              {busy ? "Inactivando…" : "Confirmar inactivación"}
            </Button>
            <Button variant="outline" size="lg" disabled={busy} onClick={() => needsRefresh ? reloadRecord() : changeAction(null)}>Cancelar</Button>
          </div>
        </section>
      )}
      {record?.status === "inactive" && <p className="mt-3 text-sm text-slate-600">Ficha de solo lectura.</p>}
      {details && action?.kind !== "edit" && (
        <dl className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {details.map(({ label, value }) => (
            <div key={label} className="min-w-0 border-t border-slate-100 pt-3">
              <dt className="text-sm font-medium text-slate-600">{label}</dt>
              <dd className="mt-1 break-words text-slate-950">{value ?? "Sin registrar"}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
