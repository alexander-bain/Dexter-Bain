const entries = Array.from({ length: 8 }, (_, index) => ({
  id: index + 1,
  src: `images/entry-${index + 1}.jpg`,
  alt: `Guac tournament entry ${index + 1}`,
}));

const round8 = document.querySelector('#round8');
const semis = document.querySelector('#semis');
const finals = document.querySelector('#finals');
const champion = document.querySelector('#champion');
const status = document.querySelector('#status');
const restart = document.querySelector('#restart');
const viewer = document.querySelector('#viewer');
const viewerImage = document.querySelector('#viewerImage');
const closeViewer = document.querySelector('#closeViewer');

const positions = {
  round8: [0, 56, 112, 168, 224, 280, 336, 392],
  semis: [28, 140, 252, 364],
  finals: [84, 308],
  champion: [196],
};

let quarterfinalWinners = [null, null, null, null];
let semifinalWinners = [null, null];
let championEntry = null;
let tapTimer = null;
let lastTap = { key: '', time: 0 };

function openViewer(entry) {
  viewerImage.src = entry.src;
  viewerImage.alt = entry.alt;
  if (!viewer.open) viewer.showModal();
}

function choose(round, index, entry) {
  if (round === 'round8') {
    quarterfinalWinners[Math.floor(index / 2)] = entry;
    semifinalWinners = [null, null];
    championEntry = null;
    status.textContent = quarterfinalWinners.every(Boolean)
      ? 'Quarterfinals complete. Choose the semifinal winners.'
      : 'Moved forward! Keep choosing from the connected pairs.';
  } else if (round === 'semis') {
    const match = Math.floor(index / 2);
    const pair = quarterfinalWinners.slice(match * 2, match * 2 + 2);
    if (!pair.every(Boolean)) {
      status.textContent = 'Finish the connected round first.';
      return;
    }
    semifinalWinners[match] = entry;
    championEntry = null;
    status.textContent = semifinalWinners.every(Boolean)
      ? 'Finalists set. Double-click the champion.'
      : 'One finalist chosen.';
  } else if (round === 'finals') {
    if (!semifinalWinners.every(Boolean)) {
      status.textContent = 'Choose both semifinal winners first.';
      return;
    }
    championEntry = entry;
    status.textContent = 'Champion crowned!';
  }
  renderBracket();
}

function handleTap(round, index, entry) {
  const key = `${round}-${index}-${entry.id}`;
  const now = Date.now();
  const isDoubleTap = lastTap.key === key && now - lastTap.time < 330;
  lastTap = { key, time: now };

  if (isDoubleTap) {
    clearTimeout(tapTimer);
    tapTimer = null;
    choose(round, index, entry);
    return;
  }

  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => openViewer(entry), 330);
}

function makeSlot(round, entry, index, left, chosen) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `slot${entry ? '' : ' empty'}${chosen ? ' chosen' : ''}`;
  button.style.left = `${left}px`;
  button.style.top = `${positions[round][index]}px`;

  if (!entry) {
    button.disabled = true;
    button.setAttribute('aria-label', 'Waiting for winner');
    return button;
  }

  button.setAttribute('aria-label', `${entry.alt}. Click to enlarge; double-click to advance.`);
  const image = document.createElement('img');
  image.src = entry.src;
  image.alt = entry.alt;
  image.draggable = false;
  button.append(image);
  button.addEventListener('click', () => handleTap(round, index, entry));
  return button;
}

function renderRound(container, round, items, left, chosenIds = []) {
  container.replaceChildren();
  items.forEach((entry, index) => {
    container.append(makeSlot(round, entry, index, left, entry && chosenIds.includes(entry.id)));
  });
}

function renderBracket() {
  renderRound(round8, 'round8', entries, 0, quarterfinalWinners.filter(Boolean).map(entry => entry.id));
  renderRound(semis, 'semis', quarterfinalWinners, 97, semifinalWinners.filter(Boolean).map(entry => entry.id));
  renderRound(finals, 'finals', semifinalWinners, 194, championEntry ? [championEntry.id] : []);
  renderRound(champion, 'champion', [championEntry], 291, championEntry ? [championEntry.id] : []);
}

function resetBracket() {
  quarterfinalWinners = [null, null, null, null];
  semifinalWinners = [null, null];
  championEntry = null;
  lastTap = { key: '', time: 0 };
  status.textContent = 'Choose one photo from each connected pair.';
  renderBracket();
}

closeViewer.addEventListener('click', () => viewer.close());
restart.addEventListener('click', resetBracket);

renderBracket();
