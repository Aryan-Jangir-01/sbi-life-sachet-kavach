import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";
import { API_BASE_URL, getDashboard, getHealth } from "@/lib/api";
import { AdminBoard } from "@/components/AdminBoard";
import { ClaimSetu } from "@/components/ClaimSetu";
import { Navbar } from "@/components/Navbar";
import { RiderApp } from "@/components/RiderApp";
import { WhatsAppBot } from "@/components/WhatsAppBot";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent } from "@/components/ui/tabs";

export function App() {
  const [activeTab, setActiveTab] = useState("rider");
  const [health, setHealth] = useState(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(true);
  const [refreshingDashboard, setRefreshingDashboard] = useState(false);
  const [connectionError, setConnectionError] = useState(null);

  const [riders, setRiders] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [claims, setClaims] = useState([]);
  const [summary, setSummary] = useState(null);
  const [selectedRiderId, setSelectedRiderId] = useState("");

  const syncDashboard = useCallback(async () => {
    setRefreshingDashboard(true);
    try {
      const dash = await getDashboard();
      const riderList = Array.isArray(dash?.riders) ? dash.riders : [];
      setRiders(riderList);
      setTransactions(Array.isArray(dash?.transactions) ? dash.transactions : []);
      setClaims(Array.isArray(dash?.claims) ? dash.claims : []);
      setSummary(dash?.summary ?? null);
      setSelectedRiderId((current) => {
        if (current && riderList.some((r) => r.id === current)) return current;
        return riderList[0]?.id ?? "";
      });
    } finally {
      setRefreshingDashboard(false);
    }
  }, []);

  const bootstrap = useCallback(async () => {
    setCheckingHealth(true);
    setConnectionError(null);
    try {
      const [healthRes, dash] = await Promise.all([getHealth(), getDashboard()]);
      setHealth(healthRes);
      setBackendOnline(true);
      const riderList = Array.isArray(dash?.riders) ? dash.riders : [];
      setRiders(riderList);
      setTransactions(Array.isArray(dash?.transactions) ? dash.transactions : []);
      setClaims(Array.isArray(dash?.claims) ? dash.claims : []);
      setSummary(dash?.summary ?? null);
      setSelectedRiderId((current) => {
        if (current && riderList.some((r) => r.id === current)) return current;
        return riderList[0]?.id ?? "";
      });
    } catch (err) {
      setBackendOnline(false);
      setHealth(null);
      setConnectionError(
        err instanceof Error
          ? err.message
          : `Unable to reach SBI Life Sachet Kavach API at ${API_BASE_URL}`
      );
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const selectedRider = useMemo(
    () => riders.find((r) => r.id === selectedRiderId) ?? riders[0] ?? null,
    [riders, selectedRiderId]
  );

  const handleRiderCreated = useCallback((newRider) => {
    setRiders((prev) => [newRider, ...prev.filter((r) => r.id !== newRider.id)]);
    setSelectedRiderId(newRider.id);
  }, []);

  const handleRiderUpdated = useCallback((updatedRider) => {
    setRiders((prev) =>
      prev.map((r) => (r.id === updatedRider.id ? updatedRider : r))
    );
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <Navbar
        health={health}
        backendOnline={backendOnline}
        checkingHealth={checkingHealth}
        onRetryConnection={() => void bootstrap()}
        riders={riders}
        selectedRiderId={selectedRider?.id ?? ""}
        onSelectRider={setSelectedRiderId}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {!backendOnline && !checkingHealth && (
          <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-bold">
                  FastAPI Backend Not Connected ({API_BASE_URL})
                </p>
                <p className="mt-0.5 text-amber-800">
                  {connectionError ||
                    "Start the FastAPI backend on port 8000 to test voice onboarding, dynamic micro-cover, and claim verification."}
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="amber"
              onClick={() => void bootstrap()}
              className="shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reconnect API
            </Button>
          </div>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsContent value="rider">
            <RiderApp
              selectedRider={selectedRider}
              backendOnline={backendOnline}
              onSelectRider={setSelectedRiderId}
              onRiderCreated={handleRiderCreated}
              onRiderUpdated={handleRiderUpdated}
              onDataChanged={() => void syncDashboard()}
            />
          </TabsContent>

          <TabsContent value="claim">
            <ClaimSetu
              riders={riders}
              claims={claims}
              selectedRider={selectedRider}
              backendOnline={backendOnline}
              onSelectRider={setSelectedRiderId}
              onDataChanged={() => void syncDashboard()}
            />
          </TabsContent>

          <TabsContent value="insurer">
            <AdminBoard
              riders={riders}
              transactions={transactions}
              claims={claims}
              summary={summary}
              backendOnline={backendOnline}
              refreshing={refreshingDashboard}
              onRefresh={() => void syncDashboard()}
            />
          </TabsContent>

          <TabsContent value="whatsapp">
            <WhatsAppBot
              selectedRider={selectedRider}
              riders={riders}
              backendOnline={backendOnline}
              onSelectRider={setSelectedRiderId}
              onRiderUpdated={handleRiderUpdated}
              onDataChanged={() => void syncDashboard()}
              onOpenClaimTab={() => setActiveTab("claim")}
            />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

export default App;
