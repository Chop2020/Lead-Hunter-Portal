import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Bookmark, Trash2, Loader2, Car, Gavel, Calendar,
  ExternalLink, FolderPlus, FolderOpen, FolderInput, X, Plus, ChevronDown, ChevronUp
} from "lucide-react";
import { Link } from "wouter";
import type { SavedAppraisal } from "@shared/schema";

export default function SavedAppraisals() {
  const { toast } = useToast();
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [moveTarget, setMoveTarget] = useState<{ id: number; current: string | null } | null>(null);
  const [moveFolderName, setMoveFolderName] = useState("");
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());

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

  const moveMutation = useMutation({
    mutationFn: async ({ id, folder }: { id: number; folder: string | null }) => {
      await apiRequest("PATCH", `/api/saved-appraisals/${id}`, { folder });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/saved-appraisals"] });
      setMoveTarget(null);
      setMoveFolderName("");
      toast({ title: "Moved", description: "Appraisal moved successfully." });
    },
  });

  const folders = useMemo(() => {
    const names = new Set<string>();
    appraisals.forEach((a) => {
      if (a.folder) names.add(a.folder);
    });
    return Array.from(names).sort();
  }, [appraisals]);

  const unfolderedAppraisals = useMemo(
    () => appraisals.filter((a) => !a.folder),
    [appraisals]
  );

  const folderAppraisals = useMemo(() => {
    const map: Record<string, SavedAppraisal[]> = {};
    folders.forEach((f) => {
      map[f] = appraisals.filter((a) => a.folder === f);
    });
    return map;
  }, [appraisals, folders]);

  const displayAppraisals = activeFolder
    ? appraisals.filter((a) => a.folder === activeFolder)
    : null;

  const toggleCollapsed = (folder: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });
  };

  const handleCreateFolder = () => {
    const name = newFolderName.trim();
    if (!name) return;
    setShowNewFolder(false);
    setNewFolderName("");
    setActiveFolder(name);
    toast({ title: "Folder Ready", description: `Move appraisals into "${name}" using the folder icon on each card.` });
  };

  const handleMoveToFolder = (id: number, folder: string | null) => {
    moveMutation.mutate({ id, folder });
  };

  const sourceLabels: Record<string, string> = {
    hibid: "HiBid",
    cars_and_bids: "Cars & Bids",
    wholesale: "Wholesale",
  };

  const renderAppraisalCard = (a: SavedAppraisal) => {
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
            <div className="flex items-center gap-1.5 shrink-0">
              <Link href={`/appraisal?${a.vin ? `vin=${a.vin}` : `year=${a.year || ""}&make=${a.make || ""}&model=${a.model || ""}`}&mileage=${a.mileage || ""}`}>
                <Button size="sm" variant="outline" data-testid={`button-reopen-${a.id}`}>
                  <ExternalLink className="w-3.5 h-3.5 mr-1" />
                  Open
                </Button>
              </Link>
              <Button
                size="sm"
                variant="ghost"
                data-testid={`button-move-appraisal-${a.id}`}
                onClick={() => setMoveTarget({ id: a.id, current: a.folder })}
              >
                <FolderInput className="w-3.5 h-3.5 text-blue-500" />
              </Button>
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
            {a.folder && !activeFolder && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 font-medium">
                <FolderOpen className="w-3 h-3" />
                {a.folder}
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
  };

  return (
    <div className="h-full bg-background overflow-y-auto">
      <div className="max-w-3xl mx-auto px-3 sm:px-4 py-4 sm:py-8 space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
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
                {appraisals.length} appraisal{appraisals.length !== 1 ? "s" : ""}
                {folders.length > 0 && ` in ${folders.length} folder${folders.length !== 1 ? "s" : ""}`}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            data-testid="button-new-folder"
            onClick={() => setShowNewFolder(true)}
          >
            <FolderPlus className="w-4 h-4 mr-1.5" />
            New Folder
          </Button>
        </div>

        {showNewFolder && (
          <Card className="p-4">
            <div className="flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-blue-500 shrink-0" />
              <Input
                data-testid="input-new-folder-name"
                placeholder="Folder name (e.g. Auction XYZ)"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleCreateFolder()}
                className="text-sm"
                autoFocus
              />
              <Button size="sm" data-testid="button-create-folder" onClick={handleCreateFolder} disabled={!newFolderName.trim()}>
                <Plus className="w-4 h-4 mr-1" />
                Create
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { setShowNewFolder(false); setNewFolderName(""); }}>
                <X className="w-4 h-4" />
              </Button>
            </div>
          </Card>
        )}

        {moveTarget && (
          <Card className="p-4 border-blue-500/30 bg-blue-500/5">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FolderInput className="w-4 h-4 text-blue-500" />
                  <span className="text-sm font-medium">Move Appraisal to Folder</span>
                </div>
                <Button size="sm" variant="ghost" onClick={() => { setMoveTarget(null); setMoveFolderName(""); }}>
                  <X className="w-4 h-4" />
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {moveTarget.current && (
                  <Button
                    size="sm"
                    variant="outline"
                    data-testid="button-move-to-unfiled"
                    onClick={() => handleMoveToFolder(moveTarget.id, null)}
                    disabled={moveMutation.isPending}
                  >
                    Remove from folder
                  </Button>
                )}
                {folders.map((f) => (
                  <Button
                    key={f}
                    size="sm"
                    variant={moveTarget.current === f ? "default" : "outline"}
                    data-testid={`button-move-to-${f}`}
                    onClick={() => handleMoveToFolder(moveTarget.id, f)}
                    disabled={moveMutation.isPending || moveTarget.current === f}
                  >
                    <FolderOpen className="w-3.5 h-3.5 mr-1" />
                    {f}
                  </Button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Input
                  data-testid="input-move-new-folder"
                  placeholder="Or type a new folder name..."
                  value={moveFolderName}
                  onChange={(e) => setMoveFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && moveFolderName.trim()) {
                      handleMoveToFolder(moveTarget.id, moveFolderName.trim());
                    }
                  }}
                  className="text-sm"
                />
                <Button
                  size="sm"
                  data-testid="button-move-to-new-folder"
                  onClick={() => {
                    if (moveFolderName.trim()) handleMoveToFolder(moveTarget.id, moveFolderName.trim());
                  }}
                  disabled={!moveFolderName.trim() || moveMutation.isPending}
                >
                  Move
                </Button>
              </div>
            </div>
          </Card>
        )}

        {activeFolder && (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setActiveFolder(null)} data-testid="button-back-all">
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              All Appraisals
            </Button>
            <span className="text-sm font-medium flex items-center gap-1.5">
              <FolderOpen className="w-4 h-4 text-blue-500" />
              {activeFolder}
            </span>
            <span className="text-xs text-muted-foreground">
              ({displayAppraisals?.length || 0} appraisal{(displayAppraisals?.length || 0) !== 1 ? "s" : ""})
            </span>
          </div>
        )}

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

        {!isLoading && !activeFolder && appraisals.length > 0 && (
          <div className="space-y-6">
            {folders.map((folder) => {
              const items = folderAppraisals[folder] || [];
              const isCollapsed = collapsedFolders.has(folder);
              return (
                <div key={folder} className="space-y-3">
                  <button
                    className="flex items-center gap-2 w-full text-left group"
                    onClick={() => toggleCollapsed(folder)}
                    data-testid={`button-folder-toggle-${folder}`}
                  >
                    <FolderOpen className="w-4 h-4 text-blue-500" />
                    <span className="text-sm font-semibold">{folder}</span>
                    <span className="text-xs text-muted-foreground">({items.length})</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={(e) => { e.stopPropagation(); setActiveFolder(folder); }}
                      data-testid={`button-open-folder-${folder}`}
                    >
                      Open
                    </Button>
                    {isCollapsed ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronUp className="w-4 h-4 text-muted-foreground" />}
                  </button>
                  {!isCollapsed && (
                    <div className="space-y-3 pl-2 border-l-2 border-blue-500/20">
                      {items.map(renderAppraisalCard)}
                    </div>
                  )}
                </div>
              );
            })}

            {unfolderedAppraisals.length > 0 && (
              <div className="space-y-3">
                {folders.length > 0 && (
                  <div className="flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-muted-foreground" />
                    <span className="text-sm font-semibold text-muted-foreground">Unfiled</span>
                    <span className="text-xs text-muted-foreground">({unfolderedAppraisals.length})</span>
                  </div>
                )}
                <div className="space-y-3">
                  {unfolderedAppraisals.map(renderAppraisalCard)}
                </div>
              </div>
            )}
          </div>
        )}

        {!isLoading && activeFolder && displayAppraisals && (
          <div className="space-y-3">
            {displayAppraisals.length === 0 ? (
              <Card className="p-6 text-center">
                <FolderOpen className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">This folder is empty. Move appraisals here using the folder icon on each card.</p>
              </Card>
            ) : (
              displayAppraisals.map(renderAppraisalCard)
            )}
          </div>
        )}
      </div>
    </div>
  );
}
