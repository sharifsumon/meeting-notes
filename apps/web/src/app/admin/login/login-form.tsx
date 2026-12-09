"use client";

import { useActionState } from "react";
import { adminSignIn } from "../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(adminSignIn, null);
  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        User ID
        <span className="field">
          <input name="username" autoComplete="username" defaultValue={state?.username} required autoFocus={!state} />
        </span>
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Password
        <span className="field">
          <input name="password" type="password" autoComplete="current-password" required autoFocus={Boolean(state)} />
        </span>
      </label>
      {state?.error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-[10px] bg-accent px-4 text-[15px] font-semibold text-white hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
