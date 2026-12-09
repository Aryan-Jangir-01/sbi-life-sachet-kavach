export const CITY_HUBS = [
  {
    id: "Bengaluru",
    name: "Bengaluru",
    hubLabel: "Koramangala & Indiranagar Delivery Hub",
    lat: 12.9716,
    lon: 77.5946,
  },
  {
    id: "Mumbai",
    name: "Mumbai",
    hubLabel: "Andheri & Bandra West Delivery Hub",
    lat: 19.076,
    lon: 72.8777,
  },
  {
    id: "Delhi",
    name: "Delhi",
    hubLabel: "Connaught Place & South Delhi Hub",
    lat: 28.6139,
    lon: 77.209,
  },
  {
    id: "Jaipur",
    name: "Jaipur",
    hubLabel: "MI Road & Malviya Nagar Delivery Hub",
    lat: 26.9124,
    lon: 75.7873,
  },
];

export const VOICE_LANGUAGES = [
  { code: "hi-IN", label: "Hindi / Hinglish (hi-IN)" },
  { code: "en-IN", label: "English India (en-IN)" },
  { code: "ta-IN", label: "Tamil / Tanglish (ta-IN)" },
  { code: "mr-IN", label: "Marathi (mr-IN)" },
];

export const VOICE_SAMPLE_PHRASES = [
  {
    id: "rohan-hi",
    label: "Hindi: Rohan (Mother Rekha)",
    language: "hi-IN",
    transcript:
      "Mera naam Rohan Verma hai, umar 25 saal, aur meri mother Rekha Verma ko nominee banana hai.",
  },
  {
    id: "vikram-hi",
    label: "Hinglish: Vikram (Wife Meera)",
    language: "hi-IN",
    transcript:
      "Mera naam Vikram Singh hai, umar 29 saal, aur meri wife Meera ko nominee banana hai.",
  },
  {
    id: "karthik-ta",
    label: "Tamil: Karthik (Wife Divya)",
    language: "ta-IN",
    transcript: "En peyar Karthik, vayasu 27, en wife Divya nominee.",
  },
  {
    id: "priya-en",
    label: "English: Priya (Mother Lakshmi)",
    language: "en-IN",
    transcript:
      "My name is Priya Nair, age 26, and my mother Lakshmi is my nominee.",
  },
];

export const RIDE_EARNING_PRESETS = [55, 70, 95];

export const COVER_TIERS = {
  starterCover: 200000,
  normalPremium: 2,
  normalCover: 300000,
  highRiskPremium: 4,
  highRiskCover: 600000,
};
