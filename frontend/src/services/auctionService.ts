import type { Auction, Bid } from "../types/auction";
import { getToken } from "./authService";
import { API_BASE_URL } from "./api";

interface AuctionsResponse {
    success: boolean;
    auctions: Auction[];
    message?: string;
}

interface CreateAuctionInput {
    title: string;
    description?: string;
    startingPrice: number;
    startTime: string;
    endTime: string;
    image?: File | null;
}

function getAuthHeaders(): HeadersInit {
    const token = getToken();

    if (!token) {
        throw new Error("Please log in to continue");
    }

    return {
        Authorization: `Bearer ${token}`,
    };
}

export async function fetchAuctions(): Promise<Auction[]> {
    const response = await fetch(`${API_BASE_URL}/auctions`);

    if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
    }

    const data: AuctionsResponse = await response.json();

    if (!data.success) {
        throw new Error(data.message ?? "Could not fetch auctions");
    }

    return data.auctions;
}

export async function fetchAuctionById(id: number): Promise<Auction> {
    const response = await fetch(`${API_BASE_URL}/auctions/${id}`);

    if (!response.ok) {
        throw new Error("Failed to fetch auction details");
    }

    const data: {
        success: boolean;
        auction: Auction;
        message?: string;
    } = await response.json();

    if (!data.success) {
        throw new Error(data.message ?? "Failed to fetch auction details");
    }

    return data.auction;
}

export async function fetchAuctionBids(id: number): Promise<Bid[]> {
    const response = await fetch(`${API_BASE_URL}/auctions/${id}/bids`);

    if (!response.ok) {
        throw new Error("Failed to fetch bid history");
    }

    const data: {
        success: boolean;
        bids: Bid[];
        message?: string;
    } = await response.json();

    if (!data.success) {
        throw new Error(data.message ?? "Failed to fetch bid history");
    }

    return data.bids;
}

export async function createAuction(
    auction: CreateAuctionInput
): Promise<Auction> {
    const formData = new FormData();

    formData.append("title", auction.title);
    formData.append("description", auction.description ?? "");
    formData.append("startingPrice", String(auction.startingPrice));
    formData.append("startTime", auction.startTime);
    formData.append("endTime", auction.endTime);

    if (auction.image) {
        formData.append("image", auction.image);
    }

    const response = await fetch(`${API_BASE_URL}/auctions`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: formData,
    });

    const data: {
        success: boolean;
        auction?: Auction;
        message?: string;
    } = await response.json();

    if (!response.ok || !data.success || !data.auction) {
        throw new Error(data.message ?? "Failed to create auction");
    }

    return data.auction;
}

export async function placeBid(
    auctionId: number,
    amount: number
): Promise<void> {
    const response = await fetch(
        `${API_BASE_URL}/auctions/${auctionId}/bids`,
        {
            method: "POST",
            headers: {
                ...getAuthHeaders(),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ amount }),
        }
    );

    const data: {
        success: boolean;
        message?: string;
    } = await response.json();

    if (!response.ok || !data.success) {
        throw new Error(data.message ?? "Failed to place bid");
    }
}