const requests = [
    { bidderId: 2, amount: 25100 },
    { bidderId: 3, amount: 25500 }
];

async function sendBid(bid) {
    const response = await fetch(
        "http://localhost:5000/api/auctions/2/bids",
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(bid)
        }
    );

    return {
        amount: bid.amount,
        status: response.status,
        result: await response.json()
    };
}

async function runConcurrentBids() {
    const results = await Promise.all(requests.map(sendBid));
    console.dir(results, { depth: null });
}

runConcurrentBids();