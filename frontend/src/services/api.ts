const BACKEND_URL = (
    import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/$/, "");

// Base URL for all REST API requests.
export const API_BASE_URL = `${BACKEND_URL}/api`;

// Base URL for Socket.IO connections.
export const SOCKET_URL = BACKEND_URL;