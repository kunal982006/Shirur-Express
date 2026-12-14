// New visitors often don't notice the small Login button at the top. When someone who isn't
// logged in opens the app, a popup invites them to sign up (once per app opening).
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Bike, Gift, MapPin } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";

// Shown once each time the app is opened (sessionStorage lasts until the app is closed), and
// again after a logout.
const SHOWN_KEY = "signup-prompt-shown";
// Pages where the popup would get in the way.
const HIDDEN_ON = ["/login", "/signup", "/checkout", "/order-success", "/menu/", "/s/", "/share-snap", "/privacy", "/delete-account", "/admin", "/provider", "/delivery-partner"];

function snoozed(): boolean {
  try { return sessionStorage.getItem(SHOWN_KEY) === "1"; } catch { return false; }
}
function snooze() {
  try { sessionStorage.setItem(SHOWN_KEY, "1"); } catch { /* private mode */ }
}
function unsnooze() {
  try { sessionStorage.removeItem(SHOWN_KEY); } catch { /* private mode */ }
}

export function SignupPrompt() {
  const { user, isLoading } = useAuth();
  const [location, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  const eligible = !isLoading && !user && !HIDDEN_ON.some((p) => location.startsWith(p));

  // Logged out: the popup may show again on the next screen.
  const [wasLoggedIn, setWasLoggedIn] = useState(false);
  useEffect(() => {
    if (user) setWasLoggedIn(true);
    else if (!isLoading && wasLoggedIn) { unsnooze(); setWasLoggedIn(false); }
  }, [user, isLoading, wasLoggedIn]);

  useEffect(() => {
    if (!eligible || snoozed()) return;
    const timer = setTimeout(() => { snooze(); setOpen(true); }, 2500);
    return () => clearTimeout(timer);
  }, [eligible]);

  // Logged in meanwhile, or moved to a page where it doesn't belong.
  useEffect(() => { if (!eligible) setOpen(false); }, [eligible]);

  const go = (path: string) => { snooze(); setOpen(false); navigate(path); };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) { snooze(); setOpen(false); } }}>
      <DialogContent className="max-w-sm rounded-2xl">
        <DialogHeader className="items-center text-center">
          <img src="/shirur-express-logo.png" alt="" className="mx-auto mb-1 h-14 w-14 rounded-xl object-cover shadow" />
          <DialogTitle className="text-xl font-extrabold">Welcome to Shirur Express 👋</DialogTitle>
          <DialogDescription>Sign up in 30 seconds with your mobile number.</DialogDescription>
        </DialogHeader>
        <ul className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
          <li className="flex items-center gap-2"><Bike className="h-4 w-4 text-primary" /> Food from Shirur's best restaurants, delivered fast</li>
          <li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" /> Track your order live</li>
          <li className="flex items-center gap-2"><Gift className="h-4 w-4 text-primary" /> Offers only for app users</li>
        </ul>
        <Button className="h-12 w-full text-base font-extrabold" onClick={() => go("/signup")} data-testid="button-prompt-signup">
          Sign up
        </Button>
        <div className="flex items-center justify-between text-sm">
          <button type="button" className="font-semibold text-primary" onClick={() => go("/login?mode=login")}>
            Already have an account? Login
          </button>
          <button type="button" className="text-muted-foreground" onClick={() => { snooze(); setOpen(false); }}>
            Later
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
