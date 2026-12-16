import { useState, useRef, useEffect, useCallback } from 'react';
import { getAccuratePosition, loadGoogleMaps, pickBestAddress } from "@/lib/google-maps";

import { Loader2, MapPin, Search } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";

interface LocationPickerProps {
    onAddressSelect: (address: string, coords: { lat: number; lng: number }) => void;
    currentAddress?: string;
    initialPosition?: { lat: number; lng: number };
    autoLocate?: boolean; // Fetch GPS location as soon as the map is ready
    mapHeight?: number;
}

// "Turn on location": first ask again (the phone shows its popup where it still may).
// If that is refused again, open the place where the customer can allow it:
// iPhone app -> its page in iPhone Settings, Android app (newer versions) -> app settings.
function openLocationSettings(): boolean {
    const w = window as any;
    const isIosApp = /iPhone|iPad|iPod/.test(navigator.userAgent) && !!w.Capacitor?.isNativePlatform?.();
    if (isIosApp) { window.location.href = "app-settings:"; return true; }
    if (w.AndroidApp?.openAppSettings) { w.AndroidApp.openAppSettings(); return true; }
    return false;
}

// About 25 km around Shirur, the area we deliver in.
const SHIRUR_AREA = { north: 19.05, south: 18.6, east: 74.6, west: 74.15 };

declare global {
    interface Window {
        initGoogleMapsCallback?: () => void;
    }
}

export function LocationPicker({ onAddressSelect, currentAddress, initialPosition, autoLocate, mapHeight = 300 }: LocationPickerProps) {
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingAddress, setIsLoadingAddress] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [predictions, setPredictions] = useState<google.maps.places.AutocompletePrediction[]>([]);
    const [showPredictions, setShowPredictions] = useState(false);
    const [mapLoaded, setMapLoaded] = useState(false);
    const [accuracy, setAccuracy] = useState<number | null>(null);
    const [pinPlaced, setPinPlaced] = useState(!!initialPosition);
    const [locHelp, setLocHelp] = useState<null | "denied" | "unavailable">(null);
    const deniedTriesRef = useRef(0); // refusals in a row; after two, the button opens settings

    const mapRef = useRef<google.maps.Map | null>(null);
    const markerRef = useRef<google.maps.Marker | null>(null);
    const autocompleteServiceRef = useRef<google.maps.places.AutocompleteService | null>(null);
    const geocoderRef = useRef<google.maps.Geocoder | null>(null);
    const placesServiceRef = useRef<google.maps.places.PlacesService | null>(null);

    const mapContainerRef = useRef<HTMLDivElement | null>(null);
    // Map listeners are bound once, so read the latest callback through a ref
    const onAddressSelectRef = useRef(onAddressSelect);
    onAddressSelectRef.current = onAddressSelect;
    // Once the customer places the pin themselves, late GPS fixes must not move it back
    const userPlacedPinRef = useRef(false);
    // Only the latest reverse-geocode request may update the address
    const geocodeSeqRef = useRef(0);

    const { toast } = useToast();

    // Initialize map after script loads
    const initMap = useCallback(() => {
        const mapElement = mapContainerRef.current;
        if (!mapElement || !window.google?.maps) {
            console.warn("Map element or Google Maps not found");
            setIsLoading(false);
            return;
        }

        try {
            // Default center: Shirur, Maharashtra
            const defaultCenter = { lat: 18.8285, lng: 74.3734 };

            mapRef.current = new google.maps.Map(mapElement, {
                center: initialPosition || defaultCenter,
                zoom: initialPosition ? 17 : 15,
                mapTypeControl: false,
                streetViewControl: false,
                fullscreenControl: false,
                zoomControl: true,
                styles: [
                    {
                        featureType: "poi",
                        elementType: "labels",
                        stylers: [{ visibility: "off" }]
                    }
                ]
            });

            // Initialize services
            autocompleteServiceRef.current = new google.maps.places.AutocompleteService();
            geocoderRef.current = new google.maps.Geocoder();
            placesServiceRef.current = new google.maps.places.PlacesService(mapRef.current);

            // Add click listener
            mapRef.current.addListener('click', (e: google.maps.MapMouseEvent) => {
                if (e.latLng) {
                    handleMapClick(e.latLng.lat(), e.latLng.lng());
                }
            });

            // Panning the map moves the pin to the new centre
            mapRef.current.addListener('dragend', () => {
                const center = mapRef.current?.getCenter();
                if (center) handleMapClick(center.lat(), center.lng());
            });

            setIsLoading(false);
            setMapLoaded(true);
        } catch (error) {
            console.error("Error initializing map:", error);
            setIsLoading(false);
            toast({
                title: "Error",
                description: "Failed to initialize Google Maps",
                variant: "destructive"
            });
        }
    }, [toast]);

    // Load Google Maps Script
    useEffect(() => {
        loadGoogleMaps()
            .then(() => {
                initMap();
            })
            .catch((error: any) => {
                console.error(error);
                setIsLoading(false);
                toast({
                    title: "Error",
                    description: "Failed to load Google Maps. Please check your API key/restrictions.",
                    variant: "destructive"
                });
            });

        return () => {
            // Cleanup marker
            if (markerRef.current) {
                markerRef.current.setMap(null);
            }
        };
    }, [initMap, toast]);

    // Handle search input
    const handleSearchChange = useCallback((value: string) => {
        setSearchQuery(value);

        if (!value.trim() || !autocompleteServiceRef.current) {
            setPredictions([]);
            setShowPredictions(false);
            return;
        }

        autocompleteServiceRef.current.getPlacePredictions(
            {
                input: value,
                componentRestrictions: { country: 'in' }, // Restrict to India
                // Only places around Shirur: a plain "Ganesh Nagar" otherwise matches other cities.
                locationRestriction: SHIRUR_AREA,
            },
            (results, status) => {
                if (status === google.maps.places.PlacesServiceStatus.OK && results) {
                    setPredictions(results);
                    setShowPredictions(true);
                } else {
                    setPredictions([]);
                    setShowPredictions(false);
                }
            }
        );
    }, []);

    // Handle place selection from autocomplete
    const handlePlaceSelect = useCallback((placeId: string, description: string) => {
        setShowPredictions(false);
        setSearchQuery(description);
        setIsLoadingAddress(true);

        if (!placesServiceRef.current) {
            setIsLoadingAddress(false);
            return;
        }

        placesServiceRef.current.getDetails(
            { placeId, fields: ['geometry', 'formatted_address'] },
            (place, status) => {
                setIsLoadingAddress(false);
                if (status === google.maps.places.PlacesServiceStatus.OK && place?.geometry?.location) {
                    const lat = place.geometry.location.lat();
                    const lng = place.geometry.location.lng();
                    userPlacedPinRef.current = true;
                    setAccuracy(null);
                    setPinPlaced(true);
                    setLocHelp(null);
                    geocodeSeqRef.current++; // drop any pending reverse-geocode result

                    mapRef.current?.setCenter({ lat, lng });
                    mapRef.current?.setZoom(17);

                    updateMarker(lat, lng);
                    onAddressSelectRef.current(place.formatted_address || description, { lat, lng });
                }
            }
        );
    }, []);

    // Reverse geocode to get address from coordinates
    const fetchAddress = useCallback((lat: number, lng: number) => {
        const seq = ++geocodeSeqRef.current;
        // Report the new spot right away so what gets saved always matches the pin on
        // screen, even if the address lookup is slow or fails.
        onAddressSelectRef.current(`Pinned location (${lat.toFixed(5)}, ${lng.toFixed(5)})`, { lat, lng });
        setIsLoadingAddress(true);

        if (!geocoderRef.current) {
            setIsLoadingAddress(false);
            return;
        }

        geocoderRef.current.geocode(
            { location: { lat, lng } },
            (results: google.maps.GeocoderResult[] | null, status: google.maps.GeocoderStatus) => {
                if (seq !== geocodeSeqRef.current) return; // pin moved again since
                setIsLoadingAddress(false);
                if (status === google.maps.GeocoderStatus.OK && results && results[0]) {
                    const address = pickBestAddress(results);
                    onAddressSelectRef.current(address, { lat, lng });
                    setSearchQuery(address);
                } else {
                    toast({
                        title: "Info",
                        description: "Address details not found.",
                        variant: "default"
                    });
                }
            }
        );
    }, [toast]);

    // Update or create marker
    const updateMarker = useCallback((lat: number, lng: number) => {
        const position = { lat, lng };

        if (markerRef.current) {
            markerRef.current.setPosition(position);
        } else if (mapRef.current) {
            markerRef.current = new google.maps.Marker({
                map: mapRef.current,
                position: position,
                draggable: true,
                animation: google.maps.Animation.DROP
            });

            markerRef.current.addListener('dragend', () => {
                const newPosition = markerRef.current?.getPosition();
                if (newPosition) {
                    userPlacedPinRef.current = true;
                    fetchAddress(newPosition.lat(), newPosition.lng());
                }
            });
        }
    }, [fetchAddress]);

    // Handle map click
    const handleMapClick = useCallback((lat: number, lng: number) => {
        userPlacedPinRef.current = true;
        setAccuracy(null);
        setPinPlaced(true);
        setLocHelp(null);
        updateMarker(lat, lng);
        fetchAddress(lat, lng);
    }, [updateMarker, fetchAddress]);

    // Get current location, refining the pin as more accurate GPS fixes arrive.
    // Problems are shown as a short help note under the map, never as a red error.
    const handleCurrentLocation = useCallback(() => {
        userPlacedPinRef.current = false; // customer asked for GPS: let it place the pin
        setLocHelp(null);
        setIsLoadingAddress(true);

        const showPosition = (position: GeolocationPosition) => {
            if (userPlacedPinRef.current) return;
            const lat = position.coords.latitude;
            const lng = position.coords.longitude;
            setAccuracy(Math.round(position.coords.accuracy));
            setPinPlaced(true);
            mapRef.current?.setCenter({ lat, lng });
            mapRef.current?.setZoom(18);
            updateMarker(lat, lng);
        };

        getAccuratePosition(showPosition)
            .then((position) => {
                deniedTriesRef.current = 0;
                if (userPlacedPinRef.current) return;
                fetchAddress(position.coords.latitude, position.coords.longitude);
            })
            .catch((error: GeolocationPositionError | Error) => {
                setIsLoadingAddress(false);
                if (userPlacedPinRef.current) return;
                const denied = "code" in error && error.code === 1;
                deniedTriesRef.current = denied ? deniedTriesRef.current + 1 : 0;
                setLocHelp(denied ? "denied" : "unavailable");
            });
    }, [updateMarker, fetchAddress]);

    // Back from phone Settings (or another app) with location still missing: try again by itself.
    useEffect(() => {
        if (!locHelp) return;
        const onVisible = () => { if (document.visibilityState === "visible") handleCurrentLocation(); };
        document.addEventListener("visibilitychange", onVisible);
        return () => document.removeEventListener("visibilitychange", onVisible);
    }, [locHelp, handleCurrentLocation]);

    // Show the saved pin, or locate the user straight away when asked to
    useEffect(() => {
        if (!mapLoaded) return;
        if (initialPosition) updateMarker(initialPosition.lat, initialPosition.lng);
        if (autoLocate) handleCurrentLocation();
        if (currentAddress) setSearchQuery(currentAddress);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapLoaded]);

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
                <p className="text-xs text-muted-foreground">
                    Search or pin your exact location
                </p>
                <button
                    type="button"
                    onClick={handleCurrentLocation}
                    className="text-xs flex items-center gap-1.5 text-primary font-medium hover:underline bg-primary/5 px-2 py-1 rounded-md transition-colors"
                >
                    <MapPin className="h-3 w-3" />
                    Use Current Location
                </button>
            </div>

            {/* Search Input */}
            <div className="relative">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                        type="text"
                        placeholder="Search for a location..."
                        value={searchQuery}
                        onChange={(e) => handleSearchChange(e.target.value)}
                        onFocus={() => predictions.length > 0 && setShowPredictions(true)}
                        onBlur={() => setTimeout(() => setShowPredictions(false), 200)}
                        className="pl-10"
                    />
                </div>

                {/* Autocomplete Predictions */}
                {showPredictions && predictions.length > 0 && (
                    <div className="absolute top-full left-0 right-0 z-50 mt-1 bg-background border rounded-md shadow-lg max-h-60 overflow-y-auto">
                        {predictions.map((prediction) => (
                            <button
                                key={prediction.place_id}
                                type="button"
                                className="w-full px-4 py-3 text-left text-sm hover:bg-muted transition-colors border-b last:border-b-0"
                                onMouseDown={() => handlePlaceSelect(prediction.place_id, prediction.description)}
                            >
                                <div className="flex items-start gap-2">
                                    <MapPin className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                                    <span className="line-clamp-2">{prediction.description}</span>
                                </div>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Map Container */}
            <div className="relative rounded-lg overflow-hidden border">
                <div
                    ref={mapContainerRef}
                    style={{ width: '100%', height: `${mapHeight}px` }}
                    className="bg-muted/20"
                />

                {isLoading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-muted/50 z-10">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                )}

                {isLoadingAddress && (
                    <div className="absolute inset-0 bg-black/10 flex items-center justify-center backdrop-blur-[1px] z-20">
                        <div className="bg-white px-3 py-2 rounded-full shadow-lg flex items-center gap-2 text-sm font-medium">
                            <Loader2 className="h-4 w-4 animate-spin text-primary" />
                            Fetching Address...
                        </div>
                    </div>
                )}
            </div>

            {locHelp && !pinPlaced ? (
                <div className="rounded-lg bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    <p className="font-bold">{locHelp === "denied" ? "Location is off" : "Couldn't find your location"}</p>
                    <button
                        type="button"
                        onClick={() => {
                            if (locHelp === "denied" && deniedTriesRef.current >= 2 && openLocationSettings()) return;
                            handleCurrentLocation();
                        }}
                        className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 text-sm font-bold text-white active:scale-[0.98]"
                    >
                        <MapPin className="h-4 w-4" /> Turn on location
                    </button>
                    <p className="mt-1.5 text-center">or search your area above</p>
                </div>
            ) : accuracy !== null && accuracy > 50 ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                    GPS is weak here (±{accuracy} m), so the pin may be wrong. Drag the map until the pin is on your house.
                </p>
            ) : accuracy !== null ? (
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    ✓ Your current location is picked. Move the pin only if it is not your house.
                </p>
            ) : pinPlaced ? (
                <p className="text-xs text-muted-foreground">Pin is set. Drag the map if you need to adjust it.</p>
            ) : (
                <p className="text-xs text-muted-foreground">Search your area, or tap "Use Current Location".</p>
            )}
        </div>
    );
}
