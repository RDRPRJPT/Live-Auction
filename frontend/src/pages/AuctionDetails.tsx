
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import socket from "../services/socket";
import "../App.css";

import {
    fetchAuctionById,
    fetchAuctionBids,
    placeBid,
} from "../services/auctionService";

import { useAuth } from "../context/AuthContext";
import type { Auction, Bid } from "../types/auction";

function formatPrice(price: string | number): string {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
    }).format(Number(price));
}

function formatDate(dateString: string): string {
    return new Date(dateString).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
    });
}

function formatCountdown(milliseconds: number): string {
    if (milliseconds <= 0) return "00:00:00";

    const totalSeconds = Math.floor(milliseconds / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const time = [
        String(hours).padStart(2, "0"),
        String(minutes).padStart(2, "0"),
        String(seconds).padStart(2, "0"),
    ].join(":");

    return days > 0 ? `${days}d ${time}` : time;
}

function AuctionDetails() {
    const { id } = useParams<{ id: string }>();
    const { user, loading: authLoading, logout } = useAuth();

    const [auction, setAuction] = useState<Auction | null>(null);
    const [bids, setBids] = useState<Bid[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [bidAmount, setBidAmount] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [bidError, setBidError] = useState("");
    const [bidSuccess, setBidSuccess] = useState("");
    const [auctionEndedNotice, setAuctionEndedNotice] = useState(false);

    // Initialize with a stable value; obtain the actual time asynchronously.
    const [currentTime, setCurrentTime] = useState<number | null>(null);

    // Keep the countdown updated every second.
    useEffect(() => {
        const initialTimer = window.setTimeout(() => {
            setCurrentTime(Date.now());
        }, 0);

        const timer = window.setInterval(() => {
            setCurrentTime(Date.now());
        }, 1000);

        return () => {
            window.clearTimeout(initialTimer);
            window.clearInterval(timer);
        };
    }, []);

    // Load auction and bid history.
    useEffect(() => {
        let cancelled = false;

        async function loadAuctionDetails() {
            try {
                if (!id || !/^\d+$/.test(id) || Number(id) <= 0) {
                    throw new Error("Invalid auction ID");
                }

                const auctionId = Number(id);

                const [auctionData, bidData] = await Promise.all([
                    fetchAuctionById(auctionId),
                    fetchAuctionBids(auctionId),
                ]);

                if (!cancelled) {
                    setAuction(auctionData);
                    setBids(bidData);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error ? err.message : "Something went wrong."
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadAuctionDetails();

        return () => {
            cancelled = true;
        };
    }, [id]);

    // Join or rejoin the auction room and synchronize data.
    useEffect(() => {
        if (!id || !/^\d+$/.test(id) || Number(id) <= 0) {
            return;
        }

        const auctionId = Number(id);
        let cancelled = false;

        async function refreshAuctionData() {
            try {
                const [updatedAuction, updatedBids] = await Promise.all([
                    fetchAuctionById(auctionId),
                    fetchAuctionBids(auctionId),
                ]);

                if (cancelled) return;

                setAuction(updatedAuction);
                setBids(updatedBids);

                if (updatedAuction.status === "ended") {
                    setAuctionEndedNotice(true);
                }
            } catch (err) {
                if (!cancelled) {
                    console.error("Failed to refresh auction:", err);
                }
            }
        }

        function handleConnect() {
            // Socket.IO rooms are not retained after reconnection.
            socket.emit("joinAuction", auctionId);

            // Recover any updates missed while disconnected.
            void refreshAuctionData();
        }

        function handleNewBid() {
            void refreshAuctionData();
        }

        function handleAuctionEnded() {
            setAuctionEndedNotice(true);
            void refreshAuctionData();
        }

        socket.on("connect", handleConnect);
        socket.on("newBid", handleNewBid);
        socket.on("auctionEnded", handleAuctionEnded);

        // The socket might already be connected when this effect runs.
        if (socket.connected) {
            handleConnect();
        }

        return () => {
            cancelled = true;

            socket.off("connect", handleConnect);
            socket.off("newBid", handleNewBid);
            socket.off("auctionEnded", handleAuctionEnded);

            if (socket.connected) {
                socket.emit("leaveAuction", auctionId);
            }
        };
    }, [id]);

    // Periodically synchronize auction status with the backend.
    useEffect(() => {
        const auctionId = auction?.id;

        if (!id || !auctionId) return;

        const refreshInterval = window.setInterval(async () => {
            try {
                const updatedAuction = await fetchAuctionById(Number(id));
                setAuction(updatedAuction);
            } catch (err) {
                console.error("Failed to refresh auction status:", err);
            }
        }, 10000);

        return () => window.clearInterval(refreshInterval);
    }, [id, auction?.id]);

    async function handlePlaceBid(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (!auction || !id) return;

        if (!user) {
            setBidError("Please log in before placing a bid.");
            return;
        }

        setBidError("");
        setBidSuccess("");

        const amount = Number(bidAmount);
        const minimumBid = Number(auction.current_price) + 100;

        if (!Number.isSafeInteger(amount) || amount < minimumBid) {
            setBidError(
                `Your bid must be at least ${formatPrice(minimumBid)}.`
            );
            return;
        }

        try {
            setSubmitting(true);

            await placeBid(Number(id), amount);

            const [updatedAuction, updatedBids] = await Promise.all([
                fetchAuctionById(Number(id)),
                fetchAuctionBids(Number(id)),
            ]);

            setAuction(updatedAuction);
            setBids(updatedBids);
            setBidAmount("");
            setBidSuccess("Your bid was placed successfully.");
        } catch (err) {
            setBidError(
                err instanceof Error ? err.message : "Unable to place your bid."
            );
        } finally {
            setSubmitting(false);
        }
    }

    if (loading || authLoading || currentTime === null) {
        return (
            <div className="app">
                <main className="page-container auction-loading">
                    <p className="eyebrow">BID.HOUSE</p>
                    <h2>Preparing the auction...</h2>
                    <p className="hero-description">
                        Loading auction information.
                    </p>
                </main>
            </div>
        );
    }

    if (error || !auction) {
        return (
            <div className="app">
                <main className="page-container auction-loading">
                    <p className="eyebrow">AUCTION DETAILS</p>
                    <h2>Unable to load auction</h2>
                    <p className="hero-description">
                        {error || "Auction not found."}
                    </p>
                    <Link to="/" className="primary-button">
                        Back to auctions <span>↗</span>
                    </Link>
                </main>
            </div>
        );
    }

    const minimumBid = Number(auction.current_price) + 100;

    const isSeller =
        user !== null && Number(auction.seller_id) === user.id;

    const startTime = new Date(auction.start_time).getTime();
    const endTime = new Date(auction.end_time).getTime();

    const isScheduled =
        auction.status === "scheduled" && currentTime < startTime;

    const isActive =
        auction.status === "active" &&
        currentTime >= startTime &&
        currentTime < endTime;

    const isEnded =
        auction.status === "ended" || currentTime >= endTime;

    const canBid = Boolean(user) && isActive && !isSeller;

    const countdownTarget = isScheduled ? startTime : endTime;
    const countdown = formatCountdown(countdownTarget - currentTime);

    const statusLabel = isEnded
        ? "Ended"
        : isScheduled
            ? "Upcoming"
            : "Live";

    return (
        <div className="app">
            <nav className="navbar">
                <Link to="/" className="brand">
                    BID<span>.</span>HOUSE
                </Link>

                <div className="detail-nav-actions">
                    <Link to="/" className="text-link">
                        ← Back to auctions
                    </Link>

                    {user ? (
                        <>
                            <span className="detail-username">{user.username}</span>
                            <button
                                type="button"
                                className="signin-button"
                                onClick={logout}
                            >
                                Logout
                            </button>
                        </>
                    ) : (
                        <>
                            <Link to="/login" className="text-link">
                                Login
                            </Link>
                            <Link to="/register" className="signin-button">
                                Register
                            </Link>
                        </>
                    )}
                </div>
            </nav>

            <main className="page-container auction-detail-page">
                <div className="detail-breadcrumb">
                    <Link to="/">Home</Link>
                    <span>/</span>
                    <span>Auctions</span>
                    <span>/</span>
                    <span>Lot {String(auction.id).padStart(3, "0")}</span>
                </div>

                <header className="detail-heading">
                    <div>
                        <p className="eyebrow">
                            LOT {String(auction.id).padStart(3, "0")} · BID.HOUSE COLLECTION
                        </p>

                        <h1>{auction.title}</h1>

                        <p className="detail-description">
                            {auction.description || "No description provided."}
                        </p>
                    </div>

                    <span
                        className={`detail-status ${
                            isEnded
                                ? "status-ended"
                                : isScheduled
                                    ? "status-upcoming"
                                    : "status-live"
                        }`}
                    >
                        {isActive && <i />}
                        {statusLabel}
                    </span>
                </header>

                <div className="detail-layout">
                    <div className="detail-main-column">
                        {auction.image_url && (
                            <section className="detail-image-panel">
                                <img
                                    src={auction.image_url}
                                    alt={auction.title}
                                    className="auction-detail-image"
                                />
                            </section>
                        )}

                        <section className="detail-panel countdown-panel">
                            <div className="panel-heading">
                                <div>
                                    <p className="eyebrow">
                                        {isScheduled
                                            ? "AUCTION OPENS IN"
                                            : isEnded
                                                ? "AUCTION STATUS"
                                                : "TIME REMAINING"}
                                    </p>

                                    <h2 className="countdown-value">
                                        {isEnded ? "Auction closed" : countdown}
                                    </h2>
                                </div>

                                <div className="countdown-symbol">
                                    {isEnded ? "✓" : "◷"}
                                </div>
                            </div>

                            <p className="panel-description">
                                {isScheduled
                                    ? `Starts ${formatDate(auction.start_time)}`
                                    : isEnded
                                        ? "This auction has ended. Bidding is closed."
                                        : "Time is running. Place your bid before the auction closes."}
                            </p>

                            {auctionEndedNotice && (
                                <p className="auction-ended-message" role="status">
                                    This auction has officially ended. The winner has been declared.
                                </p>
                            )}
                        </section>

                        <section className="detail-panel auction-info-panel">
                            <p className="eyebrow">AUCTION OVERVIEW</p>
                            <h2>Lot information</h2>

                            <div className="detail-info-grid">
                                <div className="detail-info-item">
                                    <span>Starting price</span>
                                    <strong>{formatPrice(auction.starting_price)}</strong>
                                </div>

                                <div className="detail-info-item">
                                    <span>Total bids</span>
                                    <strong>{auction.bid_count}</strong>
                                </div>

                                <div className="detail-info-item">
                                    <span>Starts</span>
                                    <strong>{formatDate(auction.start_time)}</strong>
                                </div>

                                <div className="detail-info-item">
                                    <span>Ends</span>
                                    <strong>{formatDate(auction.end_time)}</strong>
                                </div>

                                <div className="detail-info-item">
                                    <span>Seller ID</span>
                                    <strong>#{auction.seller_id}</strong>
                                </div>

                                <div className="detail-info-item">
                                    <span>Lot number</span>
                                    <strong>#{String(auction.id).padStart(3, "0")}</strong>
                                </div>
                            </div>
                        </section>

                        <section className="detail-panel history-panel">
                            <div className="history-heading">
                                <div>
                                    <p className="eyebrow">BIDDING ACTIVITY</p>
                                    <h2>Bid history</h2>
                                </div>

                                <span className="history-count">
                                    {bids.length} {bids.length === 1 ? "bid" : "bids"}
                                </span>
                            </div>

                            {bids.length === 0 ? (
                                <div className="history-empty">
                                    <span>◷</span>
                                    <p>No bids have been placed yet.</p>
                                    <span>Be the first to make an offer.</span>
                                </div>
                            ) : (
                                <div className="bid-history-list">
                                    {bids.map((bid, index) => (
                                        <article className="bid-history-item" key={bid.id}>
                                            <div className="bid-avatar">
                                                {bid.bidder_username.charAt(0).toUpperCase()}
                                            </div>

                                            <div className="bid-person">
                                                <strong>{bid.bidder_username}</strong>
                                                <span>{formatDate(bid.created_at)}</span>
                                            </div>

                                            <div className="bid-amount">
                                                {formatPrice(bid.amount)}
                                                {index === 0 && (
                                                    <span className="highest-bid-label">
                                                        Latest bid
                                                    </span>
                                                )}
                                            </div>
                                        </article>
                                    ))}
                                </div>
                            )}
                        </section>
                    </div>

                    <aside className="detail-sidebar">
                        <section className="detail-panel bidding-panel">
                            <p className="eyebrow">
                                {isEnded ? "FINAL RESULT" : "CURRENT BID"}
                            </p>

                            <p className="current-bid-value">
                                {formatPrice(auction.current_price)}
                            </p>

                            <div className="leading-bidder">
                                <span>
                                    {isEnded ? "Winning bidder" : "Current leader"}
                                </span>
                                <strong>
                                    {isEnded
                                        ? auction.winner?.username ?? "No winner declared"
                                        : auction.highest_bidder?.username ?? "No bids yet"}
                                </strong>
                            </div>

                            {isEnded && auction.winner && (
                                <div className="winner-note">
                                    Auction completed successfully.
                                </div>
                            )}

                            <div className="bidding-divider" />

                            <p className="eyebrow">PLACE YOUR BID</p>
                            <h2>Make an offer</h2>

                            {canBid ? (
                                <form
                                    className="bid-form"
                                    onSubmit={handlePlaceBid}
                                >
                                    <label htmlFor="bid-amount">
                                        Your bid amount
                                    </label>

                                    <input
                                        id="bid-amount"
                                        type="number"
                                        min={minimumBid}
                                        step="1"
                                        value={bidAmount}
                                        onChange={(event) => setBidAmount(event.target.value)}
                                        placeholder="Enter amount in ₹"
                                        disabled={submitting}
                                        required
                                    />

                                    <p className="minimum-bid-note">
                                        Minimum bid: <strong>{formatPrice(minimumBid)}</strong>
                                    </p>

                                    <button
                                        type="submit"
                                        className="bid-submit-button"
                                        disabled={submitting}
                                    >
                                        {submitting ? "Placing bid..." : "Place your bid"}
                                        {!submitting && <span>↗</span>}
                                    </button>

                                    {bidError && (
                                        <p role="alert" className="bid-feedback error">
                                            {bidError}
                                        </p>
                                    )}

                                    {bidSuccess && (
                                        <p role="status" className="bid-feedback success">
                                            {bidSuccess}
                                        </p>
                                    )}
                                </form>
                            ) : (
                                <div className="bid-unavailable">
                                    {!user ? (
                                        <>
                                            <p>Please log in to participate in this auction.</p>
                                            <Link to="/login" className="bid-submit-button">
                                                Log in to bid <span>↗</span>
                                            </Link>
                                        </>
                                    ) : isSeller ? (
                                        <p>You cannot bid on your own auction.</p>
                                    ) : isScheduled ? (
                                        <p>Bidding will become available when the auction starts.</p>
                                    ) : isEnded ? (
                                        <p>This auction has ended. Bidding is closed.</p>
                                    ) : (
                                        <p>Bidding is currently unavailable.</p>
                                    )}
                                </div>
                            )}
                        </section>

                        <div className="detail-sidebar-note">
                            <span>✦</span>
                            <p>
                                Every bid counts. Follow the activity and stay ahead of the
                                competition.
                            </p>
                        </div>
                    </aside>
                </div>
            </main>
        </div>
    );
}

export default AuctionDetails;
