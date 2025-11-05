# SlotSwapper - Minimal Fullstack Implementation

## Localhost URLs (after setup)
- Backend API: http://localhost:4000
- Frontend (served by backend static files): http://localhost:4000/

## Quick Start
1. Backend:
   ```
   cd backend
   npm install
   cp .env.example .env
   # edit .env if needed
   npm start
   ```
   This starts the backend on http://localhost:4000 and serves the frontend files too.

2. Open browser: http://localhost:4000

## Notes
- This is a minimal demo. For production, add validation, input sanitization, tests, transactions, and HTTPS.
- The frontend is simple vanilla JS for ease of running locally.
