// Admin → People → Manager: the manager's login, what he is doing today, and
// vendors he removed (the admin can bring them back).
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw, UserPlus } from "lucide-react";
import api from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Manager = { id: string; username: string; phone: string | null; active: boolean; deliveredToday: number; deliveringNow: number; jobsToday: number };
type Data = {
  managers: Manager[];
  openBookings: { id: string; serviceType: string; problem: string | null; next: string; customer: { name: string }; technician: { name: string } | null }[];
  removedVendors: { id: number; businessName: string; removedAt: string; removedBy: string | null }[];
};

const CARD = "rounded-2xl border border-white/10 bg-[#111827] p-5";
const FIELD = "mt-1 bg-white/[0.04] border-white/10 text-white placeholder:text-gray-500";
const NEXT: Record<string, string> = {
  assign: "Waiting: assign technician", called: "Next: call customer", visited: "Next: reach the site",
  task_shown: "Next: show the work", finish: "Work going on", collect_payment: "Bill made, not paid", done: "Done",
};

export function AdminManager() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const empty = { username: "", phone: "", password: "" };
  const [form, setForm] = useState(empty);
  const [adding, setAdding] = useState(false);
  const [passwordFor, setPasswordFor] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const { data, isError, refetch } = useQuery<Data>({
    queryKey: ["/api/admin/managers"], queryFn: () => api.get("/admin/managers").then((r) => r.data), refetchInterval: 30000,
  });
  const action = useMutation({
    mutationFn: async (run: () => Promise<any>) => (await run()).data,
    onSuccess: (d: any) => toast({ title: d?.message || "Saved" }),
    onError: (e: any) => toast({ title: "Not done", description: e?.response?.data?.message || e?.message, variant: "destructive" }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/managers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/providers"] });
    },
  });

  if (isError && !data) return <p className="py-12 text-center text-gray-400">Could not load. <button className="text-blue-400 underline" onClick={() => refetch()}>Try again</button></p>;
  if (!data) return <Loader2 className="mx-auto my-12 h-7 w-7 animate-spin text-gray-500" />;
  const showForm = adding || data.managers.length === 0;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {data.managers.map((m) => (
        <div key={m.id} className={CARD}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-lg font-bold">{m.username}</p>
              <p className="text-sm text-gray-400">Login ID: {m.username}{m.phone ? ` · ${m.phone}` : ""}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${m.active ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"}`}>{m.active ? "Working" : "Switched off"}</span>
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[["Delivering now", m.deliveringNow], ["Delivered today", m.deliveredToday], ["Visits done today", m.jobsToday]].map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse rounded-xl bg-white/[0.04] p-3"><dt className="text-xs text-gray-400">{label}</dt><dd className="text-2xl font-bold">{value}</dd></div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="outline" className="border-white/20 bg-transparent text-gray-200" onClick={() => { setPasswordFor(passwordFor === m.id ? null : m.id); setNewPassword(""); }}>Change password</Button>
            <Button variant="outline" className="border-white/20 bg-transparent text-gray-200" disabled={action.isPending}
              onClick={() => { if (!m.active || window.confirm(`Switch off ${m.username}? They are signed out right away.`)) action.mutate(() => api.patch(`/admin/managers/${m.id}`, { active: !m.active })); }}>
              {m.active ? "Switch off" : "Switch on"}
            </Button>
          </div>
          {passwordFor === m.id && (
            <form className="mt-3 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); action.mutate(() => api.patch(`/admin/managers/${m.id}`, { password: newPassword }), { onSuccess: () => setPasswordFor(null) }); }}>
              <label className="flex-1 text-sm">New password (8 or more letters)<Input type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={FIELD} /></label>
              <Button type="submit" disabled={newPassword.length < 8 || action.isPending} className="bg-blue-600 text-white hover:bg-blue-700">Save</Button>
            </form>
          )}
        </div>
      ))}

      {showForm ? (
        <form className={`${CARD} grid gap-3 sm:grid-cols-3`} onSubmit={(e) => { e.preventDefault(); action.mutate(() => api.post("/admin/managers", form), { onSuccess: () => { setForm(empty); setAdding(false); } }); }}>
          <div className="sm:col-span-3"><h3 className="font-bold">Create manager login</h3><p className="text-sm text-gray-400">Give the login ID and password to the manager. On the login page they tap "Login with password instead".</p></div>
          <label className="text-sm">Login ID<Input placeholder="e.g. manager1" autoCapitalize="none" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s/g, "") })} className={FIELD} /></label>
          <label className="text-sm">Mobile number<Input inputMode="numeric" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} className={FIELD} /></label>
          <label className="text-sm">Password (8 or more letters)<Input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={FIELD} /></label>
          <Button type="submit" disabled={form.username.length < 3 || form.phone.length !== 10 || form.password.length < 8 || action.isPending} className="bg-emerald-600 text-white hover:bg-emerald-700 sm:col-span-3"><UserPlus className="mr-2 h-4 w-4" /> Create login</Button>
        </form>
      ) : <Button variant="outline" className="border-white/20 bg-transparent text-gray-200" onClick={() => setAdding(true)}><UserPlus className="mr-2 h-4 w-4" /> Add another manager</Button>}

      <div className={CARD}>
        <h3 className="font-bold">Technician bookings now ({data.openBookings.length})</h3>
        {data.openBookings.length === 0 ? <p className="mt-2 text-sm text-gray-500">No open bookings.</p> : (
          <ul className="mt-2 divide-y divide-white/5">
            {data.openBookings.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="min-w-0"><b>{b.problem || b.serviceType}</b> <span className="text-gray-400">· {b.customer.name}{b.technician ? ` · ${b.technician.name}` : ""}</span></span>
                <span className="text-amber-300">{NEXT[b.next] || b.next}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {data.removedVendors.length > 0 && (
        <div className={CARD}>
          <h3 className="font-bold">Vendors removed by the manager</h3>
          <ul className="mt-2 divide-y divide-white/5">
            {data.removedVendors.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                <span className="min-w-0"><b>{v.businessName}</b> <span className="text-gray-400">· {new Date(v.removedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}{v.removedBy ? ` · by ${v.removedBy}` : ""}</span></span>
                <Button size="sm" variant="outline" className="border-white/20 bg-transparent text-gray-200" disabled={action.isPending} onClick={() => action.mutate(() => api.post(`/admin/removed-vendors/${v.id}/restore`))}><RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Bring back</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
