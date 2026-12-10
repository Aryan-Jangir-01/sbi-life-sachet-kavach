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

export const INDIA_SEARCH_PLACES = [
  // Bengaluru
  {
    id: "blr-koramangala",
    name: "Koramangala 4th Block",
    city: "Bengaluru",
    hubLabel: "Koramangala & Indiranagar Delivery Hub",
    address: "80 Feet Road, Koramangala 4th Block, Bengaluru, Karnataka 560034",
    lat: 12.9352,
    lon: 77.6245,
  },
  {
    id: "blr-indiranagar",
    name: "Indiranagar 100 Feet Road",
    city: "Bengaluru",
    hubLabel: "Indiranagar Central Delivery Zone",
    address: "100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038",
    lat: 12.9784,
    lon: 77.6408,
  },
  {
    id: "blr-whitefield",
    name: "Whitefield ITPL Zone",
    city: "Bengaluru",
    hubLabel: "Whitefield East Tech Delivery Hub",
    address: "ITPL Main Road, Whitefield, Bengaluru, Karnataka 560066",
    lat: 12.9698,
    lon: 77.75,
  },
  {
    id: "blr-hsr",
    name: "HSR Layout Sector 2",
    city: "Bengaluru",
    hubLabel: "HSR & Bellandur Delivery Hub",
    address: "27th Main Road, HSR Layout Sector 2, Bengaluru, Karnataka 560102",
    lat: 12.9116,
    lon: 77.6389,
  },
  {
    id: "blr-ecity",
    name: "Electronic City Phase 1",
    city: "Bengaluru",
    hubLabel: "Electronic City South Hub",
    address: "Hosur Road, Electronic City Phase 1, Bengaluru, Karnataka 560100",
    lat: 12.8452,
    lon: 77.6602,
  },
  {
    id: "blr-mgroad",
    name: "MG Road & Brigade Road",
    city: "Bengaluru",
    hubLabel: "CBD Central Bengaluru Hub",
    address: "Mahatma Gandhi Road, Shivaji Nagar, Bengaluru, Karnataka 560001",
    lat: 12.9756,
    lon: 77.6066,
  },
  // Mumbai
  {
    id: "bom-andheri-w",
    name: "Andheri West",
    city: "Mumbai",
    hubLabel: "Andheri & Bandra West Delivery Hub",
    address: "Link Road, Andheri West, Mumbai, Maharashtra 400053",
    lat: 19.1197,
    lon: 72.8464,
  },
  {
    id: "bom-bandra-w",
    name: "Bandra West",
    city: "Mumbai",
    hubLabel: "Bandra West & Khar Delivery Hub",
    address: "Linking Road, Bandra West, Mumbai, Maharashtra 400050",
    lat: 19.0596,
    lon: 72.8295,
  },
  {
    id: "bom-bkc",
    name: "Bandra Kurla Complex (BKC)",
    city: "Mumbai",
    hubLabel: "BKC Financial District Hub",
    address: "G Block, Bandra Kurla Complex, Mumbai, Maharashtra 400051",
    lat: 19.0653,
    lon: 72.868,
  },
  {
    id: "bom-lower-parel",
    name: "Lower Parel",
    city: "Mumbai",
    hubLabel: "Lower Parel & Worli Commercial Hub",
    address: "Senapati Bapat Marg, Lower Parel, Mumbai, Maharashtra 400013",
    lat: 18.9977,
    lon: 72.8376,
  },
  {
    id: "bom-powai",
    name: "Powai Hiranandani",
    city: "Mumbai",
    hubLabel: "Powai Central Suburbs Hub",
    address: "Central Avenue, Hiranandani Gardens, Powai, Mumbai, Maharashtra 400076",
    lat: 19.1176,
    lon: 72.906,
  },
  // Delhi NCR
  {
    id: "del-cp",
    name: "Connaught Place",
    city: "Delhi",
    hubLabel: "Connaught Place & South Delhi Hub",
    address: "Inner Circle, Connaught Place, New Delhi, Delhi 110001",
    lat: 28.6315,
    lon: 77.2167,
  },
  {
    id: "del-saket",
    name: "Saket District Centre",
    city: "Delhi",
    hubLabel: "Saket & Malviya Nagar South Delhi Hub",
    address: "Press Enclave Marg, Saket, New Delhi, Delhi 110017",
    lat: 28.5245,
    lon: 77.2066,
  },
  {
    id: "del-hauz-khas",
    name: "Hauz Khas",
    city: "Delhi",
    hubLabel: "Hauz Khas & Green Park Delivery Hub",
    address: "Sri Aurobindo Marg, Hauz Khas, New Delhi, Delhi 110016",
    lat: 28.5494,
    lon: 77.2001,
  },
  {
    id: "ncr-cybercity",
    name: "DLF Cyber City, Gurugram",
    city: "Delhi NCR",
    hubLabel: "Gurugram Cyber City & MG Road Hub",
    address: "DLF Phase 2, Sector 24, Gurugram, Haryana 122002",
    lat: 28.495,
    lon: 77.0895,
  },
  {
    id: "ncr-noida-18",
    name: "Noida Sector 18",
    city: "Delhi NCR",
    hubLabel: "Noida Sector 18 Central Hub",
    address: "Sector 18 Market, Noida, Uttar Pradesh 201301",
    lat: 28.5708,
    lon: 77.326,
  },
  // Jaipur
  {
    id: "jpr-mi-road",
    name: "MI Road",
    city: "Jaipur",
    hubLabel: "MI Road & Malviya Nagar Delivery Hub",
    address: "Mirza Ismail Road, Panch Batti, Jaipur, Rajasthan 302001",
    lat: 26.9157,
    lon: 75.8055,
  },
  {
    id: "jpr-malviya",
    name: "Malviya Nagar",
    city: "Jaipur",
    hubLabel: "Malviya Nagar South Jaipur Hub",
    address: "JLN Marg, Malviya Nagar, Jaipur, Rajasthan 302017",
    lat: 26.8549,
    lon: 75.8243,
  },
  {
    id: "jpr-vaishali",
    name: "Vaishali Nagar",
    city: "Jaipur",
    hubLabel: "Vaishali Nagar West Jaipur Hub",
    address: "Amrapali Marg, Vaishali Nagar, Jaipur, Rajasthan 302021",
    lat: 26.9116,
    lon: 75.7438,
  },
  // Hyderabad
  {
    id: "hyd-hitec",
    name: "HITEC City",
    city: "Hyderabad",
    hubLabel: "HITEC City & Cyberabad Hub",
    address: "Madhapur Main Road, HITEC City, Hyderabad, Telangana 500081",
    lat: 17.4435,
    lon: 78.3772,
  },
  {
    id: "hyd-madhapur",
    name: "Madhapur & Jubilee Hills",
    city: "Hyderabad",
    hubLabel: "Madhapur Corridor Delivery Hub",
    address: "100 Feet Road, Ayyappa Society, Madhapur, Hyderabad, Telangana 500081",
    lat: 17.4486,
    lon: 78.3908,
  },
  {
    id: "hyd-banjara",
    name: "Banjara Hills",
    city: "Hyderabad",
    hubLabel: "Banjara Hills Central Hub",
    address: "Road No. 12, Banjara Hills, Hyderabad, Telangana 500034",
    lat: 17.4156,
    lon: 78.4347,
  },
  // Pune
  {
    id: "pnq-koregaon",
    name: "Koregaon Park",
    city: "Pune",
    hubLabel: "Koregaon Park & Kalyani Nagar Hub",
    address: "North Main Road, Koregaon Park, Pune, Maharashtra 411001",
    lat: 18.5362,
    lon: 73.894,
  },
  {
    id: "pnq-hinjewadi",
    name: "Hinjewadi IT Park",
    city: "Pune",
    hubLabel: "Hinjewadi Phase 1 & 2 Delivery Hub",
    address: "Rajiv Gandhi Infotech Park, Hinjewadi, Pune, Maharashtra 411057",
    lat: 18.5913,
    lon: 73.7389,
  },
  {
    id: "pnq-kothrud",
    name: "Kothrud",
    city: "Pune",
    hubLabel: "Kothrud West Pune Hub",
    address: "Paud Road, Kothrud, Pune, Maharashtra 411038",
    lat: 18.5074,
    lon: 73.8077,
  },
  // Chennai
  {
    id: "maa-tnagar",
    name: "T. Nagar",
    city: "Chennai",
    hubLabel: "T. Nagar & Kodambakkam Hub",
    address: "Usman Road, Thyagaraya Nagar, Chennai, Tamil Nadu 600017",
    lat: 13.0418,
    lon: 80.2341,
  },
  {
    id: "maa-annanagar",
    name: "Anna Nagar",
    city: "Chennai",
    hubLabel: "Anna Nagar North Chennai Hub",
    address: "2nd Avenue, Anna Nagar, Chennai, Tamil Nadu 600040",
    lat: 13.085,
    lon: 80.2101,
  },
  {
    id: "maa-omr",
    name: "Sholinganallur OMR",
    city: "Chennai",
    hubLabel: "OMR IT Corridor Delivery Hub",
    address: "Old Mahabalipuram Road, Sholinganallur, Chennai, Tamil Nadu 600119",
    lat: 12.901,
    lon: 80.2279,
  },
  // Kolkata
  {
    id: "ccu-saltlake",
    name: "Salt Lake Sector V",
    city: "Kolkata",
    hubLabel: "Salt Lake Sector V Tech Hub",
    address: "EP Block, Sector V, Bidhannagar, Kolkata, West Bengal 700091",
    lat: 22.5735,
    lon: 88.4331,
  },
  {
    id: "ccu-parkstreet",
    name: "Park Street",
    city: "Kolkata",
    hubLabel: "Park Street & Esplanade Central Hub",
    address: "Mother Teresa Sarani, Park Street, Kolkata, West Bengal 700016",
    lat: 22.5535,
    lon: 88.3532,
  },
  // Ahmedabad
  {
    id: "amd-sghighway",
    name: "SG Highway",
    city: "Ahmedabad",
    hubLabel: "SG Highway & Prahlad Nagar Hub",
    address: "Sarkhej-Gandhinagar Highway, Bodakdev, Ahmedabad, Gujarat 380054",
    lat: 23.0387,
    lon: 72.5117,
  },
  {
    id: "amd-navrangpura",
    name: "Navrangpura",
    city: "Ahmedabad",
    hubLabel: "Navrangpura & CG Road Hub",
    address: "Chimanlal Girdharlal Road, Navrangpura, Ahmedabad, Gujarat 380009",
    lat: 23.0365,
    lon: 72.5611,
  },
  // Lucknow
  {
    id: "lko-gomtinagar",
    name: "Gomti Nagar",
    city: "Lucknow",
    hubLabel: "Gomti Nagar East Hub",
    address: "Vibhuti Khand, Gomti Nagar, Lucknow, Uttar Pradesh 226010",
    lat: 26.8496,
    lon: 81.0072,
  },
  {
    id: "lko-hazratganj",
    name: "Hazratganj",
    city: "Lucknow",
    hubLabel: "Hazratganj Central Lucknow Hub",
    address: "Mahatma Gandhi Marg, Hazratganj, Lucknow, Uttar Pradesh 226001",
    lat: 26.85,
    lon: 80.9499,
  },
];

export function searchLocalPlaces(query) {
  const normalized = String(query ?? "").trim().toLowerCase();
  if (!normalized) return [];

  const tokens = normalized.split(/\s+/).filter(Boolean);

  const scored = [];
  for (const place of INDIA_SEARCH_PLACES) {
    const nameLower = place.name.toLowerCase();
    const cityLower = place.city.toLowerCase();
    const hubLower = place.hubLabel.toLowerCase();
    const addrLower = place.address.toLowerCase();
    const fullText = `${nameLower} ${cityLower} ${hubLower} ${addrLower}`;

    const directMatch = fullText.includes(normalized);
    const tokenMatch =
      tokens.length > 1 && tokens.every((token) => fullText.includes(token));

    if (!directMatch && !tokenMatch) continue;

    let score = 0;
    if (nameLower.startsWith(normalized)) score += 100;
    else if (nameLower.includes(normalized)) score += 70;
    if (cityLower.startsWith(normalized)) score += 60;
    else if (cityLower.includes(normalized)) score += 40;
    if (hubLower.includes(normalized)) score += 25;
    if (addrLower.includes(normalized)) score += 15;
    if (tokenMatch && !directMatch) score += 10;

    scored.push({ place, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 6).map((item) => item.place);
}
