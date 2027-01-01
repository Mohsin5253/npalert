import { QueryClient, useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { CaseDetail, CaseRow, FollowUp, Intervention, Loan, LoanDetail, ModelInfo, Monitoring, Session, Signal } from './types'

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message) }
}

/** All calls go to our own local server. The custom header is what the server checks to block cross-site requests. */
export async function api<T>(path: string, options: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers: { 'x-npalert': '1', ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: options.form ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
    })
  } catch {
    throw new ApiError('The NPAlert server is not responding. Check that it is still running.', 0)
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    const detail = data?.detail
    throw new ApiError(typeof detail === 'string' ? detail : Array.isArray(detail) ? `Check the form: ${detail[0]?.msg ?? 'a value is not valid'}.` : 'Something went wrong. Try again.', response.status)
  }
  return response.json() as Promise<T>
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false, retry: (n, e) => n < 1 && (e as ApiError).status === 0 } },
})

export const useSession = () => useQuery({ queryKey: ['session'], queryFn: () => api<Session>('/session') })
export const usePortfolio = () => useQuery({ queryKey: ['portfolio'], queryFn: async () => (await api<{ loans: Loan[] }>('/portfolio')).loans })
export const useSignals = () => useQuery({ queryKey: ['signals'], queryFn: async () => (await api<{ signals: Signal[] }>('/signals')).signals })
export const useCases = () => useQuery({ queryKey: ['cases'], queryFn: async () => (await api<{ cases: CaseRow[] }>('/cases')).cases })
export const useInterventions = () => useQuery({ queryKey: ['interventions'], queryFn: () => api<{ interventions: Intervention[]; follow_ups: FollowUp[] }>('/interventions') })
export const useLoan = (id?: string) => useQuery({ queryKey: ['loan', id], queryFn: () => api<LoanDetail>(`/loans/${encodeURIComponent(id!)}`), enabled: !!id })
export const useCase = (id?: string | number) => useQuery({ queryKey: ['case', String(id)], queryFn: () => api<CaseDetail>(`/cases/${id}`), enabled: !!id })
export const useModel = () => useQuery({ queryKey: ['model'], queryFn: () => api<ModelInfo>('/model') })
export const useMonitoring = () => useQuery({ queryKey: ['monitoring'], queryFn: () => api<Monitoring>('/monitoring') })

/** Run a change, then refetch everything, so every page shows the new state. */
export function useAction<A = void, R = unknown>(run: (args: A) => Promise<R>, success?: string | ((r: R, a: A) => string)) {
  return useMutation({
    mutationFn: run,
    onSuccess: async (result, args) => {
      await queryClient.invalidateQueries()
      if (success) toast.success(typeof success === 'string' ? success : success(result, args))
    },
    onError: (error) => { toast.error(error.message) },
  })
}
