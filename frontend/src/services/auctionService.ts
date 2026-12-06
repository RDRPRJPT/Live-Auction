import type { Auction } from "../types/auction";
import type { Bid } from "../types/auction";

interface AuctionsResponse {
  success: boolean;
  auctions: Auction[];
  message?: string;
}

export async function fetchAuctions(): Promise<Auction[]> {
  const response = await fetch("/api/auctions");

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
  const response = await fetch(`/api/auctions/${id}`);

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
  const response = await fetch(`/api/auctions/${id}/bids`);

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

export async function placeBid(
  auctionId: number,
  bidderId: number,
  amount: number
): Promise<void> {
  const response = await fetch(`/api/auctions/${auctionId}/bids`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      bidderId,
      amount,
    }),
  });

  const data: {
    success: boolean;
    message?: string;
  } = await response.json();

  if (!response.ok || !data.success) {
    throw new Error(data.message ?? "Failed to place bid");
  }
}