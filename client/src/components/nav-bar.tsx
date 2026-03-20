import { Link, useLocation } from "wouter";
import { useState } from "react";
import {
  Crosshair, Star, LayoutDashboard, LayoutGrid, ShieldAlert,
  Car, Gavel, ScanLine, AlertTriangle, Tag, Settings, Menu, X, Sparkles, MapPin, Bell, BarChart2,
} from "lucide-react";

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  external?: boolean;
  accent?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Lead Hunter",    href: "/",                 icon: Crosshair },
  { label: "Classics",       href: "/classics",         icon: Star },
  { label: "Dashboard",      href: "/dashboard",        icon: LayoutDashboard },
  { label: "Pipeline",       href: "/pipeline",         icon: LayoutGrid },
  { label: "Sentinel",       href: "/sentinel",         icon: ShieldAlert },
  { label: "Appraisal",      href: "/appraisal",        icon: Car },
  { label: "Classic Val",    href: "/classic-valuator", icon: Gavel },
  { label: "Quick Scan",     href: "/quick-scan",       icon: ScanLine },
  { label: "Triage",         href: "/triage",           icon: AlertTriangle, accent: "text-yellow-400" },
  { label: "Lead Map",       href: "/map",              icon: MapPin,        accent: "text-cyan-400" },
  { label: "Sell Page",      href: "/sell",             icon: Tag },
  { label: "Sell Wizard",    href: "/sell_wizard.html", icon: Sparkles, external: true, accent: "text-orange-400" },
  { label: "Alerts",         href: "/watchlist",        icon: Bell,          accent: "text-orange-300" },
  { label: "Calibration",    href: "/calibration",      icon: BarChart2,     accent: "text-violet-400" },
  { label: "Auction Import", href: "/auction",          icon: Gavel,         accent: "text-amber-400" },
];

export default function NavBar() {
  const [location] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === "/") return location === "/";
    return location.startsWith(href);
  };

  const linkClass = (href: string, accent?: string) =>
    `flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap cursor-pointer select-none ${
      isActive(href)
        ? "bg-orange-500/15 text-orange-400"
        : `${accent ?? "text-muted-foreground"} hover:text-foreground hover:bg-muted/50`
    }`;

  const mobileLinkClass = (href: string, accent?: string) =>
    `flex flex-col items-center gap-1 py-3 px-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer select-none ${
      isActive(href)
        ? "bg-orange-500/15 text-orange-400"
        : `${accent ?? "text-muted-foreground"} hover:text-foreground hover:bg-muted/40`
    }`;

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80" data-testid="nav-bar">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 h-14 flex items-center gap-3">

        {/* ── Logo ── */}
        <Link href="/">
          <span className="flex items-center gap-0.5 shrink-0 cursor-pointer" data-testid="nav-logo">
            <span className="text-[17px] font-black tracking-tight text-orange-400">FL</span>
            <span className="text-[17px] font-black tracking-tight">Carbuys</span>
          </span>
        </Link>

        {/* ── Desktop nav links ── */}
        <div className="hidden lg:flex items-center gap-0.5 flex-1 overflow-x-auto no-scrollbar">
          {NAV_ITEMS.map((item) =>
            item.external ? (
              <a
                key={item.href}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass(item.href, item.accent)}
                data-testid={`nav-link-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
              >
                <item.icon className="w-3.5 h-3.5 shrink-0" />
                {item.label}
              </a>
            ) : (
              <Link key={item.href} href={item.href}>
                <span
                  className={linkClass(item.href, item.accent)}
                  data-testid={`nav-link-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
                >
                  <item.icon className="w-3.5 h-3.5 shrink-0" />
                  {item.label}
                </span>
              </Link>
            )
          )}
        </div>

        {/* ── Right side: Settings + Hamburger ── */}
        <div className="ml-auto flex items-center gap-1 shrink-0">
          <Link href="/settings">
            <span
              className={`hidden lg:flex p-2 rounded-md transition-colors cursor-pointer ${isActive("/settings") ? "bg-orange-500/15 text-orange-400" : "text-muted-foreground hover:text-foreground hover:bg-muted/50"}`}
              data-testid="nav-link-settings"
            >
              <Settings className="w-4 h-4" />
            </span>
          </Link>
          <button
            className="lg:hidden p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle navigation menu"
            data-testid="nav-hamburger"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* ── Mobile dropdown ── */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-border bg-background/98 px-3 pt-3 pb-4" data-testid="nav-mobile-menu">
          <div className="grid grid-cols-4 gap-1">
            {NAV_ITEMS.map((item) =>
              item.external ? (
                <a
                  key={item.href}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileOpen(false)}
                  className={mobileLinkClass(item.href, item.accent)}
                  data-testid={`nav-mobile-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
                >
                  <item.icon className="w-5 h-5 shrink-0" />
                  {item.label}
                </a>
              ) : (
                <Link key={item.href} href={item.href}>
                  <span
                    onClick={() => setMobileOpen(false)}
                    className={mobileLinkClass(item.href, item.accent)}
                    data-testid={`nav-mobile-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
                  >
                    <item.icon className="w-5 h-5 shrink-0" />
                    {item.label}
                  </span>
                </Link>
              )
            )}
            <Link href="/settings">
              <span
                onClick={() => setMobileOpen(false)}
                className={mobileLinkClass("/settings")}
                data-testid="nav-mobile-settings"
              >
                <Settings className="w-5 h-5 shrink-0" />
                Settings
              </span>
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
}
