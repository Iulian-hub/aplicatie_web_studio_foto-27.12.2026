import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Autentificare studio — Foto-Video Studio" },
    { name: "description", content: "Autentificare securizată pentru echipa Foto-Video Studio." },
    { name: "robots", content: "noindex" },
  ] }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function routeByRole() {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw new Error("Sesiunea nu a putut fi verificată.");
    const { data: adminRole, error: adminError } = await supabase.rpc("has_role", { _user_id: data.user.id, _role: "admin" });
    if (!adminError && adminRole === true) { navigate({ to: "/admin", replace: true }); return; }
    const { data: partnerRole, error: partnerError } = await (supabase as any).rpc("has_role", { _user_id: data.user.id, _role: "partner" });
    if (!partnerError && partnerRole === true) { navigate({ to: "/partner", replace: true }); return; }
    await supabase.auth.signOut();
    throw new Error("Contul nu are un rol autorizat în aplicație. Contactează administratorul.");
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) void routeByRole().catch((e) => toast.error(e instanceof Error ? e.message : "Acces neautorizat."));
    });
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await routeByRole();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Autentificarea a eșuat.");
    } finally { setBusy(false); }
  }

  return <main className="flex min-h-screen items-center justify-center px-6">
    <section className="w-full max-w-sm rounded-3xl border border-border/70 bg-card p-7 sm:p-9">
      <Link to="/" className="wordmark block text-center text-sm">TehnoBootStudio</Link>
      <h1 className="mt-10 text-center text-sm uppercase tracking-[0.2em] text-muted-foreground">Autentificare</h1>
      <form onSubmit={onSubmit} className="mt-8 space-y-4">
        <div className="space-y-2"><Label htmlFor="email">E-mail</Label><Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor="password">Parolă</Label><Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        <Button type="submit" className="w-full" disabled={busy}>{busy ? "Se verifică…" : "Autentificare"}</Button>
      </form>
      <p className="mt-6 text-center text-xs text-muted-foreground">Partener comercial? <Link to="/partner/login" className="underline underline-offset-4">Intră în portalul partenerilor</Link>.</p>
    </section>
  </main>;
}
