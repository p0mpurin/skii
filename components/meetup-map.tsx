"use client";
import { useUi } from "@/components/app-language";

import { useEffect, useRef, useState } from "react";
import { Crosshair, LocateFixed, MapPin } from "lucide-react";
import type { CircleMarker, Map as LeafletMap } from "leaflet";
import type { MeetupPoint, MeetupState } from "@/lib/meetup";
import { MEETUP_EXPIRY_MS, type MeetupSide } from "@/lib/office-model";
import { Button, ErrorText } from "./ui";

const colors = { own: "#1763db", other: "#087d64" };
const freshness = (point: MeetupPoint | null | undefined) =>
  point && Date.now() - point.updatedAt < MEETUP_EXPIRY_MS ? point : null;

type Sharing = {
  id: string;
  instructorId: string;
  timer?: ReturnType<typeof setTimeout>;
  pending?: Promise<void>;
};

function MapCanvas({
  own,
  other,
  otherName,
}: {
  own: MeetupPoint | null;
  other: MeetupPoint | null;
  otherName: string;
}) {
  const { tr } = useUi();
  const container = useRef<HTMLDivElement>(null);
  const markers = useRef<CircleMarker[]>([]);
  const visiblePins = useRef("");
  const [map, setMap] = useState<LeafletMap>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let instance: LeafletMap | undefined;
    void import("leaflet")
      .then((L) => {
        if (cancelled || !container.current) return;
        instance = L.map(container.current, {
          scrollWheelZoom: false,
          zoomControl: false,
        }).setView([46.572, 11.69], 12);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          referrerPolicy: "origin",
          maxZoom: 19,
        }).addTo(instance);
        setMap(instance);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      instance?.remove();
      markers.current = [];
      visiblePins.current = "";
    };
  }, []);

  useEffect(() => {
    if (!map) return;
    let zoom: import("leaflet").Control.Zoom | undefined;
    let active = true;
    void import("leaflet").then((L) => {
      if (!active) return;
      zoom = L.control
        .zoom({ zoomInTitle: tr("Zoom in"), zoomOutTitle: tr("Zoom out") })
        .addTo(map);
    });
    return () => {
      active = false;
      zoom?.remove();
    };
  }, [map, tr]);

  useEffect(() => {
    if (!map) return;
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled) return;
      markers.current.forEach((marker) => marker.remove());
      markers.current = [];
      for (const [key, point, label] of [
        ["own", own, tr("You")],
        ["other", other, otherName],
      ] as const) {
        if (!point) continue;
        const tooltip = document.createElement("span");
        tooltip.textContent = label + " · ±" + point.accuracy + " m";
        markers.current.push(
          L.circleMarker([point.lat, point.lng], {
            radius: 8,
            color: "#fff",
            weight: 3,
            fillColor: colors[key],
            fillOpacity: 1,
          })
            .addTo(map)
            .bindTooltip(tooltip, { direction: "top", offset: [0, -6] }),
        );
      }
      const pins = [own ? "own" : "", other ? "other" : ""].join("/");
      if (visiblePins.current !== pins && markers.current.length) {
        map.fitBounds(
          L.latLngBounds(markers.current.map((marker) => marker.getLatLng())),
          {
            padding: [38, 38],
            maxZoom: 17,
          },
        );
      }
      visiblePins.current = pins;
    });
    return () => {
      cancelled = true;
    };
  }, [map, own, other, otherName, tr]);

  async function center() {
    const L = await import("leaflet");
    if (map && markers.current.length) {
      map.fitBounds(
        L.latLngBounds(markers.current.map((marker) => marker.getLatLng())),
        {
          padding: [38, 38],
          maxZoom: 17,
        },
      );
    }
  }

  return (
    <div className="meetup-canvas">
      <div
        ref={container}
        className="meetup-leaflet"
        aria-label={tr("Lesson meet-up map")}
      />
      {failed && (
        <p className="meetup-map-error" role="status">
          {tr("The map could not load.")}
        </p>
      )}
      {map && (own || other) && (
        <Button
          className="meetup-center"
          variant="outline"
          size="icon"
          onClick={center}
          aria-label={tr("Center on pins")}
        >
          <Crosshair size={16} />
        </Button>
      )}
    </div>
  );
}

export function MeetupMap({
  endpoint,
  otherName,
  side,
  id,
}: {
  endpoint: string;
  otherName: string;
  side: MeetupSide;
  id: string;
}) {
  const { tr, language } = useUi();
  const [data, setData] = useState<MeetupState>();
  const [error, setError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [sharing, setSharing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [stopping, setStopping] = useState(false);
  const lease = useRef<Sharing | null>(null);
  const revision = useRef(0);

  useEffect(() => {
    let mounted = true;
    let pending = false;

    async function refresh() {
      if (document.hidden || pending) return;
      pending = true;
      const version = revision.current;
      try {
        const response = await fetch(endpoint, {
          cache: "no-store",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(8000),
        });
        if (response.ok) {
          const next: MeetupState = await response.json();
          if (!mounted || version !== revision.current) return;
          const current = lease.current;
          if (
            current &&
            (!next.available || next.instructorId !== current.instructorId)
          ) {
            lease.current = null;
            clearTimeout(current.timer);
            setSharing(false);
            setError(
              next.available
                ? "Your instructor changed. Share your location again if you’d like."
                : "",
            );
          }
          setData(next);
          setRefreshError("");
          return;
        }
        if (!mounted || version !== revision.current) return;
        setData(undefined);
        if ([401, 403, 404].includes(response.status)) {
          const current = lease.current;
          if (current) {
            lease.current = null;
            clearTimeout(current.timer);
            setSharing(false);
          }
          setRefreshError("This meet-up is unavailable.");
        } else {
          setRefreshError("The map couldn’t refresh. Retrying…");
        }
      } catch {
        if (!mounted || version !== revision.current) return;
        setData(undefined);
        setRefreshError("The map couldn’t refresh. Retrying…");
      } finally {
        pending = false;
        if (mounted) setLoading(false);
      }
    }

    void refresh();
    const timer = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      mounted = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      const current = lease.current;
      lease.current = null;
      if (current) {
        clearTimeout(current.timer);
        void stopLease(endpoint, current).catch(() => {});
      }
    };
  }, [endpoint]);

  async function stop() {
    const current = lease.current;
    if (!current) return;
    revision.current++;
    lease.current = null;
    clearTimeout(current.timer);
    setSharing(false);
    setStopping(true);
    setError("");
    try {
      const next = await stopLease(endpoint, current);
      setData(next);
    } catch {
      setData(undefined);
      setError(
        "Couldn’t confirm the stop. Your pin expires within 90 seconds.",
      );
    } finally {
      revision.current++;
      setStopping(false);
    }
  }

  function start() {
    if (!data?.available || lease.current) return;
    if (!data.demo && !navigator.geolocation) {
      setError(
        "Location is unavailable on this device. Open the booking over HTTPS.",
      );
      return;
    }
    const { demo, instructorId } = data;
    const current: Sharing = { id: crypto.randomUUID(), instructorId };
    lease.current = current;
    setSharing(true);
    setError("");

    function sample() {
      if (lease.current !== current) return;
      if (document.hidden) {
        current.timer = setTimeout(sample, 1000);
        return;
      }
      if (demo) send();
      else
        navigator.geolocation.getCurrentPosition(
          ({ coords }) =>
            send({
              lat: coords.latitude,
              lng: coords.longitude,
              accuracy: coords.accuracy,
            }),
          ({ code }) => {
            if (lease.current !== current) return;
            void stop();
            setError(
              code === 1
                ? "Allow location access in your browser to share your pin."
                : "Your device couldn’t get a location. Try again outdoors.",
            );
          },
          { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
        );
    }

    function send(point?: Pick<MeetupPoint, "lat" | "lng" | "accuracy">) {
      if (lease.current !== current) return;
      current.pending = (async () => {
        const version = ++revision.current;
        try {
          const response = await update(endpoint, {
            action: "share",
            shareId: current.id,
            instructorId,
            point,
          });
          const next = await response.json();
          if (lease.current !== current || revision.current !== version) return;
          revision.current++;
          if (!response.ok) {
            lease.current = null;
            setSharing(false);
            if (response.status === 404 || response.status === 409)
              setData(undefined);
            setError(next.error);
            return;
          }
          setData(next);
          setError("");
        } catch {
          if (lease.current !== current) return;
          setError("Location update interrupted. Retrying…");
        }
        if (lease.current === current)
          current.timer = setTimeout(sample, 12000);
      })();
    }

    sample();
  }

  const participant =
    side === "student" ? (data?.instructorName ?? otherName) : otherName;
  const own = stopping ? null : freshness(data?.own);
  const other = freshness(data?.other);
  const waiting = data?.opensAt
    ? tr("Sharing opens {time} (local resort time).", {
        time: new Intl.DateTimeFormat(language === "en" ? "en-GB" : language, {
          timeZone: "Europe/Rome",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date(data.opensAt)),
      })
    : tr("Location sharing is closed for this lesson.");

  return (
    <section id={id} className="meetup-panel" aria-labelledby={id + "-title"}>
      <div className="meetup-header">
        <div>
          <h3 id={id + "-title"}>
            <MapPin size={17} /> {tr("Find each other")}
          </h3>
          <p>
            {data?.demo
              ? tr("Demo · Pins use sample locations.")
              : tr(
                  "Share your location with the other person on this booking.",
                )}
          </p>
        </div>
        {sharing ? (
          <Button variant="outline" size="small" onClick={() => void stop()}>
            {tr("Stop sharing")}
          </Button>
        ) : (
          <Button
            size="small"
            disabled={!data?.available || stopping}
            onClick={start}
          >
            <LocateFixed size={15} />{" "}
            {data?.demo ? tr("Share demo location") : tr("Share my location")}
          </Button>
        )}
      </div>
      <MapCanvas own={own} other={other} otherName={participant} />
      <div className="meetup-legend" aria-live="polite">
        <span>
          <i className="meetup-pin own" />
          {own
            ? sharing
              ? tr("Your location shared")
              : tr("Your location is shared from another tab or device")
            : sharing
              ? tr("Getting your location…")
              : tr("You haven’t started sharing")}
        </span>
        <span>
          <i className="meetup-pin other" />
          {other
            ? tr("{person} is sharing", { person: participant })
            : tr("{person} hasn’t started sharing", { person: participant })}
        </span>
      </div>
      {loading && (
        <p className="meetup-note" role="status">
          {tr("Checking meeting availability…")}
        </p>
      )}
      {data && !data.available && (
        <p className="meetup-note" role="status">
          {waiting}
        </p>
      )}
      {data?.available && !data.demo && (
        <p className="meetup-note">
          {tr(
            "Keep this map open to update your pin. It expires after 90 seconds without an update.",
          )}
        </p>
      )}
      <ErrorText error={error || refreshError} />
    </section>
  );
}

function update(endpoint: string, body: object, keepalive = false) {
  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    referrerPolicy: "no-referrer",
    keepalive,
    signal: AbortSignal.timeout(8000),
  });
}

async function stopLease(
  endpoint: string,
  lease: Sharing,
): Promise<MeetupState | undefined> {
  await lease.pending;
  const response = await update(
    endpoint,
    { action: "stop", shareId: lease.id },
    true,
  );
  if (response.status === 404 || response.status === 401) return undefined;
  if (!response.ok) throw new Error("Couldn’t stop sharing");
  return response.json();
}
