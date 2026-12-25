// G-Mart AI shopkeeper: a bottom sheet where customers speak, type or photograph their list.
//
// Every reply text comes from the server (templates with database names and prices). Cards
// show server products. "Add all to cart" first re-checks every product with /validate-cart
// and adds only what that returns, at its prices. The conversation lives in this component's
// state only; nothing is stored.
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";
import { useCartStore } from "@/hooks/use-cart-store";
import { Camera, Loader2, Mic, Minus, Package, Plus, RotateCcw, Send, Square, Volume2, X } from "lucide-react";
import type { GroceryProduct } from "@shared/schema";
import { SHOPKEEPER_GREETING, SHOPKEEPER_LIMITS, type ShopkeeperLanguage } from "@shared/gmart-ai";
import {
  fetchSpeech, sendChat, transcribeAudio, validateCart, ShopkeeperApiError,
  type ChatTurn, type ShopkeeperStatus,
} from "./api";
import { canRecord, useRecorder } from "./useRecorder";
import {
  cartHasOtherShop, cartLinesFrom, changeQuantity, changedPrices, confirmPick, historyForServer, mergePicks, picksTotal, readyPicks, removePick, undecidedPicks,
  type CartLine, type Picks,
} from "./logic";

type Message = {
  id: number;
  role: "user" | "assistant";
  text: string;
  /** Product ids proposed in this reply (cards read from the basket). */
  itemIds?: string[];
  suggestions?: GroceryProduct[];
  notFound?: string[];
  speech?: { speechToken: string } | { greeting: ShopkeeperLanguage } | null;
  photo?: string; // object URL for the customer's own thumbnail
  error?: boolean;
};

const EXAMPLES = ["1 kg sakhar ani 2 Maggi", "Chaha powder ani dudh"];
const ACCEPTED_IMAGES = ["image/jpeg", "image/png", "image/webp"];
const MIC_HELP =
  "Ithe mic chalat nahi. App update kara, kiwa keyboard var chya 🎤 ne bola. / The mic is not available here. Update the app, or tap the 🎤 on your keyboard and speak.";
const rupees = (n: number) => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** Resizes a photo to at most 1600 px on its long side, as JPEG quality 0.8. */
async function preparePhoto(file: File): Promise<{ base64: string; mime: string; preview: string }> {
  if (!ACCEPTED_IMAGES.includes(file.type)) throw new ShopkeeperApiError("Photo JPEG, PNG kiwa WebP asava. / Use a JPEG, PNG or WebP photo.", 400);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("image"));
      i.src = url;
    });
    const scale = Math.min(1, SHOPKEEPER_LIMITS.maxImageSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    if (base64.length * 0.75 > SHOPKEEPER_LIMITS.maxImageBytes) throw new ShopkeeperApiError("Photo khup motha ahe. / The photo is too large.", 413);
    return { base64, mime: "image/jpeg", preview: url };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e instanceof ShopkeeperApiError ? e : new ShopkeeperApiError("Photo vachta ala nahi. / Could not read the photo.", 400);
  }
}

export default function ShopkeeperSheet({
  open, onOpenChange, status,
}: { open: boolean; onOpenChange: (open: boolean) => void; status: ShopkeeperStatus }) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { items: cart, addItem, updateQuantity } = useCartStore();

  const nextId = useRef(1);
  const [messages, setMessages] = useState<Message[]>(() => [
    { id: 0, role: "assistant", text: SHOPKEEPER_GREETING.mr, speech: { greeting: "mr" } },
  ]);
  const [picks, setPicks] = useState<Picks>({});
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<"" | "thinking" | "listening" | "adding">("");
  const [lastFailed, setLastFailed] = useState<{ text: string; photo?: { base64: string; mime: string; preview: string } } | null>(null);
  const [confirmLines, setConfirmLines] = useState<{ lines: CartLine[]; removed: number; priceChanged: number } | null>(null);
  const [micHelp, setMicHelp] = useState(false);
  const [playing, setPlaying] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrl = useRef<string | null>(null);
  const autoSend = useRef<number | null>(null);
  const session = useRef(0); // bumps when the sheet closes; late results of old sessions are ignored
  const fileRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const micAvailable = status.voiceIn && canRecord();

  const stopAudio = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
    audioUrl.current = null;
    setPlaying(null);
  }, []);

  // Closing the sheet: cancel the auto-send, stop playback, ignore late results.
  useEffect(() => {
    if (open) return;
    session.current++;
    if (autoSend.current) window.clearTimeout(autoSend.current);
    autoSend.current = null;
    stopAudio();
    setBusy((b) => (b === "listening" ? "" : b));
  }, [open, stopAudio]);
  useEffect(() => () => stopAudio(), [stopAudio]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  const push = (m: Omit<Message, "id">) => setMessages((ms) => [...ms, { ...m, id: nextId.current++ }]);

  const send = useCallback(
    async (text: string, photo?: { base64: string; mime: string; preview: string }) => {
      const clean = text.trim().slice(0, SHOPKEEPER_LIMITS.maxTextChars);
      if ((!clean && !photo) || busy === "thinking") return;
      const mySession = session.current;
      setInput("");
      setLastFailed(null);
      push({ role: "user", text: clean || "📷 Yadicha photo / List photo", photo: photo?.preview });
      setBusy("thinking");

      const history: ChatTurn[] = historyForServer([
        ...messages.filter((m) => m.id !== 0 && !m.error).map((m) => ({ role: m.role, text: m.photo && !m.text ? "" : m.text })),
        ...(clean ? [{ role: "user" as const, text: clean }] : []),
      ]);
      try {
        const r = await sendChat(history, photo ? { base64: photo.base64, mime: photo.mime } : undefined);
        if (mySession !== session.current) return;
        setPicks((p) => mergePicks(p, r.items));
        push({
          role: "assistant",
          text: r.reply,
          itemIds: r.items.map((i) => i.product.id),
          suggestions: r.suggestions,
          notFound: r.notFound,
          speech: r.speechToken ? { speechToken: r.speechToken } : null,
        });
      } catch (e) {
        if (mySession !== session.current) return;
        const msg = e instanceof ShopkeeperApiError ? e.message : "Kahi chukla. / Something went wrong.";
        push({ role: "assistant", text: msg, error: true });
        setLastFailed({ text: clean, photo });
      } finally {
        if (mySession === session.current) setBusy("");
      }
    },
    [busy, messages],
  );

  const recorder = useRecorder(async (wav) => {
    const mySession = session.current;
    setBusy("listening");
    try {
      const { text } = await transcribeAudio(wav);
      if (mySession !== session.current) return;
      if (!text) {
        push({ role: "assistant", text: "Aawaj spashta ala nahi. Punha bola. / I couldn't hear that, please try again.", error: true });
        return;
      }
      // Show what was heard for a moment, then send it; editing the box cancels the send.
      setInput(text);
      autoSend.current = window.setTimeout(() => {
        autoSend.current = null;
        if (mySession === session.current) void send(text);
      }, 1000);
    } catch (e) {
      if (mySession !== session.current) return;
      push({ role: "assistant", text: e instanceof ShopkeeperApiError ? e.message : "Aawaj samajla nahi. / Voice failed.", error: true });
    } finally {
      if (mySession === session.current) setBusy((b) => (b === "listening" ? "" : b));
    }
  }, open);

  const onEdit = (v: string) => {
    if (autoSend.current) window.clearTimeout(autoSend.current);
    autoSend.current = null;
    setInput(v.slice(0, SHOPKEEPER_LIMITS.maxTextChars));
  };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const photo = await preparePhoto(file);
      await send(input, photo);
    } catch (e) {
      push({ role: "assistant", text: e instanceof ShopkeeperApiError ? e.message : "Photo vachta ala nahi.", error: true });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const play = async (m: Message) => {
    if (!m.speech) return;
    if (playing === m.id) return stopAudio();
    stopAudio();
    setPlaying(m.id);
    try {
      const blob = await fetchSpeech(m.speech);
      if (!open) return setPlaying(null);
      const url = URL.createObjectURL(blob);
      audioUrl.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = stopAudio;
      await audio.play();
    } catch {
      stopAudio();
      toast({ title: "Aawaj chalu zhala nahi / Could not play the voice", variant: "destructive" });
    }
  };

  const addLines = (lines: CartLine[]) => {
    for (const l of lines) {
      addItem({ id: l.id, name: l.name, price: l.price, imageUrl: l.imageUrl, providerId: l.providerId, itemType: "grocery" });
      if (l.quantity > 1) updateQuantity(l.id, l.quantity - 1);
    }
    setPicks(undecidedPicks); // products still waiting for a size check stay in the list
    onOpenChange(false);
    toast({
      title: `🛒 ${lines.reduce((n, l) => n + l.quantity, 0)} items cart madhe takle`,
      description: "Cart tapasa ani order kara. / Review your cart and check out.",
      action: (
        <ToastAction altText="View cart" onClick={() => setLocation("/checkout")}>
          View cart
        </ToastAction>
      ),
    });
  };

  // "Add all to cart": validate on the server first, then add exactly what it returns.
  const addAll = async () => {
    const asked = readyPicks(picks).map((p) => ({ id: p.product.id, quantity: p.quantity }));
    if (!asked.length || busy) return;
    setBusy("adding");
    try {
      const validated = await validateCart(asked.slice(0, SHOPKEEPER_LIMITS.maxCartItems));
      const lines = cartLinesFrom(validated);
      const removed = asked.length - lines.length;
      const priceChanged = changedPrices(picks, lines).length;
      if (!lines.length) {
        toast({ title: "Hya vastu ata uplabdh nahit / These items are no longer available", variant: "destructive" });
        setPicks(undecidedPicks);
        return;
      }
      if (cartHasOtherShop(cart, validated.providerId) || removed > 0 || priceChanged > 0) {
        setConfirmLines({ lines, removed, priceChanged });
        return;
      }
      addLines(lines);
    } catch (e) {
      toast({ title: e instanceof ShopkeeperApiError ? e.message : "Cart madhe takta ale nahi / Could not add to cart", variant: "destructive" });
    } finally {
      setBusy("");
    }
  };

  // A tapped suggestion joins this reply's cards (and the basket) like a proposed product.
  const addSuggestion = (messageId: number, product: GroceryProduct) => {
    setPicks((ps) => mergePicks(ps, [{ product, quantity: 1, alternativeFor: null }]));
    setMessages((ms) =>
      ms.map((m) => (m.id === messageId ? { ...m, itemIds: [...(m.itemIds || []).filter((id) => id !== product.id), product.id] } : m)),
    );
  };

  const pickList = readyPicks(picks);
  const total = picksTotal(picks);
  const otherShop = confirmLines ? cartHasOtherShop(cart, confirmLines.lines[0]?.providerId || "") : false;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          className="h-[92dvh] max-h-[92dvh] rounded-t-3xl p-0 flex flex-col gap-0 pb-[env(safe-area-inset-bottom)]"
          aria-describedby="gmart-ai-desc"
        >
          <SheetHeader className="px-4 pt-4 pb-3 border-b text-left">
            <SheetTitle className="flex items-center gap-2 text-lg">
              <span className="text-2xl" aria-hidden>🧑‍🌾</span> G-Mart Bhau
            </SheetTitle>
            <SheetDescription id="gmart-ai-desc" className="text-xs">
              Bola, liha kiwa yadicha photo taka · Speak, type or snap your list
            </SheetDescription>
          </SheetHeader>

          <div ref={listRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-3 bg-[#FAFAF7]" data-testid="gmart-ai-messages">
            {messages.map((m) => (
              <div key={m.id} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div className={`max-w-[88%] ${m.role === "user" ? "items-end" : "items-start"} flex flex-col gap-2`}>
                  {m.photo && <img src={m.photo} alt="Your list" className="w-32 rounded-xl border object-cover" />}
                  <div
                    className={
                      m.role === "user"
                        ? "rounded-2xl rounded-br-md bg-[#0C831F] text-white px-3.5 py-2.5 text-[15px] leading-snug"
                        : `rounded-2xl rounded-bl-md px-3.5 py-2.5 text-[15px] leading-snug shadow-sm ${m.error ? "bg-red-50 text-red-800 border border-red-200" : "bg-white text-gray-900"}`
                    }
                  >
                    <span>{m.text}</span>
                    {m.role === "assistant" && m.speech && status.voiceOut && (
                      <button
                        onClick={() => play(m)}
                        aria-label={playing === m.id ? "Stop voice" : "Play voice"}
                        className="ml-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 text-amber-800 align-middle"
                      >
                        {playing === m.id ? <Square className="h-3.5 w-3.5" /> : <Volume2 className="h-4 w-4" />}
                      </button>
                    )}
                  </div>
                  {m.error && lastFailed && m.id === messages[messages.length - 1].id && (
                    <button
                      onClick={() => send(lastFailed.text, lastFailed.photo)}
                      className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold text-gray-700 bg-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Punha prayatna / Try again
                    </button>
                  )}
                  {m.itemIds?.filter((id) => picks[id]).map((id) => {
                    const p = picks[id];
                    return (
                      <div key={id} className="w-full flex items-center gap-3 rounded-2xl bg-white border p-2.5 shadow-sm" data-testid="gmart-ai-card">
                        {p.product.imageUrl ? (
                          <img src={p.product.imageUrl} alt="" className="h-14 w-14 rounded-xl object-contain bg-gray-50 flex-shrink-0" loading="lazy" />
                        ) : (
                          <span className="h-14 w-14 rounded-xl bg-gray-100 flex items-center justify-center flex-shrink-0"><Package className="h-6 w-6 text-gray-400" /></span>
                        )}
                        <div className="min-w-0 flex-1">
                          {p.alternativeFor !== null && (
                            <span className="inline-block mb-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              Paryay / Alternative{p.alternativeFor ? ` · ${p.alternativeFor}` : ""}
                            </span>
                          )}
                          <p className="text-[13.5px] font-semibold text-gray-900 leading-tight line-clamp-2">{p.product.name}</p>
                          {p.product.weight && <p className="text-[11px] text-gray-500">{p.product.weight}</p>}
                          <p className="text-[14px] font-bold text-gray-900 mt-0.5">{rupees(Number(p.product.price))}</p>
                          {p.needsCheck && (
                            <button
                              onClick={() => setPicks((ps) => confirmPick(ps, id))}
                              className="mt-1.5 rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-[12px] font-bold text-amber-900"
                              data-testid="gmart-ai-confirm-size"
                            >
                              Size tapasa · Chalel, nivda / OK, select
                            </button>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1.5">
                          <button aria-label="Remove" onClick={() => setPicks((ps) => removePick(ps, id))} className="h-7 w-7 rounded-full text-gray-400 hover:bg-gray-100 flex items-center justify-center">
                            <X className="h-4 w-4" />
                          </button>
                          <div className="flex items-center rounded-lg bg-[#0C831F] text-white">
                            <button aria-label="Less" className="h-8 w-8 flex items-center justify-center" onClick={() => setPicks((ps) => changeQuantity(ps, id, -1))}><Minus className="h-3.5 w-3.5" /></button>
                            <span className="w-6 text-center text-sm font-bold">{p.quantity}</span>
                            <button aria-label="More" className="h-8 w-8 flex items-center justify-center" onClick={() => setPicks((ps) => changeQuantity(ps, id, 1))}><Plus className="h-3.5 w-3.5" /></button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {m.suggestions && m.suggestions.some((p) => !picks[p.id]) && (
                    <div className="w-full min-w-0" data-testid="gmart-ai-suggestions">
                      <p className="px-1 pb-1.5 text-[13px] font-bold text-gray-700">आणखी पर्याय / More options</p>
                      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                        {m.suggestions.filter((p) => !picks[p.id]).map((p) => (
                          <div key={p.id} className="w-[116px] flex-shrink-0 flex flex-col rounded-2xl border bg-white p-2 shadow-sm">
                            {p.imageUrl ? (
                              <img src={p.imageUrl} alt="" className="h-16 w-full object-contain" loading="lazy" />
                            ) : (
                              <span className="h-16 w-full rounded-xl bg-gray-100 flex items-center justify-center"><Package className="h-6 w-6 text-gray-400" /></span>
                            )}
                            <p className="mt-1.5 text-[12px] font-semibold leading-tight text-gray-900 line-clamp-2 min-h-[30px]">{p.name}</p>
                            <p className="mt-0.5 text-[13px] font-bold text-gray-900">{rupees(Number(p.price))}</p>
                            <button
                              aria-label={`Add ${p.name}`}
                              onClick={() => addSuggestion(m.id, p)}
                              className="mt-1.5 rounded-lg border border-[#0C831F] bg-green-50 py-1.5 text-[12px] font-bold text-[#0C831F]"
                            >
                              ADD
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {m.notFound && m.notFound.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {m.notFound.map((n) => (
                        <span key={n} className="rounded-full bg-gray-100 px-2.5 py-1 text-[12px] text-gray-600">✕ {n} · Not available</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {messages.length === 1 && !busy && (
              <div className="flex flex-wrap gap-2 pt-1">
                {EXAMPLES.map((e) => (
                  <button key={e} onClick={() => send(e)} className="rounded-full border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
                    {e}
                  </button>
                ))}
                <button onClick={() => fileRef.current?.click()} className="rounded-full border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
                  📷 Upload list photo
                </button>
              </div>
            )}

            {(busy === "thinking" || busy === "listening") && (
              <div className="flex items-center gap-2 text-sm text-gray-500 px-1" role="status">
                <span className="inline-flex gap-1">
                  <span className="h-2 w-2 rounded-full bg-gray-400 animate-bounce" />
                  <span className="h-2 w-2 rounded-full bg-gray-400 animate-bounce [animation-delay:120ms]" />
                  <span className="h-2 w-2 rounded-full bg-gray-400 animate-bounce [animation-delay:240ms]" />
                </span>
                {busy === "listening" ? "Aikat ahe... / Listening..." : "Shodhat ahe... / Searching..."}
              </div>
            )}
          </div>

          {pickList.length > 0 && (
            <div className="px-3 pt-2 border-t bg-white">
              <button
                onClick={addAll}
                disabled={busy === "adding"}
                className="w-full flex items-center justify-between rounded-2xl bg-[#0C831F] text-white px-4 py-3 font-bold shadow disabled:opacity-80"
                data-testid="gmart-ai-add-all"
              >
                <span>{rupees(total)}</span>
                <span className="flex items-center gap-2">
                  {busy === "adding" && <Loader2 className="h-4 w-4 animate-spin" />}
                  Add all to cart ({pickList.length})
                </span>
              </button>
            </div>
          )}

          <div className="flex items-end gap-2 px-3 py-3 bg-white border-t">
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPTED_IMAGES.join(",")}
              className="hidden"
              onChange={(e) => onPhoto(e.target.files?.[0])}
            />
            <button
              aria-label="List photo"
              onClick={() => fileRef.current?.click()}
              disabled={busy === "thinking"}
              className="h-12 w-12 flex-shrink-0 rounded-full bg-gray-100 text-gray-700 flex items-center justify-center disabled:opacity-50"
            >
              <Camera className="h-5 w-5" />
            </button>
            <textarea
              value={input}
              onChange={(e) => onEdit(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              rows={1}
              maxLength={SHOPKEEPER_LIMITS.maxTextChars}
              placeholder={recorder.state === "recording" ? `🔴 ${recorder.seconds}s / ${SHOPKEEPER_LIMITS.maxAudioSeconds}s` : "Kay hava? / What do you need?"}
              className="flex-1 min-h-12 max-h-28 resize-none rounded-2xl bg-gray-100 px-4 py-3 text-[15px] outline-none focus:ring-2 focus:ring-amber-400"
              aria-label="Message"
            />
            {input.trim() ? (
              <button
                aria-label="Send"
                onClick={() => send(input)}
                disabled={busy === "thinking"}
                className="h-12 w-12 flex-shrink-0 rounded-full bg-[#0C831F] text-white flex items-center justify-center disabled:opacity-50"
              >
                {busy === "thinking" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
              </button>
            ) : status.voiceIn && !micAvailable ? (
              // This browser or app version gives pages no microphone: say what to do instead of hiding it.
              <button
                aria-label="Speak"
                onClick={() => setMicHelp(true)}
                className="h-12 w-12 flex-shrink-0 rounded-full bg-amber-500 text-white flex items-center justify-center"
              >
                <Mic className="h-5 w-5" />
              </button>
            ) : micAvailable ? (
              <button
                aria-label={recorder.state === "recording" ? "Stop recording" : "Speak"}
                onClick={() => (recorder.state === "recording" || recorder.state === "starting" ? recorder.stop() : recorder.start())}
                disabled={busy === "thinking" || busy === "listening"}
                className={`h-12 w-12 flex-shrink-0 rounded-full text-white flex items-center justify-center disabled:opacity-50 ${recorder.state === "recording" ? "bg-red-600 animate-pulse" : "bg-amber-500"}`}
              >
                {recorder.state === "recording" ? <Square className="h-5 w-5" /> : recorder.state === "starting" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Mic className="h-5 w-5" />}
              </button>
            ) : null}
          </div>
          {micHelp && !micAvailable && <p className="px-4 pb-2 -mt-1 text-xs text-amber-900 bg-white" role="status">{MIC_HELP}</p>}
          {recorder.error && <p className="px-4 pb-2 -mt-1 text-xs text-red-600 bg-white">{recorder.error}</p>}
        </SheetContent>
      </Sheet>

      <AlertDialog open={!!confirmLines} onOpenChange={(o) => !o && setConfirmLines(null)}>
        <AlertDialogContent className="max-w-sm rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Cart madhe takaycha? / Add to cart?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-1.5 text-sm">
                {otherShop && <p>Tumchya cart madhe dusrya dukanache saman ahe. Te kadhun G-Mart che saman takayche? / Your cart has items from another shop. Replace them with G-Mart items?</p>}
                {confirmLines && confirmLines.removed > 0 && <p>{confirmLines.removed} vastu ata uplabdh nahit, tya sodun baki takle jatil. / {confirmLines.removed} items are no longer available and will be left out.</p>}
                {confirmLines && confirmLines.priceChanged > 0 && <p>Kahi kimati badalalya ahet; navin kimati lagtil. / Some prices changed; the current prices will apply.</p>}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Nako / Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const c = confirmLines;
                setConfirmLines(null);
                if (c) addLines(c.lines);
              }}
            >
              Ho, taka / Yes, add
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
