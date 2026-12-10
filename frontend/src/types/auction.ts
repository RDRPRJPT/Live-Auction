export interface HighestBidder {
  username: string;
  amount: string | number;
}

export interface Auction {
  id: number;
  seller_id: number;
  title: string;
  description: string | null;
  starting_price: string | number;
  current_price: string | number;
  start_time: string;
  end_time: string;
  status: "scheduled" | "active" | "ended" | "cancelled";
  created_at: string;
  bid_count: number;
  highest_bidder: HighestBidder | null;
}

export interface Bid {
  id: number;
  amount: string | number;
  created_at: string;
  bidder_username: string;
}
