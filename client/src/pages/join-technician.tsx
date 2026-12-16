// Public form for technicians, electricians and plumbers who want to work with Shirur Express.
// Share link: https://shirur-express.onrender.com/join-technician
// Answers: Admin → People → Technician Forms.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera, CheckCircle2, Loader2, Wrench, Zap, Droplets } from "lucide-react";
import api from "@/lib/api";

type Role = "technician" | "electrician" | "plumber";

const ROLES: { id: Role; label: string; mr: string; icon: typeof Wrench }[] = [
  { id: "technician", label: "Appliance Technician", mr: "उपकरण दुरुस्ती", icon: Wrench },
  { id: "electrician", label: "Electrician", mr: "इलेक्ट्रिशियन", icon: Zap },
  { id: "plumber", label: "Plumber", mr: "प्लंबर", icon: Droplets },
];

// Used if the app's own lists can't be loaded.
const FALLBACK: Record<Role, string[]> = {
  technician: ["Air Conditioner (AC)", "Refrigerator", "Television (TV)", "Microwave Oven", "Water Heater (Geyser)", "Washing Machine", "Welding & Fabrication"],
  electrician: ["House Wiring", "Switchboard & Sockets", "Fan & Light Fitting", "Inverter & Battery", "MCB & Meter Board"],
  plumber: ["Tap & Mixer", "Toilet", "Water Tank", "Basin & Sink", "Pipe & Leakage", "Water Heater (Geyser)", "Water Pump"],
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const EXPERIENCE = ["Less than 1 year", "1–3 years", "3–5 years", "5–10 years", "10+ years"];

function useServiceList(category: "electrician" | "plumber") {
  return useQuery<string[]>({
    queryKey: ["join-technician", category],
    queryFn: () => api.get(`/service-problems?category=${category}`).then((r) =>
      (r.data as { name: string }[]).map((p) => p.name).filter((n) => n && n.toLowerCase() !== "others")),
    staleTime: 60 * 60 * 1000,
  });
}

// Phone photos are several MB: shrink to a passport-size JPEG before upload (saves data).
async function shrinkPhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob || file;
  } catch {
    return file;
  }
}

const card = "rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-100";
const label = "mb-2 block text-sm font-bold text-slate-900";
const sub = "font-medium text-slate-400";
const input = "h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-[15px] outline-none focus:border-primary focus:bg-white";
const chip = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors ${on ? "border-primary bg-primary text-white" : "border-slate-200 bg-white text-slate-700"}`;

export default function JoinTechnician() {
  const appliances = useServiceList("electrician");
  const plumbing = useServiceList("plumber");

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [area, setArea] = useState("");
  const [roles, setRoles] = useState<Role[]>([]);
  const [skills, setSkills] = useState<string[]>([]);
  const [availability, setAvailability] = useState<"" | "full_time" | "part_time">("");
  const [days, setDays] = useState<string[]>([]);
  const [timeFrom, setTimeFrom] = useState("");
  const [timeTo, setTimeTo] = useState("");
  const [experience, setExperience] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => { document.title = "Join Shirur Express as a Technician"; }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const lists = useMemo<Record<Role, string[]>>(() => ({
    technician: appliances.data?.length ? appliances.data : FALLBACK.technician,
    electrician: FALLBACK.electrician,
    plumber: plumbing.data?.length ? plumbing.data : FALLBACK.plumber,
  }), [appliances.data, plumbing.data]);

  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const skillKey = (role: Role, item: string) => `${ROLES.find((r) => r.id === role)!.label}: ${item}`;

  const toggleRole = (role: Role) => {
    setRoles((r) => toggle(r, role));
    // Dropping a role drops its ticked items too.
    if (roles.includes(role)) setSkills((s) => s.filter((k) => !k.startsWith(`${ROLES.find((r) => r.id === role)!.label}:`)));
  };

  const pickPhoto = (file: File | undefined) => {
    if (!file) return;
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
  };

  const submit = async () => {
    setError("");
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (!name.trim()) return setError("Please enter your name / तुमचे नाव लिहा");
    if (!/^[6-9]\d{9}$/.test(digits)) return setError("Please enter a valid 10-digit mobile number / मोबाईल नंबर तपासा");
    if (roles.length === 0) return setError("Please choose your work / तुमचे काम निवडा");
    if (skills.length === 0) return setError("Please tick what you repair / तुम्ही काय दुरुस्त करता ते निवडा");
    if (!availability) return setError("Full time or part time? / फुल टाइम की पार्ट टाइम?");
    if (availability === "part_time" && (!timeFrom || !timeTo)) return setError("Please enter your timing / वेळ लिहा");
    if (!experience) return setError("Please choose your experience / अनुभव निवडा");
    if (!photo) return setError("Please add a passport size photo / फोटो जोडा");

    setSending(true);
    try {
      const form = new FormData();
      form.append("name", name.trim());
      form.append("phone", digits);
      form.append("area", area.trim());
      form.append("skills", JSON.stringify(skills));
      form.append("availability", availability);
      form.append("days", JSON.stringify(availability === "part_time" ? days : []));
      form.append("timeFrom", timeFrom);
      form.append("timeTo", timeTo);
      form.append("experience", experience);
      form.append("note", note.trim());
      form.append("photo", await shrinkPhoto(photo), "photo.jpg");
      await api.post("/technician-applications", form);
      setDone(true);
      window.scrollTo({ top: 0 });
    } catch (e: any) {
      setError(e?.response?.data?.message || "Couldn't submit. Check your internet and try again.");
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-5">
        <div className={`${card} w-full max-w-sm p-6 text-center`}>
          <CheckCircle2 className="mx-auto mb-3 h-14 w-14 text-emerald-500" />
          <h1 className="text-xl font-extrabold text-slate-900">Thank you, {name.split(" ")[0]}! 🙏</h1>
          <p className="mt-2 text-sm text-slate-600">Your details have reached Shirur Express. Our team will call you soon.</p>
          <p className="mt-1 text-sm text-slate-500">तुमची माहिती मिळाली. आमची टीम लवकरच फोन करेल.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <header className="bg-gradient-to-br from-[#0d4294] via-[#1257c4] to-[#2f7cf6] px-5 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))] text-white">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <img src="/shirur-express-logo.png" alt="" className="h-12 w-12 rounded-2xl bg-white object-cover p-0.5" />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-white/75">Shirur Express</p>
            <h1 className="text-xl font-extrabold leading-tight">Join as a Technician</h1>
          </div>
        </div>
        <p className="mx-auto mt-3 max-w-lg text-sm text-white/85">
          Get repair jobs from homes in Shirur. Fill this 2-minute form.
          <span className="block text-white/70">शिरूरमधील घरांची दुरुस्तीची कामं मिळवा. 2 मिनिटांचा फॉर्म भरा.</span>
        </p>
      </header>

      <main className="mx-auto -mt-4 max-w-lg space-y-3 px-4">
        <section className={card}>
          <label className={label}>Full name <span className={sub}>/ पूर्ण नाव</span></label>
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ramesh Pawar" autoComplete="name" />
          <label className={`${label} mt-3`}>Mobile number <span className={sub}>/ मोबाईल</span></label>
          <input className={input} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit number" inputMode="numeric" autoComplete="tel" maxLength={14} />
          <label className={`${label} mt-3`}>Village / Area <span className={sub}>/ गाव, भाग (optional)</span></label>
          <input className={input} value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Shirur, Ramling Road" />
        </section>

        <section className={card}>
          <label className={label}>Your work <span className={sub}>/ तुमचे काम</span></label>
          <div className="grid grid-cols-3 gap-2">
            {ROLES.map(({ id, label: l, mr, icon: Icon }) => (
              <button key={id} type="button" onClick={() => toggleRole(id)}
                className={`flex flex-col items-center gap-1 rounded-2xl border p-2.5 text-center transition-colors ${roles.includes(id) ? "border-primary bg-primary/5" : "border-slate-200"}`}>
                <Icon className={`h-5 w-5 ${roles.includes(id) ? "text-primary" : "text-slate-500"}`} />
                <span className="text-[12px] font-bold leading-tight text-slate-900">{l}</span>
                <span className="text-[11px] text-slate-500">{mr}</span>
              </button>
            ))}
          </div>

          {roles.map((role) => (
            <div key={role} className="mt-4">
              <p className="mb-2 text-[13px] font-bold text-slate-700">
                {role === "plumber" ? "What plumbing work do you do?" : "What do you repair?"}{" "}
                <span className={sub}>/ काय काम करता?</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {lists[role].map((item) => {
                  const key = skillKey(role, item);
                  return (
                    <button key={key} type="button" className={chip(skills.includes(key))} onClick={() => setSkills((s) => toggle(s, key))}>
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        <section className={card}>
          <label className={label}>Availability <span className={sub}>/ कामाची वेळ</span></label>
          <div className="grid grid-cols-2 gap-2">
            {([["full_time", "Full time", "पूर्ण वेळ"], ["part_time", "Part time", "अर्धवेळ"]] as const).map(([id, l, mr]) => (
              <button key={id} type="button" onClick={() => setAvailability(id)}
                className={`rounded-2xl border p-3 text-center ${availability === id ? "border-primary bg-primary/5" : "border-slate-200"}`}>
                <span className="block text-sm font-bold text-slate-900">{l}</span>
                <span className="text-[12px] text-slate-500">{mr}</span>
              </button>
            ))}
          </div>

          {availability === "part_time" && (
            <div className="mt-4 space-y-3">
              <div>
                <p className="mb-2 text-[13px] font-bold text-slate-700">Timing <span className={sub}>/ कोणत्या वेळेत?</span></p>
                <div className="flex items-center gap-2">
                  <input type="time" className={input} value={timeFrom} onChange={(e) => setTimeFrom(e.target.value)} aria-label="From" />
                  <span className="text-sm font-semibold text-slate-500">to</span>
                  <input type="time" className={input} value={timeTo} onChange={(e) => setTimeTo(e.target.value)} aria-label="To" />
                </div>
              </div>
              <div>
                <p className="mb-2 text-[13px] font-bold text-slate-700">Days <span className={sub}>/ कोणते दिवस? (optional)</span></p>
                <div className="flex flex-wrap gap-2">
                  {DAYS.map((d) => (
                    <button key={d} type="button" className={chip(days.includes(d))} onClick={() => setDays((s) => toggle(s, d))}>{d}</button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        <section className={card}>
          <label className={label}>Experience <span className={sub}>/ अनुभव</span></label>
          <div className="flex flex-wrap gap-2">
            {EXPERIENCE.map((x) => (
              <button key={x} type="button" className={chip(experience === x)} onClick={() => setExperience(x)}>{x}</button>
            ))}
          </div>
        </section>

        <section className={card}>
          <label className={label}>Passport size photo <span className={sub}>/ पासपोर्ट फोटो</span></label>
          <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-slate-200 p-3">
            {preview ? (
              <img src={preview} alt="" className="h-20 w-16 rounded-xl object-cover" />
            ) : (
              <span className="grid h-20 w-16 place-items-center rounded-xl bg-slate-100"><Camera className="h-6 w-6 text-slate-400" /></span>
            )}
            <span className="text-sm">
              <span className="block font-bold text-primary">{preview ? "Change photo" : "Take or choose a photo"}</span>
              <span className="text-[12px] text-slate-500">Clear face, plain background / चेहरा स्पष्ट दिसावा</span>
            </span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => pickPhoto(e.target.files?.[0])} />
          </label>
        </section>

        <section className={card}>
          <label className={label}>Anything else? <span className={sub}>/ अजून काही (optional)</span></label>
          <textarea className={`${input} h-20 py-2`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I also repair coolers, I have my own bike and tools" maxLength={500} />
        </section>

        {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">{error}</p>}

        <button type="button" onClick={submit} disabled={sending}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-bold text-white shadow-lg disabled:opacity-70">
          {sending ? <><Loader2 className="h-5 w-5 animate-spin" /> Sending…</> : "Submit / पाठवा"}
        </button>
      </main>
    </div>
  );
}
