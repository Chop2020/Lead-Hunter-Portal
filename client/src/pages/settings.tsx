import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Settings as SettingsIcon, Save, Link2, ArrowLeft, Loader2 } from "lucide-react";
import { Link } from "wouter";

export default function Settings() {
  const { toast } = useToast();
  const [webhookUrl, setWebhookUrl] = useState("");
  const [callbackBaseUrl, setCallbackBaseUrl] = useState("");

  const { data: webhookSetting, isLoading } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "n8n_webhook_url"],
  });

  const { data: callbackSetting } = useQuery<{ key: string; value: string | null }>({
    queryKey: ["/api/settings", "callback_base_url"],
  });

  useEffect(() => {
    if (webhookSetting?.value) {
      setWebhookUrl(webhookSetting.value);
    }
  }, [webhookSetting]);

  useEffect(() => {
    if (callbackSetting?.value) {
      setCallbackBaseUrl(callbackSetting.value);
    }
  }, [callbackSetting]);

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
    if (!webhookUrl.trim()) {
      toast({ title: "URL Required", description: "Please enter a valid n8n Webhook URL.", variant: "destructive" });
      return;
    }
    saveMutation.mutate({ key: "n8n_webhook_url", value: webhookUrl.trim() });
    if (callbackBaseUrl.trim()) {
      saveMutation.mutate({ key: "callback_base_url", value: callbackBaseUrl.trim() });
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        <div className="flex items-center gap-4">
          <Link href="/">
            <Button size="icon" variant="ghost" data-testid="button-back-home">
              <ArrowLeft className="w-4 h-4" />
            </Button>
          </Link>
          <div className="space-y-1">
            <h1 data-testid="text-settings-title" className="text-2xl font-semibold tracking-tight flex items-center gap-2">
              <SettingsIcon className="w-6 h-6 text-primary" />
              Settings
            </h1>
            <p className="text-sm text-muted-foreground">
              Configure your n8n webhook connection for different clients
            </p>
          </div>
        </div>

        <Card className="overflow-visible">
          <div className="p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-medium">n8n Webhook URL</h2>
              <p className="text-sm text-muted-foreground">
                Paste the webhook URL from your n8n workflow. When a scrape is launched, the app will send area, radius, and lead type to this URL.
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  n8n Webhook URL
                </label>
                <div className="relative">
                  <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    data-testid="input-webhook-url"
                    placeholder="https://your-n8n-instance.com/webhook/..."
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    className="pl-9 font-mono text-sm"
                    disabled={isLoading}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  The URL your n8n workflow listens on. The scraper sends search requests here.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Callback Base URL (your published app URL)
                </label>
                <div className="relative">
                  <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    data-testid="input-callback-url"
                    placeholder="https://your-app-name.replit.app"
                    value={callbackBaseUrl}
                    onChange={(e) => setCallbackBaseUrl(e.target.value)}
                    className="pl-9 font-mono text-sm"
                    disabled={isLoading}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Your published app's URL so n8n can send results back. n8n will POST to this URL + /api/webhook/n8n
                </p>
              </div>

              <Button
                data-testid="button-save-webhook"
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
                    <span>Save Webhook URL</span>
                  </>
                )}
              </Button>
            </div>

            <div className="rounded-md border p-4 space-y-2">
              <h3 className="text-sm font-medium">Payload sent to n8n</h3>
              <p className="text-xs text-muted-foreground">
                When you click "Launch Scraper," the following JSON is POSTed to your webhook:
              </p>
              <pre className="text-xs bg-muted rounded-md p-3 overflow-x-auto">
{`{
  "scrape_id": 123,
  "area": "Tampa, FL",
  "radius": 25,
  "lead_type": "cars",
  "callback_url": "https://your-app.replit.app/api/webhook/n8n"
}`}
              </pre>
              <p className="text-xs text-muted-foreground">
                Your n8n workflow should POST results back to the <code className="text-primary">callback_url</code> with the scrape_id and leads array.
              </p>
            </div>

            <div className="rounded-md border p-4 space-y-2">
              <h3 className="text-sm font-medium">Expected response format from n8n</h3>
              <p className="text-xs text-muted-foreground">
                Your n8n workflow should POST results to <code className="text-primary">/api/webhook/n8n</code> with this format:
              </p>
              <pre className="text-xs bg-muted rounded-md p-3 overflow-x-auto">
{`{
  "scrape_id": 123,
  "status": "completed",
  "leads": [
    {
      "title": "2020 Toyota Camry",
      "price": 15000,
      "year": 2020,
      "make": "Toyota",
      "model": "Camry",
      "listing_url": "https://...",
      "location": "Tampa, FL"
    }
  ]
}`}
              </pre>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
