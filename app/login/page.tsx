"use client";

import { useState } from "react";
import Image from "next/image";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema, LoginInput } from "@/lib/validations";
import { Loader2, Eye, EyeOff, ArrowRight, AlertCircle, Info } from "lucide-react";
import LoginIllustration from "@/components/auth/LoginIllustration";
import { cn } from "@/lib/utils";

const ROLE_HOME: Record<string, string> = {
  ADMIN: "/admin/dashboard",
  COUNSELLOR: "/counsellor/dashboard",
  TEACHER: "/teacher/dashboard",
};

export default function LoginPage() {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [forgot, setForgot] = useState(false);

  const { register, handleSubmit, formState: { errors } } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  async function onSubmit(data: LoginInput) {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok) { setError(json.error || "Login failed"); return; }
      window.location.href = ROLE_HOME[json.user.role] ?? "/reception/dashboard";
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const field =
    "w-full h-12 rounded-xl border border-transparent bg-[#f3f5fb] px-4 text-[15px] text-gray-900 placeholder:text-gray-400 outline-none transition-all " +
    "hover:bg-[#eef1f9] focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10";

  return (
    <div className="min-h-screen bg-[radial-gradient(70rem_40rem_at_0%_0%,#e7e9ff_0%,transparent_60%),radial-gradient(60rem_40rem_at_100%_100%,#ffe4ec_0%,transparent_55%)] bg-[#f6f6fb] lg:flex lg:items-center lg:justify-center lg:p-8">
      <div className="relative w-full lg:max-w-[1080px] lg:min-h-[620px] lg:rounded-[32px] lg:bg-white lg:shadow-[0_30px_80px_-20px_rgba(49,46,129,0.25)] lg:ring-1 lg:ring-black/[0.03] overflow-hidden lg:grid lg:grid-cols-[1fr_1.1fr]">

        {/* Illustration: top banner on mobile, curved right panel on desktop */}
        <LoginIllustration className="h-[38vh] min-h-[260px] lg:hidden" />
        <div className="hidden lg:block lg:order-2 relative">
          <LoginIllustration className="absolute inset-0 [clip-path:ellipse(92%_100%_at_100%_50%)]" />
        </div>

        {/* Form */}
        <div className="relative -mt-8 lg:mt-0 rounded-t-[28px] lg:rounded-none bg-white px-6 sm:px-10 lg:px-14 pt-8 pb-10 lg:py-12 flex flex-col">
          <div className="w-full max-w-[380px] mx-auto lg:mx-0">
            <Image src="/logo.png" alt="Global Gate Educational Consultancy" width={150} height={50} priority className="h-12 w-auto object-contain" />
          </div>

          <div className="flex-1 flex items-center">
            <div className="w-full max-w-[380px] mx-auto lg:mx-0 py-8 animate-in fade-in slide-in-from-bottom-2 duration-500">
              <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-gray-900">Sign in to your account</h1>
              <p className="mt-2 text-[15px] text-gray-500">Welcome back — let&apos;s pick up where you left off.</p>

              <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-5" noValidate>
                <div className="space-y-1.5">
                  <label htmlFor="email" className="text-[13px] font-semibold text-gray-800">Email</label>
                  <input
                    id="email"
                    type="email"
                    placeholder="Enter your email"
                    autoComplete="email"
                    autoFocus
                    className={cn(field, errors.email && "border-red-300 bg-red-50/40")}
                    {...register("email")}
                  />
                  {errors.email && <p className="text-xs text-red-500">{errors.email.message}</p>}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="password" className="text-[13px] font-semibold text-gray-800">Password</label>
                    <button type="button" onClick={() => setForgot((v) => !v)} className="text-[13px] font-medium text-indigo-600 hover:text-indigo-700">
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className={cn(field, "pr-12", errors.password && "border-red-300 bg-red-50/40")}
                      {...register("password")}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-200/60 transition-colors"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {errors.password && <p className="text-xs text-red-500">{errors.password.message}</p>}
                  {forgot && (
                    <p className="flex items-start gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-700 animate-in fade-in duration-200">
                      <Info size={14} className="mt-px flex-shrink-0" />
                      Ask your admin to reset it from the Users page.
                    </p>
                  )}
                </div>

                {error && (
                  <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-100 bg-red-50 px-3.5 py-3 text-sm text-red-700 animate-in fade-in duration-200">
                    <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="group w-full h-12 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-[15px] font-semibold shadow-[0_10px_30px_-10px_rgba(79,70,229,0.7)] hover:brightness-110 active:scale-[0.99] disabled:opacity-70 transition-all flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <><Loader2 size={17} className="animate-spin" />Signing in…</>
                  ) : (
                    <>Sign in<ArrowRight size={17} className="transition-transform group-hover:translate-x-0.5" /></>
                  )}
                </button>
              </form>

              <p className="mt-6 text-[13px] text-gray-500">
                New staff member? <span className="font-medium text-indigo-600">Ask your admin for an account.</span>
              </p>
            </div>
          </div>

          <p className="w-full max-w-[380px] mx-auto lg:mx-0 text-xs text-gray-400">© {new Date().getFullYear()} Global Gate Educational Consultancy Pvt. Ltd.</p>
        </div>
      </div>
    </div>
  );
}
