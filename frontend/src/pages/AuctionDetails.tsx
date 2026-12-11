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

  const [currentTime, setCurrentTime] = useState(Date.now());

  // Update the local clock every second.
  useEffect(() => {
    const timer = window.setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  // Load auction and bidding information.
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

    loadAuctionDetails();

    return () => {
      cancelled = true;
    };
  }, [id]);

  // Join the auction's Socket.IO room.
  useEffect(() => {
    if (!id || !/^\d+$/.test(id) || Number(id) <= 0) {
      return;
    }

    const auctionId = Number(id);

    socket.emit("joinAuction", auctionId);

    return () => {
      socket.emit("leaveAuction", auctionId);
    };
  }, [id]);

  // Refresh auction information whenever a new bid arrives.
  useEffect(() => {
    async function handleNewBid() {
      if (!id || !/^\d+$/.test(id)) return;

      try {
        const auctionId = Number(id);

        const [updatedAuction, updatedBids] = await Promise.all([
          fetchAuctionById(auctionId),
          fetchAuctionBids(auctionId),
        ]);

        setAuction(updatedAuction);
        setBids(updatedBids);
      } catch (err) {
        console.error("Failed to refresh auction after new bid:", err);
      }
    }

    socket.on("newBid", handleNewBid);

    return () => {
      socket.off("newBid", handleNewBid);
    };
  }, [id]);

  // Refresh backend status periodically.
  useEffect(() => {
    if (!id || !auction) return;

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

  if (loading || authLoading) {
    return (
      <main className="page-container">
        <p className="hero-description">Loading auction details...</p>
      </main>
    );
  }

  if (error || !auction) {
    return (
      <main className="page-container">
        <section className="auctions-section">
          <p className="eyebrow">AUCTION DETAILS</p>
          <h2>Unable to load auction</h2>
          <p className="hero-description">
            {error || "Auction not found."}
          </p>
          <Link to="/" className="primary-button">
            Back to auctions
          </Link>
        </section>
      </main>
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

  return (
    <div className="app">
      <nav className="navbar">
        <Link to="/" className="brand">
          BID<span>.</span>HOUSE
        </Link>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "18px",
          }}
        >
          <Link to="/" className="text-link">
            ← Back to auctions
          </Link>

          {user ? (
            <>
              <span className="text-link">{user.username}</span>
              <button
                type="button"
                className="text-link"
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
              <Link to="/register" className="text-link">
                Register
              </Link>
            </>
          )}
        </div>
      </nav>

      <main className="page-container">
        <section className="auctions-section">
          <p className="eyebrow">
            LOT {String(auction.id).padStart(3, "0")}
          </p>

          <h1>{auction.title}</h1>

          <p className="hero-description">
            {auction.description || "No description provided."}
          </p>

          <div className="auction-card" style={{ marginTop: "35px" }}>
            <div className="card-content">
              <div className="card-meta">
                <span>Auction #{auction.id}</span>
                <span className="live-indicator">
                  <i />
                  {isEnded ? "Ended" : isScheduled ? "Upcoming" : "Live"}
                </span>
              </div>

              <div style={{ margin: "28px 0" }}>
                <p className="price-label">
                  {isScheduled
                    ? "AUCTION STARTS IN"
                    : isEnded
                      ? "AUCTION CLOSED"
                      : "TIME REMAINING"}
                </p>

                <h2
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "clamp(30px, 5vw, 48px)",
                    marginTop: "10px",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {isEnded ? "00:00:00" : countdown}
                </h2>

                <p className="hero-description" style={{ marginTop: "8px" }}>
                  {isScheduled
                    ? `Starts ${formatDate(auction.start_time)}`
                    : isEnded
                      ? "This auction has ended. Bidding is closed."
                      : "Place your bids before the timer runs out."}
                </p>
              </div>          
              <div className="card-footer">
                <div>
                  <p className="price-label">
                    {isEnded ? "Winning bidder" : "Current leader"}
                  </p>

                  <p className="price">
                    {isEnded
                      ? auction.winner?.username ?? "No winner declared"
                      : auction.highest_bidder?.username ?? "No bids yet"}
                  </p>
                </div>

                <div>
                  <p className="price-label">
                    {isEnded ? "Winning bid" : "Leading bid"}
                  </p>

                  <p className="price">
                    {isEnded
                      ? auction.winner
                        ? formatPrice(auction.current_price)
                        : "—"
                      : auction.highest_bidder
                        ? formatPrice(auction.highest_bidder.amount)
                        : "—"}
                  </p>
                </div>
              </div>


              <div className="card-footer">
                <div>
                  <p className="price-label">Total bids</p>
                  <p className="price">{auction.bid_count}</p>
                </div>

                <div>
                  <p className="price-label">Auction ends</p>
                  <p className="price">
                    {formatDate(auction.end_time)}
                  </p>
                </div>
              </div>
              <div className="card-footer">
              <div>
                <p className="price-label">
                  {isEnded ? "Winning bidder" : "Current leader"}
                </p>

                <p className="price">
                  {auction.highest_bidder?.username ?? "No bids yet"}
                </p>
              </div>

              <div>
                <p className="price-label">
                  {isEnded ? "Winning bid" : "Leading bid"}
                </p>

                <p className="price">
                  {auction.highest_bidder
                    ? formatPrice(auction.highest_bidder.amount)
                    : "—"}
                </p>
              </div>
            </div>
              <p className="hero-description">
                Seller ID: {auction.seller_id}
              </p>
            </div>
          </div>

          <section style={{ marginTop: "45px" }}>
            <p className="eyebrow">PLACE YOUR BID</p>

            <h2
              style={{
                fontFamily: "var(--font-display)",
                marginTop: "10px",
              }}
            >
              Make an offer
            </h2>

            {canBid ? (
              <form
                onSubmit={handlePlaceBid}
                style={{
                  marginTop: "22px",
                  maxWidth: "480px",
                }}
              >
                <p
                  className="price-label"
                  style={{ marginBottom: "10px" }}
                >
                  Minimum bid: {formatPrice(minimumBid)}
                </p>

                <input
                  type="number"
                  min={minimumBid}
                  step="1"
                  value={bidAmount}
                  onChange={(event) => setBidAmount(event.target.value)}
                  placeholder="Enter your bid amount"
                  disabled={submitting}
                  required
                  style={{
                    width: "100%",
                    padding: "15px",
                    background: "var(--color-surface)",
                    color: "var(--color-text)",
                    border: "1px solid var(--color-border)",
                    borderRadius: "6px",
                    fontSize: "16px",
                    marginBottom: "15px",
                  }}
                />

                <button
                  type="submit"
                  className="primary-button"
                  disabled={submitting}
                >
                  {submitting ? "Placing bid..." : "Place bid"}
                </button>

                {bidError && (
                  <p
                    role="alert"
                    style={{ color: "#e58b80", marginTop: "15px" }}
                  >
                    {bidError}
                  </p>
                )}

                {bidSuccess && (
                  <p
                    role="status"
                    style={{ color: "#9cbd91", marginTop: "15px" }}
                  >
                    {bidSuccess}
                  </p>
                )}
              </form>
            ) : (
              <p className="hero-description" style={{ marginTop: "15px" }}>
                {!user ? (
                  <>
                    Please{" "}
                    <Link to="/login" className="text-link">
                      log in
                    </Link>{" "}
                    to place a bid.
                  </>
                ) : isSeller ? (
                  "You cannot bid on your own auction."
                ) : isScheduled ? (
                  "Bidding will become available when the auction starts."
                ) : isEnded ? (
                  "This auction has ended. Bidding is closed."
                ) : (
                  "Bidding is currently unavailable."
                )}
              </p>
            )}
          </section>

          <section style={{ marginTop: "55px" }}>
            <p className="eyebrow">BIDDING ACTIVITY</p>

            <h2
              style={{
                fontFamily: "var(--font-display)",
                marginTop: "10px",
              }}
            >
              Bid history
            </h2>

            {bids.length === 0 ? (
              <p className="hero-description">
                No bids have been placed yet.
              </p>
            ) : (
              <div style={{ marginTop: "25px" }}>
                {bids.map((bid) => (
                  <div
                    key={bid.id}
                    className="card-footer"
                    style={{ paddingBlock: "18px" }}
                  >
                    <div>
                      <p style={{ fontWeight: 600 }}>
                        {bid.bidder_username}
                      </p>
                      <p className="price-label">
                        {formatDate(bid.created_at)}
                      </p>
                    </div>

                    <p className="price">{formatPrice(bid.amount)}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </section>
      </main>
    </div>
  );
}

export default AuctionDetails;
