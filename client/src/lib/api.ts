// client/src/lib/api.ts
import axios from "axios";

// Production mein yeh Render backend URL hoga, dev mein empty string (same origin)
export const API_BASE_URL = import.meta.env.VITE_API_URL || "";

// Ek standard axios instance create kar rahe hain
const api = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true, // Yeh session cookies (login) ko bhej ne ke liye important hai
});

// Response interceptor error handling ke liye
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Agar server se error message aata hai, toh usko throw karo
    if (error.response && error.response.data && error.response.data.message) {
      // Keep the response so callers can read error codes (e.g. FOOD_PAUSED, COUPON_INVALID).
      return Promise.reject(Object.assign(new Error(error.response.data.message), { response: error.response }));
    }
    // Warna default error
    return Promise.reject(error);
  }
);

// Hum 'api' ko as a default export bhej rahe hain
export default api;