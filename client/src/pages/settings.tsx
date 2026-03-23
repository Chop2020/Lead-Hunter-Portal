import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  Settings as SettingsIcon,
  Save,
  Link2,
  ArrowLeft,
  Loader2,
  CheckCircle2,
  MessageSquare,
  Phone,
  Building2,
  Plus,
  Trash2,
  Edit,
  X,
  RadioTower,
  Wrench,
  TrendingUp,
  Sun,
  Moon,
} from "lucide-react";
import { useThemeContext } from "@/contexts/theme-context";
import { Link } from "wouter";

interface DealerProfile {
  id: number;
  businessName: string;
  licenseNumber: string;
  taxId: string;
  address: string;
  contactPhone: string | null;
  isActive: boolean;
  createdAt: string;
}

export default function Settings() {
  const { toast } = useToast();
  const { theme, setTheme } = useThemeContext();
  const [vinDecoderUrl, setVinDecoderUrl] = useState("");
  const [smsTemplate, setSmsTemplate] = useState("Hi, I saw your listing for {title}. Is it still available? I'm interested in purchasing.");

  const [showDealerForm, setShowDealerForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [dpName, setDpName] = useState("");
  const [dpLicense, setDpLicense] = useState("");
  const [dpTaxId, setDpTaxId] = useState("");
  const [dpAddress, setDpAddress] = useState("");
  const [dpPhone, setDpPhone] = useState("");

  const [deductPaint, setDeductPaint] = useState("250");
  const [deductTires, setDeductTires] = useState("800");
  const [deductDetail, setDeductDetail] = useState("150");
  const [deductMechanical, setDeductMechanical] = useState("1000");
  const [deductTitle, setDeductTitle] = useState("500");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpFrom, setSmtpFrom] = useState("");
  const [targetProfit, setTargetProfit] = useState("2500");
  const [minGap, setMinGap] = useState("3000");
  const [scrapPricePerTon, setScrapPricePerTon] = useState("210");
  const [hqZip, setHqZip] = useState("33838");

  const { data: vinDecoderSetting, isLoading } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "vin_decoder_webhook_url"],
  });

  const { data: smsTemplateSetting } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "sms_template"],
  });

  const { data: deductPaintSetting } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "deduction_paint_panel"],
  });
  const { data: deductTiresSetting } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "deduction_tires"],
  });
  const { data: deductDetailSetting } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "deduction_detail"],
  });
  const { data: deductMechanicalSetting } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "deduction_mechanical"],
  });
  const { data: deductTitleSetting } = useQuery<{ key: string; value: string | null }>({ queryKey: ["/api/settings", "deduction_title"] });
  const { data: smtpHostSetting } = useQuery<{ key: string; value: string | null }>({ queryKey: ["/api/settings", "smtp_host"] });
  const { data: smtpPortSetting } = useQuery<{ key: string; value: string | null }>({ queryKey: ["/api/settings", "smtp_port"] });
  const { data: smtpUserSetting } = useQuery<{ key: string; value: string | null }>({ queryKey: ["/api/settings", "smtp_user"] });
  const { data: smtpPassSetting } = useQuery<{ key: string; value: string | null }>({ queryKey: ["/api/settings", "smtp_pass"] });
  const { data: smtpFromSetting } = useQuery<{ key: string; value: string | null }>({ queryKey: ["/api/settings", "smtp_from"] });
  const { data: targetProfitSetting } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "target_profit_spread"],
  });
  const { data: minGapSetting } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "min_gap"],
  });
  const { data: scrapPricePerTonSetting } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "scrap_price_per_ton"],
  });
  const { data: hqZipSetting } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "headquarters_zip"],
  });

  const { data: dealerProfiles } = useQuery<DealerProfile[]>({
    queryKey: ["/api/dealer-profiles"],
  });

  useEffect(() => {
    if (vinDecoderSetting?.value) setVinDecoderUrl(vinDecoderSetting.value);
  }, [vinDecoderSetting]);

  useEffect(() => {
    if (smsTemplateSetting?.value) setSmsTemplate(smsTemplateSetting.value);
  }, [smsTemplateSetting]);

  useEffect(() => { if (deductPaintSetting?.value) setDeductPaint(deductPaintSetting.value); }, [deductPaintSetting]);
  useEffect(() => { if (deductTiresSetting?.value) setDeductTires(deductTiresSetting.value); }, [deductTiresSetting]);
  useEffect(() => { if (deductDetailSetting?.value) setDeductDetail(deductDetailSetting.value); }, [deductDetailSetting]);
  useEffect(() => { if (deductMechanicalSetting?.value) setDeductMechanical(deductMechanicalSetting.value); }, [deductMechanicalSetting]);
  useEffect(() => { if (deductTitleSetting?.value) setDeductTitle(deductTitleSetting.value); }, [deductTitleSetting]);
  useEffect(() => { if (smtpHostSetting?.value) setSmtpHost(smtpHostSetting.value); }, [smtpHostSetting]);
  useEffect(() => { if (smtpPortSetting?.value) setSmtpPort(smtpPortSetting.value); }, [smtpPortSetting]);
  useEffect(() => { if (smtpUserSetting?.value) setSmtpUser(smtpUserSetting.value); }, [smtpUserSetting]);
  useEffect(() => { if (smtpPassSetting?.value) setSmtpPass(smtpPassSetting.value); }, [smtpPassSetting]);
  useEffect(() => { if (smtpFromSetting?.value) setSmtpFrom(smtpFromSetting.value); }, [smtpFromSetting]);
  useEffect(() => { if (targetProfitSetting?.value) setTargetProfit(targetProfitSetting.value); }, [targetProfitSetting]);
  useEffect(() => { if (minGapSetting?.value) setMinGap(minGapSetting.value); }, [minGapSetting]);
  useEffect(() => { if (scrapPricePerTonSetting?.value) setScrapPricePerTon(scrapPricePerTonSetting.value); }, [scrapPricePerTonSetting]);
  useEffect(() => { if (hqZipSetting?.value) setHqZip(hqZipSetting.value); }, [hqZipSetting]);

  const saveMutation = useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) => {
      await apiRequest("PUT", `/api/settings/${key}`, { value });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
      toast({ title: "Saved", description: "Settings updated successfully." });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const createProfileMutation = useMutation({
    mutationFn: async (data: { businessName: string; licenseNumber: string; taxId: string; address: string; contactPhone: string; isActive: boolean }) => {
      const res = await apiRequest("POST", "/api/dealer-profiles", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/dealer-profiles"] });
      resetForm();
      toast({ title: "Profile Created", description: "Dealer profile saved." });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: async ({ id, ...data }: { id: number; businessName: string; licenseNumber: string; taxId: string; address: string; contactPhone: string }) => {
      const res = await apiRequest("PUT", `/api/dealer-profiles/${id}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/dealer-profiles"] });
      resetForm();
      toast({ title: "Profile Updated", description: "Dealer profile updated." });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const activateMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("PUT", `/api/dealer-profiles/${id}/activate`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/dealer-profiles"] });
      toast({ title: "Active Profile Set", description: "This dealer is now the active profile for paperwork." });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/dealer-profiles/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/dealer-profiles"] });
      toast({ title: "Deleted", description: "Dealer profile removed." });
    },
  });

  const resetForm = () => {
    setShowDealerForm(false);
    setEditingId(null);
    setDpName("");
    setDpLicense("");
    setDpTaxId("");
    setDpAddress("");
    setDpPhone("");
  };

  const handleEditProfile = (p: DealerProfile) => {
    setEditingId(p.id);
    setDpName(p.businessName);
    setDpLicense(p.licenseNumber);
    setDpTaxId(p.taxId);
    setDpAddress(p.address);
    setDpPhone(p.contactPhone || "");
    setShowDealerForm(true);
  };

  const handleSaveProfile = () => {
    if (!dpName || !dpLicense || !dpTaxId || !dpAddress) {
      toast({ title: "Missing Fields", description: "Business Name, License #, Tax ID, and Address are required.", variant: "destructive" });
      return;
    }
    if (editingId) {
      updateProfileMutation.mutate({ id: editingId, businessName: dpName, licenseNumber: dpLicense, taxId: dpTaxId, address: dpAddress, contactPhone: dpPhone });
    } else {
      const isFirst = !dealerProfiles || dealerProfiles.length === 0;
      createProfileMutation.mutate({ businessName: dpName, licenseNumber: dpLicense, taxId: dpTaxId, address: dpAddress, contactPhone: dpPhone, isActive: isFirst });
    }
  };

  const handleSave = () => {
    saveMutation.mutate({ key: "vin_decoder_webhook_url", value: vinDecoderUrl.trim() || "" });
  };

  const handleSaveDeductions = async () => {
    const entries = [
      { key: "deduction_paint_panel", value: deductPaint || "250" },
      { key: "deduction_tires", value: deductTires || "800" },
      { key: "deduction_detail", value: deductDetail || "150" },
      { key: "deduction_mechanical", value: deductMechanical || "1000" },
      { key: "deduction_title", value: deductTitle || "500" },
      { key: "smtp_host", value: smtpHost },
      { key: "smtp_port", value: smtpPort || "587" },
      { key: "smtp_user", value: smtpUser },
      { key: "smtp_pass", value: smtpPass },
      { key: "smtp_from", value: smtpFrom },
      { key: "target_profit_spread", value: targetProfit || "2500" },
      { key: "min_gap", value: minGap || "3000" },
      { key: "scrap_price_per_ton", value: scrapPricePerTon || "210" },
      { key: "headquarters_zip", value: hqZip || "33838" },
    ];
    for (const entry of entries) {
      await apiRequest("PUT", `/api/settings/${entry.key}`, { value: entry.value });
    }
    queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
    toast({ title: "Saved", description: "Deduction settings updated." });
  };

  return (
    <div className="h-full bg-background overflow-y-auto">
      <div className="max-w-2xl mx-auto px-3 sm:px-4 py-4 sm:py-8 space-y-6">
        <div className="flex items-center gap-4">
          <Link href="/">
            <Button size="icon" variant="ghost" data-testid="button-back-home">
              <ArrowLeft className="w-4 h-4" />
            </Button>
          </Link>
          <div className="space-y-1">
            <h1 data-testid="text-settings-title" className="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-2">
              <SettingsIcon className="w-6 h-6 text-primary" />
              Settings
            </h1>
            <p className="text-sm text-muted-foreground">
              Configure scraping, integrations, and dealer profiles
            </p>
          </div>
        </div>

        {/* Appearance */}
        <Card>
          <div className="p-4 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-medium flex items-center gap-2">
                <Sun className="w-4 h-4 text-amber-400" />
                Appearance
              </h2>
              <p className="text-sm text-muted-foreground">
                Light mode is recommended for outdoor use in bright sunlight. Dark mode is easier on the eyes indoors and at night.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                data-testid="button-theme-light"
                onClick={() => setTheme("light")}
                className={`flex flex-col items-center gap-3 p-4 rounded-xl border-2 transition-all ${
                  theme === "light"
                    ? "border-primary bg-primary/10"
                    : "border-border hover:border-primary/40"
                }`}
              >
                <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                  theme === "light" ? "bg-amber-100 text-amber-600" : "bg-muted text-muted-foreground"
                }`}>
                  <Sun className="w-6 h-6" />
                </div>
                <div className="text-center">
                  <div className={`text-sm font-bold ${theme === "light" ? "text-primary" : "text-muted-foreground"}`}>
                    Light Mode
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">Best for outdoors</div>
                </div>
                {theme === "light" && <div className="text-[10px] text-primary font-bold">✓ Active</div>}
              </button>

              <button
                data-testid="button-theme-dark"
                onClick={() => setTheme("dark")}
                className={`flex flex-col items-center gap-3 p-4 rounded-xl border-2 transition-all ${
                  theme === "dark"
                    ? "border-primary bg-primary/10"
                    : "border-border hover:border-primary/40"
                }`}
              >
                <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                  theme === "dark" ? "bg-blue-900/50 text-blue-300" : "bg-muted text-muted-foreground"
                }`}>
                  <Moon className="w-6 h-6" />
                </div>
                <div className="text-center">
                  <div className={`text-sm font-bold ${theme === "dark" ? "text-primary" : "text-muted-foreground"}`}>
                    Dark Mode
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">Best for indoors</div>
                </div>
                {theme === "dark" && <div className="text-[10px] text-primary font-bold">✓ Active</div>}
              </button>
            </div>
          </div>
        </Card>

        <Card className="overflow-visible">
          <div className="p-4 sm:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-medium flex items-center gap-2">
                <Wrench className="w-4 h-4 text-primary" />
                Deduction Manager
              </h2>
              <p className="text-sm text-muted-foreground">
                Standard Central FL reconditioning costs applied in lead valuations and offer calculations.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Paint Panel</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                  <Input
                    data-testid="input-deduct-paint"
                    type="number"
                    min="0"
                    value={deductPaint}
                    onChange={(e) => setDeductPaint(e.target.value)}
                    className="pl-7"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">Default $250</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Set of Tires</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                  <Input
                    data-testid="input-deduct-tires"
                    type="number"
                    min="0"
                    value={deductTires}
                    onChange={(e) => setDeductTires(e.target.value)}
                    className="pl-7"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">Default $800</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Interior Detail</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                  <Input
                    data-testid="input-deduct-detail"
                    type="number"
                    min="0"
                    value={deductDetail}
                    onChange={(e) => setDeductDetail(e.target.value)}
                    className="pl-7"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">Default $150</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Mechanical Flag</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                  <Input
                    data-testid="input-deduct-mechanical"
                    type="number"
                    min="0"
                    value={deductMechanical}
                    onChange={(e) => setDeductMechanical(e.target.value)}
                    className="pl-7"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">Default $1,000</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Title Issue</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                  <Input
                    data-testid="input-deduct-title"
                    type="number"
                    min="0"
                    value={deductTitle}
                    onChange={(e) => setDeductTitle(e.target.value)}
                    className="pl-7"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">Default $500 — salvage, rebuilt, lien, duplicate</p>
              </div>
            </div>

            <div className="space-y-1">
              <h2 className="text-base font-medium flex items-center gap-2 pt-2 border-t border-border">
                <TrendingUp className="w-4 h-4 text-primary" />
                Profit Margin Manager
              </h2>
              <p className="text-sm text-muted-foreground">
                Minimum spread used in the Quick Cash offer formula to protect your margin on every deal.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Target Profit Spread</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                  <Input
                    data-testid="input-target-profit"
                    type="number"
                    min="0"
                    value={targetProfit}
                    onChange={(e) => setTargetProfit(e.target.value)}
                    className="pl-7"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">Default $2,500 — minimum net profit per deal.</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">🔥 Arbitrage MIN_GAP</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                  <Input
                    data-testid="input-min-gap"
                    type="number"
                    min="0"
                    value={minGap}
                    onChange={(e) => setMinGap(e.target.value)}
                    className="pl-7"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">Default $3,000 — spread threshold for 🔥 GOLDEN GAP tag.</p>
              </div>
            </div>

            <div className="rounded-md border border-zinc-500/20 bg-zinc-500/5 px-3 py-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-zinc-400">🔩 ScrapGuard — Live Scrap Feed</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Sets the steel scrap price used to calculate each vehicle's <strong>Scrap Floor</strong>. Your Safe Buy offer is always
                at least $200 above this floor so you're covered for time &amp; towing.
                Formula: <span className="font-mono text-xs">(Curb Weight ÷ 2000) × $/ton = Scrap Floor</span>
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Scrap Price / Ton</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                    <Input
                      data-testid="input-scrap-price-per-ton"
                      type="number"
                      min="0"
                      step="5"
                      value={scrapPricePerTon}
                      onChange={(e) => setScrapPricePerTon(e.target.value)}
                      className="pl-7"
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">Default $210/ton · Check iScrap App for live rates.</p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Zero-Risk Buffer</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">$</span>
                    <Input type="number" value="200" disabled className="pl-7 opacity-50 cursor-not-allowed" />
                  </div>
                  <p className="text-[11px] text-muted-foreground">Fixed $200 above Scrap Floor — covers time &amp; tow.</p>
                </div>
              </div>
            </div>

            <div className="rounded-md border border-emerald-500/20 bg-emerald-500/5 px-3 py-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-emerald-400">📧 Email Delivery — Bill of Sale</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                SMTP credentials for automatically emailing signed Bills of Sale to sellers after purchase.
                Use Gmail App Password or any SMTP provider (Mailgun, SendGrid, etc.).
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">SMTP Host</label>
                  <Input data-testid="input-smtp-host" placeholder="smtp.gmail.com" value={smtpHost} onChange={e => setSmtpHost(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Port</label>
                  <Input data-testid="input-smtp-port" placeholder="587" value={smtpPort} onChange={e => setSmtpPort(e.target.value)} />
                  <p className="text-[11px] text-muted-foreground">587 (TLS) or 465 (SSL)</p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Username / Email</label>
                  <Input data-testid="input-smtp-user" placeholder="you@gmail.com" value={smtpUser} onChange={e => setSmtpUser(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Password / App Password</label>
                  <Input data-testid="input-smtp-pass" type="password" placeholder="••••••••••••••••" value={smtpPass} onChange={e => setSmtpPass(e.target.value)} />
                </div>
                <div className="space-y-1.5 col-span-2">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">From Address (optional)</label>
                  <Input data-testid="input-smtp-from" placeholder="FLCarbuys <deals@flcarbuys.com>" value={smtpFrom} onChange={e => setSmtpFrom(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="rounded-md border border-blue-500/20 bg-blue-500/5 px-3 py-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-blue-400">🚛 Logistics Manager — Pickup Cost Calculator</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Your HQ base location used to estimate towing distance and pickup cost for each lead.
                Formula: <span className="font-mono text-xs">$85 hook-up + (miles × $4.00) + $100 winch fee if Non-Runner</span>
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">HQ Zip Code</label>
                  <Input
                    data-testid="input-hq-zip"
                    type="text"
                    maxLength={5}
                    placeholder="33838"
                    value={hqZip}
                    onChange={(e) => setHqZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                  />
                  <p className="text-[11px] text-muted-foreground">Default 33838 (Dundee, FL)</p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Rate</label>
                  <div className="text-sm text-muted-foreground pt-1 space-y-0.5">
                    <div className="flex justify-between"><span>Hook-up</span><span className="font-mono text-foreground">$85 flat</span></div>
                    <div className="flex justify-between"><span>Per mile</span><span className="font-mono text-foreground">$4.00</span></div>
                    <div className="flex justify-between"><span>Winch (Non-Runner)</span><span className="font-mono text-foreground">+$100</span></div>
                  </div>
                </div>
              </div>
            </div>

            <Button
              data-testid="button-save-deductions"
              onClick={handleSaveDeductions}
              className="w-full"
            >
              <Save className="w-4 h-4" /> Save Deduction & Margin Settings
            </Button>
          </div>
        </Card>

        <Card className="overflow-visible">
          <div className="p-4 sm:p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <h2 className="text-base font-medium flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-primary" />
                  Dealer Profiles
                </h2>
                <p className="text-sm text-muted-foreground">
                  Manage dealer identities for Bill of Sale and Resale Affidavit paperwork.
                </p>
              </div>
              {!showDealerForm && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { resetForm(); setShowDealerForm(true); }}
                  data-testid="button-add-dealer"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add
                </Button>
              )}
            </div>

            {showDealerForm && (
              <div className="space-y-3 p-4 rounded-lg border border-border bg-muted/20" data-testid="dealer-profile-form">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium">{editingId ? "Edit Dealer" : "New Dealer Profile"}</h3>
                  <Button size="icon" variant="ghost" onClick={resetForm} data-testid="button-close-dealer-form">
                    <X className="w-4 h-4" />
                  </Button>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Business Name</label>
                  <Input value={dpName} onChange={(e) => setDpName(e.target.value)} placeholder="ABC Motors LLC" data-testid="input-dealer-name" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Dealer License #</label>
                    <Input value={dpLicense} onChange={(e) => setDpLicense(e.target.value)} placeholder="MV-12345" data-testid="input-dealer-license" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Sales Tax ID (DR-13)</label>
                    <Input value={dpTaxId} onChange={(e) => setDpTaxId(e.target.value)} placeholder="12-345678-9" data-testid="input-dealer-taxid" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Business Address</label>
                  <Input value={dpAddress} onChange={(e) => setDpAddress(e.target.value)} placeholder="123 Main St, Dundee, FL 33838" data-testid="input-dealer-address" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Contact Phone</label>
                  <Input value={dpPhone} onChange={(e) => setDpPhone(e.target.value)} placeholder="(555) 123-4567" data-testid="input-dealer-phone" />
                </div>
                <Button
                  onClick={handleSaveProfile}
                  disabled={createProfileMutation.isPending || updateProfileMutation.isPending}
                  className="w-full"
                  data-testid="button-save-dealer"
                >
                  {(createProfileMutation.isPending || updateProfileMutation.isPending) ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</>
                  ) : (
                    <><Save className="w-4 h-4" /> {editingId ? "Update Profile" : "Save Profile"}</>
                  )}
                </Button>
              </div>
            )}

            {dealerProfiles && dealerProfiles.length > 0 ? (
              <div className="space-y-2">
                {dealerProfiles.map((p) => (
                  <div
                    key={p.id}
                    className={`flex items-center gap-3 p-3 rounded-lg border ${
                      p.isActive ? "border-primary bg-primary/5" : "border-border bg-card"
                    }`}
                    data-testid={`dealer-profile-${p.id}`}
                  >
                    <button
                      onClick={() => activateMutation.mutate(p.id)}
                      className={`shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                        p.isActive
                          ? "border-primary bg-primary"
                          : "border-muted-foreground/40 hover:border-primary/60"
                      }`}
                      data-testid={`radio-active-${p.id}`}
                    >
                      {p.isActive && <div className="w-2 h-2 rounded-full bg-white" />}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold truncate">{p.businessName}</p>
                        {p.isActive && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/20 text-primary uppercase tracking-wider" data-testid={`badge-active-${p.id}`}>
                            Active
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        License: {p.licenseNumber} | Tax ID: {p.taxId}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">{p.address}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button size="icon" variant="ghost" onClick={() => handleEditProfile(p)} data-testid={`button-edit-dealer-${p.id}`}>
                        <Edit className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => deleteMutation.mutate(p.id)} data-testid={`button-delete-dealer-${p.id}`}>
                        <Trash2 className="w-3.5 h-3.5 text-red-400" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : !showDealerForm && (
              <div className="text-center py-6 text-sm text-muted-foreground">
                <Building2 className="w-8 h-8 mx-auto mb-2 opacity-30" />
                No dealer profiles yet. Add your first dealer to enable paperwork generation.
              </div>
            )}
          </div>
        </Card>

        <Card className="overflow-visible">
          <div className="p-4 sm:p-6 space-y-5">
            <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <h3 className="text-sm font-medium">Scraping Engine</h3>
              </div>
              <p className="text-xs text-muted-foreground">
                Lead scraping uses Apify directly — no external workflow tools needed. Select Craigslist and/or Facebook Marketplace as sources on the Lead Hunter page. AI analysis runs automatically using the built-in OpenAI integration.
              </p>
            </div>

            <div className="space-y-1">
              <h2 className="text-base font-medium">VIN Decoder</h2>
              <p className="text-sm text-muted-foreground">
                Optional external VIN decoder endpoint. If not set, the app uses NHTSA's free API directly.
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  VIN Decoder Webhook URL (Optional)
                </label>
                <div className="relative">
                  <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    data-testid="input-vin-decoder-url"
                    placeholder="https://your-endpoint.com/decode-vin"
                    value={vinDecoderUrl}
                    onChange={(e) => setVinDecoderUrl(e.target.value)}
                    className="pl-9 font-mono text-sm"
                    disabled={isLoading}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  External endpoint for VIN decoding. The app sends a VIN and receives Year, Make, Model, Trim, Body Style, and Engine Type. Leave blank to use NHTSA direct.
                </p>
              </div>

              <Button
                data-testid="button-save-settings"
                onClick={handleSave}
                disabled={saveMutation.isPending}
                className="w-full"
              >
                {saveMutation.isPending ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</>
                ) : (
                  <><Save className="w-4 h-4" /> Save Settings</>
                )}
              </Button>
            </div>
          </div>
        </Card>

        <Card className="overflow-visible">
          <div className="p-4 sm:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-medium flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-primary" />
                SMS Messaging
              </h2>
              <p className="text-sm text-muted-foreground">
                Send text messages to sellers directly from lead cards. Requires Twilio integration.
              </p>
            </div>

            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-medium">Twilio Configuration</h3>
              </div>
              <p className="text-xs text-muted-foreground">
                SMS requires a Twilio account. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER as environment secrets.
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Default SMS Template
                </label>
                <Textarea
                  data-testid="input-sms-template"
                  placeholder="Hi, I saw your listing for {title}. Is it still available?"
                  value={smsTemplate}
                  onChange={(e) => setSmsTemplate(e.target.value)}
                  className="text-sm min-h-[80px]"
                  rows={3}
                />
                <p className="text-xs text-muted-foreground">
                  Use {"{title}"} for the listing title. This template pre-fills when texting sellers.
                </p>
              </div>

              <Button
                data-testid="button-save-sms-template"
                onClick={() => saveMutation.mutate({ key: "sms_template", value: smsTemplate })}
                disabled={saveMutation.isPending}
                variant="outline"
                className="w-full"
              >
                {saveMutation.isPending ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</>
                ) : (
                  <><Save className="w-4 h-4" /> Save SMS Template</>
                )}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
