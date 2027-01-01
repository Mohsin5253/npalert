import { Activity, BarChart3, Blocks, Bot, ClipboardList, Cpu, FileText, Gauge, ListOrdered, ScrollText, Settings, ShieldCheck, Siren, UploadCloud, Users, UserCog } from 'lucide-react'

export interface NavItem { to: string; label: string; icon: typeof Gauge; needs?: string }
export const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Intelligence', items: [
    { to: '/app/command', label: 'Risk Command Centre', icon: Gauge }, { to: '/app/early-warning', label: 'Early Warning Centre', icon: Siren },
    { to: '/app/analytics', label: 'Portfolio Analytics', icon: BarChart3 }, { to: '/app/borrowers', label: 'Borrower Intelligence', icon: Users }] },
  { group: 'Operations', items: [
    { to: '/app/queue', label: 'Priority Action Queue', icon: ListOrdered }, { to: '/app/cases', label: 'Case Management', icon: ClipboardList },
    { to: '/app/interventions', label: 'Intervention Tracker', icon: Activity }] },
  { group: 'AI and data', items: [
    { to: '/app/import', label: 'Data Import', icon: UploadCloud }, { to: '/app/model', label: 'Model Intelligence', icon: Cpu },
    { to: '/app/monitoring', label: 'Model Monitoring', icon: Bot }, { to: '/app/quality', label: 'Data Quality', icon: ShieldCheck }] },
  { group: 'Enterprise', items: [
    { to: '/app/reports', label: 'Reports', icon: FileText }, { to: '/app/integrations', label: 'Integrations', icon: Blocks }, { to: '/app/audit', label: 'Audit Logs', icon: ScrollText, needs: 'audit' },
    { to: '/app/admin', label: 'Administration', icon: UserCog, needs: 'admin' }, { to: '/app/settings', label: 'Settings', icon: Settings }] },
]
