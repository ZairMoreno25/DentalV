import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import type { DentistStatus } from "./api"

export default function DentistStatusBadge({ status }: { status: DentistStatus }) {
  return (
    <Badge variant="outline" className={cn(status === "active"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-300 bg-slate-100 text-slate-700")}>
      {status === "active" ? "Activo" : "Inactivo"}
    </Badge>
  )
}
