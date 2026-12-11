import { useEffect, useRef, useState, type FormEvent } from "react"
import { ArrowLeft, Pencil } from "lucide-react"
import { Link } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { ApiError, errorMessage, isAccessError } from "@/lib/api"
import type { OperatingContext } from "@/features/access/api"
import { dentistApi, type DentistDetail, type DentistStatus, type DentistSummary, type DirectorySite } from "./api"
import DentistForm from "./DentistForm"
import DentistStatusBadge from "./DentistStatusBadge"

interface DentistRecordProps {
  id?: string
  context: OperatingContext
  sites: DirectorySite[]
  notice?: string
  onAccessChange: (error: unknown) => void
}

export default function DentistRecord({ id, context, sites, notice, onAccessChange }: DentistRecordProps) {
  const [record, setRecord] = useState<DentistSummary | DentistDetail | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [revision, setRevision] = useState(0)
  const [editing, setEditing] = useState(false)
  const [selectedSite, setSelectedSite] = useState("")
  const [confirmSite, setConfirmSite] = useState<DirectorySite | null>(null)
  const [assignmentError, setAssignmentError] = useState("")
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(notice ?? "")
  const request = useRef<AbortController | null>(null)
  const confirmHeading = useRef<HTMLHeadingElement>(null)
  const { siteId, roles } = context
  const self = id === undefined

  useEffect(() => {
    const controller = new AbortController()
    const load = id ? dentistApi.detail(id, siteId, controller.signal) : dentistApi.self(siteId, controller.signal)
    void load.then(dentist => {
      if (!controller.signal.aborted) setRecord(dentist)
    }).catch(problem => {
      if (controller.signal.aborted) return
      if (isAccessError(problem)) onAccessChange(problem)
      else setLoadError(problem)
    })
    return () => controller.abort()
  }, [id, siteId, revision, onAccessChange])

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => { if (confirmSite) confirmHeading.current?.focus() }, [confirmSite])

  const detail = record && "siteAssignments" in record ? record : null
  const editable = !self && detail && roles.includes("administrator") ? detail : null
  const availableSites = sites.filter(site => !detail?.siteAssignments.some(assignment => assignment.siteId === site.id))
  const values = detail && [
    { label: "Cédula profesional", value: detail.licenseNumber },
    { label: "Teléfono", value: detail.phone },
    { label: "Correo electrónico", value: detail.email },
  ]

  async function changeAssignment(target: DirectorySite, status: DentistStatus) {
    if (!editable || request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setAssignmentError("")
    setFeedback("")
    try {
      const updated = await dentistApi.assign(editable.id, target.id, status, siteId, controller.signal)
      if (controller.signal.aborted) return
      setRecord(updated)
      setSelectedSite("")
      setConfirmSite(null)
      setFeedback(status === "active" ? `Asignación en ${target.name} activa.` : `Asignación en ${target.name} inactiva.`)
    } catch (problem) {
      if (controller.signal.aborted) return
      if (isAccessError(problem)) onAccessChange(problem)
      else setAssignmentError(errorMessage(problem))
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function addSite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const site = availableSites.find(item => item.id === selectedSite)
    if (site) void changeAssignment(site, "active")
  }

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6" aria-label={self ? "Mi perfil profesional" : "Ficha del dentista"}>
      {!self || roles.includes("administrator") || roles.includes("receptionist") ? (
        <Link to="/doctores" className="inline-flex items-center gap-2 text-sm font-medium text-blue-700 hover:underline"
          aria-disabled={busy || undefined} tabIndex={busy ? -1 : undefined} onClick={event => { if (busy) event.preventDefault() }}>
          <ArrowLeft aria-hidden="true" className="size-4" /> Volver al directorio
        </Link>
      ) : null}
      {!record && loadError === null && <p role="status" className="text-sm text-slate-600">Cargando ficha…</p>}
      {loadError !== null && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-red-700">{self && loadError instanceof ApiError && loadError.status === 404
            ? "Tu cuenta todavía no tiene un perfil profesional vinculado." : errorMessage(loadError)}</p>
          {!(loadError instanceof ApiError && [400, 404].includes(loadError.status)) && (
            <Button variant="outline" onClick={() => { setLoadError(null); setRevision(value => value + 1) }}>Reintentar</Button>
          )}
        </div>
      )}
      {editing && editable ? (
        <DentistForm dentist={editable} siteId={siteId} onAccessChange={onAccessChange}
          onCancel={() => setEditing(false)} onSaved={updated => { setRecord(updated); setEditing(false); setFeedback("Cambios guardados.") }} />
      ) : record && (
        <>
          {feedback && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{feedback}</p>}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="break-words text-xl font-semibold text-slate-900">{record.fullName}</h2>
                <DentistStatusBadge status={record.status} />
              </div>
              {record.specialty && <p className="break-words text-sm text-slate-600">{record.specialty}</p>}
            </div>
            {editable && <Button variant="outline" disabled={busy || Boolean(confirmSite)} onClick={() => { setFeedback(""); setEditing(true) }}>
              <Pencil aria-hidden="true" /> Editar perfil
            </Button>}
          </div>
          {values && (
            <dl className="grid gap-3 sm:grid-cols-3">
              {values.map(({ label, value }) => (
                <div key={label} className="min-w-0 rounded-lg border border-slate-200 p-3">
                  <dt className="text-sm font-medium text-slate-600">{label}</dt>
                  <dd className="mt-1 break-words text-sm text-slate-900">{value ?? "Sin registrar"}</dd>
                </div>
              ))}
            </dl>
          )}
          <section className="space-y-3 border-t border-slate-200 pt-5" aria-labelledby="dentist-sites-heading">
            <h3 id="dentist-sites-heading" className="font-semibold text-slate-900">{detail ? "Asignaciones por sede" : "Sedes activas"}</h3>
            {detail ? (
              detail.siteAssignments.length > 0 ? (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {detail.siteAssignments.map(assignment => (
                    <li key={assignment.siteId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="break-words text-sm font-medium text-slate-900">{assignment.siteName}</span>
                        <DentistStatusBadge status={assignment.status} />
                        {!assignment.siteActive && <span className="text-xs text-slate-600">Sede inactiva</span>}
                      </div>
                      {editable && assignment.status === "active" && <Button variant="outline" disabled={busy || Boolean(confirmSite)}
                        onClick={() => { setAssignmentError(""); setConfirmSite({ id: assignment.siteId, name: assignment.siteName }) }}>
                        Inactivar en {assignment.siteName}
                      </Button>}
                      {editable && assignment.status === "inactive" && assignment.siteActive && <Button variant="outline" disabled={busy || Boolean(confirmSite)}
                        onClick={() => void changeAssignment({ id: assignment.siteId, name: assignment.siteName }, "active")}>
                        Reactivar en {assignment.siteName}
                      </Button>}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-slate-600">Aún no hay asignaciones.</p>
            ) : (
              record.activeSites.length > 0 ? <ul className="flex flex-wrap gap-2">{record.activeSites.map(site => (
                <li key={site.id} className="rounded-md border border-slate-200 px-3 py-1 text-sm text-slate-700">{site.name}</li>
              ))}</ul> : <p className="text-sm text-slate-600">Sin sedes activas.</p>
            )}
            {editable && availableSites.length > 0 && (
              <form className="flex flex-wrap items-end gap-2" onSubmit={addSite}>
                <div className="min-w-36 flex-1 space-y-1.5 sm:flex-none">
                  <label htmlFor="dentist-assignment-site" className="text-sm font-medium">Sede para asignar</label>
                  <select id="dentist-assignment-site" className="h-10 w-full rounded-lg border border-input bg-white px-2.5 text-sm"
                    value={selectedSite} disabled={busy || Boolean(confirmSite)} onChange={event => setSelectedSite(event.target.value)}>
                    <option value="">Selecciona una sede</option>
                    {availableSites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
                  </select>
                </div>
                <Button type="submit" variant="outline" className="h-10" disabled={!selectedSite || busy || Boolean(confirmSite)}>Asignar sede</Button>
              </form>
            )}
            {confirmSite && editable && (
              <section className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4" aria-labelledby="dentist-confirm-site">
                <h4 id="dentist-confirm-site" ref={confirmHeading} tabIndex={-1} className="font-semibold text-slate-900">Inactivar asignación en {confirmSite.name}</h4>
                <p className="text-sm text-slate-700">La asignación quedará inactiva en esta sede. El perfil conservará sus demás asignaciones.</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="destructive" disabled={busy} onClick={() => void changeAssignment(confirmSite, "inactive")}>Confirmar inactivación</Button>
                  <Button variant="outline" disabled={busy} onClick={() => { setConfirmSite(null); setAssignmentError("") }}>Cancelar</Button>
                </div>
              </section>
            )}
            {assignmentError && <p role="alert" className="text-sm text-red-700">{assignmentError}</p>}
          </section>
        </>
      )}
    </section>
  )
}
