import { Link, useLocation } from "react-router-dom"
import { ClipboardList, Users, BriefcaseMedical, Building2, Settings } from "lucide-react"
import { cn } from "@/lib/utils"

const navItems = [
  { name: "Historiales", path: "/historiales", icon: ClipboardList },
  { name: "Pacientes", path: "/pacientes", icon: Users },
  { name: "Doctores", path: "/doctores", icon: BriefcaseMedical },
  { name: "Clínicas", path: "/clinicas", icon: Building2 },
]

export default function Sidebar({ compactOnMobile = false }: { compactOnMobile?: boolean }) {
  const location = useLocation()

  return (
    <div className={cn("flex shrink-0 flex-col justify-between border-r bg-white", compactOnMobile ? "w-full border-b md:h-dvh md:w-[260px] md:border-b-0" : "h-dvh w-[260px]")}>
      <div>
        {/* Logo */}
        <div className={cn("flex items-center gap-3 px-6 py-8", compactOnMobile && "hidden md:flex")}>
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white font-bold text-xl">
            {/* Tooth icon placeholder */}
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 21V11"/><path d="M14 21V11"/><path d="M12 21a4 4 0 0 1-4-4V6a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3v11a4 4 0 0 1-4 4Z"/></svg>
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-800 leading-tight">DentalPro</h1>
            <p className="text-[11px] text-slate-500 font-medium">Clinical Management</p>
          </div>
        </div>

        {/* Navigation */}
        <nav aria-label="Navegación principal" className={cn("mt-2 flex flex-col gap-1 px-4", compactOnMobile && "mt-0 flex-row overflow-x-auto px-2 py-1 md:mt-2 md:flex-col md:px-4 md:py-0")}>
          {navItems.map((item) => {
            const isActive = location.pathname.startsWith(item.path)
            return (
              <Link
                key={item.name}
                to={item.path}
                aria-current={isActive ? "location" : undefined}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors",
                  compactOnMobile && "shrink-0 gap-2 px-3 md:gap-3 md:px-4",
                  isActive 
                    ? "bg-blue-50 text-blue-600" 
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                )}
              >
                <item.icon className="w-5 h-5" />
                {item.name}
              </Link>
            )
          })}
        </nav>
      </div>

      {/* Bottom section */}
      <div className={cn("border-t p-4", compactOnMobile && "hidden md:block")}>
        <Link
          to="/ajustes"
          className={cn(
            "flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors",
            location.pathname.startsWith("/ajustes")
              ? "bg-blue-50 text-blue-600"
              : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          )}
        >
          <Settings className="w-5 h-5" />
          Ajustes
        </Link>
      </div>
    </div>
  )
}
