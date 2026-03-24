import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import {
  Crosshair, Star, Zap, LayoutDashboard, ShieldAlert, ListFilter, Map,
  ClipboardCheck, Calculator, BarChart2, Package, Kanban, Bookmark,
  DollarSign, Bell, Settings, ChevronLeft, ChevronRight, Menu, X, FileBarChart,
  Calendar, Sun, Moon,
} from "lucide-react";
import { useThemeContext } from "@/contexts/theme-context";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  accent?: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "HUNT",
    items: [
      { label: "Lead Hunter",    href: "/",           icon: Crosshair },
      { label: "Classic Hunter", href: "/classics",   icon: Star },
      { label: "Quick Scan",     href: "/quick-scan",   icon: Zap },
      { label: "Field Report",    href: "/field-report",     icon: FileBarChart },
      { label: "Auction Sessions", href: "/auction-sessions", icon: Calendar },
    ],
  },
  {
    label: "INTELLIGENCE",
    items: [
      { label: "Dashboard",      href: "/dashboard", icon: LayoutDashboard },
      { label: "Command Center", href: "/sentinel",  icon: ShieldAlert },
      { label: "Triage",         href: "/triage",    icon: ListFilter },
      { label: "Lead Map",       href: "/map",       icon: Map },
    ],
  },
  {
    label: "VALUATION",
    items: [
      { label: "Appraisal Tool",   href: "/appraisal",        icon: ClipboardCheck },
      { label: "Classic Valuator", href: "/classic-valuator", icon: Calculator },
      { label: "MMR Calibration",  href: "/calibration",      icon: BarChart2 },
      { label: "Auction Intel",     href: "/auction",          icon: Package },
    ],
  },
  {
    label: "PIPELINE",
    items: [
      { label: "Pipeline",          href: "/pipeline",          icon: Kanban },
      { label: "Saved Appraisals",  href: "/saved-appraisals",  icon: Bookmark },
      { label: "Sell",              href: "/sell",              icon: DollarSign },
    ],
  },
  {
    label: "ALERTS",
    items: [
      { label: "Watchlist Alerts", href: "/watchlist", icon: Bell },
    ],
  },
];

function NavLink({
  item,
  collapsed,
  active,
  onClick,
}: {
  item: NavItem;
  collapsed: boolean;
  active: boolean;
  onClick?: () => void;
}) {
  const Icon = item.icon;
  const linkContent = (
    <Link
      href={item.href}
      onClick={onClick}
      data-testid={`nav-link-${item.href.replace(/\//g, "-").slice(1) || "home"}`}
      className={`flex items-center gap-2.5 rounded-md transition-colors duration-150 ${
        collapsed ? "px-0 py-2 justify-center w-full" : "px-3 py-2"
      } ${
        active
          ? "bg-primary/15 text-primary border-r-2 border-primary"
          : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
      }`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      {!collapsed && <span className="text-sm font-medium truncate">{item.label}</span>}
    </Link>
  );

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{linkContent}</TooltipTrigger>
        <TooltipContent side="right" className="text-xs">{item.label}</TooltipContent>
      </Tooltip>
    );
  }

  return linkContent;
}

export default function Sidebar() {
  const [location] = useLocation();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem("sidebar_collapsed") === "true"; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const { theme, toggleTheme } = useThemeContext();

  useEffect(() => {
    try { localStorage.setItem("sidebar_collapsed", String(collapsed)); } catch {}
  }, [collapsed]);

  // Close mobile sidebar when route changes
  useEffect(() => { setMobileOpen(false); }, [location]);

  const isActive = (href: string) => {
    if (href === "/") return location === "/";
    return location === href || location.startsWith(href + "/");
  };

  const sidebarContent = (
    <div
      className={`flex flex-col h-full bg-card/80 backdrop-blur border-r border-border transition-all duration-200 ${
        collapsed ? "w-[52px]" : "w-[220px]"
      }`}
    >
      {/* Header */}
      <div className={`flex items-center shrink-0 px-3 py-3 gap-2 ${collapsed ? "justify-center" : "justify-between"}`}>
        {collapsed ? (
          <Crosshair className="w-5 h-5 text-primary" />
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <Crosshair className="w-4 h-4 text-primary shrink-0" />
            <span className="text-sm font-bold tracking-wide text-primary truncate">LEAD HUNTER</span>
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 shrink-0"
          onClick={() => setCollapsed(c => !c)}
          data-testid="button-toggle-sidebar"
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </Button>
      </div>

      <div className="border-b border-border/50 mx-2 mb-1" />

      {/* Nav groups */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden py-1 px-2 space-y-0.5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            {!collapsed && (
              <div className="px-3 pb-1 pt-3 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                {group.label}
              </div>
            )}
            {collapsed && <div className="pt-2" />}
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.href}
                  item={item}
                  collapsed={collapsed}
                  active={isActive(item.href)}
                  onClick={() => setMobileOpen(false)}
                />
              ))}
            </div>
          </div>
        ))}

        <div className="flex-1" />
      </div>

      {/* Footer — Settings + version */}
      <div className="shrink-0 px-2 pb-3 pt-1 border-t border-border/50 mt-1">
        <button
          onClick={toggleTheme}
          data-testid="button-toggle-theme"
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors hover:bg-muted/40 text-muted-foreground hover:text-foreground"
          title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
        >
          {theme === "dark"
            ? <Sun className="w-4 h-4 shrink-0 text-amber-400" />
            : <Moon className="w-4 h-4 shrink-0 text-blue-400" />
          }
          {!collapsed && (
            <span className="text-sm">{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
          )}
        </button>
        <NavLink
          item={{ label: "Settings", href: "/settings", icon: Settings }}
          collapsed={collapsed}
          active={isActive("/settings")}
          onClick={() => setMobileOpen(false)}
        />
        {!collapsed && (
          <div className="px-3 pt-2 text-[10px] text-muted-foreground/50">v2.0</div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar — always visible on lg+ */}
      <div className="hidden lg:flex h-screen flex-col shrink-0">
        {sidebarContent}
      </div>

      {/* Mobile hamburger button — hidden when sidebar is open */}
      {!mobileOpen && (
        <button
          className="lg:hidden fixed top-2.5 left-2.5 z-[200] bg-primary text-primary-foreground rounded-lg p-2 shadow-lg active:scale-95 transition-transform"
          onClick={() => setMobileOpen(true)}
          data-testid="button-mobile-menu"
        >
          <Menu className="w-5 h-5" />
        </button>
      )}

      {/* Mobile overlay sidebar */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          {/* Sidebar panel */}
          <div className="relative z-10 h-full flex flex-col w-[220px]">
            <div className="flex flex-col h-full bg-card/95 border-r border-border">
              {/* Mobile header */}
              <div className="flex items-center justify-between px-3 py-3">
                <div className="flex items-center gap-2">
                  <Crosshair className="w-4 h-4 text-primary" />
                  <span className="text-sm font-bold tracking-wide text-primary">LEAD HUNTER</span>
                </div>
                <button onClick={() => setMobileOpen(false)} className="p-1 rounded hover:bg-muted/50">
                  <X className="w-4 h-4 text-muted-foreground" />
                </button>
              </div>
              <div className="border-b border-border/50 mx-2 mb-1" />
              <div className="flex-1 overflow-y-auto px-2 py-1 space-y-0.5">
                {NAV_GROUPS.map((group) => (
                  <div key={group.label}>
                    <div className="px-3 pb-1 pt-3 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                      {group.label}
                    </div>
                    <div className="space-y-0.5">
                      {group.items.map((item) => (
                        <NavLink
                          key={item.href}
                          item={item}
                          collapsed={false}
                          active={isActive(item.href)}
                          onClick={() => setMobileOpen(false)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="shrink-0 px-2 pb-3 pt-1 border-t border-border/50 mt-1">
                <NavLink
                  item={{ label: "Settings", href: "/settings", icon: Settings }}
                  collapsed={false}
                  active={isActive("/settings")}
                  onClick={() => setMobileOpen(false)}
                />
                <div className="px-3 pt-2 text-[10px] text-muted-foreground/50">v2.0</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
