import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Bookmark, Trash2, Loader2, Car, DollarSign, Gavel, Calendar, ExternalLink } from "lucide-react";
import { Link } from "wouter";
import type { SavedAppraisal } from "@shared/schema";

export default function SavedAppraisals() {
  const { toast } = useToast();

  const { data: appraisals = [], isLoading } = useQuery<SavedAppraisal[]>({
    queryKey: ["/api/saved-appraisals"],
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/saved-appraisals/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/saved-appraisals"] });
      toast({ title: "Deleted", description: "Appraisal removed." });
    },
  });

  const sourceLabels: Record<string, string> = {
    hibid: "HiBid",
    cars_and_bids: "Cars & Bids",
    wholesale: "Wholesale",
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-3xl mx-auto px-3 sm:px-4 py-4 sm:py-8 space-y-6">
        <div className="flex items-center gap-4">
          <Link href="/appraisal">
            <Button size="icon" variant="ghost" data-testid="button-back-appraisal">
              <ArrowLeft className="w-4 h-4" />
            </Button>
          </Link>
          <div className="space-y-1">
            <h1 data-testid="text-saved-appraisals-title" className="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-2">
              <Bookmark className="w-6 h-6 text-primary" />
              Saved Appraisals
            </h1>
            <p className="text-sm text-muted-foreground">
              {appraisals.length} saved appraisal{appraisals.length !== 1 ? "s" : ""}
            </p>
          </div>
        </div>

        {isLoading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {!isLoading && appraisals.length === 0 && (
          <Card className="p-8 text-center space-y-3">
            <Bookmark className="w-10 h-10 text-muted-foreground mx-auto" />
            <p className="text-muted-foreground">No saved appraisals yet.</p>
            <Link href="/appraisal">
              <Button variant="outline" size="sm" data-testid="button-go-appraise">
                Go to Appraisal Tool
              </Button>
            </Link>
          </Card>
        )}

        <div className="space-y-4">
          {appraisals.map((a) => {
            const vehicleName = [a.year, a.make, a.model, a.trim].filter(Boolean).join(" ");
            return (
              <Card key={a.id} className="overflow-visible" data-testid={`card-saved-appraisal-${a.id}`}>
                <div className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Car className="w-4 h-4 text-primary shrink-0" />
                      <h3 className="font-semibold text-sm truncate" data-testid={`text-appraisal-name-${a.id}`}>
                        {vehicleName || "Unknown Vehicle"}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link href={`/appraisal?${a.vin ? `vin=${a.vin}` : `year=${a.year || ""}&make=${a.make || ""}&model=${a.model || ""}`}&mileage=${a.mileage || ""}`}>
                        <Button size="sm" variant="outline" data-testid={`button-reopen-${a.id}`}>
                          <ExternalLink className="w-3.5 h-3.5 mr-1" />
                          Open
                        </Button>
                      </Link>
                      <Button
                        size="sm"
                        variant="ghost"
                        data-testid={`button-delete-appraisal-${a.id}`}
                        onClick={() => deleteMutation.mutate(a.id)}
                        disabled={deleteMutation.isPending}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Wholesale</p>
                      <p className="text-sm font-bold text-amber-500">
                        ${(a.adjustedWholesale ?? a.wholesaleValue ?? 0).toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Retail</p>
                      <p className="text-sm font-bold text-blue-500">
                        ${(a.adjustedRetail ?? a.retailValue ?? 0).toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider flex items-center justify-center gap-1">
                        <Gavel className="w-3 h-3" /> Max Bid
                      </p>
                      <p className="text-sm font-bold text-emerald-500">
                        ${(a.maxBid ?? 0).toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Premium</p>
                      <p className="text-sm font-semibold">
                        ${Math.round(a.buyerPremium ?? 0).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground border-t pt-2">
                    {a.auctionSource && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/10 text-amber-500 font-medium">
                        {sourceLabels[a.auctionSource] || a.auctionSource}
                      </span>
                    )}
                    {a.vin && <span className="font-mono">{a.vin}</span>}
                    {a.mileage && <span>{a.mileage.toLocaleString()} mi</span>}
                    {a.conditionGrade && <span>Grade: {a.conditionGrade}/5</span>}
                    {a.totalDeductions && a.totalDeductions > 0 && (
                      <span className="text-red-400">-${a.totalDeductions.toLocaleString()} deductions</span>
                    )}
                    <span className="ml-auto flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {new Date(a.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  {a.notes && (
                    <p className="text-xs text-muted-foreground italic border-t pt-2">{a.notes}</p>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
