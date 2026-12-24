// Shared by the G-Mart AI shopkeeper's server and client.

export type ShopkeeperLanguage = "mr" | "hi" | "en";

/** The greeting shown (and, on tap, spoken) when the shopkeeper opens. */
export const SHOPKEEPER_GREETING: Record<ShopkeeperLanguage, string> = {
  mr: "नमस्कार! काय हवं? बोला किंवा लिहा. यादीचा फोटो पण टाकू शकता.",
  hi: "नमस्ते! क्या चाहिए? बोलिए या लिखिए. लिस्ट की फोटो भी डाल सकते हैं.",
  en: "Hello! What do you need? Speak or type. You can also upload a photo of your list.",
};

/** Limits the client enforces before sending (the server checks them again). */
export const SHOPKEEPER_LIMITS = {
  maxTextChars: 1000,
  maxTurns: 10,
  maxAudioSeconds: 30,
  maxImageBytes: 5 * 1024 * 1024,
  maxImageSide: 1600,
  maxCartItems: 40,
  maxQuantity: 20,
} as const;
