import "dotenv/config";
import type { CorsOptions } from "cors";

const configuredOrigins = process.env.FRONTEND_URL
    ?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const allowedOrigins = configuredOrigins?.length
    ? configuredOrigins
    : ["http://localhost:5173"];

const corsOptions: CorsOptions = {
    origin: (origin, callback) => {
        // Allow requests without an Origin header (e.g. server-to-server).
        if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true);
            return;
        }

        // Do not grant browser access to untrusted origins.
        callback(null, false);
    },

    credentials: true,

    methods: [
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS",
    ],

    allowedHeaders: [
        "Content-Type",
        "Authorization",
    ],

    optionsSuccessStatus: 204,
};

export default corsOptions;
