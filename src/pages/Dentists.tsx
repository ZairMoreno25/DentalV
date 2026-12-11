import { useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import SiteWorkspace from "@/features/access/SiteWorkspace"
import type { OperatingContext } from "@/features/access/api"
import { Button } from "@/components/ui/button"
import { errorMessage, isAccessError } from "@/lib/api"
import { dentistApi, type DirectoryFilters, type DirectorySite } from "@/features/dentists/api"
import DentistDirectory from "@/features/dentists/DentistDirectory"
import DentistForm from "@/features/dentists/DentistForm"
import DentistRecord from "@/features/dentists/DentistRecord"

function canAccessDentists(context: OperatingContext) {
  return context.roles.some(role => ["administrator", "receptionist", "dentist"].includes(role))
}

interface WorkspaceProps {
  context: OperatingContext
  dentistId?: string
  onAccessChange: (error: unknown) => void
}

function DentistWorkspace({ context, dentistId, onAccessChange }: WorkspaceProps) {
  const navigate = useNavigate()
  const [sites, setSites] = useState<DirectorySite[]>([])
  const [siteError, setSiteError] = useState("")
  const [revision, setRevision] = useState(0)
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [filters, setFilters] = useState<DirectoryFilters>({ q: "", siteId: "", status: "active", offset: 0 })
  const administrator = context.roles.includes("administrator")
  const canViewDirectory = administrator || context.roles.includes("receptionist")
  const canViewSelf = context.roles.includes("dentist")
  const { siteId } = context

  useEffect(() => {
    if (!canViewDirectory) return
    const controller = new AbortController()
    void dentistApi.sites(siteId, controller.signal).then(result => {
      if (!controller.signal.aborted) setSites(result.sites)
    }).catch(problem => {
      if (controller.signal.aborted) return
      if (isAccessError(problem)) onAccessChange(problem)
      else setSiteError(errorMessage(problem))
    })
    return () => controller.abort()
  }, [canViewDirectory, siteId, revision, onAccessChange])

  const siteProblem = siteError && (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <p role="alert" className="text-sm text-amber-950">No se pudieron cargar las sedes. {siteError}</p>
      <Button variant="outline" onClick={() => { setSiteError(""); setRevision(value => value + 1) }}>Reintentar sedes</Button>
    </div>
  )

  if ((!dentistId && !canViewDirectory) || dentistId === "mi-perfil") {
    return canViewSelf ? <DentistRecord key="self" context={context} sites={[]} onAccessChange={onAccessChange} /> : (
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-5">
        <p role="alert" className="text-sm text-slate-700">Esta sede no tiene un permiso de Odontología vigente para tu cuenta.</p>
        <Link to="/doctores" className="text-sm font-medium text-blue-700 underline">Volver al directorio</Link>
      </div>
    )
  }

  if (!canViewDirectory || (dentistId === "nuevo" && !administrator)) {
    return (
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-5">
        <p role="alert" className="text-sm text-slate-700">Tu rol no permite abrir esta vista del directorio.</p>
        <Link to={canViewDirectory ? "/doctores" : "/doctores/mi-perfil"} className="text-sm font-medium text-blue-700 underline">
          {canViewDirectory ? "Volver al directorio" : "Abrir mi perfil"}
        </Link>
      </div>
    )
  }

  if (dentistId === "nuevo") {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <DentistForm siteId={siteId} onAccessChange={onAccessChange} onCancel={() => void navigate("/doctores")} onSaved={record => {
          setCreatedId(record.id)
          void navigate(`/doctores/${record.id}`, { replace: true })
        }} />
      </section>
    )
  }

  return (
    <>
      {siteProblem}
      {dentistId ? (
        <DentistRecord key={dentistId} id={dentistId} context={context} sites={sites}
          notice={createdId === dentistId ? "Dentista registrado." : undefined} onAccessChange={onAccessChange} />
      ) : (
        <DentistDirectory context={context} sites={sites} filters={filters} onFiltersChange={setFilters} onAccessChange={onAccessChange} />
      )}
    </>
  )
}

export default function Dentists() {
  const { dentistId } = useParams()

  return (
    <SiteWorkspace title="Doctores" noAccessMessage="Tu cuenta no tiene una sede habilitada para consultar doctores." canAccess={canAccessDentists}>
      {(context, recoverAccess) => (
        <DentistWorkspace key={`${context.companyId}/${context.siteId}`} context={context} dentistId={dentistId} onAccessChange={recoverAccess} />
      )}
    </SiteWorkspace>
  )
}
