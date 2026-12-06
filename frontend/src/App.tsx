import { useEffect, useState } from "react";
import "./App.css";

import { fetchAuctions } from "./services/auctionService";
import type { Auction } from "./types/auction";
import { Link } from "react-router-dom";

function formatPrice(price: string | number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(price));
}


function App() {
  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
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

    loadAuctions();
  }, []);

  
  return (
    <div className="app">
      <nav className="navbar">
        <a href="/" className="brand">
          BID<span>.</span>HOUSE
        </a>

        <div className="nav-links">
          <a href="#auctions">Explore</a>
          <a href="#how-it-works">How it works</a>
          <a href="#about">About</a>
        </div>

        <button className="signin-button">Sign in</button>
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
                onClick={() => window.location.reload()}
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
                      index % 3 === 1 ? "camera" : index % 3 === 2 ? "watch" : ""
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

                    <Link to={`/auctions/${auction.id}`} className="card-button">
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

export default App;
