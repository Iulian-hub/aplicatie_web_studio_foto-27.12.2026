import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import type { ReactNode } from "react";
import { getStudioBranding } from "@/lib/admin.functions";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { LayoutDashboard, Images, Upload, LogOut, Package, Gauge, FileText, Camera, Users, Wallet, Inbox, Ticket, Contact, ReceiptText } from "lucide-react";

const nav = [
  { to: "/admin", label: "Prezentare", icon: LayoutDashboard },
  { to: "/admin/clients", label: "Galerii", icon: Images },
  { to: "/admin/crm", label: "Relații clienți", icon: Contact },
  { to: "/admin/payments", label: "Adeverințe de plată", icon: ReceiptText },
  { to: "/admin/upload", label: "Încărcare", icon: Upload },
  { to: "/admin/portfolio", label: "Portofoliu", icon: Camera },
  { to: "/admin/partners", label: "Parteneri", icon: Users },
  { to: "/admin/commissions", label: "Comisioane", icon: Wallet },
  { to: "/admin/inquiries", label: "Solicitări", icon: Inbox },
  { to: "/admin/packages", label: "Pachete", icon: Package },
  { to: "/admin/promotions", label: "Coduri promo", icon: Ticket },
  { to: "/admin/quotes", label: "Oferte", icon: FileText },
  { to: "/admin/capacity", label: "Capacitate", icon: Gauge },
] as const;

export function AdminShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchBranding = useServerFn(getStudioBranding);
  const { data: branding } = useQuery({
    queryKey: ["studio-branding"],
    queryFn: () => fetchBranding(),
    staleTime: 60_000,
  });

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-5 sm:px-8">
          <Link to="/admin" className="group flex min-w-0 shrink-0 items-center gap-3">
            {branding?.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt=""
                className="size-8 rounded-full object-contain"
              />
            ) : (
              <span className="grid size-8 place-items-center rounded-full border border-border bg-card text-[10px] font-medium tracking-[0.12em] transition-transform group-hover:scale-105">
                FV
              </span>
            )}
            <span className="wordmark max-w-[180px] truncate text-sm">
              {branding?.studioName ?? "Foto-Video Studio"}
            </span>
          </Link>

          <nav className="hidden flex-1 items-center gap-1 md:flex">
            {nav.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  activeOptions={{ exact: item.to === "/admin" }}
                  className="group inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium text-muted-foreground transition-all hover:bg-accent hover:text-foreground [&.active]:bg-foreground [&.active]:text-background"
                >
                  <Icon className="size-3.5 opacity-70 transition-opacity group-hover:opacity-100" strokeWidth={1.7} />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-1.5">
            <ThemeToggle />
            <Button type="button" variant="ghost" size="sm" onClick={signOut} className="h-9 gap-2 rounded-full px-3 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">
              <LogOut className="size-3.5" strokeWidth={1.7} />
              <span className="hidden sm:inline">Deconectare</span>
            </Button>
          </div>
        </div>
        <nav className="border-t border-border/50 px-5 py-2 md:hidden">
          <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto">
            {nav.map((item) => {
              const Icon = item.icon;
              return <Link key={item.to} to={item.to} activeOptions={{ exact: item.to === "/admin" }} className="inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-medium text-muted-foreground [&.active]:bg-foreground [&.active]:text-background"><Icon className="size-3" />{item.label}</Link>;
            })}
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">{children}</main>
    </div>
  );
}

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-9 flex flex-col gap-2 border-b border-border/70 pb-7 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.24em] text-muted-foreground">Spațiul studioului</p>
        <h1 className="font-serif text-4xl font-light tracking-[-0.02em] sm:text-5xl">{title}</h1>
        {subtitle ? <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{subtitle}</p> : null}
      </div>
    </div>
  );
}
