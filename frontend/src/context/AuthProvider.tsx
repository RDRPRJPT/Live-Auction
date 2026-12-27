
import {
    useEffect,
    useState,
    type ReactNode,
} from "react";

import {
    loginUser,
    registerUser,
    getToken,
    saveToken,
    removeToken,
} from "../services/authService";

import { API_BASE_URL } from "../services/api";
import { AuthContext } from "./AuthContext";
import type { User } from "../services/authService";

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;

        async function restoreSession() {
            const token = getToken();

            if (!token) {
                setLoading(false);
                return;
            }

            try {
                const response = await fetch(`${API_BASE_URL}/users/me`, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                });

                if (response.status === 401 || response.status === 404) {
                    removeToken();
                    return;
                }

                if (!response.ok) {
                    throw new Error("Unable to verify session");
                }

                const data = await response.json();

                if (!cancelled) {
                    setUser(data.user);
                }
            } catch (error) {
                console.error("Session restoration failed:", error);
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void restoreSession();

        return () => {
            cancelled = true;
        };
    }, []);

    async function login(email: string, password: string) {
        const data = await loginUser(email, password);

        saveToken(data.token);
        setUser(data.user);
    }

    async function register(
        username: string,
        email: string,
        password: string
    ) {
        const data = await registerUser(username, email, password);

        saveToken(data.token);
        setUser(data.user);
    }

    function logout() {
        removeToken();
        setUser(null);
    }

    return (
        <AuthContext.Provider
            value={{
                user,
                loading,
                login,
                register,
                logout,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}
