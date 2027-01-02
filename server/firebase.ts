// server/firebase.ts
// Firebase Admin SDK initialization - SAFE: Never crashes the server

import admin from 'firebase-admin';
import { isApnsToken, sendApnsNotification } from './apns';
import { scheduleRepeatRing } from './ring-repeat';

let isInitialized = false;

// Initialize Firebase Admin in a completely safe way
function initializeFirebase(): boolean {
    // Already initialized
    if (admin.apps.length > 0) {
        isInitialized = true;
        return true;
    }

    const firebaseEnv = process.env.FIREBASE_SERVICE_ACCOUNT;

    if (!firebaseEnv) {
        console.warn("⚠️ Firebase Admin NOT initialized. FIREBASE_SERVICE_ACCOUNT env var is missing.");
        return false;
    }

    try {
        let serviceAccount: any;

        // Try to parse the JSON - handle various formats
        try {
            // First, try direct JSON parse
            serviceAccount = JSON.parse(firebaseEnv);
        } catch (parseError) {
            // Maybe it's double-escaped or has issues
            console.warn("[Firebase] First parse attempt failed, trying cleanup...");
            try {
                // Try removing outer quotes if present
                let cleaned = firebaseEnv.trim();
                if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
                    cleaned = cleaned.slice(1, -1);
                }
                // Try unescaping
                cleaned = cleaned.replace(/\\"/g, '"');
                serviceAccount = JSON.parse(cleaned);
            } catch (secondError) {
                console.error("❌ Firebase: Failed to parse FIREBASE_SERVICE_ACCOUNT. Check the JSON format.");
                console.error("   Error:", secondError);
                return false;
            }
        }

        // Validate required fields
        if (!serviceAccount.project_id || !serviceAccount.private_key || !serviceAccount.client_email) {
            console.error("❌ Firebase: Service account JSON is missing required fields (project_id, private_key, or client_email)");
            return false;
        }

        // Fix private_key newlines - handle both escaped and double-escaped
        if (serviceAccount.private_key) {
            serviceAccount.private_key = serviceAccount.private_key
                .replace(/\\\\n/g, '\n')  // Double-escaped
                .replace(/\\n/g, '\n');    // Single-escaped
        }

        // Initialize Firebase Admin
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount)
        });

        console.log("✅ Firebase Admin Initialized successfully.");
        return true;

    } catch (error: any) {
        console.error("❌ Firebase Admin initialization failed:", error.message);
        return false;
    }
}

// Initialize on module load (but safely)
isInitialized = initializeFirebase();

export async function sendPushNotification(fcmToken: string, payload: {
    // ORDER_STATUS: the customer's pinned live order-status notification (Android, data-only).
    type: 'ORDER_REQUEST' | 'ORDER_UPDATE' | 'ORDER_STATUS';
    title?: string;
    body?: string;
    data?: Record<string, string>;
    /** Big picture shown in the notification (https). Android system notifications only. */
    imageUrl?: string;
}): Promise<{ success: boolean; messageId?: string; error?: any }> {

    // iOS devices register raw APNs tokens; deliver those directly through Apple.
    if (fcmToken && isApnsToken(fcmToken)) {
        if (payload.type === 'ORDER_STATUS') return { success: false, error: "ORDER_STATUS is Android-only" };
        const result = await sendApnsNotification(fcmToken, payload as any);
        // iOS plays the ring once (max 30s); keep re-ringing until the order is accepted or the app is opened.
        if (result.success && payload.type === 'ORDER_REQUEST') {
            scheduleRepeatRing(fcmToken, payload as any).catch(() => {});
        }
        return result;
    }

    if (!isInitialized) {
        console.warn(`[FCM Mock] Push to ${fcmToken?.substring(0, 20)}...:`, payload.type);
        return { success: false, error: "Firebase not initialized" };
    }

    try {
        const message: admin.messaging.Message = {
            token: fcmToken,
            data: {
                type: payload.type,
                ...(payload.data || {})
            },
            android: {
                priority: 'high',
            }
        };

        if (payload.type === 'ORDER_REQUEST' || payload.type === 'ORDER_STATUS') {
            // For ORDER_REQUEST, send data-only to bypass system tray.
            // This allows Android's IncomingOrderActivity to loop the ringtone continuously
            // instead of playing a single short system beep!
            if (payload.title) message.data!.title = payload.title;
            if (payload.body) message.data!.body = payload.body;
        } else if (payload.title || payload.body) {
            // Standard system notification for other types
            message.notification = {
                title: payload.title,
                body: payload.body,
                ...(payload.imageUrl ? { imageUrl: payload.imageUrl } : {}),
            };
            const isBroadcast = payload.data?.type === 'ADMIN_BROADCAST';
            message.android!.notification = {
                // Broadcasts have their own channel with the normal message tone, so they never share
                // a sound with order alerts on a provider's phone. On an app without that channel,
                // Android uses its fallback channel, which also has the normal tone.
                channelId: isBroadcast ? 'announcements_channel' : 'fcm_default_channel',
                priority: 'max',
                defaultSound: true,
                defaultVibrateTimings: true,
                visibility: 'public',
                ...(payload.imageUrl ? { imageUrl: payload.imageUrl } : {}),
                // Broadcasts open the app's main screen on tap, which then goes to data.navigateTo.
                // The snap invite and a booking's bill open the same way, so a tap lands on their page.
                ...(isBroadcast || ['SHARE_SNAP', 'BOOKING_BILL'].includes(payload.data?.type || '') ? {} : { clickAction: 'OPEN_PROVIDER_DASHBOARD' }),
            };
        }

        const response = await admin.messaging().send(message);
        console.log('✅ FCM sent:', response);
        return { success: true, messageId: response };

    } catch (error: any) {
        console.error('❌ FCM send error:', error.message);
        return { success: false, error: error.message };
    }
}

// Verifies a Firebase Auth ID token (issued after the user enters the SMS OTP)
// and returns the verified 10-digit Indian phone number.
export async function verifyPhoneIdToken(idToken: string): Promise<{ success: true; phone: string } | { success: false; error: string }> {
    if (!isInitialized) {
        return { success: false, error: "Phone verification is not configured on the server." };
    }

    try {
        const decoded = await admin.auth().verifyIdToken(idToken);
        const phoneNumber = decoded.phone_number;
        if (!phoneNumber) {
            return { success: false, error: "Token does not contain a verified phone number." };
        }
        // Firebase returns E.164 (+919876543210); the users table stores 10 digits.
        const digits = phoneNumber.replace(/\D/g, '');
        const phone = digits.length > 10 ? digits.slice(-10) : digits;
        return { success: true, phone };
    } catch (error: any) {
        console.error('❌ Firebase ID token verification failed:', error.message);
        return { success: false, error: "OTP verification expired or invalid. Please try again." };
    }
}
