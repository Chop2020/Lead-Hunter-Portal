import { useState, useRef, useEffect, useCallback } from "react";
import { useParams, useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  CheckCircle, XCircle, AlertTriangle, Wrench, Sofa, FileWarning,
  RotateCcw, Download, Mail, ArrowLeft, Loader2, Pen, Trash2,
} from "lucide-react";

// ─── Types ─────────────────────────────────────────────────────────────────────

interface Lead {
  id: number;
  title: string;
  year?: number;
  make?: string;
  model?: string;
  vin?: string;
  mileage?: number;
  price?: number;
  estimateLow?: number;
  estimateHigh?: number;
  marketValue?: number;
  adjMmrManual?: number;
  sellerName?: string;
  sellerPhone?: string;
  sellerEmail?: string;
  location?: string;
  pipelineStatus?: string;
}

interface InspectionData {
  lead: Lead;
  deductionSettings: { mechanical: number; interior: number; title: number };
  targetProfit: number;
  dealerProfile?: { businessName?: string; address?: string } | null;
}

type DeductKey = "mechanical" | "interior" | "title";
type DeductCounts = Record<DeductKey, number>;

// ─── Signature Pad ─────────────────────────────────────────────────────────────

function SignaturePad({ onSign }: { onSign: (dataUrl: string | null) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [signed, setSigned] = useState(false);

  const getCtx = () => canvasRef.current?.getContext("2d") ?? null;

  const getPos = (e: React.TouchEvent | React.MouseEvent, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    if ("touches" in e) {
      return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
    }
    return { x: (e as React.MouseEvent).clientX - rect.left, y: (e as React.MouseEvent).clientY - rect.top };
  };

  const startDraw = useCallback((e: React.TouchEvent | React.MouseEvent) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = getCtx();
    if (!ctx) return;
    drawing.current = true;
    const { x, y } = getPos(e, canvas);
    ctx.beginPath();
    ctx.moveTo(x, y);
  }, []);

  const draw = useCallback((e: React.TouchEvent | React.MouseEvent) => {
    e.preventDefault();
    if (!drawing.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = getCtx();
    if (!ctx) return;
    const { x, y } = getPos(e, canvas);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#1e40af";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineTo(x, y);
    ctx.stroke();
    setSigned(true);
  }, []);

  const endDraw = useCallback((e: React.TouchEvent | React.MouseEvent) => {
    e.preventDefault();
    if (!drawing.current) return;
    drawing.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    onSign(canvas.toDataURL("image/png"));
  }, [onSign]);

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = getCtx();
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      setSigned(false);
      onSign(null);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-sm font-semibold text-foreground flex items-center gap-1.5">
          <Pen className="w-4 h-4 text-blue-400" /> Seller Signature
        </label>
        {signed && (
          <button
            type="button"
            onClick={clear}
            className="text-xs text-muted-foreground hover:text-red-400 flex items-center gap-1"
            data-testid="button-sig-clear"
          >
            <Trash2 className="w-3 h-3" /> Clear
          </button>
        )}
      </div>
      <div className="relative rounded-lg border-2 border-dashed border-blue-400/40 bg-blue-500/5 overflow-hidden"
        style={{ touchAction: "none" }}>
        <canvas
          ref={canvasRef}
          width={560}
          height={140}
          className="w-full block cursor-crosshair"
          style={{ touchAction: "none" }}
          onMouseDown={startDraw}
          onMouseMove={draw}
          onMouseUp={endDraw}
          onMouseLeave={endDraw}
          onTouchStart={startDraw}
          onTouchMove={draw}
          onTouchEnd={endDraw}
          data-testid="canvas-signature"
        />
        {!signed && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="text-muted-foreground/40 text-sm italic select-none">Sign here with finger or stylus</span>
          </div>
        )}
      </div>
      {signed && (
        <p className="text-[11px] text-emerald-400 flex items-center gap-1">
          <CheckCircle className="w-3 h-3" /> Signature captured
        </p>
      )}
    </div>
  );
}

// ─── Deduction Button ──────────────────────────────────────────────────────────

interface DeductBtnProps {
  icon: React.ReactNode;
  label: string;
  sublabel: string;
  amount: number;
  count: number;
  color: string;
  onAdd: () => void;
  onRemove: () => void;
  testId: string;
}

function DeductButton({ icon, label, sublabel, amount, count, color, onAdd, onRemove, testId }: DeductBtnProps) {
  return (
    <div className={`rounded-xl border-2 p-4 flex flex-col gap-2 transition-all ${count > 0 ? color : "border-border bg-muted/10"}`}>
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2">
          {icon}
          <div>
            <p className="font-bold text-sm leading-tight">{label}</p>
            <p className="text-[11px] text-muted-foreground">{sublabel}</p>
          </div>
        </div>
        <span className={`font-mono font-bold text-sm ${count > 0 ? "text-red-400" : "text-muted-foreground/40"}`}>
          {count > 0 ? `-$${(amount * count).toLocaleString()}` : `$${amount.toLocaleString()}`}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onAdd}
          className="flex-1 py-3 rounded-lg bg-red-500/15 border border-red-500/30 text-red-400 font-bold text-lg hover:bg-red-500/25 active:scale-95 transition-all"
          data-testid={`button-deduct-add-${testId}`}
        >
          − Tap to Deduct
        </button>
        {count > 0 && (
          <button
            type="button"
            onClick={onRemove}
            className="px-4 py-3 rounded-lg bg-muted/30 border border-border text-muted-foreground font-bold hover:bg-muted/50 active:scale-95 transition-all"
            data-testid={`button-deduct-remove-${testId}`}
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}
        {count > 0 && (
          <span className="px-3 py-2 rounded-lg bg-muted/40 text-xs font-bold text-muted-foreground">×{count}</span>
        )}
      </div>
    </div>
  );
}

// ─── Main Inspect Page ─────────────────────────────────────────────────────────

export default function InspectPage() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const leadId = parseInt(id || "0");

  const [deductCounts, setDeductCounts] = useState<DeductCounts>({ mechanical: 0, interior: 0, title: 0 });
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [sellerNameOverride, setSellerNameOverride] = useState("");
  const [emailSeller, setEmailSeller] = useState(true);
  const [completed, setCompleted] = useState(false);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [pdfFilename, setPdfFilename] = useState("BillOfSale.pdf");

  const { data, isLoading, isError } = useQuery<InspectionData>({
    queryKey: ["/api/leads", leadId, "inspection"],
    queryFn: () => fetch(`/api/leads/${leadId}/inspection`).then(r => {
      if (!r.ok) throw new Error("Lead not found");
      return r.json();
    }),
    enabled: !!leadId,
  });

  const completeMutation = useMutation({
    mutationFn: (body: object) =>
      fetch(`/api/leads/${leadId}/inspection-complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then(r => r.json()),
    onSuccess: (res) => {
      if (!res.success) {
        toast({ title: "Error", description: res.message || "Unknown error", variant: "destructive" });
        return;
      }
      setPdfBase64(res.pdfBase64);
      setPdfFilename(res.filename || "BillOfSale.pdf");
      setCompleted(true);
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
      if (res.emailSent) {
        toast({ title: "Bill of Sale sent!", description: `Emailed copy to ${data?.lead?.sellerEmail}` });
      } else if (res.emailError) {
        toast({ title: "PDF ready — email not sent", description: res.emailError, variant: "destructive" });
      } else {
        toast({ title: "Purchase complete!", description: "Lead moved to BOUGHT — INVENTORY" });
      }
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-3">
          <XCircle className="w-10 h-10 text-red-400 mx-auto" />
          <p className="text-muted-foreground">Lead not found or could not load.</p>
          <button onClick={() => setLocation("/dashboard")} className="text-sm text-blue-400 underline">
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const { lead, deductionSettings, targetProfit } = data;
  const baseOffer = lead.adjMmrManual || lead.marketValue || lead.estimateLow || lead.price || 0;
  const totalDeductions =
    deductCounts.mechanical * deductionSettings.mechanical +
    deductCounts.interior * deductionSettings.interior +
    deductCounts.title * deductionSettings.title;
  const netOffer = Math.max(0, baseOffer - totalDeductions - targetProfit);
  const vehicleDesc = `${lead.year || ""} ${lead.make || ""} ${lead.model || ""}`.trim() || "Vehicle";

  const deductionsList = [
    ...(deductCounts.mechanical > 0
      ? [{ label: "Mechanical Issues", amount: deductionSettings.mechanical * deductCounts.mechanical }]
      : []),
    ...(deductCounts.interior > 0
      ? [{ label: "Interior / Cosmetic", amount: deductionSettings.interior * deductCounts.interior }]
      : []),
    ...(deductCounts.title > 0
      ? [{ label: "Title Issue", amount: deductionSettings.title * deductCounts.title }]
      : []),
  ];

  const addDeduct = (key: DeductKey) =>
    setDeductCounts(p => ({ ...p, [key]: p[key] + 1 }));
  const removeDeduct = (key: DeductKey) =>
    setDeductCounts(p => ({ ...p, [key]: Math.max(0, p[key] - 1) }));

  const handleComplete = () => {
    if (!signatureDataUrl) {
      toast({ title: "Signature required", description: "Have the seller sign before completing the purchase.", variant: "destructive" });
      return;
    }
    completeMutation.mutate({
      finalOfferPrice: netOffer,
      signatureDataUrl,
      deductions: deductionsList,
      sellerNameOverride: sellerNameOverride || lead.sellerName || "",
      emailSeller,
    });
  };

  const downloadPdf = () => {
    if (!pdfBase64) return;
    const link = document.createElement("a");
    link.href = `data:application/pdf;base64,${pdfBase64}`;
    link.download = pdfFilename;
    link.click();
  };

  // ── Completion screen ──
  if (completed && pdfBase64) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 gap-6 text-center">
        <div className="w-20 h-20 rounded-full bg-emerald-500/10 border-2 border-emerald-500/30 flex items-center justify-center mx-auto">
          <CheckCircle className="w-10 h-10 text-emerald-400" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-emerald-400">DEAL CLOSED!</h2>
          <p className="text-muted-foreground mt-1">{vehicleDesc}</p>
          <p className="text-3xl font-bold mt-3">${netOffer.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-1">Moved to BOUGHT — INVENTORY</p>
        </div>
        <div className="w-full max-w-sm space-y-3">
          <button
            onClick={downloadPdf}
            className="w-full py-4 rounded-xl bg-blue-500 text-white font-bold text-base flex items-center justify-center gap-2 hover:bg-blue-600 active:scale-95 transition-all"
            data-testid="button-download-pdf"
          >
            <Download className="w-5 h-5" /> Download Bill of Sale PDF
          </button>
          <button
            onClick={() => setLocation("/dashboard")}
            className="w-full py-3 rounded-xl border border-border text-muted-foreground font-semibold hover:bg-muted/20 transition-all"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border px-4 py-3 flex items-center gap-3">
        <button onClick={() => setLocation(`/lead/${leadId}`)} className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <p className="font-bold text-sm truncate">{vehicleDesc}</p>
          {lead.vin && <p className="text-[10px] text-muted-foreground font-mono">{lead.vin}</p>}
        </div>
        <span className="text-[10px] px-2 py-0.5 rounded-full border border-orange-500/30 text-orange-400 font-bold uppercase tracking-wider">
          Live Inspection
        </span>
      </div>

      <div className="max-w-2xl mx-auto px-4 pb-32 space-y-6 pt-5">

        {/* Net Offer — sticky pulsing display */}
        <div
          className="rounded-2xl border-2 border-emerald-500/40 bg-emerald-500/5 px-6 py-5 text-center"
          data-testid="card-net-offer"
        >
          <p className="text-[11px] uppercase tracking-widest text-emerald-400/70 font-semibold">Net Offer (Live)</p>
          <p className="text-5xl font-black text-emerald-400 mt-1 tabular-nums" data-testid="text-net-offer">
            ${netOffer.toLocaleString()}
          </p>
          <div className="flex items-center justify-center gap-4 mt-3 text-xs text-muted-foreground">
            <span>Base: <strong className="text-foreground">${baseOffer.toLocaleString()}</strong></span>
            <span>Deductions: <strong className="text-red-400">-${totalDeductions.toLocaleString()}</strong></span>
            <span>Profit Target: <strong className="text-amber-400">-${targetProfit.toLocaleString()}</strong></span>
          </div>
        </div>

        {/* TAP-TO-DEDUCT Buttons */}
        <div>
          <p className="text-[11px] uppercase tracking-widest text-muted-foreground font-semibold mb-3">Condition Deductions</p>
          <div className="space-y-3">
            <DeductButton
              icon={<Wrench className="w-5 h-5 text-orange-400 shrink-0" />}
              label="Mechanical Issue"
              sublabel={`Engine, trans, brakes, A/C, etc.`}
              amount={deductionSettings.mechanical}
              count={deductCounts.mechanical}
              color="border-orange-500/40 bg-orange-500/5"
              onAdd={() => addDeduct("mechanical")}
              onRemove={() => removeDeduct("mechanical")}
              testId="mechanical"
            />
            <DeductButton
              icon={<Sofa className="w-5 h-5 text-purple-400 shrink-0" />}
              label="Interior / Cosmetic"
              sublabel={`Stains, tears, scratches, dents, etc.`}
              amount={deductionSettings.interior}
              count={deductCounts.interior}
              color="border-purple-500/40 bg-purple-500/5"
              onAdd={() => addDeduct("interior")}
              onRemove={() => removeDeduct("interior")}
              testId="interior"
            />
            <DeductButton
              icon={<FileWarning className="w-5 h-5 text-yellow-400 shrink-0" />}
              label="Title Issue"
              sublabel={`Salvage, rebuilt, lien, duplicate, etc.`}
              amount={deductionSettings.title}
              count={deductCounts.title}
              color="border-yellow-500/40 bg-yellow-500/5"
              onAdd={() => addDeduct("title")}
              onRemove={() => removeDeduct("title")}
              testId="title"
            />
          </div>
        </div>

        {/* Seller Info */}
        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-widest text-muted-foreground font-semibold">Seller Details</p>
          <div className="space-y-2">
            <div>
              <label className="text-xs text-muted-foreground">Seller Name</label>
              <input
                type="text"
                placeholder={lead.sellerName || "Seller full name"}
                value={sellerNameOverride || lead.sellerName || ""}
                onChange={e => setSellerNameOverride(e.target.value)}
                className="w-full mt-1 rounded-lg border border-border bg-background px-3 py-2.5 text-sm"
                data-testid="input-seller-name"
              />
            </div>
            {lead.sellerEmail && (
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailSeller}
                  onChange={e => setEmailSeller(e.target.checked)}
                  className="rounded"
                  data-testid="checkbox-email-seller"
                />
                <Mail className="w-4 h-4 text-blue-400" />
                Email PDF to seller ({lead.sellerEmail})
              </label>
            )}
          </div>
        </div>

        {/* Deduction Summary */}
        {deductionsList.length > 0 && (
          <div className="rounded-lg border border-border bg-muted/10 px-4 py-3 space-y-1.5">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Deduction Summary</p>
            {deductionsList.map((d, i) => (
              <div key={i} className="flex justify-between text-sm">
                <span className="text-muted-foreground">{d.label}</span>
                <span className="font-mono font-bold text-red-400">-${d.amount.toLocaleString()}</span>
              </div>
            ))}
            <div className="flex justify-between text-sm border-t border-border pt-1 mt-1">
              <span className="font-semibold">Total Deducted</span>
              <span className="font-mono font-bold text-red-400">-${totalDeductions.toLocaleString()}</span>
            </div>
          </div>
        )}

        {/* Signature Capture */}
        <SignaturePad onSign={setSignatureDataUrl} />

        {/* Generate Bill of Sale / Complete Purchase */}
        <div className="space-y-3 pt-2">
          <button
            onClick={handleComplete}
            disabled={completeMutation.isPending}
            className="w-full py-5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 transition-all font-black text-white text-lg flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed shadow-lg shadow-emerald-500/20"
            data-testid="button-complete-purchase"
          >
            {completeMutation.isPending ? (
              <><Loader2 className="w-5 h-5 animate-spin" /> Generating PDF...</>
            ) : (
              <><CheckCircle className="w-5 h-5" /> Generate Bill of Sale & Complete Purchase</>
            )}
          </button>
          <p className="text-center text-[10px] text-muted-foreground">
            Generates FL Form HSMV 82050 · Moves lead to BOUGHT — INVENTORY · Emails copy to seller if configured
          </p>
        </div>

      </div>
    </div>
  );
}
