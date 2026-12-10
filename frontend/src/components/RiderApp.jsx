import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Award,
  BadgeCheck,
  CheckCircle2,
  CloudRain,
  Compass,
  Cpu,
  Download,
  ExternalLink,
  History,
  Loader2,
  LocateFixed,
  MapPin,
  Moon,
  Navigation,
  QrCode,
  Search,
  ShieldCheck,
  Sun,
  Wallet,
  Wind,
  X,
  Zap,
} from "lucide-react";
import {
  completeRide,
  downloadRiderCoi,
  getRiderTransactions,
  getWeatherPreview,
  verifyCoiQr,
} from "@/lib/api";
import {
  computeStaticCoiSig,
  staticGetWeatherPreview,
} from "@/lib/staticEngine";
import {
  CITY_HUBS,
  COVER_TIERS,
  RIDE_EARNING_PRESETS,
  searchLocalPlaces,
} from "@/lib/constants";
import { cn, formatINR, formatShortDateTime } from "@/lib/utils";
import { LeafletRiskMap } from "@/components/LeafletRiskMap";
import { VoiceOnboard } from "@/components/VoiceOnboard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

const DEFAULT_COI_HMAC_SECRET = "SBI-LIFE-SACHET-KAVACH-COI-HMAC-V1-2026";

function isStaticSandboxMode() {
  if (import.meta.env.VITE_STATIC_FALLBACK === "true") return true;
  if (typeof window !== "undefined" && window.location.hostname.endsWith(".github.io")) {
    return true;
  }
  return false;
}

async function computeExpectedCoiSig(rider) {
  if (!rider?.id) return "";
  const activeCover = Math.round(Number(rider.active_cover || 0));
  const policyStatus = String(rider.policy_status || "ACTIVE").trim().toUpperCase();
  if (isStaticSandboxMode() || typeof window === "undefined" || !window.crypto?.subtle) {
    return computeStaticCoiSig(rider.id, activeCover, policyStatus);
  }
  const encoder = new TextEncoder();
  const key = await window.crypto.subtle.importKey(
    "raw",
    encoder.encode(DEFAULT_COI_HMAC_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const payload = `${String(rider.id).trim()}|${activeCover}|${policyStatus}`;
  const signature = await window.crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payload)
  );
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()
    .slice(0, 16);
}

/** Parse and clamp an ML risk score into [0, 1], returning null when absent or invalid. */
function parseRiskScore(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.min(1, Math.max(0, num));
}

const NOMINATIM_BASE_URL = "https://nominatim.openstreetmap.org";

/** Parse "lat, lon" or "lat lon" coordinate strings into validated WGS84 coordinates. */
function parseCoordinateQuery(rawQuery) {
  const match = String(rawQuery || "")
    .trim()
    .match(
      /^([+-]?\d+(?:\.\d+)?)\s*(?:°\s*[NS]?)?\s*[,\s]\s*([+-]?\d+(?:\.\d+)?)\s*(?:°\s*[EW]?)?$/i
    );
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }
  return {
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
  };
}

function buildHubAddress(hub) {
  if (hub?.address) return hub.address;
  return [hub?.hubLabel, hub?.name, "India"].filter(Boolean).join(", ");
}

function normalizeLocalPlace(place) {
  const lat = Number(place.lat);
  const lon = Number(place.lon);
  const title = String(place.name || place.city || "Delivery Zone").trim();
  const subtitle = [place.city, place.hubLabel]
    .filter((part) => part && part.toLowerCase() !== title.toLowerCase())
    .join(" • ");
  return {
    id: place.id || `local-${lat.toFixed(4)}-${lon.toFixed(4)}`,
    name: title.slice(0, 76),
    subtitle: subtitle || place.address || "India Delivery Hub",
    hubLabel: place.hubLabel || place.city || title,
    address: place.address || [place.hubLabel, place.city, "India"].filter(Boolean).join(", "),
    lat,
    lon,
    source: "local",
  };
}

function formatNominatimSearchItem(item) {
  const lat = Number(item?.lat);
  const lon = Number(item?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  const addr = item.address || {};
  const displayParts = String(item.display_name || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const rawTitle =
    String(item.name || "").trim() ||
    addr.suburb ||
    addr.neighbourhood ||
    addr.road ||
    addr.city_district ||
    addr.city ||
    addr.town ||
    addr.village ||
    displayParts[0] ||
    "Pinned Location";

  const locality =
    addr.suburb || addr.neighbourhood || addr.road || addr.city_district || "";
  const city =
    addr.city || addr.town || addr.village || addr.state_district || "";
  const state = addr.state || "";

  const subtitleParts = [];
  for (const part of [locality, city, state]) {
    if (
      part &&
      part.toLowerCase() !== rawTitle.toLowerCase() &&
      !subtitleParts.some((existing) => existing.toLowerCase() === part.toLowerCase())
    ) {
      subtitleParts.push(part);
    }
  }

  const subtitle =
    subtitleParts.join(", ") || displayParts.slice(1, 4).join(", ") || "India";

  return {
    id: `osm-${item.place_id || `${lat.toFixed(4)}-${lon.toFixed(4)}`}`,
    name: rawTitle.slice(0, 76),
    subtitle,
    hubLabel: [locality || rawTitle, city || state].filter(Boolean).join(", ") || rawTitle,
    address: item.display_name || subtitle || rawTitle,
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
    source: "osm",
  };
}

function mergeAndDedupePlaces(localMatches, remoteMatches, coordMatch) {
  const merged = [];

  if (coordMatch) {
    merged.push({
      id: `coord-${coordMatch.lat.toFixed(4)}-${coordMatch.lon.toFixed(4)}`,
      name: `Coordinates (${coordMatch.lat.toFixed(4)}, ${coordMatch.lon.toFixed(4)})`,
      subtitle: "Jump directly to exact latitude & longitude",
      hubLabel: "Direct Coordinate Pin",
      address: `${coordMatch.lat.toFixed(5)}, ${coordMatch.lon.toFixed(5)}`,
      lat: coordMatch.lat,
      lon: coordMatch.lon,
      source: "coords",
    });
  }

  const addUnique = (candidate) => {
    if (!candidate || !Number.isFinite(candidate.lat) || !Number.isFinite(candidate.lon)) {
      return;
    }
    const isDup = merged.some(
      (existing) =>
        (Math.abs(existing.lat - candidate.lat) < 0.002 &&
          Math.abs(existing.lon - candidate.lon) < 0.002) ||
        (existing.name.toLowerCase() === candidate.name.toLowerCase() &&
          Math.abs(existing.lat - candidate.lat) < 0.12 &&
          Math.abs(existing.lon - candidate.lon) < 0.12)
    );
    if (!isDup) merged.push(candidate);
  };

  for (const local of localMatches) {
    addUnique(normalizeLocalPlace(local));
  }
  for (const remote of remoteMatches) {
    addUnique(remote);
  }

  return merged.slice(0, 7);
}

async function fetchNominatimForward(query, signal) {
  const url = `${NOMINATIM_BASE_URL}/search?format=jsonv2&countrycodes=in&limit=6&addressdetails=1&q=${encodeURIComponent(
    query
  )}`;
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw new Error(`Nominatim search failed (${response.status})`);
  }
  const data = await response.json();
  if (!Array.isArray(data)) return [];
  return data.map(formatNominatimSearchItem).filter(Boolean);
}

async function reverseGeocodeCoordinates(lat, lon, sourceType, signal) {
  const fallbackLabel =
    sourceType === "gps"
      ? `Live GPS (${lat.toFixed(4)}, ${lon.toFixed(4)})`
      : sourceType === "search"
        ? `Coordinates (${lat.toFixed(4)}, ${lon.toFixed(4)})`
        : `Custom Pin (${lat.toFixed(4)}, ${lon.toFixed(4)})`;

  const fallbackResult = {
    name: fallbackLabel,
    hubLabel:
      sourceType === "gps" ? "Live GPS Coordinates" : "Custom Map Coordinates",
    address: `${lat.toFixed(5)}, ${lon.toFixed(5)}, India`,
  };

  try {
    const url = `${NOMINATIM_BASE_URL}/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lon)}&addressdetails=1`;
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal,
    });
    if (!response.ok) return fallbackResult;
    const data = await response.json();
    const addr = data?.address || {};
    const area =
      addr.suburb ||
      addr.neighbourhood ||
      addr.road ||
      addr.hamlet ||
      addr.city_district ||
      "";
    const cityOrTown =
      addr.city ||
      addr.town ||
      addr.village ||
      addr.state_district ||
      addr.state ||
      "";

    const resolvedName =
      String(data?.name || "").trim() ||
      area ||
      cityOrTown ||
      fallbackLabel;
    const hubLabelParts = [area, cityOrTown].filter(
      (part, idx, arr) =>
        part && arr.findIndex((p) => p.toLowerCase() === part.toLowerCase()) === idx
    );

    return {
      name: resolvedName.slice(0, 76),
      hubLabel: hubLabelParts.join(", ") || fallbackResult.hubLabel,
      address: data?.display_name || fallbackResult.address,
    };
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    return fallbackResult;
  }
}

const PIN_SOURCE_META = {
  hub: {
    label: "Hub",
    badgeVariant: "navy",
  },
  search: {
    label: "Searched",
    badgeVariant: "default",
  },
  gps: {
    label: "Live GPS",
    badgeVariant: "emerald",
  },
  "map-click": {
    label: "Custom Pin",
    badgeVariant: "amber",
  },
};

export function RiderApp({
  selectedRider,
  backendOnline,
  onSelectRider,
  onRiderCreated,
  onRiderUpdated,
  onDataChanged,
}) {
  const [isRainOrNight, setIsRainOrNight] = useState(false);
  const [rideEarning, setRideEarning] = useState(70);
  const [completingRide, setCompletingRide] = useState(false);
  const [rideFeedback, setRideFeedback] = useState(null);
  const [rideError, setRideError] = useState(null);
  const [coverFlash, setCoverFlash] = useState(false);

  const [transactions, setTransactions] = useState([]);
  const [loadingTxns, setLoadingTxns] = useState(false);

  const [selectedHub, setSelectedHub] = useState(() => ({
    ...CITY_HUBS[0],
    address: buildHubAddress(CITY_HUBS[0]),
  }));
  const [mapStyle, setMapStyle] = useState("hybrid");
  const [zoomLevel, setZoomLevel] = useState(14);
  const [pinSource, setPinSource] = useState("hub");
  const [locationAccuracyM, setLocationAccuracyM] = useState(null);
  const [autoOpenPopup, setAutoOpenPopup] = useState(true);

  const [locationQuery, setLocationQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [searchStatusMessage, setSearchStatusMessage] = useState(null);

  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsStatus, setGpsStatus] = useState(null);
  const [reverseGeocoding, setReverseGeocoding] = useState(false);

  const [weatherPreview, setWeatherPreview] = useState(null);
  const [loadingWeather, setLoadingWeather] = useState(false);

  const searchWrapperRef = useRef(null);
  const searchInputRef = useRef(null);
  const suppressNextSearchRef = useRef(false);
  const searchDebounceTimerRef = useRef(null);
  const searchAbortRef = useRef(null);
  const searchRequestIdRef = useRef(0);
  const searchResultsQueryRef = useRef("");
  const reverseGeoAbortRef = useRef(null);
  const reverseGeoRequestIdRef = useRef(0);
  const gpsRequestIdRef = useRef(0);
  const selectedHubCityRef = useRef(CITY_HUBS[0].name);
  selectedHubCityRef.current = selectedHub.name;

  const [downloadingCoi, setDownloadingCoi] = useState(false);
  const [coiFeedback, setCoiFeedback] = useState(null);
  const [coiError, setCoiError] = useState(null);
  const [qrSealStatus, setQrSealStatus] = useState({
    loading: false,
    valid: null,
    sig: "",
    message: "",
    error: null,
  });

  useEffect(() => {
    setRideFeedback(null);
    setRideError(null);
    setCoiFeedback(null);
    setCoiError(null);
  }, [selectedRider?.id]);

  const verifySelectedRiderSeal = useCallback(async (rider, explicitSig) => {
    if (!rider?.id) {
      setQrSealStatus({
        loading: false,
        valid: null,
        sig: "",
        message: "",
        error: null,
      });
      return;
    }
    setQrSealStatus((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const sig = explicitSig || (await computeExpectedCoiSig(rider));
      const res = await verifyCoiQr(rider.id, sig);
      setQrSealStatus({
        loading: false,
        valid: Boolean(res?.valid),
        sig: res?.sig || sig,
        message:
          res?.message ||
          (res?.valid
            ? "HMAC QR seal verified against SBI Life Sachet Kavach registry."
            : "COI QR signature requires server verification."),
        error: null,
      });
    } catch (err) {
      const fallbackSig = explicitSig || computeStaticCoiSig(
        rider.id,
        rider.active_cover,
        rider.policy_status
      );
      setQrSealStatus({
        loading: false,
        valid: null,
        sig: fallbackSig,
        message: "",
        error: err instanceof Error ? err.message : "Unable to verify QR seal.",
      });
    }
  }, []);

  useEffect(() => {
    if (!selectedRider?.id || !backendOnline) {
      setQrSealStatus({
        loading: false,
        valid: null,
        sig: "",
        message: "",
        error: null,
      });
      return;
    }
    void verifySelectedRiderSeal(selectedRider);
  }, [
    selectedRider?.id,
    selectedRider?.active_cover,
    selectedRider?.policy_status,
    backendOnline,
    verifySelectedRiderSeal,
  ]);

  const handleDownloadCoi = async () => {
    if (!selectedRider?.id || downloadingCoi) return;
    setDownloadingCoi(true);
    setCoiError(null);
    setCoiFeedback(null);
    try {
      const info = await downloadRiderCoi(selectedRider);
      setCoiFeedback({
        filename:
          info?.filename || `SBI-Life-Sachet-Kavach-COI-${selectedRider.id}.pdf`,
        mode: info?.mode || "live-pdf",
        sig: info?.sig || "",
      });
      await verifySelectedRiderSeal(selectedRider, info?.sig);
    } catch (err) {
      setCoiError(
        err instanceof Error
          ? err.message
          : "Unable to download Certificate of Insurance (QR PDF)."
      );
    } finally {
      setDownloadingCoi(false);
    }
  };

  const loadTransactions = useCallback(async (riderId) => {
    setLoadingTxns(true);
    try {
      const res = await getRiderTransactions(riderId);
      setTransactions(Array.isArray(res?.transactions) ? res.transactions : []);
    } catch {
      setTransactions([]);
    } finally {
      setLoadingTxns(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedRider?.id || !backendOnline) {
      setTransactions([]);
      return;
    }
    void loadTransactions(selectedRider.id);
  }, [selectedRider?.id, backendOnline, loadTransactions]);

  useEffect(() => {
    let cancelled = false;
    setLoadingWeather(true);
    const weatherArgs = {
      lat: selectedHub.lat,
      lon: selectedHub.lon,
      isRainOrNight,
      city: String(selectedHubCityRef.current || "Bengaluru").slice(0, 80),
    };
    const previewCall = backendOnline
      ? getWeatherPreview(weatherArgs)
      : staticGetWeatherPreview(weatherArgs);

    void previewCall
      .then((res) => {
        if (!cancelled) setWeatherPreview(res);
      })
      .catch(() => {
        if (!cancelled) setWeatherPreview(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingWeather(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedHub.lat, selectedHub.lon, isRainOrNight, backendOnline]);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (
        searchWrapperRef.current &&
        !searchWrapperRef.current.contains(event.target)
      ) {
        setSearchDropdownOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (searchDebounceTimerRef.current) {
        window.clearTimeout(searchDebounceTimerRef.current);
      }
      searchAbortRef.current?.abort();
      reverseGeoAbortRef.current?.abort();
    };
  }, []);

  const cancelPendingSearch = useCallback(() => {
    searchRequestIdRef.current += 1;
    if (searchDebounceTimerRef.current) {
      window.clearTimeout(searchDebounceTimerRef.current);
      searchDebounceTimerRef.current = null;
    }
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    setSearchingPlaces(false);
  }, []);

  const enrichPinnedLocationAddress = useCallback(async (lat, lon, sourceType) => {
    reverseGeoAbortRef.current?.abort();
    const controller = new AbortController();
    reverseGeoAbortRef.current = controller;
    const reqId = ++reverseGeoRequestIdRef.current;
    setReverseGeocoding(true);

    try {
      const resolved = await reverseGeocodeCoordinates(
        lat,
        lon,
        sourceType,
        controller.signal
      );
      if (reqId !== reverseGeoRequestIdRef.current) return;
      setSelectedHub((prev) => {
        if (
          Math.abs(prev.lat - lat) > 1e-5 ||
          Math.abs(prev.lon - lon) > 1e-5
        ) {
          return prev;
        }
        return {
          ...prev,
          name: resolved.name,
          hubLabel: resolved.hubLabel,
          address: resolved.address,
        };
      });
    } catch (err) {
      if (err?.name !== "AbortError" && reqId === reverseGeoRequestIdRef.current) {
        setSelectedHub((prev) => ({
          ...prev,
          address: prev.address || `${lat.toFixed(5)}, ${lon.toFixed(5)}, India`,
        }));
      }
    } finally {
      if (reqId === reverseGeoRequestIdRef.current) {
        setReverseGeocoding(false);
      }
    }
  }, []);

  useEffect(() => {
    if (suppressNextSearchRef.current) {
      suppressNextSearchRef.current = false;
      return;
    }

    const trimmed = locationQuery.trim();
    if (!trimmed) {
      cancelPendingSearch();
      setSearchResults([]);
      setSearchDropdownOpen(false);
      setHighlightedIndex(-1);
      setSearchStatusMessage(null);
      return;
    }

    const coordMatch = parseCoordinateQuery(trimmed);
    const localMatches =
      typeof searchLocalPlaces === "function" ? searchLocalPlaces(trimmed) : [];
    const instantMerged = mergeAndDedupePlaces(localMatches, [], coordMatch);

    setSearchResults(instantMerged);
    searchResultsQueryRef.current = trimmed;
    setHighlightedIndex(instantMerged.length > 0 ? 0 : -1);
    setSearchDropdownOpen(instantMerged.length > 0 || trimmed.length >= 2);
    setSearchStatusMessage(null);

    if (coordMatch || trimmed.length < 2) {
      cancelPendingSearch();
      return;
    }

    if (searchDebounceTimerRef.current) {
      window.clearTimeout(searchDebounceTimerRef.current);
    }
    searchAbortRef.current?.abort();
    const reqId = ++searchRequestIdRef.current;
    setSearchingPlaces(true);

    searchDebounceTimerRef.current = window.setTimeout(async () => {
      const controller = new AbortController();
      searchAbortRef.current = controller;
      try {
        const remotePlaces = await fetchNominatimForward(
          trimmed,
          controller.signal
        );
        if (reqId !== searchRequestIdRef.current) return;
        const combined = mergeAndDedupePlaces(
          localMatches,
          remotePlaces,
          coordMatch
        );
        setSearchResults(combined);
        searchResultsQueryRef.current = trimmed;
        setHighlightedIndex(combined.length > 0 ? 0 : -1);
        setSearchDropdownOpen(true);
        if (combined.length === 0) {
          setSearchStatusMessage(
            `No Indian locations matched "${trimmed}". Try a city/locality or lat, lon.`
          );
        }
      } catch (err) {
        if (err?.name === "AbortError" || reqId !== searchRequestIdRef.current) {
          return;
        }
        if (instantMerged.length === 0) {
          setSearchStatusMessage(
            "OpenStreetMap search unavailable right now — local hub suggestions remain active."
          );
        }
      } finally {
        if (reqId === searchRequestIdRef.current) {
          setSearchingPlaces(false);
        }
      }
    }, 320);

    return () => {
      if (searchDebounceTimerRef.current) {
        window.clearTimeout(searchDebounceTimerRef.current);
      }
      searchAbortRef.current?.abort();
    };
  }, [locationQuery, cancelPendingSearch]);

  const handleSelectCityHub = useCallback(
    (hub) => {
      cancelPendingSearch();
      reverseGeoAbortRef.current?.abort();
      reverseGeoRequestIdRef.current += 1;
      gpsRequestIdRef.current += 1;
      setLocatingGps(false);
      setReverseGeocoding(false);

      setSelectedHub({
        ...hub,
        address: buildHubAddress(hub),
      });
      setPinSource("hub");
      setZoomLevel(14);
      setLocationAccuracyM(null);
      setAutoOpenPopup(true);
      setGpsStatus(null);
      setSearchStatusMessage(null);
      setSearchDropdownOpen(false);
      setHighlightedIndex(-1);
      setLocationQuery("");
    },
    [cancelPendingSearch]
  );

  const handleSelectSearchResult = useCallback(
    (place) => {
      if (!place || !Number.isFinite(place.lat) || !Number.isFinite(place.lon)) {
        return;
      }
      cancelPendingSearch();
      gpsRequestIdRef.current += 1;
      setLocatingGps(false);

      const cleanLat = Number(Number(place.lat).toFixed(6));
      const cleanLon = Number(Number(place.lon).toFixed(6));
      const nextLabel = String(place.name || "Searched Location").slice(0, 76);

      if (nextLabel !== locationQuery) {
        suppressNextSearchRef.current = true;
      }
      setLocationQuery(nextLabel);
      setSearchDropdownOpen(false);
      setHighlightedIndex(-1);
      setSearchStatusMessage(null);
      setGpsStatus(null);

      setSelectedHub({
        id: place.id || `search-${cleanLat.toFixed(4)}-${cleanLon.toFixed(4)}`,
        name: String(place.name || "Searched Location").slice(0, 76),
        hubLabel: place.hubLabel || place.subtitle || place.name,
        address: place.address || place.hubLabel || place.subtitle || place.name,
        lat: cleanLat,
        lon: cleanLon,
      });
      setPinSource("search");
      setZoomLevel(15);
      setLocationAccuracyM(null);
      setAutoOpenPopup(true);

      if (place.source === "coords") {
        void enrichPinnedLocationAddress(cleanLat, cleanLon, "search");
      } else {
        reverseGeoAbortRef.current?.abort();
        reverseGeoRequestIdRef.current += 1;
        setReverseGeocoding(false);
      }
    },
    [cancelPendingSearch, enrichPinnedLocationAddress, locationQuery]
  );

  const handleSearchSubmit = async (e) => {
    e.preventDefault();
    const trimmed = locationQuery.trim();
    if (!trimmed) {
      setSearchStatusMessage("Enter an Indian locality, landmark, city, or lat, lon.");
      setSearchDropdownOpen(true);
      return;
    }

    if (
      searchDropdownOpen &&
      highlightedIndex >= 0 &&
      searchResults[highlightedIndex]
    ) {
      handleSelectSearchResult(searchResults[highlightedIndex]);
      return;
    }

    const coordMatch = parseCoordinateQuery(trimmed);
    if (coordMatch) {
      handleSelectSearchResult({
        id: `coord-${coordMatch.lat.toFixed(4)}-${coordMatch.lon.toFixed(4)}`,
        name: `Coordinates (${coordMatch.lat.toFixed(4)}, ${coordMatch.lon.toFixed(4)})`,
        hubLabel: "Direct Coordinate Pin",
        address: `${coordMatch.lat.toFixed(5)}, ${coordMatch.lon.toFixed(5)}, India`,
        lat: coordMatch.lat,
        lon: coordMatch.lon,
        source: "coords",
      });
      return;
    }

    if (
      searchResults.length > 0 &&
      searchResultsQueryRef.current.toLowerCase() === trimmed.toLowerCase()
    ) {
      handleSelectSearchResult(searchResults[0]);
      return;
    }

    cancelPendingSearch();
    const localMatches =
      typeof searchLocalPlaces === "function" ? searchLocalPlaces(trimmed) : [];
    if (localMatches.length > 0) {
      handleSelectSearchResult(normalizeLocalPlace(localMatches[0]));
      return;
    }

    const reqId = ++searchRequestIdRef.current;
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearchingPlaces(true);
    setSearchStatusMessage(null);

    try {
      const remotePlaces = await fetchNominatimForward(
        trimmed,
        controller.signal
      );
      if (reqId !== searchRequestIdRef.current) return;
      if (remotePlaces.length > 0) {
        handleSelectSearchResult(remotePlaces[0]);
      } else {
        setSearchResults([]);
        setSearchDropdownOpen(true);
        setSearchStatusMessage(
          `No Indian locations matched "${trimmed}". Try a city, neighbourhood, or lat, lon.`
        );
      }
    } catch (err) {
      if (err?.name !== "AbortError" && reqId === searchRequestIdRef.current) {
        setSearchDropdownOpen(true);
        setSearchStatusMessage(
          "Unable to reach OpenStreetMap search. Try a major city hub or click directly on the map."
        );
      }
    } finally {
      if (reqId === searchRequestIdRef.current) {
        setSearchingPlaces(false);
      }
    }
  };

  const handleUseLiveGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus({
        type: "error",
        text: "Browser GPS geolocation is unavailable. Search a locality or click on the map to pin.",
      });
      return;
    }

    cancelPendingSearch();
    setSearchDropdownOpen(false);
    setSearchStatusMessage(null);
    setLocationQuery("");
    setLocatingGps(true);
    setGpsStatus({
      type: "info",
      text: "Acquiring high-accuracy GPS fix...",
    });

    const gpsReqId = ++gpsRequestIdRef.current;

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (gpsReqId !== gpsRequestIdRef.current) return;
        const lat = Number(Number(position.coords.latitude).toFixed(6));
        const lon = Number(Number(position.coords.longitude).toFixed(6));
        const accuracy = Number.isFinite(position.coords.accuracy)
          ? Math.round(position.coords.accuracy)
          : null;

        setLocatingGps(false);
        setLocationAccuracyM(accuracy);
        setPinSource("gps");
        setZoomLevel(16);
        setAutoOpenPopup(true);
        setSelectedHub({
          id: `gps-${lat.toFixed(4)}-${lon.toFixed(4)}`,
          name: `Live GPS (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
          hubLabel: "Live GPS Pin",
          address: `Resolving address for ${lat.toFixed(5)}, ${lon.toFixed(5)}...`,
          lat,
          lon,
        });
        setGpsStatus({
          type: "success",
          text: accuracy
            ? `Live GPS locked (±${accuracy}m accuracy)`
            : "Live GPS coordinates locked",
        });
        void enrichPinnedLocationAddress(lat, lon, "gps");
      },
      (err) => {
        if (gpsReqId !== gpsRequestIdRef.current) return;
        setLocatingGps(false);
        let text =
          "Unable to read live GPS. Search your locality or click the map to pin.";
        if (err?.code === 1) {
          text =
            "Location permission denied. Allow GPS access in your browser or search/click on the map.";
        } else if (err?.code === 2) {
          text =
            "GPS signal unavailable on this device. Search your area or drop a pin on the map.";
        } else if (err?.code === 3) {
          text =
            "GPS fix timed out (8s). Retry outdoors or search/click your shift zone on the map.";
        }
        setGpsStatus({ type: "error", text });
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleMapClickLocation = useCallback(
    ({ lat, lon }) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      const cleanLat = Number(Number(lat).toFixed(6));
      const cleanLon = Number(Number(lon).toFixed(6));

      cancelPendingSearch();
      gpsRequestIdRef.current += 1;
      setLocatingGps(false);
      setGpsStatus(null);
      setSearchStatusMessage(null);
      setSearchDropdownOpen(false);
      setLocationQuery("");

      setPinSource("map-click");
      setZoomLevel(15);
      setLocationAccuracyM(null);
      setAutoOpenPopup(true);
      setSelectedHub({
        id: `pin-${cleanLat.toFixed(4)}-${cleanLon.toFixed(4)}`,
        name: `Custom Pin (${cleanLat.toFixed(4)}, ${cleanLon.toFixed(4)})`,
        hubLabel: "Resolving street & city...",
        address: `${cleanLat.toFixed(5)}, ${cleanLon.toFixed(5)}`,
        lat: cleanLat,
        lon: cleanLon,
      });

      void enrichPinnedLocationAddress(cleanLat, cleanLon, "map-click");
    },
    [cancelPendingSearch, enrichPinnedLocationAddress]
  );

  const handleCompleteRide = async () => {
    if (!selectedRider) return;
    setRideError(null);
    setCompletingRide(true);
    try {
      const res = await completeRide({
        rider_id: selectedRider.id,
        ride_earning: rideEarning,
        is_rain_or_night: isRainOrNight,
        lat: selectedHub.lat,
        lon: selectedHub.lon,
        city: String(selectedHub.name || "Bengaluru").slice(0, 80),
      });
      setRideFeedback(res);
      onRiderUpdated(res.rider);
      setTransactions((prev) => [res.transaction, ...prev]);
      onDataChanged();
      setCoverFlash(true);
      window.setTimeout(() => setCoverFlash(false), 1800);
    } catch (err) {
      setRideError(
        err instanceof Error ? err.message : "Unable to complete simulated delivery."
      );
    } finally {
      setCompletingRide(false);
    }
  };

  const activeCover = Number(selectedRider?.active_cover || 0);
  const isSettled =
    String(selectedRider?.policy_status || "").toUpperCase() === "CLAIM_SETTLED";
  const isSurgeCover = activeCover >= COVER_TIERS.highRiskCover;
  const displayedWeatherText =
    weatherPreview?.weather_condition ??
    (isRainOrNight ? "Heavy Rain & Late Night Shift" : "Clear Day Shift");
  const fallbackRiskScore = isRainOrNight ? 0.88 : 0.24;
  const displayedRiskScore =
    parseRiskScore(weatherPreview?.risk_score) ?? fallbackRiskScore;
  const riskPercent = Math.round(displayedRiskScore * 100);
  const displayedMlModel =
    typeof weatherPreview?.ml_model === "string" && weatherPreview.ml_model.trim()
      ? weatherPreview.ml_model.trim()
      : "GradientBoostingClassifier";
  const isElevatedMlRisk = isRainOrNight || displayedRiskScore >= 0.5;
  const nextDeduction =
    weatherPreview?.deduction ??
    (isRainOrNight ? COVER_TIERS.highRiskPremium : COVER_TIERS.normalPremium);
  const nextCoverAmount =
    weatherPreview?.cover_granted ??
    (isRainOrNight ? COVER_TIERS.highRiskCover : COVER_TIERS.normalCover);
  const feedbackRiskScore = parseRiskScore(rideFeedback?.risk?.risk_score);

  const phoneClockText = isRainOrNight
    ? "23:30 IST (Night Shift)"
    : `${new Date().toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })} IST`;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* LEFT: MOBILE PHONE PARTNER SIMULATOR */}
      <div className="lg:col-span-5">
        <div className="mx-auto max-w-[430px] rounded-[2.6rem] border-[6px] border-[#0F172A] bg-[#0F172A] p-2 shadow-2xl shadow-slate-900/25">
          <div className="relative overflow-hidden rounded-[2.1rem] bg-slate-50">
            <div className="flex items-center justify-between bg-[#0F1E46] px-5 pb-2 pt-2.5 text-[11px] font-semibold text-white">
              <span>{phoneClockText}</span>
              <div className="h-4 w-24 rounded-full border border-slate-700/60 bg-slate-950/90" />
              <span className="flex items-center gap-1 text-emerald-300">
                <span>5G</span>
                <span className="inline-block h-2.5 w-4 rounded-sm border border-emerald-300 p-[1px]">
                  <span className="block h-full w-3/4 bg-emerald-400" />
                </span>
              </span>
            </div>

            <div className="bg-gradient-to-r from-[#0F1E46] to-[#1E3A8A] px-4 pb-4 pt-2 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      Zomato / Swiggy Partner
                    </span>
                    <span className="text-[10px] text-indigo-200">Sachet Kavach</span>
                  </div>
                  <h2 className="mt-1 text-sm font-bold">
                    {selectedRider
                      ? `Namaste, ${selectedRider.name}`
                      : "Sachet Kavach Partner App"}
                  </h2>
                  <p className="font-mono text-[11px] text-indigo-200">
                    {selectedRider ? selectedRider.id : "Voice-Onboard Below"}
                  </p>
                </div>

                <div className="rounded-xl bg-white/10 px-3 py-1.5 text-right backdrop-blur-sm">
                  <div className="flex items-center justify-end gap-1 text-[10px] text-indigo-200">
                    <Wallet className="h-3 w-3" />
                    Earnings
                  </div>
                  <div className="text-sm font-bold text-white">
                    {selectedRider ? formatINR(selectedRider.total_earnings) : "₹0"}
                  </div>
                </div>
              </div>
            </div>

            <div className="thin-scrollbar max-h-[760px] space-y-4 overflow-y-auto p-4">
              {/* Glowing Cover Badge */}
              <div
                className={cn(
                  "rounded-2xl p-4 text-white transition-all duration-500",
                  isSettled
                    ? "bg-gradient-to-br from-slate-700 via-slate-800 to-[#0F1E46]"
                    : isSurgeCover
                      ? "bg-gradient-to-br from-[#059669] via-[#047857] to-[#D97706] animate-surge-pulse"
                      : "bg-gradient-to-br from-[#059669] to-[#10B981] animate-cover-pulse",
                  coverFlash && !isSettled && "scale-[1.02] ring-4 ring-emerald-300"
                )}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm">
                      {isSettled ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                      ) : isSurgeCover ? (
                        <Zap className="h-4 w-4 text-amber-200" />
                      ) : (
                        <ShieldCheck className="h-4 w-4 text-white" />
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-white/85">
                        SBI Life Sachet Kavach Term Life &amp; PTD Cover
                      </p>
                      <p className="text-sm font-extrabold leading-snug">
                        {isSettled
                          ? `Claim Settled: ${formatINR(activeCover)} Paid Out`
                          : activeCover > 0
                            ? isSurgeCover
                              ? `Active Term Life & PTD Cover: ${formatINR(activeCover)} (2X Night/Rain Boost)`
                              : `Active Term Life & PTD Cover: ${formatINR(activeCover)}`
                            : "Policy Ready"}
                      </p>
                    </div>
                  </div>
                  {isSettled && (
                    <Badge className="shrink-0 border-amber-300/60 bg-amber-500/25 text-[10px] font-bold text-amber-100">
                      CLAIM SETTLED
                    </Badge>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/20 pt-2.5 text-[11px] text-white/90">
                  <span>
                    Nominee:{" "}
                    <strong>
                      {selectedRider
                        ? `${selectedRider.nominee_name} (${selectedRider.nominee_relation})`
                        : "—"}
                    </strong>
                  </span>
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
                    {selectedRider
                      ? `${selectedRider.rides_completed} Rides • ${
                          isSettled ? "CLAIM SETTLED" : selectedRider.policy_status
                        }`
                      : "ACTIVE"}
                  </span>
                </div>

                {selectedRider && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/15 pt-2.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-white/90">
                      <QrCode className="h-3 w-3 text-emerald-200" />
                      {qrSealStatus.valid
                        ? `HMAC Seal ${qrSealStatus.sig} Verified`
                        : "COI QR PDF Ready"}
                    </span>
                    <button
                      type="button"
                      disabled={downloadingCoi || !backendOnline}
                      onClick={() => void handleDownloadCoi()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white/20 px-2.5 py-1 text-[10px] font-bold text-white shadow-sm backdrop-blur-sm transition-colors hover:bg-white/30 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {downloadingCoi ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" />
                      )}
                      Download COI (QR PDF)
                    </button>
                  </div>
                )}
              </div>

              {/* Rain / Night Shift Toggle + Complete Delivery */}
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-xl border p-2.5 transition-colors",
                    isRainOrNight
                      ? "border-amber-300 bg-amber-50/90"
                      : "border-slate-200 bg-slate-50"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-lg",
                        isRainOrNight
                          ? "bg-amber-500 text-white"
                          : "bg-slate-200 text-slate-700"
                      )}
                    >
                      {isRainOrNight ? (
                        <CloudRain className="h-4 w-4" />
                      ) : (
                        <Moon className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#0F1E46]">
                        Heavy Rain / Late Night Shift
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {isRainOrNight
                          ? `2X Boost Active (₹${COVER_TIERS.highRiskPremium} → ${formatINR(COVER_TIERS.highRiskCover)})`
                          : `Normal Shift (₹${COVER_TIERS.normalPremium} → ${formatINR(COVER_TIERS.normalCover)})`}
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={isRainOrNight}
                    onCheckedChange={setIsRainOrNight}
                    disabled={isSettled}
                    variant="amber"
                    aria-label="Toggle Heavy Rain or Night Shift"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Delivery Payout:
                  </span>
                  <div className="flex items-center gap-1.5">
                    {RIDE_EARNING_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={isSettled}
                        onClick={() => setRideEarning(preset)}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                          rideEarning === preset
                            ? "border-[#0F1E46] bg-[#0F1E46] text-white"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        )}
                      >
                        +₹{preset}
                      </button>
                    ))}
                  </div>
                </div>

                <Button
                  variant={isRainOrNight ? "amber" : "emerald"}
                  size="lg"
                  className="w-full font-bold"
                  disabled={!selectedRider || completingRide || !backendOnline || isSettled}
                  onClick={handleCompleteRide}
                >
                  {isSettled ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Policy Settled — Deliveries Closed
                    </>
                  ) : completingRide ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Deducting Micro-Premium...
                    </>
                  ) : (
                    <>
                      <Zap className="h-4 w-4" />
                      Complete Delivery (+₹{rideEarning})
                    </>
                  )}
                </Button>

                {isSettled && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                    <strong>CLAIM SETTLED:</strong> Term Life &amp; PTD benefit has already been
                    disbursed for {selectedRider?.name}. New per-ride micro-deductions are disabled.
                  </div>
                )}

                {rideFeedback && (
                  <div className="animate-fade-slide-up rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900">
                    <div className="flex items-center justify-between font-bold">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        Deducted: {formatINR(rideFeedback.transaction.premium_deducted)}
                      </span>
                      <Badge
                        variant={
                          rideFeedback.transaction.risk_level.includes("HIGH")
                            ? "amber"
                            : "emerald"
                        }
                      >
                        {rideFeedback.transaction.risk_level}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-emerald-800">
                      Term Life &amp; PTD Cover updated to{" "}
                      <strong>{formatINR(rideFeedback.rider.active_cover)}</strong>.
                    </p>
                    {rideFeedback.risk &&
                      (rideFeedback.risk.weather_condition ||
                        feedbackRiskScore !== null) && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-emerald-200/80 pt-1.5 text-[10px] text-emerald-900">
                          {rideFeedback.risk.weather_condition && (
                            <span className="inline-flex items-center gap-1 font-medium">
                              <CloudRain className="h-3 w-3 shrink-0 text-emerald-700" />
                              {rideFeedback.risk.weather_condition}
                            </span>
                          )}
                          {feedbackRiskScore !== null && (
                            <span className="rounded-md bg-white/85 px-1.5 py-0.5 font-mono font-semibold text-emerald-800 ring-1 ring-emerald-200">
                              ML Risk: {Math.round(feedbackRiskScore * 100)}% (
                              {feedbackRiskScore.toFixed(2)})
                              {rideFeedback.risk.ml_model
                                ? ` • ${rideFeedback.risk.ml_model}`
                                : ""}
                            </span>
                          )}
                        </div>
                      )}
                  </div>
                )}

                {rideError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                    {rideError}
                  </div>
                )}
              </div>

              {/* Voice Onboarding Card */}
              <VoiceOnboard
                backendOnline={backendOnline}
                onRiderCreated={onRiderCreated}
                onSelectRider={onSelectRider}
                onDataChanged={onDataChanged}
              />

              {/* Pay-As-You-Earn Micro Ledger */}
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="mb-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <History className="h-4 w-4 text-[#1E3A8A]" />
                    <h3 className="text-xs font-bold text-[#0F1E46]">
                      Pay-As-You-Earn Micro Passbook
                    </h3>
                  </div>
                  <Badge variant="emerald">{transactions.length} rides</Badge>
                </div>

                {loadingTxns ? (
                  <div className="flex items-center justify-center py-4 text-xs text-slate-400">
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Loading ledger...
                  </div>
                ) : transactions.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 py-3 text-center text-[11px] text-slate-500">
                    No rides recorded yet. Tap &ldquo;Complete Delivery&rdquo; above to
                    upgrade from ₹2L starter cover to ₹3L / ₹6L Term Life &amp; PTD cover.
                  </p>
                ) : (
                  <div className="thin-scrollbar max-h-52 space-y-2 overflow-y-auto pr-1">
                    {transactions.slice(0, 8).map((tx) => {
                      const isHigh = String(tx.risk_level || "")
                        .toUpperCase()
                        .includes("HIGH");
                      return (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-2.5 py-2 text-[11px]"
                        >
                          <div>
                            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                              <span>+{formatINR(tx.ride_earning)} ride</span>
                              <span className="text-slate-300">•</span>
                              <span className="text-rose-600">
                                -{formatINR(tx.premium_deducted)} Sachet fee
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500">
                              {tx.risk_level} • {formatShortDateTime(tx.created_at)}
                            </p>
                          </div>
                          <Badge
                            variant={isHigh ? "amber" : "emerald"}
                            className="text-[10px]"
                          >
                            {formatINR(tx.cover_granted)}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-center bg-slate-50 pb-2.5 pt-1">
              <div className="h-1 w-28 rounded-full bg-slate-300" />
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: LIVE OPENSTREETMAP + RISK ENGINE + DIGITAL CERTIFICATE */}
      <div className="space-y-5 lg:col-span-7">
        <Card className="overflow-visible">
          <CardHeader className="space-y-3 pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[#059669]" />
                  Live Delivery Hub &amp; Risk Engine Telemetry
                </CardTitle>
                <CardDescription>
                  Interactive satellite/street shift pin &amp; live Open-Meteo weather
                  driving dynamic ₹2 / ₹4 Term Life &amp; PTD pricing
                </CardDescription>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CITY_HUBS.map((hub) => (
                  <button
                    key={hub.id}
                    type="button"
                    onClick={() => handleSelectCityHub(hub)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all",
                      pinSource === "hub" && selectedHub.id === hub.id
                        ? "border-[#0F1E46] bg-[#0F1E46] text-white shadow-sm"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    {hub.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Maps-Style Location Search + Live GPS Controls */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <form
                ref={searchWrapperRef}
                onSubmit={handleSearchSubmit}
                className="relative flex-1"
              >
                <div className="flex items-center rounded-xl border border-slate-300 bg-white pl-3 pr-1.5 shadow-sm transition-all focus-within:border-[#1E3A8A] focus-within:ring-2 focus-within:ring-[#1E3A8A]/20">
                  <Search className="h-4 w-4 shrink-0 text-slate-400" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={locationQuery}
                    onChange={(e) => {
                      suppressNextSearchRef.current = false;
                      setLocationQuery(e.target.value);
                    }}
                    onFocus={() => {
                      if (searchResults.length > 0 || searchStatusMessage) {
                        setSearchDropdownOpen(true);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown" && searchResults.length > 0) {
                        e.preventDefault();
                        setSearchDropdownOpen(true);
                        setHighlightedIndex((prev) =>
                          prev < searchResults.length - 1 ? prev + 1 : 0
                        );
                      } else if (e.key === "ArrowUp" && searchResults.length > 0) {
                        e.preventDefault();
                        setSearchDropdownOpen(true);
                        setHighlightedIndex((prev) =>
                          prev > 0 ? prev - 1 : searchResults.length - 1
                        );
                      } else if (e.key === "Escape") {
                        setSearchDropdownOpen(false);
                        setHighlightedIndex(-1);
                      }
                    }}
                    placeholder="Search Indian locality, hub, or lat, lon (e.g. Connaught Place, 28.6139, 77.2090)"
                    aria-label="Search delivery location or coordinates"
                    aria-autocomplete="list"
                    aria-expanded={searchDropdownOpen}
                    className="h-9 w-full bg-transparent px-2.5 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none"
                  />
                  {searchingPlaces && (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 shrink-0 animate-spin text-[#1E3A8A]" />
                  )}
                  {locationQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        cancelPendingSearch();
                        suppressNextSearchRef.current = false;
                        setLocationQuery("");
                        setSearchResults([]);
                        setSearchDropdownOpen(false);
                        setHighlightedIndex(-1);
                        setSearchStatusMessage(null);
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Clear location search"
                      className="mr-1 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    className="h-7 shrink-0 rounded-lg px-2.5 text-[11px]"
                  >
                    Pin
                  </Button>
                </div>

                {searchDropdownOpen &&
                  (searchResults.length > 0 ||
                    searchingPlaces ||
                    searchStatusMessage) && (
                    <div className="absolute left-0 right-0 top-full z-[800] mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/15">
                      {searchingPlaces && (
                        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-500">
                          <Loader2 className="h-3 w-3 animate-spin text-[#1E3A8A]" />
                          Searching OpenStreetMap India...
                        </div>
                      )}

                      {searchResults.length > 0 ? (
                        <ul
                          role="listbox"
                          aria-label="Location autocomplete suggestions"
                          className="thin-scrollbar max-h-60 divide-y divide-slate-100 overflow-y-auto"
                        >
                          {searchResults.map((place, idx) => {
                            const isActive = idx === highlightedIndex;
                            return (
                              <li key={place.id} role="none">
                                <button
                                  type="button"
                                  role="option"
                                  aria-selected={isActive}
                                  onMouseEnter={() => setHighlightedIndex(idx)}
                                  onClick={() => handleSelectSearchResult(place)}
                                  className={cn(
                                    "flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors",
                                    isActive ? "bg-indigo-50/90" : "hover:bg-slate-50"
                                  )}
                                >
                                  <div className="flex min-w-0 items-start gap-2">
                                    <MapPin
                                      className={cn(
                                        "mt-0.5 h-3.5 w-3.5 shrink-0",
                                        place.source === "coords"
                                          ? "text-amber-600"
                                          : place.source === "local"
                                            ? "text-[#059669]"
                                            : "text-[#1E3A8A]"
                                      )}
                                    />
                                    <div className="min-w-0">
                                      <p className="truncate text-xs font-bold text-[#0F1E46]">
                                        {place.name}
                                      </p>
                                      <p className="truncate text-[11px] text-slate-500">
                                        {place.subtitle}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                                    {place.lat.toFixed(4)}, {place.lon.toFixed(4)}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        searchStatusMessage && (
                          <p className="px-3 py-2.5 text-xs text-slate-600">
                            {searchStatusMessage}
                          </p>
                        )
                      )}
                    </div>
                  )}
              </form>

              <Button
                type="button"
                variant="emerald"
                size="sm"
                disabled={locatingGps}
                onClick={handleUseLiveGps}
                className="h-9 shrink-0 rounded-xl px-3 text-xs font-bold shadow-sm"
              >
                {locatingGps ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Locating GPS...
                  </>
                ) : (
                  <>
                    <LocateFixed className="h-3.5 w-3.5" />
                    Use My Live GPS
                  </>
                )}
              </Button>
            </div>

            {gpsStatus && (
              <div
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-medium",
                  gpsStatus.type === "error"
                    ? "border-red-200 bg-red-50 text-red-700"
                    : gpsStatus.type === "success"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-indigo-200 bg-indigo-50 text-[#1E3A8A]"
                )}
              >
                <span className="flex items-center gap-1.5">
                  {gpsStatus.type === "info" ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  ) : gpsStatus.type === "error" ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <LocateFixed className="h-3.5 w-3.5 shrink-0" />
                  )}
                  {gpsStatus.text}
                </span>
                <button
                  type="button"
                  onClick={() => setGpsStatus(null)}
                  aria-label="Dismiss GPS status"
                  className="rounded p-0.5 opacity-70 hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {/* Pinned Location Strip */}
            {(() => {
              const sourceMeta = PIN_SOURCE_META[pinSource] || PIN_SOURCE_META.hub;
              const googleMapsUrl = `https://www.google.com/maps?q=${selectedHub.lat.toFixed(
                6
              )},${selectedHub.lon.toFixed(6)}`;
              return (
                <div className="flex flex-col gap-2 rounded-xl border border-slate-200/90 bg-slate-50/90 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={sourceMeta.badgeVariant}
                        className="px-2 py-0 text-[10px]"
                      >
                        {sourceMeta.label}
                      </Badge>
                      <span className="truncate text-xs font-bold text-[#0F1E46]">
                        {selectedHub.name}
                      </span>
                      {reverseGeocoding && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                          <Loader2 className="h-3 w-3 animate-spin text-[#1E3A8A]" />
                          Resolving street...
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-slate-600">
                      {selectedHub.address || selectedHub.hubLabel}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <span className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[10px] font-semibold text-slate-700">
                      {selectedHub.lat.toFixed(5)}, {selectedHub.lon.toFixed(5)}
                    </span>
                    {pinSource === "gps" && locationAccuracyM !== null && (
                      <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-800">
                        ±{locationAccuracyM}m
                      </span>
                    )}
                    <a
                      href={googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] font-bold text-[#1E3A8A] transition-colors hover:bg-indigo-50"
                    >
                      Open in Google Maps
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              );
            })()}
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="relative">
              <LeafletRiskMap
                hub={selectedHub}
                isHighRisk={isRainOrNight}
                weatherCondition={displayedWeatherText}
                riskScore={displayedRiskScore}
                activeCoverAmount={activeCover}
                riderName={selectedRider?.name || "Gig Partner"}
                mapStyle={mapStyle}
                onMapStyleChange={setMapStyle}
                zoomLevel={zoomLevel}
                pinSource={pinSource}
                locationAccuracyM={locationAccuracyM}
                autoOpenPopup={autoOpenPopup}
                onMapClickLocation={handleMapClickLocation}
              />

              <div className="pointer-events-none absolute right-3 top-12 z-[450] flex flex-col items-end gap-1.5 sm:top-3">
                <Badge
                  variant={isRainOrNight ? "amber" : "emerald"}
                  className="shadow-md backdrop-blur"
                >
                  {isRainOrNight ? (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  ) : (
                    <Sun className="h-3.5 w-3.5" />
                  )}
                  {loadingWeather ? "Syncing Weather..." : displayedWeatherText}
                </Badge>
                <span className="rounded-full bg-[#0F1E46]/85 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow">
                  {selectedHub.lat.toFixed(4)}, {selectedHub.lon.toFixed(4)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                  <CloudRain className="h-3 w-3 text-sky-600" />
                  Precipitation
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                  {weatherPreview
                    ? `${weatherPreview.precipitation_mm.toFixed(1)} mm/h`
                    : isRainOrNight
                      ? "18.5 mm/h"
                      : "0.0 mm/h"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                  <Wind className="h-3 w-3 text-indigo-600" />
                  Wind Speed
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                  {weatherPreview
                    ? `${weatherPreview.wind_speed_kmh.toFixed(1)} km/h`
                    : isRainOrNight
                      ? "34.0 km/h"
                      : "10.2 km/h"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                  <Compass className="h-3 w-3 text-emerald-600" />
                  Next Ride Fee
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                  ₹{nextDeduction}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                  <Navigation className="h-3 w-3 text-amber-600" />
                  Temperature
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                  {weatherPreview
                    ? `${weatherPreview.temperature_c.toFixed(1)} °C`
                    : "27.2 °C"}
                </p>
              </div>
            </div>

            <div
              className={cn(
                "rounded-xl border p-3 transition-colors",
                isElevatedMlRisk
                  ? "border-amber-200 bg-amber-50/60"
                  : "border-emerald-200/80 bg-slate-50/90"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F1E46]">
                    <Activity
                      className={cn(
                        "h-3.5 w-3.5",
                        isElevatedMlRisk ? "text-amber-600" : "text-[#059669]"
                      )}
                    />
                    ML Shift Exposure
                  </span>
                  <Badge
                    variant={isElevatedMlRisk ? "amber" : "default"}
                    className="font-mono text-[10px]"
                  >
                    <Cpu className="h-3 w-3" />
                    {displayedMlModel}
                  </Badge>
                </div>

                <div className="flex items-center gap-2 font-mono text-xs">
                  <span
                    className={cn(
                      "font-extrabold",
                      isElevatedMlRisk ? "text-amber-700" : "text-[#059669]"
                    )}
                  >
                    {riskPercent}% ({displayedRiskScore.toFixed(2)})
                  </span>
                  <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    {isRainOrNight
                      ? "2X Surge Boost"
                      : isElevatedMlRisk
                        ? "Elevated Weather"
                        : "Normal Shift"}
                  </span>
                </div>
              </div>

              <div
                role="progressbar"
                aria-label="ML Shift Exposure Score"
                aria-valuenow={riskPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/90"
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500 ease-out",
                    isElevatedMlRisk
                      ? "bg-gradient-to-r from-amber-500 to-orange-500"
                      : "bg-gradient-to-r from-[#059669] to-teal-400"
                  )}
                  style={{ width: `${Math.max(4, riskPercent)}%` }}
                />
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                <span>
                  Term Life &amp; PTD Cover Tier:{" "}
                  <strong className="text-slate-700">
                    {formatINR(nextCoverAmount)}
                  </strong>{" "}
                  (₹{nextDeduction} micro-premium)
                </span>
                <span className="font-mono text-slate-400">
                  {weatherPreview?.source
                    ? `Source: ${weatherPreview.source}`
                    : "Telemetry: local-fallback"}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Live Digital Micro-Policy Certificate */}
        <Card className="border-indigo-200/80 bg-gradient-to-br from-white via-slate-50 to-indigo-50/40">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F1E46] text-white">
                  <Award className="h-5 w-5 text-emerald-300" />
                </div>
                <div>
                  <CardTitle>SBI Life Sachet Kavach Micro-Policy</CardTitle>
                  <CardDescription>
                    Instant Paperless Term Life &amp; Permanent Total Disability (PTD) Coverage
                  </CardDescription>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isSettled && (
                  <Badge variant="amber" className="font-bold">
                    CLAIM SETTLED
                  </Badge>
                )}
                <Badge
                  variant={activeCover > 0 ? "emerald" : "outline"}
                  className="font-mono"
                >
                  {selectedRider?.id || "NO-POLICY"}
                </Badge>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-2">
            {selectedRider ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Policyholder
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[#0F1E46]">
                      {selectedRider.name} ({selectedRider.age} yrs)
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Nominee Beneficiary
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-slate-800">
                      {selectedRider.nominee_name} ({selectedRider.nominee_relation})
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Policy Status
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      {isSettled ? (
                        <Badge variant="amber" className="text-[11px] font-bold">
                          CLAIM SETTLED
                        </Badge>
                      ) : (
                        <span className="text-sm font-bold text-[#059669]">
                          {selectedRider.policy_status}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-slate-500">
                        • {selectedRider.rides_completed} rides
                      </span>
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Active Term Life &amp; PTD Cover
                    </p>
                    <p
                      className={cn(
                        "mt-0.5 text-base font-extrabold",
                        isSurgeCover ? "text-[#D97706]" : "text-[#059669]"
                      )}
                    >
                      {formatINR(selectedRider.active_cover)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Total Premiums Paid
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-800">
                      {formatINR(selectedRider.total_premium_paid)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Total Ride Earnings
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-800">
                      {formatINR(selectedRider.total_earnings)}
                    </p>
                  </div>
                </div>

                {/* COI QR PDF ACTION & HMAC SEAL VERIFICATION */}
                <div className="rounded-2xl border border-indigo-200/80 bg-white p-3.5 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F1E46]">
                          <QrCode className="h-4 w-4 text-[#1E3A8A]" />
                          Official Certificate of Insurance (COI)
                        </span>
                        {qrSealStatus.loading ? (
                          <Badge variant="default" className="text-[10px]">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Verifying HMAC Seal...
                          </Badge>
                        ) : qrSealStatus.valid ? (
                          <Badge variant="emerald" className="text-[10px]">
                            <BadgeCheck className="h-3 w-3 text-[#059669]" />
                            HMAC QR Seal Verified
                          </Badge>
                        ) : qrSealStatus.valid === false ? (
                          <Badge variant="amber" className="text-[10px]">
                            <AlertTriangle className="h-3 w-3 text-[#D97706]" />
                            QR Seal Mismatch
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">
                            HMAC-SHA256 Signed PDF
                          </Badge>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-500">
                        {qrSealStatus.message ||
                          "Download tamper-evident COI with Section-39 nominee details and scannable HMAC QR verification seal."}
                      </p>
                      {qrSealStatus.sig && (
                        <p className="font-mono text-[10px] text-slate-500">
                          Seal Token:{" "}
                          <span className="font-bold text-[#0F1E46]">
                            {qrSealStatus.sig}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={qrSealStatus.loading || !backendOnline}
                        onClick={() => void verifySelectedRiderSeal(selectedRider)}
                        className="border-indigo-200 text-xs text-[#0F1E46] hover:bg-indigo-50"
                      >
                        <QrCode className="h-3.5 w-3.5 text-[#1E3A8A]" />
                        Re-Verify Seal
                      </Button>

                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        disabled={downloadingCoi || !backendOnline}
                        onClick={() => void handleDownloadCoi()}
                        className="font-bold shadow-sm"
                      >
                        {downloadingCoi ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Generating COI...
                          </>
                        ) : (
                          <>
                            <Download className="h-4 w-4 text-emerald-300" />
                            Download COI (QR PDF)
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  {coiFeedback && (
                    <div className="animate-fade-slide-up mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669]" />
                        {coiFeedback.mode === "live-pdf"
                          ? `Downloaded Official QR PDF: ${coiFeedback.filename}`
                          : `Downloaded COI Certificate Card: ${coiFeedback.filename}`}
                      </span>
                      <span className="font-mono text-[10px] font-bold text-emerald-800">
                        {qrSealStatus.valid
                          ? `HMAC SEAL VERIFIED (${qrSealStatus.sig})`
                          : coiFeedback.sig
                            ? `SEAL: ${coiFeedback.sig}`
                            : "HMAC SIGNED"}
                      </span>
                    </div>
                  )}

                  {coiError && (
                    <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {coiError}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    Coverage Scope:{" "}
                    <strong>
                      Term Life Death Benefit &amp; 100% Permanent Total Disability (PTD) Only
                    </strong>
                  </span>
                  <span className="font-mono text-[#1E3A8A]">
                    SBI Life Sachet Kavach • IdeationX 3.0
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-500">
                Select or voice-onboard a gig partner to preview their Sachet Kavach
                Micro-Policy.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
