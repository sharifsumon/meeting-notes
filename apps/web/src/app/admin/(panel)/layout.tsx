import { Logo } from "@/components/ui";
import { requireAdmin } from "@/lib/admin-auth";
import { adminSignOut } from "../actions";

export const metadata = { title: "Admin · MinuteFlow", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="min-h-screen bg-page">
      <header className="flex items-center gap-2.5 border-b border-line bg-white px-4 py-3.5 md:px-8">
        <Logo />
        <span className="text-[19px] font-extrabold tracking-[-0.02em]">MinuteFlow admin</span>
        <form action={adminSignOut} className="ml-auto">
          <button type="submit" className="min-h-10 rounded-[10px] border border-line px-4 text-sm font-medium hover:bg-page">
            Sign out
          </button>
        </form>
      </header>
      <div className="mx-auto flex w-full max-w-[1120px] flex-col">{children}</div>
    </div>
  );
}
