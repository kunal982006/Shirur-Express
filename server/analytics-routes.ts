// server/analytics-routes.ts
// Comprehensive user behavior & analytics logging + admin analytics API

import type { Express, Request, Response } from "express";
import { db } from "./db";
import { userAnalyticsEvents, userSessions } from "@shared/schema";
import { eq, sql } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";

export function registerAnalyticsRoutes(app: Express, isAdmin: any) {
  // -------------------------------------------------------------
  // PUBLIC TRACKING: Single event
  // -------------------------------------------------------------
  app.post("/api/analytics/track", async (req: Request, res: Response) => {
    try {
      const {
        sessionId,
        eventType,
        page,
        referrer,
        metadata,
        duration,
        deviceType,
        userAgent,
      } = req.body;

      if (!sessionId || !eventType || !page) {
        return res.status(400).json({ message: "sessionId, eventType, and page are required" });
      }

      const userId = (req.session as any)?.userId || null;
      const ua = userAgent || req.headers["user-agent"] || "unknown";

      await db.insert(userAnalyticsEvents).values({
        id: createId(),
        userId,
        sessionId,
        eventType,
        page,
        referrer: referrer || null,
        metadata: metadata || null,
        duration: typeof duration === "number" ? Math.round(duration) : null,
        deviceType: deviceType || "mobile",
        userAgent: ua,
        createdAt: new Date(),
      });

      // Update or create session
      if (eventType === "session_start") {
        await db
          .insert(userSessions)
          .values({
            id: createId(),
            sessionId,
            userId,
            startedAt: new Date(),
            totalPages: 1,
            entryPage: page,
            deviceType: deviceType || "mobile",
            userAgent: ua,
          })
          .onConflictDoNothing();
      } else if (eventType === "page_view") {
        // Increment page count in session if exists
        try {
          await db
            .update(userSessions)
            .set({
              totalPages: sql`COALESCE(total_pages, 0) + 1`,
              exitPage: page,
              endedAt: new Date(),
            })
            .where(eq(userSessions.sessionId, sessionId));
        } catch {
          // ignore session update errors
        }
      }

      res.status(200).json({ success: true });
    } catch (err: any) {
      console.error("[Analytics Track Error]", err.message);
      res.status(200).json({ success: false }); // Always 200 for analytics
    }
  });

  // -------------------------------------------------------------
  // PUBLIC TRACKING: Batch events (High performance)
  // -------------------------------------------------------------
  app.post("/api/analytics/track-batch", async (req: Request, res: Response) => {
    try {
      const { events } = req.body;
      if (!Array.isArray(events) || events.length === 0) {
        return res.status(200).json({ success: true, count: 0 });
      }

      const userId = (req.session as any)?.userId || null;
      const defaultUa = req.headers["user-agent"] || "unknown";

      const rowsToInsert = events
        .filter((e) => e && e.sessionId && e.eventType && e.page)
        .map((e) => ({
          id: createId(),
          userId: e.userId || userId,
          sessionId: e.sessionId,
          eventType: e.eventType,
          page: e.page,
          referrer: e.referrer || null,
          metadata: e.metadata || null,
          duration: typeof e.duration === "number" ? Math.round(e.duration) : null,
          deviceType: e.deviceType || "mobile",
          userAgent: e.userAgent || defaultUa,
          createdAt: new Date(),
        }));

      if (rowsToInsert.length > 0) {
        await db.insert(userAnalyticsEvents).values(rowsToInsert);
      }

      res.status(200).json({ success: true, count: rowsToInsert.length });
    } catch (err: any) {
      console.error("[Analytics Batch Track Error]", err.message);
      res.status(200).json({ success: false });
    }
  });

  // -------------------------------------------------------------
  // ADMIN API: Get aggregated analytics dashboard data
  // Every figure is measured from the database; missing data stays 0 / null.
  // Days and hours are Indian time (IST). Staff and bot sessions are excluded.
  // -------------------------------------------------------------
  app.get("/api/admin/user-analytics", isAdmin, async (req: Request, res: Response) => {
    try {
      const requested = req.query.timeframe as string;
      const timeframe: Timeframe = requested in TIMEFRAMES ? (requested as Timeframe) : "7d";
      const { unit, label, start } = TIMEFRAMES[timeframe];
      const unitSql = sql.raw(`'${unit}'`);
      const stepSql = sql.raw(`interval '1 ${unit}'`);
      const labelSql = sql.raw(`'${label}'`);
      const startSql = sql.raw(start);

      const result = await db.execute(sql`
        WITH staff AS MATERIALIZED (
          SELECT DISTINCT e.session_id
          FROM user_analytics_events e
          LEFT JOIN users u ON u.id = e.user_id
          WHERE e.page ~ '^/(admin|manager|provider|provider-onboarding|delivery-partner|runner|rider|billing)(/|$)'
             OR e.user_agent ~* 'bot|crawl|headless'
             OR u.role <> 'customer'
        ),
        ev AS MATERIALIZED (
          SELECT x.*,
            split_part(x.path, '/', 2) AS s1,
            split_part(x.path, '/', 3) AS s2
          FROM (
            SELECT e.id, e.user_id, e.session_id, e.event_type, e.metadata, e.device_type, e.user_agent,
              e.duration_seconds AS dur,
              e.created_at,
              e.created_at + interval '5 hours 30 minutes' AS ist,
              split_part(e.page, '?', 1) AS path,
              split_part(e.referrer, '?', 1) AS prev
            FROM user_analytics_events e
            WHERE e.created_at >= ${startSql} - interval '5 hours 30 minutes'
              AND NOT EXISTS (SELECT 1 FROM staff s WHERE s.session_id = e.session_id)
          ) x
        ),
        sess AS MATERIALIZED (
          SELECT session_id,
            count(*) FILTER (WHERE event_type = 'page_view') AS views,
            sum(dur) FILTER (WHERE dur BETWEEN 1 AND 1799) AS secs,
            max(user_agent) AS ua
          FROM ev GROUP BY session_id
        ),
        su AS MATERIALIZED (
          SELECT created_at + interval '5 hours 30 minutes' AS ist FROM users WHERE created_at IS NOT NULL
        )
        SELECT
          (SELECT json_build_object(
              'views', count(*) FILTER (WHERE event_type = 'page_view'),
              'users', count(DISTINCT user_id),
              'searches', count(*) FILTER (WHERE event_type = 'search')) FROM ev) AS totals,
          (SELECT json_build_object(
              'sessions', count(*),
              'single', count(*) FILTER (WHERE views <= 1),
              'avgSecs', round(avg(secs))) FROM sess) AS sessions,

          (SELECT json_agg(p ORDER BY p.views DESC) FROM (
            SELECT g.page, max(sp.business_name) AS name,
              count(*) FILTER (WHERE g.event_type = 'page_view') AS views,
              round(avg(g.dur) FILTER (WHERE g.dur BETWEEN 1 AND 1799)) AS "avgSecs",
              coalesce(sum(g.dur) FILTER (WHERE g.dur BETWEEN 1 AND 1799), 0) AS "totalSecs",
              count(*) FILTER (WHERE g.dur BETWEEN 1 AND 1799) AS timed,
              count(*) FILTER (WHERE g.dur BETWEEN 1 AND 4) AS quick
            FROM (
              SELECT event_type, dur, s2,
                CASE
                  WHEN s2 = '' THEN '/' || s1
                  WHEN s1 = 'restaurants' AND s2 = 'collections' THEN '/restaurants/collections/[slug]'
                  WHEN s1 = 'order' THEN '/order/[id]/track'
                  WHEN s1 IN ('properties', 'edit-property', 'offer', 'share-snap', 's', 'pay') THEN '/' || s1 || '/[id]'
                  ELSE path
                END AS page
              FROM ev
            ) g
            LEFT JOIN service_providers sp ON sp.id = g.s2
            GROUP BY g.page
            ORDER BY views DESC LIMIT 20
          ) p) AS pages,

          (SELECT json_agg(q ORDER BY q.count DESC) FROM (
            SELECT lower(trim(metadata->>'query')) AS query, count(*) AS count,
              to_char(max(created_at), 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "lastSearched"
            FROM ev WHERE event_type = 'search' AND trim(metadata->>'query') <> ''
            GROUP BY 1 ORDER BY 2 DESC LIMIT 15
          ) q) AS searches,

          (SELECT json_object_agg(key, n) FROM (
            SELECT CASE
                WHEN s1 = 'restaurants' THEN 'restaurants'
                WHEN s1 = 'grocery' THEN 'grocery'
                WHEN s1 = 'street-food' THEN 'street_food'
                WHEN s1 IN ('cake-shop', 'cake-shop-menu') THEN 'cakes'
                WHEN s1 = 'electrician' THEN 'electrician'
                WHEN s1 = 'plumber' THEN 'plumber'
                WHEN s1 = 'beauty' OR (s1 = 'book' AND s2 = 'beauty') THEN 'beauty'
                WHEN s1 IN ('rental', 'no-brokerage', 'properties', 'list-property') THEN 'rentals'
                WHEN s1 IN ('buy-phone', 'sell-phone') THEN 'phones'
              END AS key, count(*) AS n
            FROM ev WHERE event_type = 'page_view' GROUP BY 1
          ) s WHERE key IS NOT NULL) AS services,

          (SELECT json_object_agg(key, n) FROM (
            SELECT CASE
                WHEN ua ~* 'iphone|ipad|ipod' THEN 'ios'
                WHEN ua ~* 'android' THEN 'android'
                ELSE 'desktop'
              END AS key, count(*) AS n
            FROM sess GROUP BY 1
          ) d) AS devices,

          -- Which page came just before a shop/service page
          (SELECT json_object_agg(key, n) FROM (
            SELECT CASE
                WHEN coalesce(prev, '') = '' THEN 'direct'
                WHEN prev = '/' THEN 'home'
                WHEN prev = '/search' THEN 'search'
                WHEN split_part(prev, '/', 2) = ANY(string_to_array(${SHOP_SECTIONS}, ',')) THEN 'browse'
                ELSE 'other'
              END AS key, count(*) AS n
            FROM ev
            WHERE event_type = 'page_view' AND s1 = ANY(string_to_array(${SHOP_SECTIONS}, ','))
            GROUP BY 1
          ) n) AS navigation,

          (SELECT json_agg(t ORDER BY t.b) FROM (
            SELECT b, to_char(b, ${labelSql}) AS time,
              count(ev.id) FILTER (WHERE ev.event_type = 'page_view') AS "pageViews",
              count(DISTINCT ev.session_id) AS sessions,
              count(ev.id) FILTER (WHERE ev.event_type = 'search') AS searches
            FROM generate_series(
              date_trunc(${unitSql}, greatest(${startSql}, (SELECT min(ist) FROM ev))),
              ${IST_NOW}, ${stepSql}) b
            LEFT JOIN ev ON date_trunc(${unitSql}, ev.ist) = b
            GROUP BY b
          ) t WHERE EXISTS (SELECT 1 FROM ev)) AS traffic,

          (SELECT json_agg(t ORDER BY t.b) FROM (
            SELECT b, to_char(b, ${labelSql}) AS time, count(su.ist) AS signups
            FROM generate_series(
              date_trunc(${unitSql}, greatest(${startSql}, (SELECT min(ist) FROM su))),
              ${IST_NOW}, ${stepSql}) b
            LEFT JOIN su ON date_trunc(${unitSql}, su.ist) = b
            GROUP BY b
          ) t) AS signups,

          (SELECT json_build_object(
              'total', count(*),
              'today', count(*) FILTER (WHERE ist >= date_trunc('day', ${IST_NOW})),
              'period', count(*) FILTER (WHERE ist >= ${startSql})) FROM su) AS "signupTotals",
          (SELECT json_build_object('date', to_char(d, 'FMDD Mon YYYY'), 'count', n) FROM (
            SELECT date_trunc('day', ist) AS d, count(*) AS n FROM su GROUP BY 1 ORDER BY 2 DESC, 1 DESC LIMIT 1
          ) b) AS "bestSignupDay",

          (SELECT json_agg(r ORDER BY r."createdAt" DESC) FROM (
            SELECT ev.id, event_type AS "eventType", path AS page, sp.business_name AS name, dur AS duration,
              metadata, device_type AS "deviceType",
              to_char(ev.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"
            FROM ev LEFT JOIN service_providers sp ON sp.id = ev.s2
            ORDER BY ev.created_at DESC LIMIT 50
          ) r) AS recent
      `);

      const row = result.rows[0] as any;
      const { totals, sessions } = row;

      const pageRanking = (row.pages || []).map((p: any) => ({
        page: p.page,
        pageLabel: getPageDisplayName(p.page, p.name),
        views: p.views,
        avgDurationSec: p.avgSecs,
        avgDurationFormatted: formatDuration(p.avgSecs),
        totalDurationMin: Math.round(p.totalSecs / 60),
        quickExitRate: p.timed > 0 ? percent(p.quick, p.timed) : null,
      }));

      const services = withShare(SERVICES, row.services).sort((a, b) => b.count - a.count);
      const topSearches = row.searches || [];

      res.json({
        timeframe,
        summary: {
          totalPageViews: totals.views,
          uniqueSessions: sessions.sessions,
          uniqueUsers: totals.users,
          avgDurationSec: sessions.avgSecs,
          avgDurationFormatted: formatDuration(sessions.avgSecs),
          totalSearches: totals.searches,
          topService: services[0].count > 0 ? services[0].name : null,
          topSearch: topSearches[0]?.query ?? null,
          bounceRatePercent: sessions.sessions > 0 ? percent(sessions.single, sessions.sessions) : null,
        },
        signups: {
          ...row.signupTotals,
          bestDay: row.bestSignupDay,
          series: row.signups || [],
        },
        pageRanking,
        topSearches,
        serviceBreakdown: services.map((s) => ({
          key: s.key, service: s.name, views: s.count, percentage: s.percentage, color: s.color,
        })),
        deviceBreakdown: withShare(DEVICES, row.devices),
        navigationMethods: withShare(NAVIGATION, row.navigation),
        timeSeries: row.traffic || [],
        recentEvents: (row.recent || []).map((e: any) => ({
          ...e,
          pageLabel: getPageDisplayName(e.page, e.name),
          durationFormatted: e.duration ? formatDuration(e.duration) : null,
        })),
      });
    } catch (err: any) {
      console.error("[User Analytics API Error]", err);
      res.status(500).json({ message: err.message || "Failed to load user analytics" });
    }
  });
}

// -------------------------------------------------------------
// Helpers
// -------------------------------------------------------------

type Timeframe = "24h" | "7d" | "30d" | "all";

// Current wall-clock time in India. created_at columns hold UTC without a zone.
const IST_NOW = sql.raw(`(now() AT TIME ZONE 'Asia/Kolkata')`);

// Fixed SQL fragments only: nothing from the request is ever put in here.
const TIMEFRAMES: Record<Timeframe, { unit: "hour" | "day" | "month"; label: string; start: string }> = {
  "24h": { unit: "hour", label: "FMHH12 am", start: `(date_trunc('hour', now() AT TIME ZONE 'Asia/Kolkata') - interval '23 hours')` },
  "7d": { unit: "day", label: "FMDD Mon", start: `(date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') - interval '6 days')` },
  "30d": { unit: "day", label: "FMDD Mon", start: `(date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') - interval '29 days')` },
  all: { unit: "month", label: "Mon YYYY", start: `timestamp '2020-01-01'` },
};

const SHOP_SECTIONS =
  "restaurants,grocery,street-food,cake-shop,cake-shop-menu,electrician,plumber,beauty,rental,no-brokerage,properties,buy-phone,sell-phone";

type Slice = { key: string; name: string; color: string };

const SERVICES: Slice[] = [
  { key: "restaurants", name: "Restaurants & Dining", color: "#f97316" },
  { key: "grocery", name: "Grocery & Mart", color: "#10b981" },
  { key: "street_food", name: "Street Food", color: "#eab308" },
  { key: "cakes", name: "Cake Shop & Bakery", color: "#ec4899" },
  { key: "electrician", name: "Electrician Service", color: "#3b82f6" },
  { key: "plumber", name: "Plumber Service", color: "#06b6d4" },
  { key: "beauty", name: "Beauty & Parlour", color: "#a855f7" },
  { key: "rentals", name: "Property & Rentals", color: "#6366f1" },
  { key: "phones", name: "Phones (Buy/Sell)", color: "#14b8a6" },
];

const DEVICES: Slice[] = [
  { key: "android", name: "Android", color: "#10b981" },
  { key: "ios", name: "iPhone / iPad", color: "#3b82f6" },
  { key: "desktop", name: "Desktop / Other", color: "#f59e0b" },
];

const NAVIGATION: Slice[] = [
  { key: "home", name: "From Home page", color: "#6366f1" },
  { key: "browse", name: "From another shop / service", color: "#10b981" },
  { key: "search", name: "From Search", color: "#f59e0b" },
  { key: "direct", name: "Opened directly", color: "#ec4899" },
  { key: "other", name: "From other pages", color: "#64748b" },
];

function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

function withShare(slices: Slice[], counts: Record<string, number> | null) {
  const total = slices.reduce((sum, s) => sum + (counts?.[s.key] || 0), 0);
  return slices.map((s) => {
    const count = counts?.[s.key] || 0;
    return { ...s, count, percentage: percent(count, total) };
  });
}

function getPageDisplayName(page: string, businessName?: string | null): string {
  if (businessName) return businessName.trim();
  const map: Record<string, string> = {
    "/": "Home (Homepage)",
    "/search": "Search Results",
    "/restaurants": "Restaurants & Cafes",
    "/restaurants/collections/[slug]": "Food Collections",
    "/grocery": "Grocery & Supermarket",
    "/street-food": "Street Food Hub",
    "/cake-shop": "Cake Shop & Bakery",
    "/electrician": "Electrician Services",
    "/electrician/book": "Electrician Booking Flow",
    "/plumber": "Plumber Services",
    "/plumber/book": "Plumber Booking Flow",
    "/beauty": "Beauty Parlour & Salon",
    "/book/beauty": "Beauty Booking Flow",
    "/checkout": "Checkout & Cart",
    "/order-success": "Order Success",
    "/my-bookings": "User Orders & Bookings",
    "/order/[id]/track": "Live Order Tracking",
    "/rental": "Rental & PG",
    "/no-brokerage": "Property Search",
    "/properties/[id]": "Property Detail",
    "/buy-phone": "Buy Refurbished Phones",
    "/sell-phone": "Sell Used Phone",
    "/settings": "Account Settings",
    "/login": "Login",
    "/signup": "Sign Up",
  };
  return map[page] || page;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}
