import { login, signup } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <main className="min-h-screen grid place-items-center p-6" style={{ background: "radial-gradient(120% 120% at 50% 0%, #1b2c46 0%, #0c1a2e 70%)" }}>
      <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex flex-col items-center gap-2 px-8 pt-8">
          {/* official Karven (software) brand */}
          <img src="/karven-logo-vertical.png" alt="KARVEN" className="h-20 object-contain" />
          <p className="text-sm text-slate-500">DMC Operations Platform</p>
        </div>
        <div className="p-8 pt-5">
          {error && (
            <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">⚠ {error}</p>
          )}
          <form className="space-y-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wide text-slate-500">Full name (sign-up only)</label>
              <input name="name" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]" />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wide text-slate-500">Work email</label>
              <input name="email" type="email" required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]" />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wide text-slate-500">Password</label>
              <input name="password" type="password" required minLength={6} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]" />
            </div>
            <div className="flex gap-2 pt-2">
              <button formAction={login} className="flex-1 rounded-lg bg-[#16a9c7] px-4 py-2 font-semibold text-white hover:brightness-110">Sign in</button>
              <button formAction={signup} className="flex-1 rounded-lg border border-slate-300 px-4 py-2 font-semibold text-[#1b2c46] hover:border-[#16a9c7]">Create account</button>
            </div>
          </form>
          <p className="mt-5 text-center text-xs text-slate-400">© 2026 Karven Soft · karvensoft.com · operated by MICE&amp;Travel</p>
        </div>
      </div>
    </main>
  );
}
