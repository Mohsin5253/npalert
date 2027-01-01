import { QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { Tooltip } from 'radix-ui'
import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router'
import { Toaster } from 'sonner'
import { queryClient, useSession, type ApiError } from './lib/api'
import { useUi } from './lib/store'
import { Shell } from './shell/Shell'
import { Button, Empty, Failed } from './ui/kit'

const Landing = lazy(() => import('./landing/Landing'))
const Login = lazy(() => import('./shell/Login'))
const Demo = lazy(() => import('./demo/Demo'))
const pages = {
  command: lazy(() => import('./pages/Command')), 'early-warning': lazy(() => import('./pages/EarlyWarning')), analytics: lazy(() => import('./pages/Analytics')),
  borrowers: lazy(() => import('./pages/Borrowers')), 'borrowers/:id': lazy(() => import('./pages/Borrower')), queue: lazy(() => import('./pages/Queue')),
  cases: lazy(() => import('./pages/Cases')), 'cases/:id': lazy(() => import('./pages/Case')), interventions: lazy(() => import('./pages/Interventions')),
  import: lazy(() => import('./pages/Import')), model: lazy(() => import('./pages/Model')), monitoring: lazy(() => import('./pages/Monitoring')), quality: lazy(() => import('./pages/Quality')),
  reports: lazy(() => import('./pages/Reports')), integrations: lazy(() => import('./pages/Integrations')), audit: lazy(() => import('./pages/Audit')), admin: lazy(() => import('./pages/Admin')), settings: lazy(() => import('./pages/Settings')),
}

/** Keeps one broken page from taking the whole app down. */
class Boundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }) }
  render() { return this.state.error ? <Failed error={this.state.error} retry={() => this.setState({ error: null })} /> : this.props.children }
}

function Protected({ children }: { children: ReactNode }) {
  const { data, error, isPending, refetch } = useSession()
  if (data) return children
  if (isPending) return <div className="grid h-dvh place-items-center text-soft" role="status">Loading NPAlert</div>
  if ((error as ApiError).status === 401) return <Navigate to="/login" replace />
  return <Failed error={error} retry={() => refetch()} />
}

function Screens() {
  const location = useLocation()
  useEffect(() => { if (!location.pathname.startsWith('/app')) { document.title = 'NPAlert'; if (!location.hash) window.scrollTo(0, 0) } }, [location])
  return (
    <Boundary resetKey={location.pathname}>
      <Suspense fallback={<div className="h-dvh" />}>
        <Routes>
          <Route path="/" element={<Landing />} /><Route path="/login" element={<Login />} /><Route path="/demo" element={<Demo />} />
          <Route path="/app" element={<Protected><Shell /></Protected>}>
            <Route index element={<Navigate to="command" replace />} />
            {Object.entries(pages).map(([path, Page]) => <Route key={path} path={path} element={<Boundary resetKey={location.pathname}><Page /></Boundary>} />)}
            <Route path="*" element={<Empty title="This page does not exist" hint="Check the address, or go back to the dashboard." action={<Link to="/app/command"><Button>Open the command centre</Button></Link>} />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Boundary>
  )
}

export default function App() {
  const theme = useUi((s) => s.theme)
  return (
    <QueryClientProvider client={queryClient}><MotionConfig reducedMotion="user"><Tooltip.Provider delayDuration={250}>
      <BrowserRouter><Screens /></BrowserRouter>
      <Toaster theme={theme} position="bottom-center" toastOptions={{ style: { fontFamily: 'inherit' } }} />
    </Tooltip.Provider></MotionConfig></QueryClientProvider>
  )
}
