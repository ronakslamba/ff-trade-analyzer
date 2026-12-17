// the whole frontend lives in this file
// layout: two search boxes (one per team) -> "Analyze Trade" button -> results
// all the actual math happens on the backend (backend/server.js), this just collects the players and shows the answer

// useState = a value that, when changed, makes the component redraw
// useEffect = run some code after the component shows up on screen (used here to load players once)
import { useState, useEffect } from "react";

// where the backend is running. has to match PORT in backend/server.js
const API = "http://localhost:8000";

// styling for the autocomplete dropdown under each search box
// pulled out here since it's long and would clutter the JSX below
// position absolute + zIndex makes it float on top of everything instead of pushing the page down
const dropdownStyle = {
  position: "absolute",
  backgroundColor: "white",
  border: "1px solid #ccc",
  listStyle: "none",
  padding: "5px",
  margin: 0,
  width: "100%", // match the search box, which fills its column
  boxSizing: "border-box",
  maxHeight: "200px",
  overflowY: "auto", // scroll if the list is taller than maxHeight
  zIndex: 1000,
  boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
};

// turn a name into just lowercase letters and digits, for search matching
// "Ja'Marr Chase" -> "jamarrchase", "Amon-Ra St. Brown" -> "amonrastbrown"
// normalize("NFD") splits accented letters into letter + accent mark (é -> e + ´),
// then the regex drops everything that isn't a-z or 0-9 (accents, apostrophes, spaces, etc.)
const normalizeName = (s) =>
  s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");

// ======================================================================
// TEAM PICKER
// ======================================================================
// one team's side of the trade: a search box, plus the players picked so far
// used twice in App (once for team A, once for team B)
//
// props (what App passes in):
//   label:       "Team A" or "Team B"
//   players:     the players this team is trading away so far
//   setPlayers:  function to change that list (lives in App, so App can send it to the backend)
//   playersData: every player from GET /players, used for search
//   excludedIds: ids already picked by EITHER team, so they don't show up in search again
function TeamPicker({ label, players, setPlayers, playersData, excludedIds }) {
  // what's typed in the search box
  const [query, setQuery] = useState("");
  // whether the search box is clicked into. the dropdown only shows while it is
  const [focused, setFocused] = useState(false);

  // autocomplete results, recalculated every time the component redraws (ex: every keystroke)
  // wait until at least 2 letters are typed, otherwise 1 letter matches almost everyone
  // both sides go through normalizeName, so case, apostrophes, periods, hyphens, spaces
  // and accents don't matter (ex: "jamarr" finds "Ja'Marr Chase")
  // skip players already picked, show the top 8
  // playersData is already sorted by value, so the best players show up first
  const normalizedQuery = normalizeName(query);
  const suggestions =
    normalizedQuery.length >= 2
      ? playersData
          .filter(
            (p) =>
              !excludedIds.has(p.id) &&
              normalizeName(p.name).includes(normalizedQuery)
          )
          .slice(0, 8)
      : [];

  // add a player to this team and clear the search box
  // setPlayers((prev) => ...) uses the most recent list, then [...prev, p] makes a new list with p on the end
  // (React needs a NEW list to notice the change, so we can't just push onto the old one)
  const add = (p) => {
    setPlayers((prev) => [...prev, p]);
    setQuery("");
  };
  // remove a player by keeping everyone whose id doesn't match
  const remove = (id) => setPlayers((prev) => prev.filter((p) => p.id !== id));

  return (
    // minWidth 0 keeps both columns the same width even if one has a long player name
    <div style={{ flex: 1, minWidth: 0 }}>
      <h2>{label} trades away</h2>
      {/* position relative so the dropdown positions itself right under this box */}
      <div style={{ position: "relative", marginBottom: "10px" }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setFocused(true)}
          // wait a moment before hiding the dropdown when clicking away
          // without this, clicking a suggestion would hide the dropdown before the click registers
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          // pressing Enter adds the top suggestion
          onKeyDown={(e) => {
            if (e.key === "Enter" && suggestions.length > 0) add(suggestions[0]);
          }}
          placeholder="Search for a player"
          style={{ width: "100%", boxSizing: "border-box", padding: "5px" }}
        />
        {/* only show the dropdown if the box is focused AND there's something to show */}
        {/* (in JSX, "a && b" means "if a, show b") */}
        {focused && suggestions.length > 0 && (
          <ul style={dropdownStyle}>
            {suggestions.map((p) => (
              // key helps React keep track of which item is which when the list changes
              <li
                key={p.id}
                // onMouseDown instead of onClick because it fires before onBlur, so the add happens first
                onMouseDown={() => add(p)}
                style={{
                  cursor: "pointer",
                  padding: "4px 8px",
                  borderBottom: "1px solid #eee",
                }}
                // gray highlight on hover (inline styles can't do :hover, so it's done by hand)
                onMouseEnter={(e) =>
                  (e.currentTarget.style.backgroundColor = "#f0f0f0")
                }
                onMouseLeave={(e) =>
                  (e.currentTarget.style.backgroundColor = "white")
                }
              >
                {/* ex: Patrick Mahomes (KC - QB) */}
                {p.name} ({p.team} - {p.position})
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* the players this team has picked so far, each with an × to remove it */}
      <ul style={{ listStyle: "none", padding: 0 }}>
        {players.map((p) => (
          <li
            key={p.id}
            style={{
              display: "flex",
              justifyContent: "space-between", // name on the left, × on the right
              alignItems: "center",
              boxSizing: "border-box", // so padding doesn't push it wider than the column
              padding: "6px 8px",
              marginBottom: "6px",
              backgroundColor: "#eef4fb",
              borderRadius: "4px",
            }}
          >
            <span>
              {/* {" "} adds a space, since JSX drops spaces at the end of a line */}
              {p.name}{" "}
              <span style={{ color: "#666" }}>
                ({p.team} - {p.position})
              </span>
            </span>
            <button
              onClick={() => remove(p.id)}
              // screen readers read this instead of just "×"
              aria-label={`Remove ${p.name}`}
              style={{
                border: "none",
                background: "none",
                cursor: "pointer",
                fontSize: "16px",
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ======================================================================
// TEAM RESULT
// ======================================================================
// one team's half of the results: each player's value, totals given/gotten, and net
// result is response.teamA or response.teamB from the backend
// ex: { gives: 120.5, gets: 140.2, net: 19.7, players: [{ id, name, value }, ...] }
function TeamResult({ label, result }) {
  // green if this team comes out ahead, red if behind, black if exactly even
  const netColor = result.net > 0 ? "green" : result.net < 0 ? "red" : "black";
  return (
    <div style={{ flex: 1 }}>
      <h3>{label}</h3>
      <ul>
        {result.players.map((p) => (
          <li key={p.id}>
            {p.name}: {p.value}
          </li>
        ))}
      </ul>
      <p>
        Gives: <strong>{result.gives}</strong> points
      </p>
      <p>
        Gets: <strong>{result.gets}</strong> points
      </p>
      <p style={{ color: netColor, fontWeight: "bold" }}>
        {/* add a + in front of positive numbers (negatives already have a -), ex: +19.7 */}
        Net: {result.net > 0 ? "+" : ""}
        {result.net}
      </p>
    </div>
  );
}

// ======================================================================
// APP (the main page)
// ======================================================================
function App() {
  // every player from the backend, for the search boxes
  const [playersData, setPlayersData] = useState([]);
  // players each team is trading away (full player objects, not just ids, so we can show names)
  const [tradeA, setTradeA] = useState([]);
  const [tradeB, setTradeB] = useState([]);
  // the backend's answer from POST /analyzeTrade. null until a trade is analyzed
  const [response, setResponse] = useState(null);
  // true while waiting on the backend, shows "Loading..." and disables the button
  const [loading, setLoading] = useState(false);
  // error message to show in the red box. "" = no error
  const [error, setError] = useState("");

  // load the player list from the backend when the page first opens
  // the empty [] at the end means "only run this once", not on every redraw
  useEffect(() => {
    // useEffect can't be async itself, so the async work goes in its own function that gets called right after
    const fetchPlayers = async () => {
      try {
        setLoading(true);
        const res = await fetch(`${API}/players`);
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        setPlayersData(await res.json());
        setError("");
      } catch (err) {
        // most likely reason: the backend isn't running, so tell the user that
        console.error("Failed to fetch players:", err);
        setError("Failed to load player data. Make sure the server is running!");
      } finally {
        // finally runs whether it worked or not, so loading always turns back off
        setLoading(false);
      }
    };
    fetchPlayers();
  }, []);

  // a player can only be on one side of the trade
  // collect every picked id from both teams, both search boxes use this to hide them
  // a Set is used because .has() checks are fast
  const pickedIds = new Set([...tradeA, ...tradeB].map((p) => p.id));

  // a trade needs at least one player from each team
  const tradeReady = tradeA.length > 0 && tradeB.length > 0;

  // runs when "Analyze Trade" is clicked
  const submitTrade = async () => {
    // quick check here so we don't bother the backend with a one-sided trade
    // (the button is disabled in this case too, this is just a backup)
    if (!tradeReady) {
      setError("Please select at least one player from each team!");
      return;
    }

    try {
      setLoading(true);
      setError("");
      // send just the ids to the backend, it looks up the values itself
      // format: { trade: { A_gives: [ids], B_gives: [ids] } }
      const res = await fetch(`${API}/analyzeTrade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trade: {
            A_gives: tradeA.map((p) => p.id),
            B_gives: tradeB.map((p) => p.id),
          },
        }),
      });

      // if the backend sent back an error (ex: 400 "Missing trade data"), use its message
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || `HTTP error! status: ${res.status}`);
      }
      setResponse(await res.json());
    } catch (err) {
      console.error("Error submitting trade:", err);
      setError(`Error analyzing trade: ${err.message}`);
      setResponse(null); // clear old results so they aren't mistaken for this trade's
    } finally {
      setLoading(false);
    }
  };

  return (
    // maxWidth + margin auto centers the page
    <div style={{ padding: "20px", maxWidth: "800px", margin: "0 auto" }}>
      <h1>Fantasy Football Trade Analyzer</h1>

      {/* red error box, only shows if there's an error */}
      {error && (
        <div
          style={{
            backgroundColor: "#ffe6e6",
            color: "#d63031",
            padding: "10px",
            borderRadius: "4px",
            marginBottom: "20px",
          }}
        >
          {error}
        </div>
      )}

      {/* blue loading box, only shows while waiting on the backend */}
      {loading && (
        <div
          style={{
            backgroundColor: "#e6f3ff",
            color: "#0066cc",
            padding: "10px",
            borderRadius: "4px",
            marginBottom: "20px",
          }}
        >
          Loading...
        </div>
      )}

      {/* the two team pickers side by side */}
      {/* both get the same pickedIds so a player picked on one side disappears from the other's search */}
      <div style={{ display: "flex", gap: "40px", marginBottom: "20px" }}>
        <TeamPicker
          label="Team A"
          players={tradeA}
          setPlayers={setTradeA}
          playersData={playersData}
          excludedIds={pickedIds}
        />
        <TeamPicker
          label="Team B"
          players={tradeB}
          setPlayers={setTradeB}
          playersData={playersData}
          excludedIds={pickedIds}
        />
      </div>

      {/* analyze button. disabled + faded while loading (so it can't be double clicked)
          or until both teams have at least one player */}
      <div style={{ textAlign: "center", margin: "30px 0" }}>
        <button
          onClick={submitTrade}
          disabled={loading || !tradeReady}
          style={{
            padding: "12px 24px",
            fontSize: "16px",
            backgroundColor: "#0066cc",
            color: "white",
            border: "none",
            borderRadius: "4px",
            cursor: loading || !tradeReady ? "not-allowed" : "pointer",
            opacity: loading || !tradeReady ? 0.6 : 1,
          }}
        >
          {loading ? "Analyzing..." : "Analyze Trade"}
        </button>
        {/* small hint so it's clear why the button is greyed out */}
        {!tradeReady && (
          <div style={{ marginTop: "8px", fontSize: "14px", color: "#666" }}>
            Select at least one player from each team to analyze.
          </div>
        )}
      </div>

      {/* results, only shows after a trade has been analyzed */}
      {response && (
        <div
          style={{
            backgroundColor: "#f8f9fa",
            padding: "20px",
            borderRadius: "8px",
            marginTop: "20px",
          }}
        >
          <h2>Trade Analysis</h2>
          {/* what the numbers are based on, ex: "Rest-of-season projected points, weeks 14-17 (pts_ppr)" */}
          <p style={{ color: "#666", marginTop: 0 }}>{response.basis}</p>
          <div style={{ display: "flex", gap: "30px", margin: "15px 0" }}>
            <TeamResult label="Team A" result={response.teamA} />
            <TeamResult label="Team B" result={response.teamB} />
          </div>
          {/* verdict banner: green if fair, yellow if it favors someone */}
          <div
            style={{
              textAlign: "center",
              fontSize: "20px",
              fontWeight: "bold",
              padding: "15px",
              backgroundColor:
                response.verdict === "Fair Trade" ? "#d4edda" : "#fff3cd",
              borderRadius: "4px",
            }}
          >
            Verdict: {response.verdict}
          </div>
        </div>
      )}
    </div>
  );
}

// lets index.js import App
export default App;
