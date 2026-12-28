# BID.HOUSE

A real-time auction platform where users can create auctions, list items, and compete with other users through live bidding.

**Live:** https://live-auction-lilac.vercel.app

**Backend:** https://bid-house-backend.onrender.com

**Repository:** https://github.com/RDRPRJPT/Live-Auction

---

## Features

- User registration and login with JWT authentication.
- Create auctions with item details and image uploads.
- Browse auctions and view individual auction details.
- Place bids with a minimum increment of ₹100.
- Live bid updates using Socket.IO.
- Auction scheduling and automatic status transitions.
- Automatic winner selection when an auction ends.
- Bid history for individual auctions.
- Protection against sellers bidding on their own auctions.
- Transaction-safe bid placement to prevent conflicting bids.
- API rate limiting and security middleware.

## Tech Stack

**Frontend**
- React 19
- TypeScript
- Vite
- React Router
- Socket.IO Client

**Backend**
- Node.js
- Express 5
- TypeScript
- Socket.IO
- JWT
- bcryptjs

**Database and Storage**
- PostgreSQL
- Cloudinary for image uploads

**Testing and Development**
- Jest
- Supertest
- Docker
- Docker Compose
- GitHub Actions

**Deployment**
- Vercel – Frontend
- Render – Backend
- Neon – Production PostgreSQL database

## How It Works

The frontend communicates with the Express backend through REST API requests.

PostgreSQL stores user accounts, auctions, and bids. Authentication is handled using JWT, and protected endpoints require a valid token.

Socket.IO handles live auction updates. When a user places a bid, the backend processes it and broadcasts the updated information to users connected to that auction.

Bid placement uses PostgreSQL transactions and row-level locking to prevent multiple users from successfully placing conflicting bids against the same auction state.

A background scheduler manages auction lifecycle transitions and winner selection when auctions end.

## Project Structure

```text
LiveAuction/
│
├── .github/
│   └── workflows/          # GitHub Actions workflows
│
├── database/
│   └── init.sql            # Database initialization
│
├── frontend/
│   └── src/
│       ├── assets/
│       ├── context/
│       ├── pages/
│       ├── services/
│       ├── types/
│       ├── App.tsx
│       └── main.tsx
│
├── src/
│   ├── config/             # Database, CORS and Cloudinary
│   ├── controllers/        # Request handling
│   ├── middleware/         # Authentication, security and uploads
│   ├── routes/             # API routes
│   ├── services/           # Auction lifecycle and scheduler
│   ├── utils/
│   ├── app.ts
│   └── index.ts
│
├── tests/                  # Backend tests
├── Dockerfile
├── docker-compose.yml
├── jest.config.js
├── package.json
└── README.md
```

## Running Locally

### Prerequisites

Make sure you have the following installed:

- Node.js
- npm
- Docker Desktop
- Git

### 1. Clone the repository

```bash
git clone https://github.com/RDRPRJPT/Live-Auction.git
cd Live-Auction
```

### 2. Configure environment variables

Create a `.env` file in the project root using the example:

```bash
cp .env.example .env
```

On Windows PowerShell, you can use:

```powershell
Copy-Item .env.example .env
```

Configure the required values:

| Variable | Purpose |
|---|---|
| `JWT_SECRET` | Secret used for signing authentication tokens |
| `JWT_EXPIRES_IN` | Token expiration duration |
| `FRONTEND_URL` | Frontend origin allowed by CORS |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary account name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |

The database variables in `.env.example` are used for a direct local database connection. Docker Compose supplies its own database connection settings to the backend.

Do not commit your `.env` file or expose your credentials.

### 3. Start the backend and database

Make sure Docker Desktop is running.

From the project root, run:

```bash
docker compose up -d --build
```

This starts:

- PostgreSQL on `localhost:5433`
- Express backend on `localhost:5000`

Docker Compose creates the database using the initialization script in `database/init.sql`.

Check running containers:

```bash
docker compose ps
```

Check backend logs:

```bash
docker compose logs -f backend
```

The API health endpoint is available at:

```text
http://localhost:5000/api/health
```

### 4. Start the frontend

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Vite starts the frontend at:

```text
http://localhost:5173
```

The frontend defaults to `http://localhost:5000` for its API and Socket.IO connections.

If you need a different backend URL, create `frontend/.env` with:

```env
VITE_API_URL=http://localhost:5000
```

Restart the Vite development server after changing environment variables.

## API Endpoints

Base URL:

```text
/api
```

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/register` | Register a user |
| POST | `/auth/login` | Log in a user |

### Auctions

| Method | Endpoint | Description |
|---|---|---|
| GET | `/auctions` | Get available auctions |
| GET | `/auctions/:id` | Get auction details |
| GET | `/auctions/:id/bids` | Get auction bid history |
| POST | `/auctions` | Create an auction |
| POST | `/auctions/:id/bids` | Place a bid |

### Users

| Method | Endpoint | Description |
|---|---|---|
| GET | `/users/me` | Get the authenticated user's details |

### Health

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Check API health |

Protected endpoints require a valid JWT authentication token.

## Real-Time Bidding

Socket.IO is used to keep auction information updated without requiring users to refresh the page.

The frontend connects to the backend Socket.IO server and joins an auction room using:

```javascript
socket.emit("joinAuction", auctionId);
```

Users can leave an auction room using:

```javascript
socket.emit("leaveAuction", auctionId);
```

The backend uses auction-specific rooms to broadcast updates to connected clients.

## Running Tests

Backend tests use Jest and Supertest.

From the project root:

```bash
npm install
npm test
```

The test suite covers backend functionality, including authentication, auction operations, and bidding behaviour.

Build the backend:

```bash
npm run build
```

Build the frontend:

```bash
cd frontend
npm run build
```

Run frontend lint checks:

```bash
npm run lint
```

## Docker Commands

Stop the containers:

```bash
docker compose down
```

Stop containers and remove the development database volume:

```bash
docker compose down -v
```

**Note:** The second command deletes the PostgreSQL data stored in the Docker volume. Use it only when you intend to reset the local database.

## Deployment

The project is deployed using:

- **Frontend:** Vercel
- **Backend:** Render
- **Database:** Neon PostgreSQL

The frontend uses `VITE_API_URL` to connect to the deployed backend.

The backend requires its environment variables to be configured in the deployment environment, including the database connection, JWT configuration, CORS origin, and Cloudinary credentials.

---

Built as a full-stack project to learn and work with backend development, PostgreSQL, authentication, real-time communication, and deployment.