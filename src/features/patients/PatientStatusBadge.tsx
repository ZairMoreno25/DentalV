import { Badge } from "@/components/ui/badge"
import type { PatientStatus } from "./api"

export default function PatientStatusBadge({ status }: { status: PatientStatus }) {
  return status === "inactive"
    ? <Badge variant="outline" className="border-slate-300 bg-slate-100 text-slate-700">Inactivo</Badge>
    : <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">Activo</Badge>
}
