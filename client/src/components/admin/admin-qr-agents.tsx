import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import api from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Download, Loader2, Phone, QrCode, Share2, Trash2 } from "lucide-react";

// Every person gets their own QR. It opens /z/<code>, so each scan and install tap is
// counted against their name (see server/qr-landing.ts).
const PUBLIC_SITE = "https://shirur-express.onrender.com";
const PAY_PER_INSTALL = 10;

interface Agent {
  code: string;
  name: string | null;
  phone: string | null;
  place: string | null;
  created_at: string | null;
  scanned: number;
  installs: number;
  installs_today: number;
  last_scan: string | null;
}

const qrUrl = (code: string) => `${PUBLIC_SITE}/z/${code}`;

function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// A printable card (A6 portrait): brand, big QR with the logo in the middle, the person's name.
async function makeCard(a: Agent): Promise<Blob> {
  const W = 1240, H = 1748;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0b1f3f"); bg.addColorStop(0.6, "#1d2b5c"); bg.addColorStop(1, "#8a1f3a");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  const logo = await loadImage("/shirur-express-logo.png");
  if (logo) {
    ctx.save(); ctx.beginPath(); ctx.arc(W / 2, 150, 90, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.clip();
    ctx.drawImage(logo, W / 2 - 86, 64, 172, 172); ctx.restore();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#f5c451"; ctx.font = "800 104px Poppins, system-ui, sans-serif";
  ctx.fillText("Shirur Express", W / 2, 345);
  ctx.fillStyle = "#ffffff"; ctx.font = "700 54px 'Noto Sans Devanagari', Mukta, system-ui, sans-serif";
  ctx.fillText("स्कॅन करा • App डाउनलोड करा", W / 2, 435);

  // QR in a white box
  const box = 900, bx = (W - box) / 2, by = 490;
  ctx.fillStyle = "#fff"; roundRect(ctx, bx, by, box, box, 48); ctx.fill();
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, qrUrl(a.code), { errorCorrectionLevel: "H", margin: 0, width: 800, color: { dark: "#0b1f3f", light: "#ffffff" } });
  ctx.drawImage(qr, bx + 50, by + 50, 800, 800);
  if (logo) {
    ctx.beginPath(); ctx.arc(W / 2, by + box / 2, 92, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(W / 2, by + box / 2, 80, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(logo, W / 2 - 80, by + box / 2 - 80, 160, 160); ctx.restore();
  }

  ctx.fillStyle = "#fff"; ctx.font = "800 80px Poppins, 'Noto Sans Devanagari', system-ui, sans-serif";
  ctx.fillText(a.name || a.code, W / 2, 1520, W - 120);
  ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.font = "600 44px Poppins, system-ui, sans-serif";
  ctx.fillText([a.place, `Code ${a.code}`].filter(Boolean).join("  •  "), W / 2, 1600, W - 120);
  ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.font = "600 38px Poppins, system-ui, sans-serif";
  ctx.fillText("Food • Grocery • Beauty Parlour • Electrician • Plumber", W / 2, 1680, W - 100);

  return new Promise((resolve) => c.toBlob((b) => resolve(b!), "image/png"));
}

const fileName = (a: Agent) => `Shirur-Express-QR-${(a.name || "").replace(/[^A-Za-z0-9]+/g, "-")}-${a.code}.png`.replace("--", "-");

async function downloadCard(a: Agent) {
  const blob = await makeCard(a);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = fileName(a);
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Share straight to WhatsApp etc. where the phone supports it; otherwise download.
async function shareCard(a: Agent) {
  const blob = await makeCard(a);
  const file = new File([blob], fileName(a), { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "Shirur Express QR" }); return; } catch { return; }
  }
  await downloadCard(a);
}

export default function AdminQrAgents() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [place, setPlace] = useState("Zudio");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{ agents: Agent[] }>({
    queryKey: ["/admin/qr-agents"],
    queryFn: () => api.get("/admin/qr-agents").then((r) => r.data),
    refetchInterval: 60_000,
  });
  const agents = data?.agents ?? [];

  const add = useMutation({
    mutationFn: () => api.post("/admin/qr-agents", { name, phone, place, code: code || undefined }).then((r) => r.data as Agent),
    onSuccess: async (a) => {
      setName(""); setPhone(""); setCode("");
      qc.invalidateQueries({ queryKey: ["/admin/qr-agents"] });
      toast({ title: `QR ready for ${a.name}`, description: `Code ${a.code}` });
      await downloadCard({ ...a, created_at: null, scanned: 0, installs: 0, installs_today: 0, last_scan: null });
    },
    onError: (e: any) => toast({ title: e?.message || "Couldn't save", variant: "destructive" }),
  });

  const remove = useMutation({
    mutationFn: (c: string) => api.delete(`/admin/qr-agents/${c}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/admin/qr-agents"] }),
  });

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } finally { setBusy(null); }
  };

  const totalInstalls = agents.reduce((s, a) => s + a.installs, 0);

  return (
    <div className="space-y-6">
      <Card className="bg-white/5 border-white/10">
        <CardContent className="p-5 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2"><QrCode className="h-5 w-5" /> New QR for a person</h2>
            <p className="text-sm text-gray-400">Enter their name and phone. A QR card downloads at once; every scan and install from it shows under their name.</p>
          </div>
          <form
            className="grid gap-3 sm:grid-cols-5"
            onSubmit={(e) => { e.preventDefault(); add.mutate(); }}
          >
            <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} className="sm:col-span-2 bg-white/5 border-white/10 text-white" />
            <Input placeholder="Phone (10 digits)" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} className="bg-white/5 border-white/10 text-white" />
            <Input placeholder="Place, e.g. Zudio" value={place} onChange={(e) => setPlace(e.target.value)} className="bg-white/5 border-white/10 text-white" />
            <Button type="submit" disabled={add.isPending} className="bg-emerald-600 hover:bg-emerald-500">
              {add.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create QR"}
            </Button>
            <Input placeholder="Existing printed code (optional, e.g. Z03)" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="sm:col-span-2 bg-white/5 border-white/10 text-white" />
          </form>
        </CardContent>
      </Card>

      <div className="flex items-baseline justify-between">
        <h3 className="text-white font-semibold">People &amp; their installs</h3>
        <span className="text-sm text-gray-400">Total install taps: <b className="text-emerald-400">{totalInstalls}</b></span>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
      ) : agents.length === 0 ? (
        <p className="text-gray-400 text-sm">No QR people yet.</p>
      ) : (
        <div className="grid gap-3">
          {agents.map((a) => (
            <Card key={a.code} className="bg-white/5 border-white/10">
              <CardContent className="p-4 flex flex-wrap items-center gap-4">
                <div className="min-w-[160px] flex-1">
                  <div className="text-white font-semibold">{a.name || <span className="text-gray-500">No name yet</span>}</div>
                  <div className="text-xs text-gray-400 flex flex-wrap items-center gap-x-3">
                    <span>Code {a.code}</span>
                    {a.place && <span>{a.place}</span>}
                    {a.phone && <a href={`tel:${a.phone}`} className="flex items-center gap-1 text-blue-300"><Phone className="h-3 w-3" />{a.phone}</a>}
                  </div>
                </div>
                <div className="flex gap-5 text-center">
                  <div><div className="text-lg font-bold text-white">{a.scanned}</div><div className="text-[10px] uppercase tracking-wide text-gray-500">Scanned</div></div>
                  <div><div className="text-lg font-bold text-emerald-400">{a.installs}</div><div className="text-[10px] uppercase tracking-wide text-gray-500">Install taps</div></div>
                  <div><div className="text-lg font-bold text-amber-300">{a.installs_today}</div><div className="text-[10px] uppercase tracking-wide text-gray-500">Today</div></div>
                  <div><div className="text-lg font-bold text-white">₹{a.installs * PAY_PER_INSTALL}</div><div className="text-[10px] uppercase tracking-wide text-gray-500">At ₹{PAY_PER_INSTALL}</div></div>
                </div>
                {a.name && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" className="border-white/10 bg-white/5 text-white" disabled={busy !== null} onClick={() => run(`s${a.code}`, () => shareCard(a))}>
                      {busy === `s${a.code}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
                    </Button>
                    <Button size="sm" variant="outline" className="border-white/10 bg-white/5 text-white" disabled={busy !== null} onClick={() => run(`d${a.code}`, () => downloadCard(a))}>
                      {busy === `d${a.code}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                    </Button>
                    <Button size="sm" variant="outline" className="border-white/10 bg-white/5 text-red-300"
                      onClick={() => { if (confirm(`Remove ${a.name}? Their counts stay under code ${a.code}.`)) remove.mutate(a.code); }}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
