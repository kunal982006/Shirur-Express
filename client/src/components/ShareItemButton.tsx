// Small share icon on dish and salon service cards. Tapping it opens the phone's share sheet with
// a picture card of the item and a link (see lib/share-item.ts). Where the share sheet isn't
// available (older app version, computer) it offers WhatsApp, Instagram, copy link and save picture.
import { useState } from "react";
import { Copy, Download, Instagram, Loader2, MessageCircle, Share2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { downloadShareCard, shareItem, shareLink, shareText, type ShareableItem } from "@/lib/share-item";

interface ShareItemButtonProps {
  item: ShareableItem;
  className?: string;
  /** "overlay": white circle on a photo; "inline": plain icon next to text. */
  variant?: "overlay" | "inline";
}

export function ShareItemButton({ item, className = "", variant = "overlay" }: ShareItemButtonProps) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const onClick = async (event: React.MouseEvent) => {
    // The cards open the shop / add to cart on tap; the share icon must not.
    event.stopPropagation();
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const result = await shareItem(item);
      if (result === "fallback") setMenuOpen(true);
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareText(item));
      toast({ title: "Link copied", description: "Paste it in any chat to share." });
    } catch {
      toast({ title: "Couldn't copy", description: shareLink(item) });
    }
    setMenuOpen(false);
  };

  const savePicture = async () => {
    const ok = await downloadShareCard(item);
    toast(ok ? { title: "Picture saved" } : { title: "Couldn't make the picture", variant: "destructive" });
    return ok;
  };

  const styles = variant === "overlay"
    ? "h-7 w-7 rounded-full bg-white/90 text-slate-700 shadow-sm backdrop-blur hover:bg-white"
    : "h-7 w-7 rounded-full text-slate-500 hover:bg-slate-100";

  return (
    <>
      <button
        type="button"
        aria-label={`Share ${item.name}`}
        onClick={onClick}
        className={`inline-flex shrink-0 items-center justify-center transition active:scale-90 ${styles} ${className}`}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
      </button>

      <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogContent className="max-w-sm" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>Share {item.name}</DialogTitle>
            <DialogDescription>Send it to friends and family.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText(item))}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-3 rounded-xl border p-3 font-semibold hover:bg-green-50"
            >
              <MessageCircle className="h-5 w-5 text-green-600" /> WhatsApp
            </a>
            <button
              type="button"
              onClick={async () => {
                // Instagram can't take a link from a website: save the picture, then post it.
                if (await savePicture()) toast({ title: "Now open Instagram", description: "Add the saved picture to your story or post." });
                setMenuOpen(false);
              }}
              className="flex items-center gap-3 rounded-xl border p-3 text-left font-semibold hover:bg-pink-50"
            >
              <Instagram className="h-5 w-5 text-pink-600" /> Instagram (save picture)
            </button>
            <button type="button" onClick={copyLink} className="flex items-center gap-3 rounded-xl border p-3 text-left font-semibold hover:bg-slate-50">
              <Copy className="h-5 w-5 text-slate-600" /> Copy link
            </button>
            <button
              type="button"
              onClick={async () => { await savePicture(); setMenuOpen(false); }}
              className="flex items-center gap-3 rounded-xl border p-3 text-left font-semibold hover:bg-slate-50"
            >
              <Download className="h-5 w-5 text-slate-600" /> Save picture
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
