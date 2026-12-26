import Link from 'next/link';
import ForgotPasswordForm from './ForgotPasswordForm';

export const dynamic = 'force-dynamic';

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-md">
      <div className="card">
        <h1 className="mb-1 text-2xl font-bold">Reset your password</h1>
        <p className="mb-5 text-sm text-slate-500">Request an email OTP and choose a new password.</p>
        <ForgotPasswordForm />
        <p className="mt-4 text-center text-sm text-slate-500">
          Remembered your password? <Link href="/login" className="font-medium text-brand-700">Login</Link>
        </p>
      </div>
    </div>
  );
}
