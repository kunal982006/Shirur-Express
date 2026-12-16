// Admin → People → Technician Forms: answers from /join-technician.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Copy, Loader2, Phone, Trash2 } from "lucide-react";

const FORM_LINK = "https://shirur-express.onrender.com/join-technician";

interface Application {
  id: string;
  name: string;
  phone: string;
  area: string | null;
  skills: string[];
  availability: "full_time" | "part_time";
  days: string[];
  time_from: string | null;
  time_to: string | null;
  experience: string;
  photo_url: string | null;
  note: string | null;
  status: "new" | "called" | "joined" | "rejected";
  created_at: string;
}

const STATUS: { id: Application["status"]; label: string; tone: string }[] = [
  { id: "new", label: "New", tone: "bg-blue-500/15 text-blue-300 border-blue-500/30" },
  { id: "called", label: "Called", tone: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  { id: "joined", label: "Joined", tone: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  { id: "rejected", label: "Rejected", tone: "bg-red-500/15 text-red-300 border-red-500/30" },
];

// "14:30" → "2:30 PM"
function time12(t: string | null) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  if (Number.isNaN(h)) return t;
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

// Stored as "Electrician", "Plumber" or "Appliance Technician: Refrigerator"; group by role.
function groupSkills(skills: string[]) {
  const groups = new Map<string, string[]>();
  for (const s of skills) {
    const i = s.indexOf(": ");
    const role = i > 0 ? s.slice(0, i) : s;
    const items = groups.get(role) || [];
    if (i > 0) items.push(s.slice(i + 2));
    groups.set(role, items);
  }
  return Array.from(groups.entries());
}

export default function AdminTechnicianForms() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"all" | Application["status"]>("all");

  const { data, isLoading } = useQuery<{ applications: Application[] }>({
    queryKey: ["admin-technician-applications"],
    queryFn: () => api.get("/admin/technician-applications").then((r) => r.data),
  });
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/admin/technician-applications/${id}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-technician-applications"] }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/admin/technician-applications/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-technician-applications"] }),
  });

  const apps = data?.applications || [];
  const shown = filter === "all" ? apps : apps.filter((a) => a.status === filter);

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(FORM_LINK); toast({ title: "Form link copied" }); }
    catch { toast({ title: FORM_LINK }); }
  };
  const shareOnWhatsApp = `https://wa.me/?text=${encodeURIComponent(`Shirur Express सोबत काम करायचे आहे? हा फॉर्म भरा 👇\n${FORM_LINK}`)}`;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <p className="text-sm font-semibold text-white">Form link for technicians, electricians and plumbers</p>
        <p className="mt-1 break-all text-xs text-blue-300">{FORM_LINK}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={copyLink} className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white"><Copy className="h-3.5 w-3.5" /> Copy link</button>
          <a href={shareOnWhatsApp} target="_blank" rel="noreferrer" className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white">Share on WhatsApp</a>
          <a href="/join-technician" target="_blank" rel="noreferrer" className="rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-gray-300">Open form</a>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[{ id: "all" as const, label: `All (${apps.length})` }, ...STATUS.map((s) => ({ id: s.id, label: `${s.label} (${apps.filter((a) => a.status === s.id).length})` }))].map((f) => (
          <button key={f.id} onClick={() => setFilter(f.id)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${filter === f.id ? "border-blue-500/40 bg-blue-500/10 text-blue-300" : "border-white/10 text-gray-400"}`}>
            {f.label}
          </button>
        ))}
      </div>

      {isLoading && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-gray-500" /></div>}
      {!isLoading && shown.length === 0 && <p className="py-10 text-center text-sm text-gray-500">No forms yet. Share the link above.</p>}

      <div className="grid gap-3 md:grid-cols-2">
        {shown.map((a) => (
          <div key={a.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex gap-3">
              {a.photo_url ? (
                <a href={a.photo_url} target="_blank" rel="noreferrer" className="shrink-0">
                  <img src={a.photo_url} alt={a.name} className="h-24 w-20 rounded-xl object-cover" loading="lazy" />
                </a>
              ) : (
                <span className="grid h-24 w-20 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-2xl font-bold text-gray-400">
                  {a.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-bold text-white">{a.name}</p>
                <a href={`tel:${a.phone}`} className="mt-0.5 flex items-center gap-1 text-sm text-blue-300"><Phone className="h-3.5 w-3.5" /> {a.phone}</a>
                {a.area && <p className="text-xs text-gray-400">📍 {a.area}</p>}
                <p className="mt-1 text-xs text-gray-300">🧰 {a.experience}</p>
                <p className="text-xs text-gray-300">
                  ⏰ {a.availability === "full_time" ? "Full time" : `Part time · ${time12(a.time_from)} – ${time12(a.time_to)}`}
                </p>
              </div>
            </div>

            <div className="mt-3 space-y-1.5">
              {groupSkills(a.skills || []).map(([role, items]) => (
                <div key={role}>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">{role}</p>
                  {items.length > 0 && <div className="mt-0.5 flex flex-wrap gap-1">
                    {items.map((s) => <span key={s} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] text-gray-200">{s}</span>)}
                  </div>}
                </div>
              ))}
            </div>
            {a.note && <p className="mt-2 rounded-xl bg-white/[0.04] p-2 text-xs text-gray-300">“{a.note}”</p>}

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {STATUS.map((s) => (
                <button key={s.id} onClick={() => setStatus.mutate({ id: a.id, status: s.id })}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${a.status === s.id ? s.tone : "border-white/10 text-gray-500"}`}>
                  {s.label}
                </button>
              ))}
              <a href={`https://wa.me/91${a.phone}`} target="_blank" rel="noreferrer" className="ml-auto rounded-lg bg-emerald-600/80 px-2 py-1 text-[11px] font-semibold text-white">WhatsApp</a>
              <button onClick={() => { if (confirm(`Remove ${a.name}'s form?`)) remove.mutate(a.id); }} className="rounded-lg p-1.5 text-gray-500 hover:text-red-400" aria-label="Remove">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-2 text-[10px] text-gray-600">{new Date(a.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
