import { useEffect, useRef, useState, type FormEvent } from "react"
import { ChevronRight, Search, UserPlus } from "lucide-react"
import { Link, useNavigate } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { errorMessage, isAccessError } from "@/lib/api"
import type { OperatingContext } from "@/features/access/api"
import { patientApi, type PatientStatus, type PatientSummary } from "./api"
import PatientRecord from "./PatientRecord"
import PatientRegistration from "./PatientRegistration"
import PatientStatusBadge from "./PatientStatusBadge"

const pageSize = 25
const panel = "rounded-xl border border-slate-200 bg-white p-5 sm:p-6"

interface WorkspaceProps {
  patientId?: string
  context: OperatingContext
  onAccessChange: (error: unknown) => void
}

interface Results {
  term: string
  status: PatientStatus
  patients: PatientSummary[]
  offset: number
  hasNext: boolean
}

export default function PatientWorkspace({ patientId, context, onAccessChange }: WorkspaceProps) {
  const navigate = useNavigate()
  const [term, setTerm] = useState("")
  const [status, setStatus] = useState<PatientStatus>("active")
  const [results, setResults] = useState<Results | null>(null)
  const [searchError, setSearchError] = useState("")
  const [searching, setSearching] = useState(false)
  const [registering, setRegistering] = useState(false)
  const [createdId, setCreatedId] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  async function search(query: string, filter: PatientStatus, offset = 0) {
    if (!query || request.current) return
    const controller = new AbortController()
    request.current = controller
    setSearching(true)
    setSearchError("")
    try {
      const result = await patientApi.search(query, filter, pageSize + 1, offset, context.siteId, controller.signal)
      if (!controller.signal.aborted) {
        setResults({ term: query, status: filter, offset: result.offset, patients: result.patients.slice(0, pageSize), hasNext: result.patients.length > pageSize })
      }
    } catch (error) {
      if (controller.signal.aborted) return
      if (isAccessError(error)) onAccessChange(error)
      else setSearchError(errorMessage(error))
    } finally {
      request.current = null
      if (!controller.signal.aborted) setSearching(false)
    }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current) return
    setResults(null)
    void search(term.trim(), status)
  }

  function changeStatus(filter: PatientStatus) {
    setStatus(filter)
    setResults(null)
    setSearchError("")
    void search(term.trim(), filter)
  }

  function openPatient(id: string, created = false) {
    setRegistering(false)
    setCreatedId(created ? id : null)
    if (created) setResults(null)
    void navigate(`/pacientes/${id}`)
  }

  if (patientId) {
    return <PatientRecord key={patientId} patientId={patientId} context={context} created={patientId === createdId}
      onAccessChange={onAccessChange} onPatientChanged={() => { setResults(null); setCreatedId(null) }} />
  }

  if (registering) {
    return <PatientRegistration context={context} onOpen={openPatient} onCancel={() => setRegistering(false)} onAccessChange={onAccessChange} />
  }

  return (
    <section className={panel} aria-labelledby="patient-search-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="patient-search-heading" className="text-xl font-semibold text-slate-900">Buscar pacientes</h2>
        <Button size="lg" className="bg-blue-700 text-white hover:bg-blue-800" onClick={() => setRegistering(true)} disabled={searching}>
          <UserPlus aria-hidden="true" /> Nuevo paciente
        </Button>
      </div>
      <form className="mt-5 flex flex-wrap items-end gap-2" onSubmit={submitSearch}>
        <div className="w-full space-y-1.5 sm:w-auto sm:flex-1">
          <label htmlFor="patient-search" className="text-sm font-medium">Buscar por nombre o identificador</label>
          <Input id="patient-search" type="search" value={term} className="h-10" autoComplete="off"
            onChange={event => setTerm(event.target.value)} />
        </div>
        <div className="min-w-32 flex-1 space-y-1.5 sm:flex-none">
          <label htmlFor="patient-status-filter" className="text-sm font-medium">Estado</label>
          <select id="patient-status-filter" value={status} disabled={searching}
            className="h-10 w-full rounded-lg border border-input bg-white px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-blue-700"
            onChange={event => changeStatus(event.target.value === "inactive" ? "inactive" : "active")}>
            <option value="active">Activos</option>
            <option value="inactive">Inactivos</option>
          </select>
        </div>
        <Button type="submit" variant="outline" className="h-10" disabled={searching || !term.trim()}>
          <Search aria-hidden="true" /> Buscar
        </Button>
      </form>
      <div aria-live="polite" className="text-sm text-slate-600">
        {searching && <p className="mt-4">Buscando pacientes…</p>}
        {!searching && results && <p className="mt-4 break-words">{results.patients.length ? `Resultados para «${results.term}»` : `No se encontraron pacientes para «${results.term}».`}</p>}
      </div>
      {searchError && <p role="alert" className="mt-4 text-sm text-red-700">{searchError}</p>}
      {results && results.patients.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {results.patients.map(patient => (
            <li key={patient.id}>
              <Link to={`/pacientes/${patient.id}`} className="flex items-center justify-between gap-3 rounded-lg px-4 py-3 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700" onClick={() => setCreatedId(null)}>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="break-words font-semibold text-slate-900">{patient.fullName}</p>
                    <PatientStatusBadge status={patient.status} />
                  </div>
                  <p className="text-sm text-slate-600">Sede de alta {patient.registrationSite.name}</p>
                  <p className="font-mono text-xs break-all text-slate-500">{patient.id}</p>
                </div>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-500" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {results && (results.offset > 0 || results.hasNext) && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" disabled={searching || results.offset === 0} onClick={() => void search(results.term, results.status, results.offset - pageSize)}>Anterior</Button>
          <Button variant="outline" disabled={searching || !results.hasNext} onClick={() => void search(results.term, results.status, results.offset + pageSize)}>Siguiente</Button>
        </div>
      )}
    </section>
  )
}
