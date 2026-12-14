const entries = Array.from({ length: 8 }, (_, index) => ({
  id: index + 1,
  src: `images/entry-${index + 1}.jpg`,
  alt: `Guac tournament entry ${index + 1}`,
}));

const roundName = document.querySelector('#roundName');
const matchCount = document.querySelector('#matchCount');
const match = document.querySelector('#match');
const winner = document.querySelector('#winner');
const winnerImage = document.querySelector('#winnerImage');
const restart = document.querySelector('#restart');
const viewer = document.querySelector('#viewer');
const viewerImage = document.querySelector('#viewerImage');
const closeViewer = document.querySelector('#closeViewer');

let round = entries.slice();
let nextRound = [];
let matchIndex = 0;
let viewedEntry = null;
let tapTimer = null;
let lastTap = { id: null, time: 0 };

function labelForRound(count) {
  if (count === 8) return 'Round of 8';
  if (count === 4) return 'Semifinals';
  return 'Final';
}

function choose(entry) {
  clearTimeout(tapTimer);
  tapTimer = null;
  if (viewer.open) viewer.close();
  nextRound.push(entry);
  matchIndex += 2;

  if (matchIndex >= round.length) {
    if (nextRound.length === 1) {
      showWinner(nextRound[0]);
      return;
    }
    round = nextRound;
    nextRound = [];
    matchIndex = 0;
  }

  renderMatch();
}

function openViewer(entry) {
  viewedEntry = entry;
  viewerImage.src = entry.src;
  viewerImage.alt = entry.alt;
  if (!viewer.open) viewer.showModal();
}

function handleTap(entry) {
  const now = Date.now();
  const isDoubleTap = lastTap.id === entry.id && now - lastTap.time < 330;
  lastTap = { id: entry.id, time: now };

  if (isDoubleTap) {
    clearTimeout(tapTimer);
    tapTimer = null;
    choose(entry);
    return;
  }

  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => openViewer(entry), 330);
}

function renderMatch() {
  winner.hidden = true;
  match.hidden = false;
  roundName.textContent = labelForRound(round.length);
  matchCount.textContent = `Match ${matchIndex / 2 + 1} of ${round.length / 2}`;
  match.replaceChildren();

  round.slice(matchIndex, matchIndex + 2).forEach((entry) => {
    const button = document.createElement('button');
    button.className = 'entry';
    button.type = 'button';
    button.setAttribute('aria-label', `${entry.alt}. Tap to enlarge; double-tap to choose.`);
    const image = document.createElement('img');
    image.src = entry.src;
    image.alt = entry.alt;
    image.draggable = false;
    button.append(image);
    button.addEventListener('click', () => handleTap(entry));
    match.append(button);
  });
}

function showWinner(entry) {
  match.hidden = true;
  winner.hidden = false;
  roundName.textContent = 'Tournament complete';
  matchCount.textContent = '1 champion';
  winnerImage.src = entry.src;
  winnerImage.alt = `${entry.alt}, tournament winner`;
}

function resetTournament() {
  round = entries.slice();
  nextRound = [];
  matchIndex = 0;
  lastTap = { id: null, time: 0 };
  if (viewer.open) viewer.close();
  renderMatch();
}

viewerImage.addEventListener('click', () => {
  if (viewedEntry) handleTap(viewedEntry);
});
closeViewer.addEventListener('click', () => viewer.close());
viewer.addEventListener('click', (event) => {
  if (event.target === viewer) viewer.close();
});
restart.addEventListener('click', resetTournament);

renderMatch();
