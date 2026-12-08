import Link from 'next/link';
import { BoxesIcon, ShieldCheck } from 'lucide-react';
import { buttonClasses } from '@/components/ui/Button';

export default function SignupPage() {
  return (
    <div className="w-full max-w-md">
      <div className="mb-8 text-center">
        <Link href="/" className="mb-4 inline-flex items-center justify-center gap-2.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-600 shadow-lg shadow-primary-600/30">
            <BoxesIcon className="h-6 w-6 text-white" />
          </div>
          <span className="text-2xl font-bold tracking-tight text-white">LoadFlow</span>
        </Link>
      </div>

      <div className="rounded-2xl border border-white/10 bg-white p-8 text-center shadow-2xl shadow-black/20">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-primary-50">
          <ShieldCheck className="h-7 w-7 text-primary-600" />
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Invite-Only Access</h1>

        <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
          LoadFlow is onboarding SMB logistics and distribution teams selectively during our
          private preview. Public self-registration is disabled.
        </p>

        <div className="mt-7 space-y-3">
          <Link href="/request-access" className={buttonClasses('primary', 'lg', 'w-full')}>
            Request Access for Your Company
          </Link>

          <a href="/api/demo" className={buttonClasses('secondary', 'lg', 'w-full')}>
            Explore Interactive Demo
          </a>

          <Link href="/login" className={buttonClasses('ghost', 'lg', 'w-full')}>
            Sign In to Existing Workspace
          </Link>
        </div>
      </div>
    </div>
  );
}
