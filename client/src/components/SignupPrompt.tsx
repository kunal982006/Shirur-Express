// New visitors often don't notice the small Login button at the top. When someone who isn't
// logged in opens the app, a popup invites them to sign up (once per app opening).
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Bike, Gift, MapPin, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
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

  const close = () => { snooze(); setOpen(false); };

  // A compact bottom sheet that slides up like a native app sheet; swipe it down to close.
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-labelledby="signup-prompt-title">
          <motion.div
            className="absolute inset-0 bg-black/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
          />
          <motion.div
            className="absolute inset-x-0 bottom-0 mx-auto max-w-md rounded-t-3xl bg-white px-5 pt-2 shadow-2xl pb-[calc(1rem+env(safe-area-inset-bottom))] dark:bg-slate-900"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 320 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => { if (info.offset.y > 80 || info.velocity.y > 500) close(); }}
            data-testid="signup-prompt"
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700" />
            <button type="button" onClick={close} className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-slate-400 hover:bg-slate-100" aria-label="Close">
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3">
              <img src="/shirur-express-logo.png" alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover shadow-sm" />
              <div className="min-w-0">
                <h2 id="signup-prompt-title" className="text-lg font-extrabold leading-tight text-slate-900 dark:text-white">Welcome to Shirur Express 👋</h2>
                <p className="text-[13px] text-slate-500">Sign up in 30 seconds with your mobile number</p>
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-3 gap-2">
              {[
                { icon: Bike, text: "Fast delivery" },
                { icon: MapPin, text: "Live tracking" },
                { icon: Gift, text: "App-only offers" },
              ].map(({ icon: Icon, text }, i) => (
                <motion.div
                  key={text}
                  className="flex flex-col items-center gap-1 rounded-xl bg-blue-50 px-1 py-2 text-center dark:bg-blue-950/40"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15 + i * 0.07 }}
                >
                  <Icon className="h-4 w-4 text-primary" />
                  <span className="text-[11px] font-semibold leading-tight text-slate-700 dark:text-slate-200">{text}</span>
                </motion.div>
              ))}
            </div>

            <Button className="mt-4 h-12 w-full rounded-xl text-base font-extrabold" onClick={() => go("/signup")} data-testid="button-prompt-signup">
              Sign up
            </Button>
            <div className="mt-2.5 flex items-center justify-between text-sm">
              <button type="button" className="font-semibold text-primary" onClick={() => go("/login?mode=login")}>
                Already have an account? Login
              </button>
              <button type="button" className="text-muted-foreground" onClick={close}>
                Later
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
