// backend for the trade analyzer
// loads every NFL player + their projected fantasy points from Sleeper once at startup,
// then the frontend asks this server for the player list and to grade trades
// check README.md

const express = require("express");
const cors = require("cors");

const app = express();
const PORT = 8000;

// the frontend runs on a different port (3000), so the browser treats it as a different site
// cors() tells the browser it's ok for that page to call this server
app.use(cors());
// lets us read JSON request bodies as req.body (needed for POST /analyzeTrade)
app.use(express.json());

// ======================================================================
// SETTINGS
// ======================================================================
// both of these can be changed when starting the server without touching the code
// ex: SCORING=pts_half_ppr node server.js

// scoring format: pts_ppr, pts_half_ppr or pts_std
// these are the exact key names Sleeper uses in its projection stats
const SCORING = process.env.SCORING || "pts_ppr";
// last week that matters for fantasy (most leagues end their playoffs in week 17)
// anything after this week isn't counted, since those games don't help anyone win a league
const FINAL_WEEK = Number(process.env.FINAL_WEEK) || 17;
// only these positions show up in search. "DEF" is a whole team's defense, not one player
const FANTASY_POSITIONS = ["QB", "RB", "WR", "TE", "K", "DEF"];

// ======================================================================
// DATA (filled in once when the server starts)
// ======================================================================
// these live in memory, so they reset every time the server restarts (which is how they get refreshed)

// every NFL player Sleeper knows about, keyed by player id
// ex: { "4046": { full_name: "Patrick Mahomes", position: "QB", team: "KC", ... }, ... }
let playerData = {};
let projections = {}; // player_id -> projected points, ex: { "4046": 312.4 }
let projectionBasis = ""; // human-readable description of what the numbers mean (shown on the results screen)

// Sleeper has two different base urls: the normal API, and a separate one just for projections
const SLEEPER = "https://api.sleeper.app/v1";
const SLEEPER_PROJ = "https://api.sleeper.com/projections/nfl";

// small helper so every request doesn't need its own error check
// fetch() doesn't throw on a 404/500 by itself, so this throws if the response wasn't ok
const getJson = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
};

// get a player's name to display
// team defenses have no full_name in Sleeper's data, just first/last ("Kansas City" + "Chiefs")
// so if full_name is missing, glue first + last together
// filter(Boolean) drops any empty parts so we don't get extra spaces
const displayName = (p) =>
  p.full_name || [p.first_name, p.last_name].filter(Boolean).join(" ");

// fetch all players from Sleeper (for names, teams, positions)
// this is a big download (thousands of players, including retired ones), so it takes a few seconds
const loadPlayers = async () => {
  console.log("Fetching NFL players from Sleeper...");
  playerData = await getJson(`${SLEEPER}/players/nfl`);
  console.log(`Loaded ${Object.keys(playerData).length} players from Sleeper.`);
};

// the projections endpoint wants positions as a query string like
// "position[]=QB&position[]=RB&..." so this builds that once from FANTASY_POSITIONS
const positionQuery = FANTASY_POSITIONS.map((p) => `position[]=${p}`).join("&");

// add each player's projected points from a list of projection rows into the projections object
// each row is one player for one week (or the whole season), ex: { player_id: "4046", stats: { pts_ppr: 22.1, ... } }
// called once per week, so a player's total keeps growing as each week is added
const addProjectionRows = (rows) => {
  for (const row of rows) {
    // ?. means "if stats is missing, just give undefined instead of crashing"
    const pts = row.stats?.[SCORING];
    // some rows have no points (ex: player on bye that week), so only add real numbers
    if (typeof pts === "number") {
      // (projections[id] || 0) starts the player at 0 the first time we see them
      projections[row.player_id] = (projections[row.player_id] || 0) + pts;
    }
  }
};

// figure out how many points each player is worth
// during the season: add up their projections for every week left (this week through FINAL_WEEK)
//   that way injured players and players with byes coming up are worth less, which is more realistic
// in the offseason/playoffs: there are no weeks "left", so use the full-season projection instead
const loadProjections = async () => {
  // Sleeper tells us what season/week it currently is, ex: { season: "2026", week: 14, season_type: "regular" }
  const state = await getJson(`${SLEEPER}/state/nfl`);
  const season = state.season;
  projections = {}; // start fresh

  if (state.season_type === "regular" && state.week <= FINAL_WEEK) {
    // list every remaining week, ex: week 14 -> [14, 15, 16, 17]
    const weeks = [];
    for (let w = state.week; w <= FINAL_WEEK; w++) weeks.push(w);
    console.log(`Loading ${season} projections for weeks ${weeks.join(", ")}...`);

    // one request per week. Promise.all sends them all at the same time instead of one after another,
    // then waits until every one is done. weekly ends up as a list of results, one per week
    const weekly = await Promise.all(
      weeks.map((w) =>
        getJson(`${SLEEPER_PROJ}/${season}/${w}?season_type=regular&${positionQuery}`)
      )
    );
    // add each week's points onto the running totals
    weekly.forEach(addProjectionRows);
    projectionBasis = `Rest-of-season projected points, weeks ${weeks[0]}-${FINAL_WEEK} (${SCORING})`;
  } else {
    // not the regular season (or past FINAL_WEEK), so grab the whole season's projection in one request
    console.log(`Loading ${season} full-season projections...`);
    addProjectionRows(
      await getJson(`${SLEEPER_PROJ}/${season}?season_type=regular&${positionQuery}`)
    );
    projectionBasis = `${season} full-season projected points (${SCORING})`;
  }

  console.log(`${projectionBasis}: ${Object.keys(projections).length} players`);
};

// projected points for a player; 0 if Sleeper has no projection (injured, cut, etc.)
const getPlayerValue = (playerId) => projections[playerId] || 0;

// total value of a list of players (one side of a trade)
// reduce starts at 0 and adds each player's value onto it
// ex: ["4046", "6794"] -> 312.4 + 250.1 = 562.5
const calculateValue = (playerIds) =>
  playerIds.reduce((sum, id) => sum + getPlayerValue(id), 0);

// round to 1 decimal place, ex: 312.4567 -> 312.5
// (multiply by 10, round to a whole number, divide by 10)
const round1 = (n) => Math.round(n * 10) / 10;

// ======================================================================
// ROUTES (the urls the frontend can call)
// ======================================================================

// just a quick check that the server is up, ex: open http://localhost:8000 in a browser
app.get("/", (req, res) => {
  res.send("Fantasy Trade Analyzer API running");
});

// GET /players: the list the frontend's search boxes use
app.get("/players", (req, res) => {
  // playerData is an object keyed by id, Object.values turns it into a plain list of players
  const playersList = Object.values(playerData)
    // only keep players someone would actually trade for:
    // has an id, is active (not retired), is on a team (not a free agent), and plays a fantasy position
    .filter(
      (p) =>
        p.player_id &&
        p.active &&
        p.team &&
        FANTASY_POSITIONS.includes(p.position)
    )
    // only send what the frontend needs, instead of Sleeper's huge player objects
    .map((p) => ({
      id: p.player_id,
      name: displayName(p),
      team: p.team,
      position: p.position,
      value: round1(getPlayerValue(p.player_id)),
    }))
    // most relevant players first, so autocomplete suggests them first
    // (b - a sorts highest to lowest)
    .sort((a, b) => b.value - a.value);
  res.json(playersList);
});

// POST /analyzeTrade: grade a trade
// the frontend sends { trade: { A_gives: [ids], B_gives: [ids] } }
// A_gives = players team A sends away, B_gives = players team B sends away
app.post("/analyzeTrade", (req, res) => {
  // make sure the request actually has both lists before doing anything
  // status 400 = "bad request", the frontend shows the error message to the user
  const trade = req.body?.trade;
  if (!trade || !Array.isArray(trade.A_gives) || !Array.isArray(trade.B_gives)) {
    return res.status(400).json({ error: "Missing trade data" });
  }
  if (trade.A_gives.length === 0 && trade.B_gives.length === 0) {
    return res.status(400).json({ error: "No players selected for trade" });
  }

  // total points each side gives up
  const aGives = calculateValue(trade.A_gives);
  const bGives = calculateValue(trade.B_gives);
  // team A gets what B gives, so A's net = what they get - what they give
  // positive = good for A, negative = good for B
  const aNet = bGives - aGives;

  // judge the difference relative to the size of the trade, so the same
  // thresholds work for 4 weeks of projections or a full season
  // ex: a 10 point gap is huge if each side is worth 40 points, but tiny if each side is worth 400
  // so pct = gap / bigger side, ex: 10 / 40 = 25%, 10 / 400 = 2.5%
  const scale = Math.max(aGives, bGives);
  const pct = scale > 0 ? Math.abs(aNet) / scale : 0; // avoid dividing by 0 if nobody has any points
  const favored = aNet > 0 ? "Team A" : "Team B";

  // over 15% = clearly favors one side, 7-15% = slightly, under 7% = fair
  let verdict = "Fair Trade";
  if (pct > 0.15) verdict = `Favors ${favored}`;
  else if (pct > 0.07) verdict = `Slightly Favors ${favored}`;

  // turn a list of ids into name + value for each player, so the results screen can list them
  // ex: ["4046"] -> [{ id: "4046", name: "Patrick Mahomes", value: 312.4 }]
  const detail = (ids) =>
    ids.map((id) => ({
      id,
      name: playerData[id] ? displayName(playerData[id]) : "Unknown",
      value: round1(getPlayerValue(id)),
    }));

  // send everything the results screen needs
  // team B's numbers are just team A's flipped: B gives what A gets, and B's net is -A's net
  res.json({
    basis: projectionBasis,
    teamA: { gives: round1(aGives), gets: round1(bGives), net: round1(aNet), players: detail(trade.A_gives) },
    teamB: { gives: round1(bGives), gets: round1(aGives), net: round1(-aNet), players: detail(trade.B_gives) },
    verdict,
  });
});

// GET /debug: for me, to check the data loaded correctly
// open http://localhost:8000/debug in a browser. if the top 15 look like the best players right now, it's working
app.get("/debug", (req, res) => {
  // Object.entries gives [id, points] pairs, sort by points highest first, keep the top 15
  // ([, a], [, b]) skips the id and just grabs the points to compare
  const top = Object.entries(projections)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 15)
    // turn each into a readable line, ex: "Patrick Mahomes (QB): 312.4"
    // (playerData[id] || {}) so a missing player doesn't crash it
    .map(([id, v]) => `${displayName(playerData[id] || {})} (${playerData[id]?.position}): ${round1(v)}`);

  res.json({
    playersLoaded: Object.keys(playerData).length,
    projectionsLoaded: Object.keys(projections).length,
    basis: projectionBasis,
    topProjected: top,
  });
});

// ======================================================================
// START SERVER
// ======================================================================
// load all the data FIRST, then start listening
// that way the frontend can never ask for players before they're loaded
const startServer = async () => {
  console.log("Starting Fantasy Trade Analyzer...");

  await loadPlayers();
  await loadProjections();

  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT} (Ctrl+C to stop)`);
    console.log(`Debug endpoint: http://localhost:${PORT}/debug`);
  });
};

// if anything fails while loading (ex: Sleeper is down, no internet), print the error and quit
// instead of running a server with no data in it
startServer().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});
