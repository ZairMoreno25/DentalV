import { useParams } from "react-router-dom"
import SiteWorkspace from "@/features/access/SiteWorkspace"
import type { OperatingContext } from "@/features/access/api"
import PatientWorkspace from "@/features/patients/PatientWorkspace"

function canManagePatients(context: OperatingContext) {
  return context.roles.includes("administrator") || context.roles.includes("receptionist")
}

export default function Patients() {
  const { patientId } = useParams()

  return (
    <SiteWorkspace title="Pacientes" noAccessMessage="Tu cuenta no tiene una sede habilitada para gestionar pacientes." canAccess={canManagePatients}>
      {(context, recoverAccess) => (
        <PatientWorkspace key={`${context.companyId}/${context.siteId}`} patientId={patientId} context={context} onAccessChange={recoverAccess} />
      )}
    </SiteWorkspace>
  )
}
