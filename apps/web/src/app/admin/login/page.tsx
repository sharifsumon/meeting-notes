import { redirect } from "next/navigation";
import { Logo } from "@/components/ui";
import { adminLoginConfigured, isAdminSignedIn } from "@/lib/admin-auth";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin sign-in · MinuteFlow", robots: { index: false } };

export default async function AdminLoginPage() {
  if (await isAdminSignedIn()) redirect("/admin");
  return (
    <main className="flex min-h-screen items-center justify-center bg-page px-4">
      <div className="card w-full max-w-[380px] px-6 py-7">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="text-[19px] font-extrabold tracking-[-0.02em]">MinuteFlow admin</span>
        </div>
        {adminLoginConfigured() ? (
          <LoginForm />
        ) : (
          <p className="mt-5 text-sm text-muted">
            Admin sign-in isn&apos;t set up yet. Add ADMIN_USERNAME and ADMIN_PASSWORD_HASH to the server&apos;s env file and restart the web app.
          </p>
        )}
      </div>
    </main>
  );
}
