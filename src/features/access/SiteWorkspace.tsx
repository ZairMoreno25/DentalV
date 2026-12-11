import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Building2, LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ApiError, errorMessage, isAccessError } from "@/lib/api"
import { accessApi, type OperatingContext, type Session } from "./api"

type Access =
  | { status: "loading" | "signed-out" }
  | { status: "error"; message: string }
  | { status: "ready"; session: Session; contexts: OperatingContext[]; context: OperatingContext | null }

interface SiteWorkspaceProps {
  title: string
  noAccessMessage: string
  canAccess: (context: OperatingContext) => boolean
  children: (context: OperatingContext, recoverAccess: (error: unknown) => void) => ReactNode
}

async function loadAccess(signal: AbortSignal, canAccess: SiteWorkspaceProps["canAccess"]): Promise<Access> {
  try {
    const session = await accessApi.session(signal)
    const [{ contexts }, context] = await Promise.all([
      accessApi.contexts(signal),
      accessApi.currentContext(signal).catch(error => {
        if (error instanceof ApiError && error.status === 403) return null
        throw error
      }),
    ])
    return { status: "ready", session, contexts: contexts.filter(canAccess), context: context && canAccess(context) ? context : null }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return { status: "signed-out" }
    return { status: "error", message: errorMessage(error) }
  }
}

const accessPanel = "max-w-lg space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"

export default function SiteWorkspace({ title, noAccessMessage, canAccess, children }: SiteWorkspaceProps) {
  const [access, setAccess] = useState<Access>({ status: "loading" })
  const [revision, setRevision] = useState(0)
  const [changingContext, setChangingContext] = useState(false)
  const [selection, setSelection] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const action = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void loadAccess(controller.signal, canAccess).then(result => {
      if (!controller.signal.aborted) setAccess(result)
    })
    return () => controller.abort()
  }, [revision, canAccess])

  useEffect(() => () => action.current?.abort(), [])

  const refreshAccess = useCallback(() => {
    setChangingContext(false)
    setSelection("")
    setAccess({ status: "loading" })
    setRevision(value => value + 1)
  }, [])

  const recoverAccess = useCallback((error: unknown) => {
    setMessage(errorMessage(error))
    refreshAccess()
  }, [refreshAccess])

  async function runAction(operation: (signal: AbortSignal) => Promise<void>, recoverAccess = false) {
    if (action.current) return
    const controller = new AbortController()
    action.current = controller
    setBusy(true)
    setMessage("")
    try {
      await operation(controller.signal)
    } catch (error) {
      if (controller.signal.aborted) return
      if (recoverAccess && isAccessError(error)) refreshAccess()
      setMessage(errorMessage(error))
    } finally {
      action.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void runAction(async signal => {
      await accessApi.login(String(data.get("email")), String(data.get("password")), signal)
      if (!signal.aborted) refreshAccess()
    })
  }

  function logout() {
    void runAction(async signal => {
      await accessApi.logout(signal)
      if (!signal.aborted) {
        setChangingContext(false)
        setSelection("")
        setAccess({ status: "signed-out" })
      }
    })
  }

  function selectContext(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (access.status !== "ready") return
    const currentAccess = access
    const context = currentAccess.contexts.find(item => item.siteId === selection)
    if (!context) return
    void runAction(async signal => {
      const selected = await accessApi.selectContext(context, signal)
      if (!signal.aborted) {
        setAccess({ ...currentAccess, context: selected })
        setChangingContext(false)
      }
    }, true)
  }

  const context = access.status === "ready" ? access.context : null

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">{title}</h1>
          {context && (
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <Building2 aria-hidden="true" className="size-4 shrink-0" />
              <span>{context.companyName} · Sede activa {context.siteName}</span>
            </p>
          )}
        </div>
        {access.status === "ready" && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-slate-700">{access.session.account.name}</span>
            {context && access.contexts.length > 1 && !changingContext && (
              <Button variant="outline" disabled={busy} onClick={() => {
                setMessage("")
                setSelection(context.siteId)
                setChangingContext(true)
              }}>Cambiar sede</Button>
            )}
            <Button variant="outline" disabled={busy} onClick={logout}>
              <LogOut aria-hidden="true" /> Cerrar sesión
            </Button>
          </div>
        )}
      </header>

      {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
      {access.status === "loading" && <p role="status" className="text-slate-600">Verificando sesión…</p>}
      {access.status === "error" && (
        <section className={accessPanel}>
          <p role="alert" className="text-sm text-red-700">{access.message}</p>
          <Button variant="outline" onClick={refreshAccess}>Reintentar</Button>
        </section>
      )}
      {access.status === "signed-out" && (
        <form className={accessPanel} onSubmit={login}>
          <h2 className="text-lg font-semibold text-slate-900">Iniciar sesión</h2>
          <div className="space-y-1.5">
            <label htmlFor="workspace-email" className="text-sm font-medium">Correo electrónico</label>
            <Input id="workspace-email" name="email" type="email" autoComplete="username" className="h-10" required />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="workspace-password" className="text-sm font-medium">Contraseña</label>
            <Input id="workspace-password" name="password" type="password" autoComplete="current-password" className="h-10" required />
          </div>
          <Button type="submit" size="lg" className="bg-blue-700 text-white hover:bg-blue-800" disabled={busy}>
            {busy ? "Iniciando sesión…" : "Iniciar sesión"}
          </Button>
        </form>
      )}
      {access.status === "ready" && (!context || changingContext) && (
        <form className={accessPanel} onSubmit={selectContext}>
          <h2 className="text-lg font-semibold text-slate-900">Seleccionar sede</h2>
          {access.contexts.length ? (
            <>
              <div className="space-y-1.5">
                <label htmlFor="workspace-site" className="text-sm font-medium">Sede de operación</label>
                <select id="workspace-site" className="h-10 w-full rounded-lg border border-input bg-white px-2.5 text-sm" required disabled={busy} value={selection} onChange={event => setSelection(event.target.value)}>
                  <option value="">Elige una sede</option>
                  {access.contexts.map(item => <option key={item.siteId} value={item.siteId}>{item.siteName} · {item.companyName}</option>)}
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="lg" className="bg-blue-700 text-white hover:bg-blue-800" disabled={busy || !selection}>Continuar</Button>
                {changingContext && <Button variant="outline" size="lg" disabled={busy} onClick={() => setChangingContext(false)}>Cancelar</Button>}
              </div>
            </>
          ) : <p className="text-sm text-slate-600">{noAccessMessage}</p>}
        </form>
      )}
      {context && !changingContext && children(context, recoverAccess)}
    </div>
  )
}
