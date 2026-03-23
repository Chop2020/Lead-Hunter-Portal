import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import LeadHunter from "@/pages/lead-hunter";
import ClassicHunter from "@/pages/classic-hunter";
import ClassicValuator from "@/pages/classic-valuator";
import Settings from "@/pages/settings";
import AppraisalTool from "@/pages/appraisal-tool";
import Pipeline from "@/pages/pipeline";
import QuickScan from "@/pages/quick-scan";
import SavedAppraisals from "@/pages/saved-appraisals";
import Dashboard from "@/pages/dashboard";
import CommandCenter from "@/pages/command-center";
import SellPage from "@/pages/sell";
import LeadDetail from "@/pages/lead-detail";
import TriagePage from "@/pages/triage";
import InspectPage from "@/pages/inspect";
import LeadMap from "@/pages/lead-map";
import Watchlist from "@/pages/watchlist";
import MmrCalibration from "@/pages/mmr-calibration";
import AuctionImporter from "@/pages/auction-importer";
import FieldReport from "@/pages/field-report";
import AuctionSessionsPage from "@/pages/auction-sessions";
import SessionDetail from "@/pages/session-detail";
import { useEffect } from "react";
import { useLocation } from "wouter";
import Sidebar from "@/components/sidebar";
import { ThemeProvider } from "@/contexts/theme-context";

function Router() {
  return (
    <Switch>
      <Route path="/" component={LeadHunter} />
      <Route path="/classics" component={ClassicHunter} />
      <Route path="/classic-valuator" component={ClassicValuator} />
      <Route path="/settings" component={Settings} />
      <Route path="/appraisal" component={AppraisalTool} />
      <Route path="/pipeline" component={Pipeline} />
      <Route path="/quick-scan" component={QuickScan} />
      <Route path="/saved-appraisals" component={SavedAppraisals} />
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/sentinel" component={CommandCenter} />
      <Route path="/sell" component={SellPage} />
      <Route path="/lead/:id" component={LeadDetail} />
      <Route path="/triage" component={TriagePage} />
      <Route path="/inspect/:id" component={InspectPage} />
      <Route path="/map" component={LeadMap} />
      <Route path="/watchlist" component={Watchlist} />
      <Route path="/calibration" component={MmrCalibration} />
      <Route path="/auction" component={AuctionImporter} />
      <Route path="/field-report" component={FieldReport} />
      <Route path="/auction-sessions" component={AuctionSessionsPage} />
      <Route path="/auction-sessions/:id" component={SessionDetail} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AppContent() {
  const [location] = useLocation();
  const noSidebarRoutes = ["/sell"];
  const isFullScreen = noSidebarRoutes.some(r => location.startsWith(r));

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background">
      {!isFullScreen && <Sidebar />}
      <main className="flex-1 overflow-hidden flex flex-col min-w-0">
        <Router />
      </main>
    </div>
  );
}

function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <AppContent />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
