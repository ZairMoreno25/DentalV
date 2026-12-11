import { Outlet, useMatch } from "react-router-dom"
import Sidebar from "@/components/Sidebar"
import Header from "@/components/Header"
import { cn } from "@/lib/utils"

export default function DashboardLayout() {
  const patients = useMatch("/pacientes/:patientId?")
  const dentists = useMatch("/doctores/:dentistId?")
  const siteWorkspace = Boolean(patients || dentists)

  return (
    <div className={cn("flex h-dvh bg-slate-50/50 overflow-hidden font-sans", siteWorkspace && "flex-col md:flex-row")}>
      <Sidebar compactOnMobile={siteWorkspace} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {!siteWorkspace && <Header />}
        <main className={cn("flex-1 overflow-auto", siteWorkspace ? "p-4 sm:p-8" : "p-8")}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
