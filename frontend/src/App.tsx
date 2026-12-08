import { useEffect, useState } from "react";
import type { FormEvent,CSSProperties } from "react";
import { Link } from "react-router-dom";
import "./App.css";

import {
  createAuction,
  fetchAuctions,
} from "./services/auctionService";

import { useAuth } from "./context/AuthContext";
import type { Auction } from "./types/auction";

function formatPrice(price: string | number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(price));
}

function App() {
  const { user, loading: authLoading, logout } = useAuth();

  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startingPrice, setStartingPrice] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");

  async function loadAuctions() {
    try {
      setLoading(true);
      setError("");

      const data = await fetchAuctions();
      setAuctions(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAuctions();
  }, []);

  async function handleCreateAuction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setCreateError("");
    setCreateSuccess("");

    if (!user) {
      setCreateError("Please log in to create an auction.");
      return;
    }

    const price = Number(startingPrice);
    const start = new Date(startTime);
    const end = new Date(endTime);

    if (!title.trim()) {
      setCreateError("Please enter an auction title.");
      return;
    }

    if (!Number.isSafeInteger(price) || price <= 0) {
      setCreateError("Starting price must be a positive whole number.");
      return;
    }

    if (!startTime || Number.isNaN(start.getTime())) {
      setCreateError("Please select a valid auction start time.");
      return;
    }

    if (!endTime || Number.isNaN(end.getTime())) {
      setCreateError("Please select a valid auction end time.");
      return;
    }

    if (start.getTime() <= Date.now()) {
      setCreateError("Auction start time must be in the future.");
      return;
    }

    if (end.getTime() <= start.getTime()) {
      setCreateError("Auction end time must be after its start time.");
      return;
    }

    try {
      setCreating(true);

      await createAuction({
        title: title.trim(),
        description: description.trim(),
        startingPrice: price,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
      });

      setTitle("");
      setDescription("");
      setStartingPrice("");
      setStartTime("");
      setEndTime("");

      setCreateSuccess("Your auction has been created successfully.");
      setShowCreateForm(false);

      await loadAuctions();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Unable to create auction."
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="app">
      <nav className="navbar">
        <Link to="/" className="brand">
          BID<span>.</span>HOUSE
        </Link>

        <div className="nav-links">
          <a href="#auctions">Explore</a>
          <a href="#how-it-works">How it works</a>
          <a href="#about">About</a>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
          }}
        >
          {!authLoading && (
            user ? (
              <>
                <span className="text-link">
                  {user.username}
                </span>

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
            )
          )}
        </div>
      </nav>

      <main className="page-container">
        <section className="hero">
          <div>
            <p className="eyebrow">A different kind of marketplace</p>

            <h1>
              Exceptional finds.
              <br />
              <em>Open to everyone.</em>
            </h1>

            <p className="hero-description">
              Discover interesting pieces, place your bids, and see where
              the auction takes you.
            </p>

            <a href="#auctions" className="primary-button">
              Explore auctions <span>↗</span>
            </a>
          </div>

          <aside className="hero-aside">
            <div className="aside-number">
              {auctions.length.toString().padStart(2, "0")}
            </div>
            <p>Auctions currently listed</p>
            <div className="aside-line" />
            <span>DISCOVER SOMETHING DIFFERENT</span>
          </aside>
        </section>

        <section
          className="auctions-section"
          style={{ marginBottom: "55px" }}
        >
          <div className="section-top">
            <div>
              <p className="eyebrow">SELL SOMETHING</p>
              <h2>Create an auction</h2>
            </div>

            {user ? (
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  setShowCreateForm((current) => !current);
                  setCreateError("");
                  setCreateSuccess("");
                }}
              >
                {showCreateForm ? "Close form" : "＋ Create auction"}
              </button>
            ) : (
              <Link to="/login" className="primary-button">
                Log in to sell
              </Link>
            )}
          </div>

          {createSuccess && (
            <p
              role="status"
              style={{ color: "#9cbd91", marginTop: "20px" }}
            >
              {createSuccess}
            </p>
          )}

          {showCreateForm && user && (
            <form
              onSubmit={handleCreateAuction}
              style={{
                maxWidth: "650px",
                marginTop: "25px",
                padding: "25px",
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "8px",
              }}
            >
              <label className="price-label" htmlFor="auction-title">
                Auction title
              </label>
              <input
                id="auction-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Vintage mechanical watch"
                maxLength={150}
                required
                disabled={creating}
                style={formInputStyle}
              />

              <label className="price-label" htmlFor="auction-description">
                Description
              </label>
              <textarea
                id="auction-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Describe the item you're auctioning..."
                rows={4}
                disabled={creating}
                style={{
                  ...formInputStyle,
                  resize: "vertical",
                  fontFamily: "inherit",
                }}
              />

              <label className="price-label" htmlFor="starting-price">
                Starting price (₹)
              </label>
              <input
                id="starting-price"
                type="number"
                min="1"
                step="1"
                value={startingPrice}
                onChange={(event) => setStartingPrice(event.target.value)}
                placeholder="Enter starting price"
                required
                disabled={creating}
                style={formInputStyle}
              />

              <label className="price-label" htmlFor="start-time">
                Auction start time
              </label>
              <input
                id="start-time"
                type="datetime-local"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
                required
                disabled={creating}
                style={formInputStyle}
              />

              <label className="price-label" htmlFor="end-time">
                Auction end time
              </label>
              <input
                id="end-time"
                type="datetime-local"
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
                required
                disabled={creating}
                style={formInputStyle}
              />

              {createError && (
                <p
                  role="alert"
                  style={{ color: "#e58b80", marginTop: "15px" }}
                >
                  {createError}
                </p>
              )}

              <button
                type="submit"
                className="primary-button"
                disabled={creating}
                style={{ marginTop: "10px" }}
              >
                {creating ? "Creating auction..." : "Publish auction"}
              </button>
            </form>
          )}
        </section>

        <section className="auctions-section" id="auctions">
          <div className="section-top">
            <div>
              <p className="eyebrow">THE COLLECTION</p>
              <h2>Explore auctions</h2>
            </div>

            <span className="text-link">
              {auctions.length} listings
            </span>
          </div>

          {loading && (
            <p className="hero-description">Loading auctions...</p>
          )}

          {!loading && error && (
            <div className="empty-state">
              <h3>Unable to load auctions</h3>
              <p>{error}</p>
              <button
                className="card-button"
                onClick={loadAuctions}
              >
                Try again <span>↻</span>
              </button>
            </div>
          )}

          {!loading && !error && auctions.length === 0 && (
            <div className="empty-state">
              <h3>No auctions yet</h3>
              <p>New listings will appear here when they are created.</p>
            </div>
          )}

          {!loading && !error && auctions.length > 0 && (
            <div className="auction-grid">
              {auctions.map((auction, index) => (
                <article className="auction-card" key={auction.id}>
                  <div
                    className={`product-visual ${
                      index % 3 === 1
                        ? "camera"
                        : index % 3 === 2
                          ? "watch"
                          : ""
                    }`}
                  >
                    <span className="product-index">
                      LOT {String(auction.id).padStart(3, "0")}
                    </span>
                  </div>

                  <div className="card-content">
                    <div className="card-meta">
                      <span>Auction #{auction.id}</span>
                      <span className="live-indicator">
                        <i />
                        {auction.status}
                      </span>
                    </div>

                    <h3>{auction.title}</h3>

                    <div className="card-footer">
                      <div>
                        <p className="price-label">Current bid</p>
                        <p className="price">
                          {formatPrice(auction.current_price)}
                        </p>
                      </div>

                      <span className="bid-count">
                        {auction.bid_count} bids
                      </span>
                    </div>

                    <Link
                      to={`/auctions/${auction.id}`}
                      className="card-button"
                    >
                      Auction details <span>↗</span>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

const formInputStyle: CSSProperties = {
  display: "block",
  width: "100%",
  padding: "14px",
  marginTop: "8px",
  marginBottom: "20px",
  background: "var(--color-background, #171717)",
  color: "var(--color-text)",
  border: "1px solid var(--color-border)",
  borderRadius: "6px",
  fontSize: "15px",
};

export default App;
