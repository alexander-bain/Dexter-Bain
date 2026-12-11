const wardrobe = [
  {
    "id": "nike-warriors-hm5814",
    "name": "Nike Golden State Warriors Club Practice Fleece Hoodie",
    "category": "Hoodie",
    "source": "https://www.basketballemotion.com/gb/buy/sweatshirt/nike/golden-state-warriors-club-practice-fleece-black-yellow",
    "image": "./garments/nike-warriors-hm5814.png",
    "approximate": false
  },
  {
    "id": "car-logo-long-sleeve",
    "name": "Slate-blue long sleeve with white car logo",
    "category": "Shirt",
    "image": "./garments/car-logo-long-sleeve.png",
    "fromPhoto": true
  },
  {
    "id": "macduffs-tee",
    "name": "MacDuff’s red lion tee",
    "category": "Shirt",
    "image": "./garments/macduffs-tee.png",
    "fromPhoto": true
  },
  {
    "id": "bay-area-sonics-tee",
    "name": "Bay Area Sonics tee",
    "category": "Shirt",
    "image": "./garments/bay-area-sonics-tee.png",
    "fromPhoto": true
  },
  {
    "id": "nike-stanford-basketball-tee",
    "name": "Nike Stanford basketball graphic tee",
    "category": "Shirt",
    "image": "./garments/nike-stanford-basketball-tee.png",
    "fromPhoto": true
  },
  {
    "id": "cream-orange-flower-tee",
    "name": "Cream tee with orange flower chest graphic",
    "category": "Shirt",
    "image": "./garments/cream-orange-flower-tee.png",
    "fromPhoto": true
  },
  {
    "id": "white-all-star-graphic-tee",
    "name": "White All-Star graphic tee",
    "category": "Shirt",
    "image": "./garments/white-all-star-graphic-tee.png",
    "fromPhoto": true
  },
  {
    "id": "cream-henley-photo",
    "name": "Cream long-sleeve Henley",
    "category": "Shirt",
    "image": "./garments/cream-henley-photo.png",
    "fromPhoto": true
  },
  {
    "id": "black-drawcord-shorts-photo",
    "name": "Black shorts with cream drawcord",
    "category": "Shorts",
    "image": "./garments/black-drawcord-shorts-photo.png",
    "fromPhoto": true
  },
  {
    "id": "light-gray-vuori-shorts-photo",
    "name": "Light-gray shorts with outlined Vuori logo",
    "category": "Shorts",
    "image": "./garments/light-gray-vuori-shorts-photo.png",
    "fromPhoto": true
  },
  {
    "id": "sand-zip-hoodie",
    "name": "Sand heather zip-up hoodie",
    "category": "Hoodie",
    "image": "./garments/sand-zip-hoodie.png",
    "fromPhoto": true
  },
  {
    "id": "muirfield-milkshake-tee",
    "name": "Muirfield Village Golf Club milkshake tee",
    "category": "Shirt",
    "image": "./garments/muirfield-milkshake-tee.png",
    "fromPhoto": true
  },
  {
    "id": "monster-energy-no-1-jersey",
    "name": "Black Monster Energy No. 1 jersey",
    "category": "Shirt",
    "image": "./garments/monster-energy-no-1-jersey.png",
    "fromPhoto": true
  },
  {
    "id": "stussy-paris-navy-tee",
    "name": "Navy Stüssy Paris Chapter tee",
    "category": "Shirt",
    "image": "./garments/stussy-paris-navy-tee.png",
    "fromPhoto": true,
    "source": "https://www.thelaststep.fr/en/products/stussy-paris-tee-navy"
  },
  {
    "id": "billabong-adventure-division-tee",
    "name": "Off-white Billabong Adventure Division tee",
    "category": "Shirt",
    "image": "./garments/billabong-adventure-division-tee.png",
    "fromPhoto": true
  },
  {
    "id": "cream-stanford-wordmark-tee",
    "name": "Cream Stanford University wordmark tee",
    "category": "Shirt",
    "image": "./garments/cream-stanford-wordmark-tee.png",
    "fromPhoto": true
  },
  {
    "id": "maroon-bears-hoodie",
    "name": "Maroon Bears pullover hoodie",
    "category": "Hoodie",
    "image": "./garments/maroon-bears-hoodie.png",
    "fromPhoto": true
  },
  {
    "id": "olive-branch-print-shorts",
    "name": "Olive-gray shorts with dark branch print",
    "category": "Shorts",
    "image": "./garments/olive-branch-print-shorts.png",
    "fromPhoto": true
  },
  {
    "id": "blue-gray-knit-stripe-tee",
    "name": "Blue-gray textured stripe tee",
    "category": "Shirt",
    "image": "./garments/blue-gray-knit-stripe-tee.png",
    "fromPhoto": true
  }
];
const retiredItems = new Set(["gray-tee", "blue-hoodie", "charcoal-joggers", "black-shorts", "khaki-shorts", "vuori-kore-light-gray", "off-white-rib-crew-tee", "masters-blue-pullover", "navy-small-print-shirt", "black-pattern-trim-court-shorts"]);

const get = id => document.getElementById(id);
const startingElo = 1200;
const eloK = 32;

function eloChange(left, right, result) {
  const expected = 1 / (1 + 10 ** ((right - left) / 400));
  return eloK * (result - expected);
}

const storageKey = "dexter-closet-v1";
const api = "https://dexter-bain.onrender.com/api/closet/outfit";
if (sessionStorage.getItem("dexter-personal-unlocked") === "yes") {
  get("planner").hidden = false;
  start();
} else {
  get("locked").hidden = false;
}

function dateKey(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(value => String(value).padStart(2, "0")).join("-");
}

function start() {
  const initial = { items: [], ratings: {}, elo: {}, worn: {}, daily: {}, feedback: [] };
  function read() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storageKey)); }
    catch { saved = null; }
    const state = { ...structuredClone(initial), ...saved };
    state.items = state.items.filter(item => !retiredItems.has(item.id));
    state.daily = Object.fromEntries(Object.entries(state.daily).filter(([, ids]) =>
      !ids.some(id => retiredItems.has(id))));
    state.feedback = state.feedback.filter(entry => !entry.ids.some(id => retiredItems.has(id)));
    const existingIds = new Set(state.items.map(item => item.id));
    const existingNames = new Set(state.items.map(item => item.name.toLowerCase()));
    const newItems = wardrobe.filter(item =>
      !existingIds.has(item.id) && !existingNames.has(item.name.toLowerCase()));
    return { ...state, items: [...newItems, ...state.items] };
  }
  function update(change, message) {
    const next = read();
    change(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      get("status").textContent = message;
      return next;
    } catch {
      get("status").textContent = "Your browser could not save this change.";
      return null;
    }
  }
  function element(tag, content, className) {
    const node = document.createElement(tag);
    node.textContent = content ?? "";
    if (className) node.className = className;
    return node;
  }
  function ratingForm(label, current, onSave) {
    const form = element("form");
    const field = element("label", label);
    const input = element("input");
    Object.assign(input, { type: "number", min: 1, max: 100, step: 1, required: true, value: current ?? "" });
    field.append(input);
    form.append(field, element("button", "Save rating"));
    form.addEventListener("submit", event => {
      event.preventDefault();
      onSave(input.valueAsNumber);
    });
    return form;
  }
  function card(item) {
    const node = element("article", "", "card");
    const image = element("img");
    Object.assign(image, { src: item.image, alt: item.name, loading: "lazy", referrerPolicy: "no-referrer" });
    node.append(image, element("strong", item.name), element("small", item.category));
    if (item.fromPhoto) {
      node.append(element("small", "Recreated from your photo"));
    }
    if (item.source) {
      const source = element("a", item.approximate ? "Approximate match · Source" : "Product source");
      Object.assign(source, { href: item.source, target: "_blank", rel: "noreferrer" });
      node.append(source);
    }
    return node;
  }
  function eloOf(state, id) {
    return state.elo[id]?.rating ?? startingElo;
  }
  function preference(state, id) {
    if (!state.elo[id]?.matches) return state.ratings[id] ?? null;
    const rating = eloOf(state, id);
    return Math.max(1, Math.min(100, Math.round(60 + (rating - startingElo) / 4)));
  }
  function eloCategory(item) {
    return ["Pants", "Shorts"].includes(item.category) ? "Bottoms" : item.category;
  }
  function visibleItems(state) {
    const category = get("filter").value;
    return state.items.filter(item => !category || eloCategory(item) === category);
  }
  let previousPair;
  function renderMatch(message = "") {
    const state = read();
    const items = visibleItems(state);
    const target = get("match");
    const status = get("match-status");
    status.textContent = message;
    const pairs = [];
    for (const [index, left] of items.entries()) {
      for (const right of items.slice(index + 1)) {
        if (eloCategory(left) !== eloCategory(right)) continue;
        const key = [left.id, right.id].sort().join(":");
        const matches = (state.elo[left.id]?.matches ?? 0) + (state.elo[right.id]?.matches ?? 0);
        const gap = Math.abs(eloOf(state, left.id) - eloOf(state, right.id));
        pairs.push({ left, right, key, priority: matches * 100 + gap + Math.random() });
      }
    }
    pairs.sort((a, b) => a.priority - b.priority);
    const pair = pairs.find(option => option.key !== previousPair) ?? pairs[0];
    if (!pair) {
      target.replaceChildren(element("p", "You need two pieces in the same category to compare them."));
      return;
    }
    previousPair = pair.key;
    const { left, right } = pair;
    function vote(result) {
      const next = update(saved => {
        const leftElo = eloOf(saved, left.id);
        const rightElo = eloOf(saved, right.id);
        const change = eloChange(leftElo, rightElo, result);
        saved.elo[left.id] = { rating: leftElo + change, matches: (saved.elo[left.id]?.matches ?? 0) + 1 };
        saved.elo[right.id] = { rating: rightElo - change, matches: (saved.elo[right.id]?.matches ?? 0) + 1 };
      }, "");
      if (!next) {
        status.textContent = "Your browser could not save this vote.";
        return;
      }
      const outcome = result === 0.5 ? "Tie saved." : (result === 1 ? left.name : right.name) + " won.";
      renderCloset();
      renderMatch(outcome);
      get("match-heading").focus();
    }
    const grid = element("div", "", "grid matchup");
    for (const [item, result] of [[left, 1], [right, 0]]) {
      const node = card(item);
      const button = element("button", "Pick " + item.name);
      button.addEventListener("click", () => vote(result));
      node.append(element("span", Math.round(eloOf(state, item.id)) + " Elo"), button);
      grid.append(node);
    }
    const controls = element("div", "", "row");
    const tie = element("button", "Tie");
    tie.addEventListener("click", () => vote(0.5));
    const skip = element("button", "Skip");
    skip.disabled = pairs.length < 2;
    skip.addEventListener("click", () => {
      renderMatch("Matchup skipped.");
      get("match-heading").focus();
    });
    controls.append(tie, skip);
    target.replaceChildren(grid, controls);
  }
  function renderCloset() {
    const state = read();
    const items = visibleItems(state).sort((a, b) => eloOf(state, b.id) - eloOf(state, a.id));
    get("closet").replaceChildren(...items.map(item => {
      const node = card(item);
      const count = state.elo[item.id]?.matches ?? 0;
      node.append(element("span", Math.round(eloOf(state, item.id)) + " Elo"));
      node.append(element("small", count === 1 ? "1 matchup" : count + " matchups"));
      return node;
    }));
    if (!items.length) get("closet").append(element("p", "No items in this category."));
  }
  function eligible(state) {
    const recent = new Set(Array.from({ length: 7 }, (_, index) => dateKey(-index - 1)));
    return state.items.filter(item => !Object.entries(state.worn).some(([day, ids]) => recent.has(day) && ids.includes(item.id)));
  }
  function candidates(items, state) {
    const shirts = items.filter(item => item.category === "Shirt");
    const bottoms = items.filter(item => ["Shorts", "Pants"].includes(item.category));
    const layers = items.filter(item => item.category === "Hoodie");
    const options = [];
    for (const shirt of shirts.length ? shirts : [null]) {
      for (const bottom of bottoms.length ? bottoms : [null]) {
        for (const layer of [null, ...layers]) {
          const pieces = [shirt, bottom, layer].filter(Boolean);
          if (!pieces.length) continue;
          const ids = pieces.map(item => item.id);
          let score = pieces.reduce((sum, item) => sum + (preference(state, item.id) ?? 60), 0) / pieces.length;
          for (const feedback of state.feedback) {
            const overlap = feedback.ids.filter(id => ids.includes(id)).length;
            if (overlap >= 2) score += (feedback.rating - 55) * .16;
          }
          const recent = Object.values(state.daily).slice(-14);
          if (recent.some(idsUsed => idsUsed.length === ids.length && ids.every(id => idsUsed.includes(id)))) score -= 14;
          options.push({ ids, score: score + Math.random() * 18 });
        }
      }
    }
    return options.sort((a, b) => b.score - a.score).slice(0, 8);
  }
  async function recommend(options, state) {
    if (options.length < 2) return options[0]?.ids ?? [];
    const outfits = options.map(({ ids }) => ids.map(id => state.items.find(item => item.id === id)));
    const feedback = state.feedback.slice(-12).map(entry => ({
      rating: entry.rating,
      items: entry.ids.map(id => state.items.find(item => item.id === id)?.name).filter(Boolean)
    }));
    try {
      const response = await fetch(api, {
        method: "POST", headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          outfits: outfits.map(items => items.map(({ id, name, category }) => ({ name, category, rating: preference(state, id) }))),
          feedback
        })
      });
      if (response.ok) {
        const { index } = await response.json();
        if (Number.isInteger(index) && options[index]) return options[index].ids;
      }
    } catch { /* The rankings also work offline. */ }
    return options[0].ids;
  }
  let loading = false;
  const fitPhotoKey = "dexter-closet-fit-photo";
  function fitPreview(items) {
    const shirt = items.find(item => item.category === "Shirt");
    const hoodie = items.find(item => item.category === "Hoodie");
    const bottom = items.find(item => ["Shorts", "Pants"].includes(item.category));
    const sleeveless = !hoodie && /sonics-green.*jersey/.test(shirt?.id ?? "");
    const longSleeves = hoodie || ["car-logo-long-sleeve", "cream-henley-photo"].includes(shirt?.id);
    const figure = element("figure", "", "fit-preview");
    figure.setAttribute("aria-label", "Outfit preview wearing " + items.map(item => item.name).join(", "));
    const body = element("div", "", "fit-body");
    body.setAttribute("aria-hidden", "true");
    body.append(element("div", "", "fit-neck"));
    for (const side of ["left", "right"]) {
      body.append(element("div", "", "fit-arm fit-" + side));
      if (bottom) body.append(element("div", "", "fit-leg fit-" + side));
    }
    function place(item, position) {
      if (!item) return;
      const image = element("img", "", "fit-garment fit-" + position);
      Object.assign(image, { src: item.image, alt: "", referrerPolicy: "no-referrer" });
      body.append(image);
    }
    place(bottom, bottom?.category === "Pants" ? "pants" : "shorts");
    place(shirt, sleeveless ? "tank" : "shirt");
    place(hoodie, "hoodie");
    body.classList.toggle("fit-long-sleeves", Boolean(longSleeves));
    const head = element("img", "", "fit-head");
    head.alt = "";
    function showHead(src) {
      head.hidden = !src;
      if (src) head.src = src;
    }
    try { showHead(localStorage.getItem(fitPhotoKey)); }
    catch { showHead(null); }
    body.append(head);
    const label = element("label", "Choose a face photo");
    const input = element("input");
    Object.assign(input, { type: "file", accept: "image/jpeg,image/png,image/webp" });
    label.append(input);
    const status = element("p", head.hidden ? "No face photo is saved in this browser." : "", "muted");
    status.setAttribute("role", "status");

    const editor = element("fieldset", "", "fit-crop-editor");
    editor.hidden = true;
    editor.append(element("legend", "Adjust the face crop"));
    const addSlider = (title, min, max, value) => {
      const field = element("label", title);
      const slider = element("input");
      Object.assign(slider, { type: "range", min, max, value });
      slider.addEventListener("input", updateCrop);
      field.append(slider);
      editor.append(field);
      return slider;
    };
    const zoom = addSlider("Zoom", 100, 600, 100);
    const horizontal = addSlider("Left or right", 0, 100, 50);
    const vertical = addSlider("Up or down", 0, 100, 50);
    const save = element("button", "Save face");
    save.type = "button";
    editor.append(save);
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 280;
    let photo;
    let crop;
    let request = 0;

    function updateCrop() {
      if (!photo) return;
      const ratio = canvas.width / canvas.height;
      const height = Math.min(photo.naturalHeight, photo.naturalWidth / ratio) * 100 / Number(zoom.value);
      const width = height * ratio;
      const x = (photo.naturalWidth - width) * Number(horizontal.value) / 100;
      const y = (photo.naturalHeight - height) * Number(vertical.value) / 100;
      canvas.getContext("2d").drawImage(photo, x, y, width, height, 0, 0, canvas.width, canvas.height);
      crop = canvas.toDataURL("image/jpeg", 0.9);
      showHead(crop);
    }
    let drag;
    head.draggable = false;
    head.addEventListener("pointerdown", event => {
      if (!photo || event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY,
        horizontal: Number(horizontal.value), vertical: Number(vertical.value) };
      head.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    head.addEventListener("pointermove", event => {
      if (!drag || drag.id !== event.pointerId) return;
      const clamp = value => Math.max(0, Math.min(100, value));
      horizontal.value = clamp(drag.horizontal - (event.clientX - drag.x) * 1.2);
      vertical.value = clamp(drag.vertical - (event.clientY - drag.y) * 1.2);
      updateCrop();
    });
    head.addEventListener("lostpointercapture", () => { drag = null; });

    function choosePhoto(file) {
      if (!file) return;
      const id = ++request;
      const candidate = new Image();
      const url = URL.createObjectURL(file);
      candidate.addEventListener("error", () => {
        URL.revokeObjectURL(url);
        if (id === request) status.textContent = "Choose a JPG, PNG, or WebP photo.";
      });
      candidate.addEventListener("load", () => {
        URL.revokeObjectURL(url);
        if (id !== request) return;
        photo = candidate;
        zoom.value = 100;
        horizontal.value = vertical.value = 50;
        editor.hidden = false;
        head.classList.add("fit-head-editable");
        updateCrop();
        status.textContent = "Drag your face in the preview or use the sliders to line it up.";
      });
      candidate.src = url;
    }
    input.addEventListener("change", () => choosePhoto(input.files[0]));
    const paste = element("input");
    Object.assign(paste, { type: "text", placeholder: "Paste a copied photo" });
    paste.setAttribute("aria-label", "Paste a copied photo");
    paste.addEventListener("paste", event => {
      const file = [...event.clipboardData.files].find(item => item.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      choosePhoto(file);
    });
    save.addEventListener("click", () => {
      if (!crop) return;
      try {
        localStorage.setItem(fitPhotoKey, crop);
        status.textContent = "Face saved in this browser.";
      } catch {
        status.textContent = "Face is visible until you reload.";
      }
    });
    const remove = element("button", "Remove head photo");
    remove.type = "button";
    remove.addEventListener("click", () => {
      ++request;
      photo = crop = null;
      editor.hidden = true;
      head.classList.remove("fit-head-editable");
      try { localStorage.removeItem(fitPhotoKey); }
      catch { /* The current preview can still be cleared. */ }
      input.value = "";
      showHead(null);
      status.textContent = "No face photo is saved in this browser.";
    });
    figure.append(body, element("figcaption", "Approximate fit preview"), label, paste, editor, remove, status);
    return figure;
  }

  async function renderDaily() {
    const day = dateKey();
    get("date").textContent = new Intl.DateTimeFormat(undefined, { dateStyle: "full" }).format(new Date());
    const state = read();
    const target = get("daily");
    const available = eligible(state);
    if (!state.daily[day] && available.length && !loading) {
      loading = true;
      target.replaceChildren(element("p", "Finding today’s outfit…"));
      const ids = await recommend(candidates(available, state), state);
      loading = false;
      if (day !== dateKey()) return renderDaily();
      if (!update(next => {
        const allowed = eligible(next);
        if (ids.every(id => allowed.some(item => item.id === id))) next.daily[day] ??= ids;
      }, "")) {
        target.replaceChildren(element("p", "Today’s outfit could not be saved."));
        return;
      }
      return renderDaily();
    }
    if (loading) return;
    const items = (state.daily[day] ?? []).map(id => state.items.find(item => item.id === id)).filter(Boolean);
    target.replaceChildren();
    if (!items.length) {
      target.append(element("p", state.items.length ? "Every item is on its seven-day cooldown." : "Add clothes to get your first suggestion."));
      return;
    }
    const missing = [];
    if (!items.some(item => item.category === "Shirt")) missing.push("a shirt");
    if (!items.some(item => ["Shorts", "Pants"].includes(item.category))) missing.push("pants or shorts");
    if (missing.length) target.append(element("p", "No eligible " + missing.join(" or ") + " for this outfit."));
    const grid = element("div", "", "grid");
    grid.append(...items.map(card));
    const form = element("form");
    const group = element("fieldset");
    group.append(element("legend", "Which pieces did you wear?"));
    const boxes = items.map(item => {
      const label = element("label");
      const box = element("input");
      Object.assign(box, { type: "checkbox", value: item.id, checked: (state.worn[day] ?? []).includes(item.id) });
      label.append(box, item.name);
      group.append(label);
      return box;
    });
    form.append(group, element("button", "Mark as Worn"));
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (dateKey() !== day) return renderDaily();
      const ids = boxes.filter(box => box.checked).map(box => box.value);
      update(next => {
        const otherItems = (next.worn[day] ?? []).filter(id => !items.some(item => item.id === id));
        next.worn[day] = [...new Set([...otherItems, ...ids])];
      }, ids.length ? "Wear history saved." : "No pieces logged for this outfit.");
    });
    target.append(fitPreview(items), grid, form);
  }
  let lastPractice = [];
  get("practice-button").addEventListener("click", () => {
    const state = read();
    const target = get("practice");
    if (!state.items.some(item => item.category === "Shirt") ||
        !state.items.some(item => ["Shorts", "Pants"].includes(item.category))) {
      target.replaceChildren(element("p", "Add at least one shirt and one pair of pants or shorts."));
      return;
    }
    const options = candidates(state.items, state);
    const ids = (options.find(option => option.ids.join() !== lastPractice.join()) ?? options[0]).ids;
    lastPractice = ids;
    const grid = element("div", "", "grid");
    grid.append(...ids.map(id => card(state.items.find(item => item.id === id))));
    const form = ratingForm("Outfit rating (1–100)", null, rating => {
      if (update(next => { next.feedback.push({ ids, rating }); }, "Practice rating saved.")) {
        form.replaceWith(element("p", "Saved " + rating + " / 100. Generate another outfit to keep training."));
      }
    });
    target.replaceChildren(grid, form);
  });
  get("add").addEventListener("submit", event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = fields.get("name").trim();
    const category = fields.get("category");
    const source = new URL(fields.get("source"));
    const image = new URL(fields.get("image"));
    if (!name || ![source, image].every(url => url.protocol === "https:")) {
      get("status").textContent = "Enter a name and HTTPS links for the product and image.";
      return;
    }
    if (read().items.some(item => item.category === category && item.name.toLowerCase() === name.toLowerCase())) {
      get("status").textContent = "That item is already in your closet.";
      return;
    }
    if (update(next => {
      next.items.push({ id: crypto.randomUUID(), name, category, source: source.href, image: image.href, approximate: fields.has("approximate") });
    }, "Clothing item added.")) {
      event.currentTarget.reset();
      renderCloset();
      renderMatch();
      renderDaily();
    }
  });
  get("filter").addEventListener("change", () => { renderCloset(); renderMatch(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renderDaily(); });
  renderCloset();
  renderMatch();
  renderDaily();
}
