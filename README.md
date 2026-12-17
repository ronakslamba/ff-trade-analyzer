# Fantasy Football Trade Analyzer

Started and built in Spring 2026, polished up and finished in Fall 2026.

Built with a React frontend and a Node.js (Express) backend.

Pick the players each team gives up and see which side the trade favors,
based on Sleeper's projected fantasy points.

## How it works

- Player data and projections come from Sleeper's public API and are
  loaded once, when the backend starts.
- During the regular season, a player's value is their projected points
  for the rest of the season (current week through week 17). This
  accounts for bye weeks and injuries. Outside the regular season, the
  full-season projection is used instead.
- A trade compares the total value each team gives up. If the gap is
  more than 15% of the larger side, the verdict is "Favors Team X";
  more than 7% is "Slightly Favors Team X"; anything less is "Fair Trade".
- Only fantasy positions are searchable: QB, RB, WR, TE, K and team
  defenses (DEF).

Note: Values are raw projected points, so the team receiving more players
tends to come out ahead. Roster spots and replacement level aren't
taken into account yet.

## Running it

Requires Node 18 or later.

Start the backend (runs on http://localhost:8000):

    cd backend
    npm install
    node server.js

Startup takes a few seconds while data loads from Sleeper. Once it
prints "Server running at http://localhost:8000", it is ready. The
process keeps running until you press Ctrl+C.

Start the frontend in a second terminal (opens http://localhost:3000):

    cd frontend
    npm install
    npm start

## Using the app

1. In each team's search box, type at least two letters of a player's
   name and pick from the list, or press Enter to add the top result.
2. Each player you pick is added to that team's side of the trade.
   Remove a player with the × next to their name.
3. Click "Analyze Trade" to see each player's value, each team's total
   and net gain, and the verdict.

## Configuration

Optionally, you can set these environment variables when starting the backend:

| Variable     | Default   | Meaning                                                  |
| ------------ | --------- | -------------------------------------------------------- |
| `SCORING`    | `pts_ppr` | Scoring format: `pts_ppr`, `pts_half_ppr` or `pts_std`   |
| `FINAL_WEEK` | `17`      | Last week counted in rest-of-season projections          |

Example: `SCORING=pts_half_ppr node server.js`

## API

- `GET /players`: active fantasy-relevant players, with their projected
  value, highest first.
- `POST /analyzeTrade`: body `{ "trade": { "A_gives": [ids], "B_gives": [ids] } }`.
  Returns each team's totals, per-player values and the verdict.
- `GET /debug`: how many players and projections loaded, what the
  values are based on, and the top 15 projected players.
