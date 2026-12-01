const requests = [
    {
        bidderId: 2,
        amount: 25300
    },
    {
        bidderId: 4,
        amount: 25400
    }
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

    const data = await response.json();

    return {
        bidderId: bid.bidderId,
        status: response.status,
        response: data
    };
}

async function testConcurrentBids() {
    const results = await Promise.all(
        requests.map(sendBid)
    );

    console.log(results);
}

testConcurrentBids();
