import clsx from 'clsx'

/** Three EMIs sinking towards the due-date line. */
export const Mark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 20" className={clsx('h-5 w-6', className)} aria-hidden><path d="M1 17h22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".55" /><circle cx="4" cy="4" r="2.2" fill="#1fb8b3" /><circle cx="12" cy="9" r="2.2" fill="#1fb8b3" /><circle cx="20" cy="17" r="2.8" fill="#f0a92b" /></svg>
)
export const Logo = ({ className }: { className?: string }) => <span className={clsx('inline-flex items-center gap-2 text-[17px] font-semibold tracking-[-0.02em]', className)}><Mark />NPAlert</span>
