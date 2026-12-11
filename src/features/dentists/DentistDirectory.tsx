import { useEffect, useState, type FormEvent } from "react"
import { ChevronRight, Plus, Search } from "lucide-react"
import { Link } from "react-router-dom"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { errorMessage, isAccessError } from "@/lib/api"
import { cn } from "@/lib/utils"
import type { OperatingContext } from "@/features/access/api"
import { dentistApi, type DentistSummary, type DirectoryFilters, type DirectorySite } from "./api"
import DentistStatusBadge from "./DentistStatusBadge"

const pageSize = 25
const selectStyle = "h-10 w-full rounded-lg border border-input bg-white px-2.5 text-sm"

interface DirectoryProps {
  context: OperatingContext
  sites: DirectorySite[]
  filters: DirectoryFilters
  onFiltersChange: (filters: DirectoryFilters) => void
  onAccessChange: (error: unknown) => void
}

export default function DentistDirectory({ context, sites, filters, onFiltersChange, onAccessChange }: DirectoryProps) {
  const administrator = context.roles.includes("administrator")
  const [term, setTerm] = useState(filters.q)
  const [results, setResults] = useState<DentistSummary[] | null>(null)
  const [error, setError] = useState("")
  const [revision, setRevision] = useState(0)
  const { siteId } = context

  useEffect(() => {
    const controller = new AbortController()
    void dentistApi.search(filters, pageSize + 1, siteId, controller.signal).then(response => {
      if (!controller.signal.aborted) setResults(response.dentists)
    }).catch(problem => {
      if (controller.signal.aborted) return
      if (isAccessError(problem)) onAccessChange(problem)
      else setError(errorMessage(problem))
    })
    return () => controller.abort()
  }, [filters, siteId, revision, onAccessChange])

  function updateFilters(next: DirectoryFilters) {
    setResults(null)
    setError("")
    onFiltersChange(next)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    updateFilters({ ...filters, q: term.trim(), offset: 0 })
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="dentist-directory-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="dentist-directory-heading" className="text-xl font-semibold text-slate-900">Directorio de dentistas</h2>
        <div className="flex flex-wrap gap-2">
          {context.roles.includes("dentist") && <Link to="/doctores/mi-perfil" className={buttonVariants({ variant: "outline", size: "lg" })}>Mi perfil</Link>}
          {administrator && (
            <Link to="/doctores/nuevo" className={cn(buttonVariants({ size: "lg" }), "bg-blue-700 text-white hover:bg-blue-800")}>
              <Plus aria-hidden="true" /> Nuevo dentista
            </Link>
          )}
        </div>
      </div>
      <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={submit}>
        <div className="w-full space-y-1.5 sm:w-auto sm:flex-1">
          <label htmlFor="dentist-search" className="text-sm font-medium">Buscar por nombre</label>
          <Input id="dentist-search" type="search" className="h-10" value={term} autoComplete="off" onChange={event => setTerm(event.target.value)} />
        </div>
        <div className="min-w-32 flex-1 space-y-1.5 sm:flex-none">
          <label htmlFor="dentist-site-filter" className="text-sm font-medium">Filtrar por sede</label>
          <select id="dentist-site-filter" className={selectStyle} value={filters.siteId}
            onChange={event => updateFilters({ ...filters, q: term.trim(), siteId: event.target.value, offset: 0 })}>
            <option value="">Todas las sedes</option>
            {sites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
          </select>
        </div>
        {administrator && (
          <div className="flex-1 space-y-1.5 sm:flex-none">
            <label htmlFor="dentist-status-filter" className="text-sm font-medium">Estado del perfil</label>
            <select id="dentist-status-filter" className={selectStyle} value={filters.status}
              onChange={event => updateFilters({ ...filters, q: term.trim(), status: event.target.value === "inactive" ? "inactive" : "active", offset: 0 })}>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </select>
          </div>
        )}
        <Button type="submit" variant="outline" className="h-10"><Search aria-hidden="true" /> Buscar</Button>
      </form>
      {results === null && !error && <p role="status" className="mt-4 text-sm text-slate-600">Cargando directorio…</p>}
      {error && (
        <div className="mt-4 space-y-2">
          <p role="alert" className="text-sm text-red-700">{error}</p>
          <Button variant="outline" onClick={() => { setError(""); setRevision(value => value + 1) }}>Reintentar búsqueda</Button>
        </div>
      )}
      {results?.length === 0 && <p role="status" className="mt-4 text-sm text-slate-600">No se encontraron dentistas con estos filtros.</p>}
      {results && results.length > 0 && (
        <ul className="mt-5 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {results.slice(0, pageSize).map(dentist => (
            <li key={dentist.id}>
              <Link to={`/doctores/${dentist.id}`} className="flex items-center justify-between gap-3 rounded-lg px-4 py-3 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="break-words font-semibold text-slate-900">{dentist.fullName}</p>
                    <DentistStatusBadge status={dentist.status} />
                  </div>
                  {dentist.specialty && <p className="break-words text-sm text-slate-600">{dentist.specialty}</p>}
                  <p className="break-words text-sm text-slate-600">{dentist.activeSites.map(site => site.name).join(" · ") || "Sin sedes activas"}</p>
                </div>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-500" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {results && (filters.offset > 0 || results.length > pageSize) && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" disabled={filters.offset === 0} onClick={() => updateFilters({ ...filters, offset: filters.offset - pageSize })}>Anterior</Button>
          <Button variant="outline" disabled={results.length <= pageSize} onClick={() => updateFilters({ ...filters, offset: filters.offset + pageSize })}>Siguiente</Button>
        </div>
      )}
    </section>
  )
}
