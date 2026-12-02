// Shirur Express salon menu (our price and market price). Used by the beauty page and by the
// server's share links, which show a service's name, price and photo in WhatsApp previews.
// ─── Static Menu Data (matches salon menu with our price & market price) ─────
export interface Variant { label: string; marketPrice: number | null; ourPrice: number; }
export interface MenuItem {
  id: string;
  name: string;
  marketPrice?: number | null;
  ourPrice?: number;
  time: string;
  desc: string;
  tag?: string;
  startsFrom?: boolean;
  perStrip?: boolean;
  priceOnCall?: boolean; // no price listed yet: show "Price on call" and a Call button instead of ADD
  note?: string;
  variants?: Variant[];
  selectedVariantIdx?: number;
}
export interface MenuSection {
  id: string;
  title: string;
  short: string; // label on the category pill
  subtitle: string;
  icon: string;
  badgeColor: string;
  items: MenuItem[];
}

export const INITIAL_MENU: MenuSection[] = [
  {
    id: "sec-hair-styling",
    title: "Hair Care & Styling",
    short: "Haircuts",
    subtitle: "HAIR • All haircuts — women, kids & hair color",
    icon: "✂️",
    badgeColor: "bg-rose-100 text-rose-700",
    items: [
      { id: "hw-1", name: "Straight Cut", marketPrice: 129, ourPrice: 99, time: "20 mins", desc: "सरळ, स्वच्छ आणि क्लासिक हेअर कट." },
      { id: "hw-2", name: "U Cut", marketPrice: 189, ourPrice: 149, time: "25 mins", desc: "मागे हलकासा गोलाकार देऊन मिळणारा नॅचरल लूक." },
      { id: "hw-3", name: "V Cut", marketPrice: 189, ourPrice: 149, time: "25 mins", desc: "केसांना आकर्षक आणि शार्प V-शेप देणारा स्टायलिश कट." },
      { id: "hw-4", name: "Butterfly Cut", marketPrice: 349, ourPrice: 299, time: "40 mins", desc: "केसांना भरपूर बाऊन्स आणि ट्रेन्डी व्हॉल्युम देणारा लेअर्ड कट.", tag: "Advanced" },
      { id: "hw-5", name: "Layer Cut", marketPrice: 279, ourPrice: 249, time: "35 mins", desc: "केस दाट आणि मोकळे दिसण्यासाठी परफेक्ट स्टेप्स." },
      { id: "hw-6", name: "Feather Cut", marketPrice: 279, ourPrice: 249, time: "35 mins", desc: "हलके, मोकळे आणि चेहऱ्याला फ्रेश लूक देणारे लेअर्स." },
      { id: "hw-7", name: "Face Framing Cut", marketPrice: 349, ourPrice: 299, time: "35 mins", desc: "चेहऱ्याचा आकार उठून दिसण्यासाठी पुढच्या केसांची खास कटिंग.", tag: "Advanced" },
      { id: "hw-8", name: "Curtain Bangs with Layers", marketPrice: 399, ourPrice: 350, time: "45 mins", desc: "स्टायलिश फ्रंट फ्लिक्स आणि सुंदर बॅक लेअर्सचा कॉम्बो.", tag: "Advanced" },
      { id: "hw-9", name: "Blunt Cut / Long Bob", marketPrice: 179, ourPrice: 149, time: "30 mins", desc: "खांद्यापर्यंतचा मॉडर्न, शार्प आणि सोबर स्ट्रेट कट." },
      { id: "hw-10", name: "Soft Layer Cut", marketPrice: 399, ourPrice: 349, time: "40 mins", desc: "रोजच्या वापरासाठी एकदम नॅचरल आणि हलके लेअर्स." },
      { id: "hw-11", name: "Multi Step Cut", marketPrice: 319, ourPrice: 279, time: "40 mins", desc: "जास्त स्टेप्स आणि केसांमध्ये एक्स्ट्रा बाऊन्स हवा असल्यास." },
      { id: "hw-12", name: "90-Degree Step Cut", marketPrice: 219, ourPrice: 179, time: "35 mins", desc: "केस जाड आणि भरगच्च दिसण्यासाठी योग्य कट." },
      { id: "hw-13", name: "Voluminous Feather Cut", marketPrice: 389, ourPrice: 349, time: "45 mins", desc: "बारीक किंवा विरळ केसांसाठी हेवी व्हॉल्युम देणारा कट.", tag: "Advanced" },
      { id: "hw-14", name: "Long Hair Step Cut", marketPrice: 389, ourPrice: 349, time: "45 mins", desc: "केसांची लांबी न कमी करता दिलेला स्टायलिश स्टेप लूक." },
      { id: "hw-15", name: "Long Layer Cut", marketPrice: 389, ourPrice: 349, time: "45 mins", desc: "लांब केसांसाठी स्मूथ आणि सुंदर फ्लो देणारे लेअर्स." },
      { id: "kh-1", name: "Little Round Cut", marketPrice: 149, ourPrice: 99, time: "20 mins", desc: "लहान मुलांसाठी क्यूट, सोपा आणि नीटनेटका कट." },
      { id: "kh-2", name: "Apple Cut", marketPrice: 189, ourPrice: 149, time: "25 mins", desc: "गोड चेहऱ्यावर उठून दिसणारा गोल बाऊन्सी कट." },
      { id: "kh-3", name: "Mushroom Cut", marketPrice: 199, ourPrice: 149, time: "25 mins", desc: "मुलांसाठी सांभाळायला सोपा आणि क्लासिक मशरूम शेप." },
      { id: "kh-4", name: "Baby Bob Cut", marketPrice: 199, ourPrice: 149, time: "25 mins", desc: "लहान मुलींसाठी एकदम गोड आणि मॉडर्न बॉब कट." },
      { id: "hc-1", name: "Root Touch-Up", marketPrice: 699, ourPrice: 499, time: "45 mins", desc: "पांढरे केस आणि मुळांमधील वाढ लपवण्यासाठी झटपट कलर." },
      { id: "hc-2", name: "Full Hair Color (Global)", marketPrice: null, ourPrice: 799, startsFrom: true, time: "90 mins", desc: "मुळांपासून टोकापर्यंत एकसारखा, रिच आणि चमकदार रंग.", tag: "Advanced", note: "Starting from ₹799 • Final price depends upon hair length" },
      { id: "hc-3", name: "Hair Highlights", marketPrice: null, ourPrice: 199, perStrip: true, time: "30 mins", desc: "केसांना मॉडर्न आणि फॅशनेबल लूक देण्यासाठी हायलाइट स्ट्रिप्स.", tag: "Advanced", note: "₹199 per strip • Depends upon customer requirement & highlight color type" },
    ],
  },
  {
    id: "sec-hair-treatments",
    title: "Hair Treatments & Texture",
    short: "Treatments",
    subtitle: "HAIR • Scalp care, Keratin, Botox, Smoothening & more",
    icon: "✨",
    badgeColor: "bg-pink-100 text-pink-700",
    items: [
      { id: "hcd-1", name: "Anti-Dandruff Treatment", marketPrice: 1299, ourPrice: 999, time: "60 mins", desc: "कोंड्याचा मुळापासून नायनाट आणि टाळूची (Scalp) खोलवर स्वच्छता." },
      { id: "hcd-2", name: "Hair Regrowth Therapy", marketPrice: 399, ourPrice: 299, time: "45 mins", desc: "केस गळती रोखण्यासाठी आणि मुळे मजबूत करण्यासाठी खास उपचार.", tag: "Advanced" },
      { id: "hs-1", name: "Hair Straightening", marketPrice: null, ourPrice: 3499, startsFrom: true, time: "2.5–3 hrs", desc: "कुरळे केस कायमस्वरूपी एकदम सरळ आणि स्लीक करण्यासाठी.", tag: "Advanced", note: "टीप: केसांची लांबी व घनतेनुसार अंतिम दर ठरवले जातील, ब्युटिशियन प्रत्यक्ष पाहणी करतील." },
      { id: "hs-2", name: "Hair Smoothening", marketPrice: null, ourPrice: 4599, startsFrom: true, time: "2.5–3 hrs", desc: "केसांचा कोरडेपणा घालवून मिळणारा मऊ, रेशमी आणि नॅचरल लूक.", tag: "Advanced", note: "टीप: केसांची लांबी व घनतेनुसार अंतिम दर ठरवले जातील, ब्युटिशियन प्रत्यक्ष पाहणी करतील." },
      { id: "hs-3", name: "Keratin Treatment", marketPrice: null, ourPrice: 3999, startsFrom: true, time: "2.5 hrs", desc: "केसांना आवश्यक प्रोटीन देऊन फ्रिझिनेस (रुखेपणा) घालवण्यासाठी.", tag: "Advanced", note: "टीप: केसांची लांबी व घनतेनुसार अंतिम दर ठरवले जातील, ब्युटिशियन प्रत्यक्ष पाहणी करतील." },
      { id: "hs-4", name: "Hair Botox", marketPrice: null, ourPrice: 4499, startsFrom: true, time: "2.5 hrs", desc: "खराब झालेल्या (डॅमेज) केसांना रिपेअर करून चमकदार बनवण्यासाठी.", tag: "Advanced", note: "टीप: केसांची लांबी व घनतेनुसार अंतिम दर ठरवले जातील, ब्युटिशियन प्रत्यक्ष पाहणी करतील." },
      { id: "hs-5", name: "Nanoplastia", marketPrice: null, ourPrice: 5999, startsFrom: true, time: "3 hrs", desc: "केमिकल-फ्री फॉर्म्युला, जो केसांना देईल काचेसारखी चमक आणि स्ट्रेट लूक.", tag: "Advanced", note: "टीप: केसांची लांबी व घनतेनुसार अंतिम दर ठरवले जातील, ब्युटिशियन प्रत्यक्ष पाहणी करतील." },
      { id: "hs-6", name: "Aqua Gold Treatment", marketPrice: null, ourPrice: 6499, startsFrom: true, time: "3 hrs", desc: "कोरड्या केसांना मऊ आणि तजेलदार बनवणारी सुपर लक्झरी ट्रीटमेंट.", tag: "Advanced", note: "टीप: केसांची लांबी व घनतेनुसार अंतिम दर ठरवले जातील, ब्युटिशियन प्रत्यक्ष पाहणी करतील." },
    ],
  },
  {
    id: "sec-facials",
    title: "Facials",
    short: "Facials",
    subtitle: "SKIN • Glow, cleanup & facial treatments",
    icon: "🧖‍♀️",
    badgeColor: "bg-emerald-100 text-emerald-800",
    items: [
      { id: "fc-1", name: "Acne Facial", marketPrice: null, ourPrice: 699, time: "30 mins", desc: "पिंपल्स व तेलकटपणा कमी करणारा फेशियल." },
      { id: "fc-2", name: "Silver Facial", marketPrice: null, ourPrice: 799, time: "30 mins", desc: "चेहऱ्याला फ्रेश, उजळ लूक देणारा फेशियल." },
      { id: "fc-3", name: "Potali Facial", marketPrice: null, ourPrice: 899, time: "30 mins", desc: "गरम हर्बल पोटली मसाजचा आयुर्वेदिक फेशियल." },
      { id: "fc-4", name: "Gold Facial", marketPrice: null, ourPrice: 899, time: "30 mins", desc: "चेहऱ्यावर सोनेरी चमक आणणारा फेशियल." },
      { id: "fc-5", name: "Platinum Facial", marketPrice: null, ourPrice: 899, time: "30 mins", desc: "सणासुदीसाठी प्रीमियम ग्लो देणारा फेशियल." },
      { id: "fc-6", name: "Pearl Facial", marketPrice: null, ourPrice: 599, time: "30 mins", desc: "मोत्यासारखी नितळ चमक देणारा फेशियल." },
      { id: "fc-7", name: "Papaya Facial", marketPrice: null, ourPrice: 399, time: "30 mins", desc: "मृत त्वचा काढून चेहरा ताजातवाना करतो." },
      { id: "fc-8", name: "Aryan Veda Facial", marketPrice: null, priceOnCall: true, time: "30 mins", desc: "आयुर्वेदिक वनस्पतींचा हर्बल फेशियल.", note: "टीप: दरासाठी ब्युटिशियनला कॉल करा." },
      { id: "fc-9", name: "Face Cleanup", marketPrice: null, ourPrice: 349, time: "30 mins", desc: "चेहऱ्याची स्वच्छता व ब्लॅकहेड्स काढणे." },
      { id: "fc-10", name: "Face D-Tan", marketPrice: null, ourPrice: 199, time: "30 mins", desc: "उन्हामुळे आलेले टॅनिंग कमी करते." },
      { id: "fc-11", name: "Fruit Facial Regular", marketPrice: null, ourPrice: 499, time: "30 mins", desc: "फळांच्या अर्काने नैसर्गिक चमक." },
      { id: "fc-12", name: "Acne / Scar Treatment", marketPrice: null, ourPrice: 1499, time: "30 mins", desc: "मुरुम व त्यांचे डाग कमी करणारी ट्रीटमेंट.", tag: "Advanced" },
      { id: "fc-13", name: "Pigmentation Treatment", marketPrice: null, ourPrice: 1499, time: "30 mins", desc: "काळे डाग व वांग कमी करणारी ट्रीटमेंट.", tag: "Advanced" },
      { id: "fc-14", name: "Anti-Aging Facial", marketPrice: null, ourPrice: 1999, time: "30 mins", desc: "सुरकुत्या कमी करून तरुण लूक देतो.", tag: "Advanced" },
      { id: "fc-15", name: "CC Glow Facial Kit", marketPrice: null, ourPrice: 2499, time: "30 mins", desc: "डाग झाकून नैसर्गिक ग्लो देणारा फेशियल.", tag: "Advanced" },
      { id: "fc-16", name: "Glass Glow / BB Glow", marketPrice: null, ourPrice: 2499, time: "30 mins", desc: "काचेसारखी नितळ, चमकदार त्वचा (कोरियन ग्लो).", tag: "Advanced" },
      { id: "fc-17", name: "Fire and Ice Facial", marketPrice: null, ourPrice: 1499, time: "30 mins", desc: "गरम-थंड मास्कने पोर्स लहान करून झटपट ग्लो.", tag: "Advanced" },
      { id: "fc-18", name: "Hydra Facial", marketPrice: null, ourPrice: 1499, time: "30 mins", desc: "मशीनने खोलवर स्वच्छता व भरपूर ओलावा.", tag: "Advanced" },
      { id: "fc-19", name: "Medi Facial", marketPrice: null, ourPrice: 999, time: "30 mins", desc: "त्वचेच्या समस्येनुसार मेडिकेटेड फेशियल." },
      { id: "fc-20", name: "Diamond Facial", marketPrice: null, ourPrice: 799, time: "30 mins", desc: "हिऱ्यासारखी चमक देणारा फेशियल." },
      { id: "fc-21", name: "Bridal Facial", marketPrice: null, ourPrice: 1499, time: "30 mins", desc: "लग्नासाठी खास, दिवसभर टिकणारा ग्लो.", tag: "Advanced" },
      { id: "fc-22", name: "O3+ Facial", marketPrice: null, ourPrice: 1499, time: "30 mins", desc: "टॅनिंग कमी करून उजळ, फ्रेश लूक.", tag: "Advanced" },
      { id: "fc-23", name: "Whitening Facial", marketPrice: null, ourPrice: 799, time: "30 mins", desc: "काळपटपणा कमी करून रंग उजळवतो." },
    ],
  },
  {
    id: "sec-wax",
    title: "Hair Removal (Wax)",
    short: "Wax",
    subtitle: "WAX • Face, hands & legs waxing",
    icon: "🍯",
    badgeColor: "bg-orange-100 text-orange-800",
    items: [
      { id: "fw-1", name: "Bean Wax (Full Face)", marketPrice: 499, ourPrice: 399, time: "25 mins", desc: "चेहऱ्यावरील बारीक लव आणि केस त्रास न होता सहज काढण्यासाठी पेनलेस वॅक्स.", tag: "Advanced" },
      { id: "fw-2", name: "Brazilian Face Wax", marketPrice: 399, ourPrice: 299, time: "20 mins", desc: "अतिशय नाजूक त्वचेसाठी सौम्य, सुरक्षित आणि विना-पट्टीची (Stripless) वॅक्स.", tag: "Advanced" },
      { id: "fw-3", name: "Microwave Face Wax", marketPrice: 549, ourPrice: 449, time: "25 mins", desc: "सेन्सिटिव्ह त्वचेसाठी झटपट वितळणारी, मऊ आणि सुरक्षित वॅक्स.", tag: "Advanced" },
      { id: "fw-4", name: "Paraffin Face Wax", marketPrice: 499, ourPrice: 399, time: "30 mins", desc: "टॅनिंग काढून चेहऱ्यावर नैसर्गिक ओलावा आणि चमक टिकवणारी वॅक्स.", tag: "Advanced" },
      {
        id: "bw-1", name: "Regular Gel Wax", time: "25–40 mins",
        desc: "कमी खर्चात रोजच्या देखभालीसाठी सोपी आणि जलद जेल वॅक्सिंग.",
        selectedVariantIdx: 0,
        variants: [
          { label: "Hands", marketPrice: 199, ourPrice: 149 },
          { label: "Legs", marketPrice: 299, ourPrice: 249 },
        ],
      },
      {
        id: "bw-2", name: "Rica Italian Wax", time: "30–45 mins",
        desc: "कमी वेदना आणि मऊ त्वचेसाठी खास केमिकल-फ्री इटालियन वॅक्स.",
        tag: "Advanced",
        selectedVariantIdx: 0,
        variants: [
          { label: "Hands", marketPrice: 499, ourPrice: 399 },
          { label: "Legs", marketPrice: 849, ourPrice: 699 },
        ],
      },
      {
        id: "bw-3", name: "Roll-On Cartridge Wax", time: "30–45 mins",
        desc: "स्वच्छ, वेगवान आणि अजिबात पसारा न होणारी 100% हायजिनिक वॅक्स.",
        tag: "Advanced",
        selectedVariantIdx: 0,
        variants: [
          { label: "Hands", marketPrice: 549, ourPrice: 449 },
          { label: "Legs", marketPrice: 1199, ourPrice: 999 },
        ],
      },
      {
        id: "bw-4", name: "Brazilian Body Wax", time: "20–45 mins",
        desc: "फक्त केसांना पकडणारी आणि त्वचेला अजिबात ताण न देणारी प्रीमियम वॅक्स.",
        tag: "Advanced",
        selectedVariantIdx: 0,
        variants: [
          { label: "Hands", marketPrice: 599, ourPrice: 499 },
          { label: "Legs", marketPrice: 1199, ourPrice: 999 },
        ],
      },
    ],
  },
  {
    id: "sec-makeup-studio",
    title: "Makeup & Studio Services",
    short: "Makeup",
    subtitle: "STUDIO • Makeup, manicure & pedicure",
    icon: "💄",
    badgeColor: "bg-purple-100 text-purple-800",
    items: [
      { id: "hf-1", name: "Basic Manicure", marketPrice: 349, ourPrice: 299, time: "35 mins", desc: "हातांची मूलभूत स्वच्छता, नखांचा शेप आणि हलका मसाज." },
      { id: "hf-2", name: "Spa Glow Manicure", marketPrice: 699, ourPrice: 599, time: "45 mins", desc: "टॅनिंग घालवणारा स्क्रब, पॅक आणि हातांना ग्लो देणारा डीप मसाज.", tag: "Advanced" },
      { id: "hf-3", name: "Basic Pedicure", marketPrice: 599, ourPrice: 499, time: "45 mins", desc: "पायांची स्वच्छता, टाचांची काळजी आणि रिलॅक्सिंग मसाज." },
      { id: "hf-4", name: "Spa Glow Pedicure", marketPrice: 899, ourPrice: 799, time: "60 mins", desc: "मृत त्वचा काढून भेगा भरण्यासाठी आणि पायांना मऊ करण्यासाठी खास स्पा.", tag: "Advanced" },
    ],
  },
];

/** A service by its menu id, with the section it belongs to. */
export function findSalonService(id: string): { section: MenuSection; item: MenuItem } | null {
  for (const section of INITIAL_MENU) {
    const item = section.items.find((i) => i.id === id);
    if (item) return { section, item };
  }
  return null;
}
