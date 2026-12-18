// ===== Configuration =====
const BASE = "https://nowaunoweb.teaching.bernhardfuchs.at/";
const IMG = BASE + "Content/Cards/";

// Card values of the special cards. CHECK THESE against a real server response
// (console.log in startGame prints the first response) and adjust if needed.
const DRAW2 = 10, SKIP = 11, REVERSE = 12, WILD = 13, WILD4 = 14;

// ===== Game state: render() draws only from this object =====
const state = {
  gameId: null,
  players: [],        // [{ name, cards, score }]
  active: null,       // name of the active player
  topCard: null,
  currentColor: null, // colour in play (differs from topCard.Color after a wild card)
  direction: 1,       // 1 = clockwise, -1 = counter-clockwise
  winner: null,
  busy: false         // blocks clicks while a request is running
};

const $ = id => document.getElementById(id);

// ===== Server communication =====

// This function sends a request to the server and returns the JSON response.
// It throws an error if the server reports one.
async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || data.Message) {
    throw new Error(data.error || data.Message || "Serverfehler " + res.status);
  }
  return data;
}

// This function starts a new game on the server and stores the dealt cards.
async function startGame(names) {
  const data = await api("POST", "api/Game/Start", names);
  console.log("Start response:", data); // use this to check the card values
  state.gameId = data.Id;
  state.players = data.Players.map(p => ({ name: p.Player, cards: p.Cards, score: p.Score }));
  state.active = data.NextPlayer;
  state.topCard = data.TopCard;
  state.currentColor = data.TopCard.Color;
  state.direction = 1;
  state.winner = null;
  render();
}

// This function fetches a player's current hand from the server
// (needed after +2/+4, because the server changes the hand).
async function refreshHand(player) {
  const data = await api("GET",
    `api/Game/GetCards/${state.gameId}?playerName=${encodeURIComponent(player.name)}`);
  player.cards = data.Cards;
  player.score = data.Score;
}

// ===== Game logic (checked locally, no request needed) =====

// This function returns true if a card is a wild card (colour choice or +4).
function isWild(card) {
  return card.Value === WILD || card.Value === WILD4;
}

// This function gets a card and checks whether it can be played on the top card.
function isPlayable(card) {
  if (isWild(card)) return true;
  return card.Color === state.currentColor || card.Value === state.topCard.Value;
}

// This function returns the player who comes after the given player
// in the current direction of play.
function nextPlayerAfter(name) {
  const i = state.players.findIndex(p => p.name === name);
  return state.players[(i + state.direction + 4) % 4];
}

// This function is called when a card is clicked and tries to play it.
async function onCardClick(player, card, imgEl) {
  if (state.busy || state.winner) return;

  // Prevent invalid moves locally: wrong player or non-matching card
  if (player.name !== state.active || !isPlayable(card)) {
    return invalid(imgEl, player.name !== state.active ? "Du bist nicht dran!" : "Karte passt nicht!");
  }

  let wildColor = "";
  if (isWild(card)) wildColor = await chooseColor();

  state.busy = true;
  try {
    const victim = nextPlayerAfter(player.name); // hit by +2/+4
    const data = await api("PUT",
      `api/Game/PlayCard/${state.gameId}?value=${card.Value}&color=${card.Color}&wildColor=${wildColor}`);

    // Remove the card from the hand; it becomes the new top card
    player.cards.splice(player.cards.indexOf(card), 1);
    player.score -= card.Score;
    state.topCard = card;
    state.currentColor = wildColor || card.Color;
    if (card.Value === REVERSE) state.direction *= -1;
    state.active = data.Player;

    // Only refresh hands that the server changed (no unnecessary requests)
    if (card.Value === DRAW2 || card.Value === WILD4) await refreshHand(victim);

    if (player.cards.length === 0) state.winner = player.name;
    render(true);
  } catch (err) {
    invalid(imgEl, err.message);
  } finally {
    state.busy = false;
  }
}

// This function draws a card for the active player.
async function onDrawClick() {
  if (state.busy || state.winner) return;
  state.busy = true;
  try {
    const player = state.players.find(p => p.name === state.active);
    const data = await api("PUT", `api/Game/DrawCard/${state.gameId}`);
    if (data.Card) {
      player.cards.push(data.Card);
      player.score += data.Card.Score;
    } else {
      await refreshHand(player); // fallback if the response has no card
    }
    state.active = data.NextPlayer || state.active;
    render();
  } catch (err) {
    invalid($("drawPile"), err.message);
  } finally {
    state.busy = false;
  }
}

// ===== Display =====

// This function returns the image URL for a card.
function cardImage(card) {
  if (card.Value === WILD) return IMG + "wild.png";
  if (card.Value === WILD4) return IMG + "wd4.png";
  const c = card.Color[0].toLowerCase(); // Red -> r, Blue -> b, ...
  if (card.Value === DRAW2) return IMG + c + "d2.png";
  if (card.Value === SKIP) return IMG + c + "s.png";
  if (card.Value === REVERSE) return IMG + c + "r.png";
  return IMG + c + card.Value + ".png";
}

// This function redraws the whole game from the state.
// animateTop = true plays the "card placed" animation.
function render(animateTop = false) {
  $("nameForm").hidden = true;
  $("game").hidden = false;

  const top = $("topCard");
  top.src = cardImage(state.topCard);
  if (animateTop) restartAnimation(top, "played");

  $("colorDot").className = (state.currentColor || "").toLowerCase();
  $("direction").textContent = state.direction === 1 ? "↻" : "↺";
  $("message").textContent = state.winner
    ? `🎉 ${state.winner} hat gewonnen!`
    : `${state.active} ist dran`;

  const container = $("players");
  container.innerHTML = "";
  for (const player of state.players) {
    const div = document.createElement("div");
    div.className = "player";
    if (player.name === state.active && !state.winner) div.classList.add("active");
    if (player.name === state.winner) div.classList.add("winner");
    div.innerHTML = `<h3>${escapeHtml(player.name)} – ${player.score} Punkte (${player.cards.length} Karten)</h3>`;

    const hand = document.createElement("div");
    hand.className = "hand";
    for (const card of player.cards) {
      const img = document.createElement("img");
      img.src = cardImage(card);
      img.alt = card.Text;
      img.onclick = () => onCardClick(player, card, img);
      hand.appendChild(img);
    }
    div.appendChild(hand);
    container.appendChild(div);
  }
}

// This function shakes an element and shows a message (invalid action).
function invalid(el, msg) {
  restartAnimation(el, "invalid");
  $("message").textContent = msg;
}

// This function restarts a CSS animation by removing and re-adding its class.
function restartAnimation(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth; // forces a reflow so the animation runs again
  el.classList.add(cls);
}

// This function shows the colour picker and resolves with the chosen colour.
function chooseColor() {
  return new Promise(resolve => {
    const picker = $("colorPicker");
    picker.hidden = false;
    picker.onclick = e => {
      const color = e.target.dataset.color;
      if (!color) return;
      picker.hidden = true;
      resolve(color);
    };
  });
}

// This function escapes names so they can be inserted into HTML safely.
function escapeHtml(s) {
  return s.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
}

// ===== Names and buttons =====

// This function checks the 4 names: none empty, none duplicated.
function validateNames(names) {
  if (names.some(n => n === "")) return "Namen dürfen nicht leer sein.";
  if (new Set(names.map(n => n.toLowerCase())).size !== names.length) return "Namen müssen verschieden sein.";
  return null;
}

$("nameForm").addEventListener("submit", async e => {
  e.preventDefault();
  const names = [...$("nameForm").querySelectorAll("input")].map(i => i.value.trim());
  const error = validateNames(names);
  $("nameError").textContent = error || "";
  if (error) return restartAnimation($("nameForm"), "invalid");
  try {
    await startGame(names);
  } catch (err) {
    $("nameError").textContent = err.message;
  }
});

$("drawPile").addEventListener("click", onDrawClick);

// New game: back to the name form (names stay filled in)
$("newGameBtn").addEventListener("click", () => {
  $("game").hidden = true;
  $("nameForm").hidden = false;
});