
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import "./App.css";

import { createAuction, fetchAuctions } from "./services/auctionService";
import { useAuth } from "./context/AuthContext";
import type { Auction } from "./types/auction";

function formatPrice(price: string | number): string {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
    }).format(Number(price));
}

function formatStatus(status: string): string {
    return status.charAt(0).toUpperCase() + status.slice(1);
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

    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState("");

    const imageInputRef = useRef<HTMLInputElement>(null);
    const imagePreviewUrlRef = useRef<string | null>(null);

    // Create and manage preview URLs when the user selects or removes an image.
    function updateImagePreview(file: File | null) {
        if (imagePreviewUrlRef.current) {
            URL.revokeObjectURL(imagePreviewUrlRef.current);
            imagePreviewUrlRef.current = null;
        }

        if (file) {
            const previewUrl = URL.createObjectURL(file);
            imagePreviewUrlRef.current = previewUrl;
            setImagePreview(previewUrl);
        } else {
            setImagePreview("");
        }
    }

    // Revoke the active preview URL when the component unmounts.
    useEffect(() => {
        return () => {
            if (imagePreviewUrlRef.current) {
                URL.revokeObjectURL(imagePreviewUrlRef.current);
            }
        };
    }, []);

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

    // Initial loading is handled separately to avoid synchronous state
    // updates inside an effect-triggered function.
    useEffect(() => {
        let cancelled = false;

        async function loadInitialAuctions() {
            try {
                const data = await fetchAuctions();

                if (!cancelled) {
                    setAuctions(data);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Something went wrong."
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadInitialAuctions();

        return () => {
            cancelled = true;
        };
    }, []);

    function handleImageChange(
        event: React.ChangeEvent<HTMLInputElement>
    ) {
        const file = event.target.files?.[0];

        setCreateError("");

        if (!file) {
            return;
        }

        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp",
        ];

        if (!allowedTypes.includes(file.type)) {
            setCreateError("Only JPEG, PNG and WebP images are allowed.");
            event.target.value = "";
            return;
        }

        if (file.size > 5 * 1024 * 1024) {
            setCreateError("Image size must not exceed 5 MB.");
            event.target.value = "";
            return;
        }

        updateImagePreview(file);
        setImageFile(file);
    }

    function removeSelectedImage() {
        updateImagePreview(null);
        setImageFile(null);

        if (imageInputRef.current) {
            imageInputRef.current.value = "";
        }
    }

    async function handleCreateAuction(
        event: FormEvent<HTMLFormElement>
    ) {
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
                image: imageFile,
            });

            setTitle("");
            setDescription("");
            setStartingPrice("");
            setStartTime("");
            setEndTime("");
            updateImagePreview(null);
            setImageFile(null);

            if (imageInputRef.current) {
                imageInputRef.current.value = "";
            }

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
                <Link to="/" className="brand" aria-label="BID.HOUSE home">
                    BID<span>.</span>HOUSE
                </Link>

                <div className="nav-links">
                    <a href="#auctions">Explore</a>
                    <a href="#how-it-works">How it works</a>
                    <a href="#about">About</a>
                </div>

                <div className="nav-account">
                    {!authLoading &&
                        (user ? (
                            <>
                                <span className="nav-username">{user.username}</span>
                                <button
                                    type="button"
                                    className="nav-action"
                                    onClick={logout}
                                >
                                    Logout
                                </button>
                            </>
                        ) : (
                            <>
                                <Link to="/login" className="nav-login">
                                    Login
                                </Link>
                                <Link to="/register" className="nav-action">
                                    Register
                                </Link>
                            </>
                        ))}
                </div>
            </nav>

            <main>
                <section className="hero page-container">
                    <div className="hero-content">
                        <div className="eyebrow">
                            <span className="eyebrow-line" />
                            A different kind of marketplace
                        </div>

                        <h1>
                            Exceptional finds.
                            <br />
                            <span>Open to everyone.</span>
                        </h1>

                        <p className="hero-description">
                            Discover remarkable pieces, compete for what you love,
                            and experience the excitement of a live auction.
                        </p>

                        <div className="hero-actions">
                            <a href="#auctions" className="primary-button">
                                Explore collection <span aria-hidden="true">↗</span>
                            </a>
                            <span className="hero-note">Discover. Bid. Own.</span>
                        </div>
                    </div>

                    <aside className="hero-aside">
                        <div className="hero-aside-top">
                            <span className="eyebrow">The marketplace</span>
                        </div>

                        <div className="hero-count">
                            {auctions.length.toString().padStart(2, "0")}
                        </div>

                        <p>Auctions currently listed</p>

                        <div className="hero-aside-rule" />

                        <span className="hero-aside-caption">
                            SOMETHING WORTH DISCOVERING
                        </span>
                    </aside>

                    <div className="hero-bottom-label">
                        <span>EST. FOR THE CURIOUS</span>
                        <span>SCROLL TO EXPLORE ↓</span>
                    </div>
                </section>

                <section className="collection-section page-container" id="auctions">
                    <div className="section-heading">
                        <div>
                            <p className="eyebrow">The collection</p>
                            <h2>Explore auctions<span>.</span></h2>
                            <p className="section-description">
                                Find something special. Make it yours.
                            </p>
                        </div>

                        <div className="listing-count">
                            <span>{auctions.length.toString().padStart(2, "0")}</span>
                            <small>LISTINGS</small>
                        </div>
                    </div>

                    {loading && (
                        <div className="state-panel">
                            <span className="loading-indicator" />
                            <p>Gathering the collection...</p>
                        </div>
                    )}

                    {!loading && error && (
                        <div className="state-panel error-panel">
                            <p className="eyebrow">Something went wrong</p>
                            <h3>Unable to load auctions.</h3>
                            <p>{error}</p>
                            <button
                                type="button"
                                className="primary-button"
                                onClick={() => void loadAuctions()}
                            >
                                Try again <span aria-hidden="true">↻</span>
                            </button>
                        </div>
                    )}

                    {!loading && !error && auctions.length === 0 && (
                        <div className="state-panel">
                            <p className="eyebrow">A fresh beginning</p>
                            <h3>No auctions just yet.</h3>
                            <p>
                                Be the first to bring something interesting to the marketplace.
                            </p>
                        </div>
                    )}

                    {!loading && !error && auctions.length > 0 && (
                        <div className="auction-grid">
                            {auctions.map((auction, index) => (
                                <article className="auction-card" key={auction.id}>
                                    <div className={`product-visual visual-${index % 4}`}>
                                        <span className="product-index">
                                            LOT {String(auction.id).padStart(3, "0")}
                                        </span>

                                        {auction.image_url ? (
                                            <img
                                                src={auction.image_url}
                                                alt={auction.title}
                                                className="auction-card-image"
                                                loading="lazy"
                                            />
                                        ) : (
                                            <div className="visual-art" aria-hidden="true">
                                                <span className="visual-ring" />
                                                <span className="visual-diamond" />
                                                <span className="visual-center" />
                                            </div>
                                        )}

                                        <span className="visual-caption">
                                            BID.HOUSE / COLLECTION
                                        </span>
                                    </div>

                                    <div className="card-content">
                                        <div className="card-meta">
                                            <span>AUCTION Nº {auction.id}</span>
                                            <span className={`status-label status-${auction.status}`}>
                                                <i />
                                                {formatStatus(auction.status)}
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
                                            <span>View auction</span>
                                            <span aria-hidden="true">↗</span>
                                        </Link>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}
                </section>

                <section className="sell-section page-container">
                    <div className="sell-copy">
                        <p className="eyebrow">Have something worth sharing?</p>
                        <h2>Give it a new story.</h2>
                        <p>
                            List your item, set your starting price, and let the
                            marketplace take it from there.
                        </p>
                    </div>

                    <div className="sell-action">
                        {createSuccess && (
                            <p className="success-message" role="status">
                                {createSuccess}
                            </p>
                        )}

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
                                {showCreateForm ? "Close form" : "Create an auction"}
                                <span aria-hidden="true">
                                    {showCreateForm ? "−" : "↗"}
                                </span>
                            </button>
                        ) : (
                            <Link to="/login" className="primary-button">
                                Log in to sell <span aria-hidden="true">↗</span>
                            </Link>
                        )}
                    </div>
                </section>

                {showCreateForm && user && (
                    <section className="create-section page-container">
                        <div className="create-heading">
                            <p className="eyebrow">Seller's studio</p>
                            <h2>Create your auction.</h2>
                            <p>Give your listing the details it deserves.</p>
                        </div>

                        <form className="create-form" onSubmit={handleCreateAuction}>
                            <div className="form-field">
                                <label htmlFor="auction-title">Auction title</label>
                                <input
                                    id="auction-title"
                                    type="text"
                                    value={title}
                                    onChange={(event) => setTitle(event.target.value)}
                                    placeholder="e.g. Vintage mechanical watch"
                                    maxLength={150}
                                    required
                                    disabled={creating}
                                />
                            </div>

                            <div className="form-field">
                                <label htmlFor="auction-description">Description</label>
                                <textarea
                                    id="auction-description"
                                    value={description}
                                    onChange={(event) => setDescription(event.target.value)}
                                    placeholder="Tell buyers what makes this item special..."
                                    rows={4}
                                    disabled={creating}
                                />
                            </div>

                            <div className="form-field">
                                <label htmlFor="starting-price">Starting price (₹)</label>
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
                                />
                            </div>

                            <div className="form-row">
                                <div className="form-field">
                                    <label htmlFor="start-time">Auction start</label>
                                    <input
                                        id="start-time"
                                        type="datetime-local"
                                        value={startTime}
                                        onChange={(event) => setStartTime(event.target.value)}
                                        required
                                        disabled={creating}
                                    />
                                </div>

                                <div className="form-field">
                                    <label htmlFor="end-time">Auction end</label>
                                    <input
                                        id="end-time"
                                        type="datetime-local"
                                        value={endTime}
                                        onChange={(event) => setEndTime(event.target.value)}
                                        required
                                        disabled={creating}
                                    />
                                </div>
                            </div>

                            <div className="form-field">
                                <label htmlFor="auction-image">Auction image (optional)</label>
                                <input
                                    ref={imageInputRef}
                                    id="auction-image"
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    onChange={handleImageChange}
                                    disabled={creating}
                                />
                                <small>JPEG, PNG or WebP. Maximum size: 5 MB.</small>
                            </div>

                            {imagePreview && (
                                <div className="image-preview-container">
                                    <p>Image preview</p>
                                    <img
                                        src={imagePreview}
                                        alt="Selected auction item preview"
                                        className="image-preview"
                                    />
                                    <button
                                        type="button"
                                        className="secondary-button"
                                        onClick={removeSelectedImage}
                                        disabled={creating}
                                    >
                                        Remove image
                                    </button>
                                </div>
                            )}

                            {createError && (
                                <p className="form-error" role="alert">
                                    {createError}
                                </p>
                            )}

                            <div className="form-actions">
                                <button
                                    type="button"
                                    className="secondary-button"
                                    onClick={() => setShowCreateForm(false)}
                                    disabled={creating}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="primary-button"
                                    disabled={creating}
                                >
                                    {creating ? "Publishing..." : "Publish auction"}
                                    <span aria-hidden="true">↗</span>
                                </button>
                            </div>
                        </form>
                    </section>
                )}

                <section className="info-section page-container" id="how-it-works">
                    <div className="info-intro">
                        <p className="eyebrow">A simpler way to discover</p>
                        <h2>Good finds.<br /><span>Good decisions.</span></h2>
                    </div>

                    <div className="info-steps">
                        <article>
                            <span>01</span>
                            <h3>Discover</h3>
                            <p>Explore listings and find the pieces that catch your eye.</p>
                        </article>

                        <article>
                            <span>02</span>
                            <h3>Place your bid</h3>
                            <p>Make an offer and follow the action as bids come in.</p>
                        </article>

                        <article>
                            <span>03</span>
                            <h3>Take the win</h3>
                            <p>Stay in the lead and see who wins when the auction ends.</p>
                        </article>
                    </div>
                </section>
            </main>

            <section className="about-section page-container" id="about">
                <div className="about-content">
                    <p className="eyebrow">A LITTLE ABOUT US</p>
                    <h2>
                        Auctions should be
                        <br />
                        <span>open to everyone.</span>
                    </h2>

                    <p>
                        BID.HOUSE is an online auction marketplace built around
                        discovering interesting items, placing competitive bids,
                        and experiencing the excitement of an auction.
                    </p>

                    <p>
                        Whether you're here to find something special or give
                        something you own a new home, there's a place for you here.
                    </p>
                </div>
            </section>

            <footer className="footer page-container">
                <Link to="/" className="brand">
                    BID<span>.</span>HOUSE
                </Link>

                <p>A different kind of marketplace.</p>

                <span>© {new Date().getFullYear()} BID.HOUSE</span>
            </footer>
        </div>
    );
}

export default App;
