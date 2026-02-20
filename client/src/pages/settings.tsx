import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Settings as SettingsIcon, Save, Link2, ArrowLeft, Loader2, CheckCircle2 } from "lucide-react";
import { Link } from "wouter";

export default function Settings() {
  const { toast } = useToast();
  const [vinDecoderUrl, setVinDecoderUrl] = useState("");

  const { data: vinDecoderSetting, isLoading } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "vin_decoder_webhook_url"],
  });

  useEffect(() => {
    if (vinDecoderSetting?.value) {
      setVinDecoderUrl(vinDecoderSetting.value);
    }
  }, [vinDecoderSetting]);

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

  const handleSave = () => {
    if (vinDecoderUrl.trim()) {
      saveMutation.mutate({ key: "vin_decoder_webhook_url", value: vinDecoderUrl.trim() });
    } else {
      saveMutation.mutate({ key: "vin_decoder_webhook_url", value: "" });
    }
  };

  return (
    <div className="min-h-screen bg-background">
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
              Configure scraping and integration settings
            </p>
          </div>
        </div>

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
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Save Settings</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
