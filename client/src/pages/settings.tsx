import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Settings as SettingsIcon, Save, Link2, ArrowLeft, Loader2, Download, ExternalLink } from "lucide-react";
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

            <div className="rounded-md border border-primary/30 bg-primary/5 p-4 space-y-3">
              <h3 className="text-sm font-medium flex items-center gap-2">
                <Download className="w-4 h-4 text-primary" />
                n8n Workflow Template
              </h3>
              <p className="text-xs text-muted-foreground">
                Download the pre-built n8n workflow and import it into your n8n instance. It uses Apify's cheerio-scraper to scrape Craigslist car-by-owner listings and sends results back here automatically.
              </p>
              <a
                href="/n8n-lead-hunter-workflow.json"
                download="n8n-lead-hunter-workflow.json"
                data-testid="link-download-workflow"
              >
                <Button variant="outline" className="w-full">
                  <Download className="w-4 h-4" />
                  <span>Download n8n Workflow JSON</span>
                </Button>
              </a>
            </div>

            <div className="rounded-md border p-4 space-y-3">
              <h3 className="text-sm font-medium">Setup Instructions</h3>
              <ol className="text-xs text-muted-foreground space-y-2 list-decimal list-inside">
                <li>Open your n8n instance and go to <strong>Workflows</strong></li>
                <li>Click the <strong>menu (three dots)</strong> then <strong>"Import from File"</strong> and select the downloaded JSON file</li>
                <li>
                  Add your Apify API token to n8n as an environment variable:
                  <ul className="list-disc list-inside ml-4 mt-1 space-y-1">
                    <li><strong>Self-hosted n8n:</strong> Add <code className="text-primary">APIFY_API_TOKEN=your_token</code> to your <code className="text-primary">.env</code> file or Docker environment, then restart n8n</li>
                    <li><strong>n8n Cloud:</strong> Go to <strong>Settings &gt; Variables</strong> and add <code className="text-primary">APIFY_API_TOKEN</code></li>
                  </ul>
                </li>
                <li>Open the imported workflow and click the <strong>"Receive Scrape Request"</strong> webhook node -- copy the <strong>Production URL</strong> (looks like <code className="text-primary">https://your-n8n.com/webhook/lead-hunter</code>)</li>
                <li>Paste that Production URL into the <strong>"n8n Webhook URL"</strong> field above</li>
                <li>Set the <strong>"Callback Base URL"</strong> above to your published app URL (e.g. <code className="text-primary">https://your-app.replit.app</code>)</li>
                <li><strong>Activate</strong> the workflow in n8n (toggle it ON)</li>
                <li>Come back here and click <strong>"Launch Scraper"</strong> -- the workflow will scrape Craigslist and send leads back automatically</li>
              </ol>
            </div>

            <div className="rounded-md border p-4 space-y-2">
              <h3 className="text-sm font-medium">Payload sent to n8n</h3>
              <p className="text-xs text-muted-foreground">
                When you click "Launch Scraper," this JSON is POSTed to your webhook:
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
            </div>

            <div className="rounded-md border p-4 space-y-2">
              <h3 className="text-sm font-medium">Response format (sent back by n8n)</h3>
              <p className="text-xs text-muted-foreground">
                n8n POSTs results to your callback URL in this format:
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
