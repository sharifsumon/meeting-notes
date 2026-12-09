"use server";

import { redirect } from "next/navigation";
import { signInAdmin, signOutAdmin } from "@/lib/admin-auth";

export type SignInState = { error: string; username: string } | null;

export async function adminSignIn(_prev: SignInState, form: FormData): Promise<SignInState> {
  const username = String(form.get("username") ?? "");
  const result = await signInAdmin(username, String(form.get("password") ?? ""));
  // The user ID is sent back so the form keeps it after React clears the fields.
  if (!result.ok) return { error: result.error, username };
  redirect("/admin");
}

export async function adminSignOut() {
  await signOutAdmin();
  redirect("/admin/login");
}
