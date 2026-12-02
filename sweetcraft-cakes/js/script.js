const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".primary-navigation");

function setMenuOpen(isOpen) {
  menuButton.setAttribute("aria-expanded", String(isOpen));
  menuButton.setAttribute("aria-label", isOpen ? "Close navigation menu" : "Open navigation menu");
  navigation.classList.toggle("is-open", isOpen);
}

menuButton.addEventListener("click", () => {
  setMenuOpen(menuButton.getAttribute("aria-expanded") !== "true");
});

navigation.addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    setMenuOpen(false);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuButton.getAttribute("aria-expanded") === "true") {
    setMenuOpen(false);
    menuButton.focus();
  }
});

const STORAGE_KEY = "sweetcraft-cake-design";
const DEFAULT_STATE = {
  shape: "round",
  size: "medium",
  flavor: "vanilla",
  frosting: "white",
  filling: "vanilla",
  tiers: 1,
  message: "",
  toppings: []
};

const toppingCatalog = [
  { id: "strawberry", name: "Strawberry", category: "fruits", image: "strawberry.svg", price: 1.25 },
  { id: "blueberry", name: "Blueberry", category: "fruits", image: "blueberry.svg", price: 0.75 },
  { id: "cherry", name: "Cherry", category: "fruits", image: "cherry.svg", price: 1 },
  { id: "raspberry", name: "Raspberry", category: "fruits", image: "raspberry.svg", price: 1.1 },
  { id: "chocolateCurl", name: "Choc curls", category: "chocolates", image: "chocolate-curl.svg", defaultScale: 75, price: 1.1 },
  { id: "chocolatePiece", name: "Choc chunk", category: "chocolates", image: "chocolate-piece.svg", defaultScale: 70, price: 1.35 },
  { id: "creamSwirl", name: "Cream swirl", category: "cream", image: "cream-swirl.svg", price: 0.9 },
  { id: "creamRosette", name: "Rosette", category: "cream", image: "cream-swirl.svg", price: 1.1 },
  { id: "macaron", name: "Macaron", category: "candies", image: "macaron.svg", price: 1.5 },
  { id: "bonbon", name: "Bonbon", category: "candies", image: "candy.svg", price: 1.2 },
  { id: "sugarPearls", name: "Sugar pearls", category: "candies", image: "sugar-pearls.svg", price: 0.8 },
  { id: "blossom", name: "Blossom", category: "flowers", image: "flower.svg", price: 1.4 },
  { id: "rose", name: "Rose", category: "flowers", image: "rose-petal.svg", price: 1.6 },
  { id: "confetti", name: "Confetti", category: "sprinkles", image: "sprinkle-confetti.svg", price: 0.65 },
  { id: "rainbowSprinkles", name: "Rainbow", category: "sprinkles", image: "sprinkle-confetti.svg", price: 0.8 }
];

const labels = {
  shape: { round: "Round", square: "Square", heart: "Heart" },
  size: { small: "Small", medium: "Medium", large: "Large" },
  flavor: {
    chocolate: "Chocolate",
    vanilla: "Vanilla",
    strawberry: "Strawberry",
    redVelvet: "Red Velvet",
    blackForest: "Black Forest"
  },
  frosting: {
    white: "Vanilla bean buttercream",
    pink: "Strawberry pink buttercream",
    chocolate: "Chocolate buttercream",
    cream: "Honey cream buttercream",
    lavender: "Lavender buttercream"
  },
  filling: {
    vanilla: "Vanilla cream",
    chocolate: "Chocolate ganache",
    strawberry: "Strawberry preserve",
    raspberry: "Raspberry compote",
    caramel: "Salted caramel"
  }
};

const basePrices = { small: 32, medium: 44, large: 62 };
const flavorPrices = { chocolate: 3, vanilla: 0, strawberry: 4, redVelvet: 5, blackForest: 6 };
const frostingPrices = { white: 0, pink: 3, chocolate: 4, cream: 2, lavender: 4 };
const fillingPrices = { vanilla: 0, chocolate: 3, strawberry: 3, raspberry: 4, caramel: 3 };
const tierPrices = { 1: 0, 2: 18, 3: 34 };
const DELIVERY_CHARGE = 7.5;
const CART_STORAGE_KEY = "sweetcraft-cart";
const CUSTOMER_TOKEN_KEY = "sweetcraft-customer-token";

const cake = document.querySelector("#cake");
const cakeTop = document.querySelector("#cake-top");
const stage = document.querySelector("#cake-stage");
const decorationLayer = document.querySelector("#decoration-layer");
const toppingGrid = document.querySelector("#topping-grid");
const selectedName = document.querySelector("#selected-name");
const sizeInput = document.querySelector("#topping-size");
const sizeOutput = document.querySelector("#size-output");
const removeButton = document.querySelector("#remove-topping");
const rotateLeftButton = document.querySelector("#rotate-left");
const rotateRightButton = document.querySelector("#rotate-right");
const undoButton = document.querySelector("#undo-button");
const redoButton = document.querySelector("#redo-button");
const saveStatus = document.querySelector("#save-status");

let state = copyState(DEFAULT_STATE);
let selectedDecorationId = null;
let selectedToppingType = null;
let activeCategory = "fruits";
let undoStack = [];
let redoStack = [];
let activePointerAction = null;
let rangeStartState = null;
let decorationSequence = 0;
let messageStartState = null;

function copyState(value) {
  return JSON.parse(JSON.stringify(value));
}

function getToppingType(typeId) {
  return toppingCatalog.find((item) => item.id === typeId);
}

function setToppingImage(image, topping) {
  image.src = `assets/${topping.image}`;
}

function getSelectedDecoration() {
  return state.toppings.find((item) => item.id === selectedDecorationId);
}

function isValidSavedState(value) {
  const allowedShapes = Object.keys(labels.shape);
  const allowedSizes = Object.keys(labels.size);
  const allowedFlavors = Object.keys(labels.flavor);
  const allowedFrostings = Object.keys(labels.frosting);

  return Boolean(
    value &&
    allowedShapes.includes(value.shape) &&
    allowedSizes.includes(value.size) &&
    allowedFlavors.includes(value.flavor) &&
    allowedFrostings.includes(value.frosting) &&
    (value.filling === undefined || Object.hasOwn(labels.filling, value.filling)) &&
    (value.tiers === undefined || [1, 2, 3].includes(value.tiers)) &&
    (value.message === undefined || (typeof value.message === "string" && value.message.length <= 40)) &&
    Array.isArray(value.toppings) &&
    value.toppings.every((item) =>
      item &&
      typeof item.id === "string" &&
      getToppingType(item.type) &&
      Number.isFinite(item.x) && item.x >= 0 && item.x <= 100 &&
      Number.isFinite(item.y) && item.y >= 0 && item.y <= 100 &&
      Number.isFinite(item.rotation) &&
      Number.isFinite(item.scale) && item.scale >= 60 && item.scale <= 160
    )
  );
}

function loadSavedDesign() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return;

    const parsed = JSON.parse(saved);
    if (!isValidSavedState(parsed)) {
      saveStatus.textContent = "Your saved design could not be restored because its data is incomplete.";
      return;
    }

    state = { ...copyState(DEFAULT_STATE), ...parsed };
    decorationSequence = state.toppings.length;
    saveStatus.textContent = "Your saved cake design is back.";
  } catch (error) {
    saveStatus.textContent = "We couldn't access your saved design in this browser.";
  }
}

function recordHistory(snapshot) {
  undoStack.push(copyState(snapshot || state));
  if (undoStack.length > 50) undoStack.shift();
  redoStack = [];
  updateHistoryButtons();
}

function updateHistoryButtons() {
  undoButton.disabled = undoStack.length === 0;
  redoButton.disabled = redoStack.length === 0;
}

function setSelectedDecoration(id) {
  selectedDecorationId = id;
  const selected = getSelectedDecoration();
  selectedName.textContent = selected ? getToppingType(selected.type).name : "Nothing selected";
  sizeInput.disabled = !selected;
  removeButton.disabled = !selected;
  rotateLeftButton.disabled = !selected;
  rotateRightButton.disabled = !selected;

  if (selected) {
    sizeInput.value = String(selected.scale);
    sizeOutput.value = `${selected.scale}%`;
    sizeOutput.textContent = `${selected.scale}%`;
  } else {
    sizeOutput.value = "100%";
    sizeOutput.textContent = "100%";
  }

  decorationLayer.querySelectorAll(".decoration-item").forEach((button) => {
    const isSelected = button.dataset.decorationId === selectedDecorationId;
    button.classList.toggle("is-selected", isSelected);
    button.setAttribute("aria-pressed", String(isSelected));
  });
  updateToppingCardSelection();
}

function updateToppingCardSelection() {
  toppingGrid.querySelectorAll(".topping-card").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.type === selectedToppingType);
  });
}

function renderToppingCollection() {
  toppingGrid.replaceChildren();
  toppingCatalog.filter((item) => item.category === activeCategory).forEach((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "topping-card";
    button.dataset.type = item.id;
    button.setAttribute("aria-label", `${item.name}, $${item.price.toFixed(2)} each. Drag to cake or select to tap-place.`);

    const image = document.createElement("img");
    setToppingImage(image, item);
    image.alt = "";
    image.draggable = false;

    const name = document.createElement("span");
    name.textContent = item.name;
    const price = document.createElement("span");
    price.className = "topping-price";
    price.textContent = `+$${item.price.toFixed(2)}`;

    button.append(image, name, price);
    toppingGrid.append(button);
  });
  updateToppingCardSelection();
}

function renderDecoration(item) {
  const topping = getToppingType(item.type);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "decoration-item";
  button.dataset.decorationId = item.id;
  button.style.left = `${item.x}%`;
  button.style.top = `${item.y}%`;
  button.style.width = `${18 * item.scale / 100}%`;
  button.style.transform = `translate(-50%, -50%) rotate(${item.rotation}deg)`;
  button.setAttribute("aria-label", `${topping.name} decoration. Use arrow keys to move; Delete to remove.`);
  button.setAttribute("aria-pressed", String(item.id === selectedDecorationId));
  button.classList.toggle("is-selected", item.id === selectedDecorationId);

  const image = document.createElement("img");
  setToppingImage(image, topping);
  image.alt = "";
  image.draggable = false;
  button.append(image);
  decorationLayer.append(button);
}

function calculatePrice() {
  const base = basePrices[state.size] + flavorPrices[state.flavor] + frostingPrices[state.frosting] +
    fillingPrices[state.filling] + tierPrices[state.tiers] + (state.message ? 3 : 0);
  const toppings = state.toppings.reduce((total, item) => total + getToppingType(item.type).price, 0);
  return base + toppings;
}

function updateSummary() {
  const counts = new Map();
  state.toppings.forEach((item) => {
    const topping = getToppingType(item.type);
    counts.set(topping.name, (counts.get(topping.name) || 0) + 1);
  });

  const toppingText = counts.size
    ? Array.from(counts, ([name, quantity]) => `${name} × ${quantity}`).join(", ")
    : "No toppings yet — let’s change that!";
  document.querySelector("#topping-summary").textContent = toppingText;

  const cakeText = `A ${labels.size[state.size].toLowerCase()} ${labels.flavor[state.flavor].toLowerCase()} cake`;
  document.querySelector("#summary-text").textContent = state.toppings.length
    ? `${cakeText} · ${state.toppings.length} ${state.toppings.length === 1 ? "decoration" : "decorations"}`
    : `${cakeText} · no toppings yet`;
}

function render() {
  cake.dataset.shape = state.shape;
  cake.dataset.flavor = state.flavor;
  cake.dataset.frosting = state.frosting;
  cake.dataset.size = state.size;
  cake.dataset.tiers = String(state.tiers);
  cake.dataset.filling = state.filling;
  document.querySelector("#cake-size").value = state.size;
  document.querySelector("#cake-flavor").value = state.flavor;
  document.querySelector("#cake-filling").value = state.filling;
  document.querySelector("#cake-tiers").value = String(state.tiers);
  document.querySelector("#cake-message").value = state.message;
  document.querySelector("#cake-message-preview").textContent = state.message;
  document.querySelector("#frosting-name").textContent = labels.frosting[state.frosting];

  document.querySelectorAll("[data-option]").forEach((button) => {
    const active = state[button.dataset.option] === button.dataset.value;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  decorationLayer.replaceChildren();
  state.toppings.forEach(renderDecoration);
  setSelectedDecoration(selectedDecorationId);
  document.querySelector("#total-price").textContent = `$${calculatePrice().toFixed(2)}`;
  updateSummary();
  updateHistoryButtons();
}

function placeTopping(type, clientX, clientY) {
  const bounds = cakeTop.getBoundingClientRect();
  const withinCake = clientX >= bounds.left && clientX <= bounds.right &&
    clientY >= bounds.top && clientY <= bounds.bottom;
  const x = withinCake ? ((clientX - bounds.left) / bounds.width) * 100 : 50;
  const y = withinCake ? ((clientY - bounds.top) / bounds.height) * 100 : 50;
  const before = copyState(state);
  const item = {
    id: `decoration-${Date.now()}-${decorationSequence++}`,
    type,
    x: Math.max(7, Math.min(93, x)),
    y: Math.max(7, Math.min(93, y)),
    rotation: 0,
    scale: getToppingType(type).defaultScale || 100
  };

  state.toppings.push(item);
  recordHistory(before);
  selectedToppingType = type;
  selectedDecorationId = item.id;
  render();
}

function getCoordinates(event) {
  return { x: event.clientX, y: event.clientY };
}

function updateDragGhost(action, clientX, clientY) {
  const stageBounds = stage.getBoundingClientRect();
  if (!action.ghost) {
    action.ghost = document.createElement("img");
    action.ghost.className = "drag-ghost";
    setToppingImage(action.ghost, getToppingType(action.type));
    action.ghost.alt = "";
    action.ghost.draggable = false;
    stage.append(action.ghost);
  }
  action.ghost.style.left = `${clientX - stageBounds.left}px`;
  action.ghost.style.top = `${clientY - stageBounds.top}px`;
  const topBounds = cakeTop.getBoundingClientRect();
  stage.classList.toggle(
    "is-dragging",
    clientX >= topBounds.left && clientX <= topBounds.right &&
      clientY >= topBounds.top && clientY <= topBounds.bottom
  );
}

function finishPointerAction(event, cancelled) {
  if (!activePointerAction || event.pointerId !== activePointerAction.pointerId) return;
  const action = activePointerAction;
  activePointerAction = null;
  stage.classList.remove("is-dragging");

  if (action.ghost) action.ghost.remove();

  if (action.kind === "palette") {
    if (action.moved && !cancelled) {
      const topBounds = cakeTop.getBoundingClientRect();
      if (
        event.clientX >= topBounds.left && event.clientX <= topBounds.right &&
        event.clientY >= topBounds.top && event.clientY <= topBounds.bottom
      ) {
        placeTopping(action.type, event.clientX, event.clientY);
      } else {
        selectedToppingType = action.type;
        updateToppingCardSelection();
      }
    } else {
      selectedToppingType = action.type;
      updateToppingCardSelection();
      document.querySelector("#preview-hint").textContent =
        `${getToppingType(action.type).name} selected — tap the cake to place it, or drag it over.`;
    }
    return;
  }

  if (action.kind === "decoration" && action.moved) {
    if (cancelled) {
      state = action.before;
    } else {
      recordHistory(action.before);
    }
    render();
  }
}

function startPalettePointer(event, button) {
  if (event.button !== undefined && event.button !== 0) return;
  event.preventDefault();
  const { x, y } = getCoordinates(event);
  activePointerAction = {
    kind: "palette",
    pointerId: event.pointerId,
    type: button.dataset.type,
    startX: x,
    startY: y,
    moved: false,
    ghost: null
  };
  button.setPointerCapture(event.pointerId);
}

function startDecorationPointer(event, button) {
  if (event.button !== undefined && event.button !== 0) return;
  event.preventDefault();
  const item = state.toppings.find((decoration) => decoration.id === button.dataset.decorationId);
  if (!item) return;

  setSelectedDecoration(item.id);
  const { x, y } = getCoordinates(event);
  activePointerAction = {
    kind: "decoration",
    pointerId: event.pointerId,
    id: item.id,
    startX: x,
    startY: y,
    initialX: item.x,
    initialY: item.y,
    before: copyState(state),
    moved: false,
    target: button
  };
  button.setPointerCapture(event.pointerId);
}

function moveActivePointer(event) {
  const action = activePointerAction;
  if (!action || event.pointerId !== action.pointerId) return;

  const deltaX = event.clientX - action.startX;
  const deltaY = event.clientY - action.startY;
  if (!action.moved && Math.hypot(deltaX, deltaY) > 7) {
    action.moved = true;
    if (action.kind === "palette") stage.classList.add("is-dragging");
  }
  if (!action.moved) return;

  if (action.kind === "palette") {
    updateDragGhost(action, event.clientX, event.clientY);
    return;
  }

  const item = state.toppings.find((decoration) => decoration.id === action.id);
  if (!item) return;
  const bounds = decorationLayer.getBoundingClientRect();
  item.x = Math.max(5, Math.min(95, action.initialX + (deltaX / bounds.width) * 100));
  item.y = Math.max(5, Math.min(95, action.initialY + (deltaY / bounds.height) * 100));
  action.target.style.left = `${item.x}%`;
  action.target.style.top = `${item.y}%`;
}

function addDecorationByKeyboard(type) {
  const bounds = cakeTop.getBoundingClientRect();
  placeTopping(type, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
}

function updateSelectedScale(value) {
  const selected = getSelectedDecoration();
  if (!selected) return;
  selected.scale = Number(value);
  sizeOutput.value = `${selected.scale}%`;
  sizeOutput.textContent = `${selected.scale}%`;
  const button = decorationLayer.querySelector(`[data-decoration-id="${selected.id}"]`);
  if (button) button.style.width = `${18 * selected.scale / 100}%`;
  document.querySelector("#total-price").textContent = `$${calculatePrice().toFixed(2)}`;
}

function getCustomerToken() {
  let token = localStorage.getItem(CUSTOMER_TOKEN_KEY);
  if (!token) {
    if (!window.crypto || !window.crypto.getRandomValues) {
      throw new Error("Secure order history is unavailable in this browser.");
    }
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(CUSTOMER_TOKEN_KEY, token);
  }
  return token;
}

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]");
    if (Array.isArray(saved) && saved.every((item) =>
      item && typeof item.id === "string" && isValidSavedState(item.design) &&
      Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 50
    )) return saved;
  } catch (error) {
    saveStatus.textContent = "We couldn't restore your cart from this browser.";
  }
  return [];
}

let cart = loadCart();

function saveCart() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch (error) {
    document.querySelector("#checkout-status").textContent =
      "Your cart could not be saved in this browser. Check its storage settings.";
  }
  renderCart();
}

function createCakeThumbnail(design) {
  const stageElement = document.createElement("div");
  stageElement.className = "mini-cake-stage";
  const miniCake = document.createElement("div");
  miniCake.className = "cake mini-cake";
  miniCake.dataset.shape = design.shape;
  miniCake.dataset.flavor = design.flavor;
  miniCake.dataset.frosting = design.frosting;
  miniCake.dataset.filling = design.filling || "vanilla";
  miniCake.dataset.tiers = String(design.tiers || 1);
  const body = document.createElement("div");
  body.className = "cake-body";
  const filling = document.createElement("span");
  filling.className = "cake-filling-line";
  body.append(filling);
  const extraTier = document.createElement("div");
  extraTier.className = "extra-tier extra-tier-middle";
  const extraTierTop = document.createElement("div");
  extraTierTop.className = "extra-tier extra-tier-top";
  const top = document.createElement("div");
  top.className = "cake-top";
  const layer = document.createElement("div");
  layer.className = "decoration-layer";
  design.toppings.forEach((item) => {
    const topping = getToppingType(item.type);
    if (!topping) return;
    const image = document.createElement("img");
    setToppingImage(image, topping);
    image.alt = "";
    image.style.left = `${item.x}%`;
    image.style.top = `${item.y}%`;
    image.style.width = `${18 * item.scale / 100}%`;
    image.style.transform = `translate(-50%, -50%) rotate(${item.rotation}deg)`;
    layer.append(image);
  });
  top.append(layer);
  miniCake.append(body, extraTier, extraTierTop, top);
  stageElement.append(miniCake);
  return stageElement;
}

function getDesignSummary(design) {
  const toppingNames = design.toppings.map((item) => getToppingType(item.type)?.name).filter(Boolean);
  const filling = labels.filling[design.filling] || labels.filling.vanilla;
  return `${labels.size[design.size]} ${labels.flavor[design.flavor]} · ${filling} · ${design.tiers || 1} tier${design.tiers === 1 ? "" : "s"}${toppingNames.length ? ` · ${toppingNames.join(", ")}` : ""}${design.message ? ` · “${design.message}”` : ""}`;
}

function renderCart() {
  const itemsContainer = document.querySelector("#cart-items");
  const emptyMessage = document.querySelector("#cart-empty");
  itemsContainer.replaceChildren();
  emptyMessage.hidden = cart.length > 0;
  document.querySelector("#cart-count").textContent = String(
    cart.reduce((total, item) => total + item.quantity, 0)
  );
  let subtotal = 0;

  cart.forEach((item) => {
    const price = calculateDesignPrice(item.design);
    subtotal += price * item.quantity;
    const card = document.createElement("article");
    card.className = "cart-card";
    card.append(createCakeThumbnail(item.design));
    const details = document.createElement("div");
    details.className = "cart-card-details";
    const title = document.createElement("h3");
    title.textContent = `${labels.size[item.design.size]} ${labels.flavor[item.design.flavor]} cake`;
    const description = document.createElement("p");
    description.textContent = getDesignSummary(item.design);
    const controls = document.createElement("div");
    controls.className = "cart-item-controls";
    const quantity = document.createElement("label");
    quantity.textContent = "Qty ";
    const quantityInput = document.createElement("input");
    quantityInput.type = "number";
    quantityInput.min = "1";
    quantityInput.max = "50";
    quantityInput.value = String(item.quantity);
    quantityInput.dataset.cartAction = "quantity";
    quantityInput.dataset.cartId = item.id;
    quantityInput.setAttribute("aria-label", `Quantity for ${title.textContent}`);
    quantity.append(quantityInput);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "text-button";
    remove.dataset.cartAction = "remove";
    remove.dataset.cartId = item.id;
    remove.textContent = "Remove";
    controls.append(quantity, remove);
    details.append(title, description, controls);
    const itemPrice = document.createElement("strong");
    itemPrice.className = "cart-item-price";
    itemPrice.textContent = `$${(price * item.quantity).toFixed(2)}`;
    card.append(details, itemPrice);
    itemsContainer.append(card);
  });
  updateCartTotals(subtotal);
}

function updateCartTotals(subtotal) {
  document.querySelector("#cart-count").textContent = String(
    cart.reduce((total, item) => total + item.quantity, 0)
  );
  document.querySelector("#cart-subtotal").textContent = `$${subtotal.toFixed(2)}`;
  document.querySelector("#delivery-charge").textContent = cart.length ? `$${DELIVERY_CHARGE.toFixed(2)}` : "$0.00";
  document.querySelector("#checkout-total").textContent =
    `$${(subtotal + (cart.length ? DELIVERY_CHARGE : 0)).toFixed(2)}`;
  const checkoutSummary = document.querySelector("#checkout-summary");
  checkoutSummary.replaceChildren();
  cart.forEach((item) => {
    const row = document.createElement("p");
    row.className = "summary-item";
    row.textContent = `${item.quantity} × ${labels.size[item.design.size]} ${labels.flavor[item.design.flavor]} cake`;
    const price = document.createElement("strong");
    price.textContent = `$${(calculateDesignPrice(item.design) * item.quantity).toFixed(2)}`;
    row.append(price);
    checkoutSummary.append(row);
  });
  document.querySelector("#checkout-link").setAttribute("aria-disabled", String(!cart.length));
}

function calculateDesignPrice(design) {
  const base = basePrices[design.size] + flavorPrices[design.flavor] + frostingPrices[design.frosting] +
    fillingPrices[design.filling || "vanilla"] + tierPrices[design.tiers || 1] + (design.message ? 3 : 0);
  return base + design.toppings.reduce((total, item) =>
    total + (getToppingType(item.type)?.price || 0), 0);
}

async function apiRequest(path, options) {
  const response = await fetch(path, options);
  let body;
  try {
    body = await response.json();
  } catch (error) {
    throw new Error("The shop server returned an invalid response.");
  }
  if (!response.ok) {
    const error = new Error(body.error || `The shop server responded with ${response.status}.`);
    error.orderId = body.orderId;
    throw error;
  }
  return body;
}

function renderOrderCards(container, orders, isAdmin) {
  container.replaceChildren();
  if (!orders.length) {
    const empty = document.createElement("p");
    empty.className = "empty-message";
    empty.textContent = "No orders to show yet.";
    container.append(empty);
    return;
  }
  orders.forEach((order) => {
    const card = document.createElement("article");
    card.className = "order-card";
    const heading = document.createElement("h3");
    heading.textContent = `${order.id} · ${order.status.replace(/_/g, " ")}`;
    const meta = document.createElement("p");
    meta.textContent = `${order.customer.name} · ${order.items.length} cake${order.items.length === 1 ? "" : "s"} · ${order.paymentMethod.toUpperCase()} (${order.paymentStatus}) · $${order.total.toFixed(2)}`;
    const delivery = document.createElement("p");
    delivery.textContent = `Delivery: ${order.delivery.date} ${order.delivery.time} · ${order.delivery.address}`;
    card.append(heading, meta, delivery);
    order.items.forEach((item) => {
      const design = document.createElement("p");
      design.className = "order-design-summary";
      design.textContent = `${item.quantity} × ${getDesignSummary(item.design)} · $${item.unitPrice.toFixed(2)} each`;
      card.append(design);
    });
    if (isAdmin) {
      const status = document.createElement("select");
      status.setAttribute("aria-label", `Update status for ${order.id}`);
      ["pending", "confirmed", "preparing", "ready", "out_for_delivery", "delivered", "cancelled"].forEach((value) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value.replace(/_/g, " ");
        option.selected = value === order.status;
        status.append(option);
      });
      status.addEventListener("change", async () => {
        try {
          await apiRequest(`/api/admin/orders/${encodeURIComponent(order.id)}`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${document.querySelector("#admin-key").value}`
            },
            body: JSON.stringify({ status: status.value })
          });
        } catch (error) {
          document.querySelector("#admin-orders").textContent = error.message;
          status.value = order.status;
        }
      });
      card.append(status);
    }
    container.append(card);
  });
}

async function loadOrderHistory() {
  const container = document.querySelector("#order-history");
  try {
    const token = localStorage.getItem(CUSTOMER_TOKEN_KEY);
    if (!token) return;
    const result = await apiRequest("/api/orders/mine", {
      headers: { "X-Customer-Token": token }
    });
    renderOrderCards(container, result.orders, false);
  } catch (error) {
    container.textContent = `Order history is unavailable: ${error.message}`;
  }
}

function showConfirmation(order, message) {
  document.querySelector("#order-confirmation").hidden = false;
  document.querySelector("#confirmation-message").textContent =
    `${message} Order ${order.id} — ${order.status.replace(/_/g, " ")}. Total: $${order.total.toFixed(2)}.`;
  window.history.replaceState({}, "", `${window.location.pathname}?order=${encodeURIComponent(order.id)}`);
  document.querySelector("#order-confirmation").scrollIntoView({ behavior: "smooth", block: "center" });
}

async function handleOrderConfirmation() {
  const params = new URLSearchParams(window.location.search);
  const orderId = params.get("order");
  if (!orderId || params.has("payment")) return;
  try {
    const token = localStorage.getItem(CUSTOMER_TOKEN_KEY);
    if (!token) return;
    const result = await apiRequest("/api/orders/mine", {
      headers: { "X-Customer-Token": token }
    });
    const order = result.orders.find((item) => item.id === orderId);
    if (order) {
      const message = order.paymentStatus === "paid"
        ? "Your payment was verified by the provider."
        : "Your order is saved. Cash on delivery is due when your cake arrives.";
      document.querySelector("#order-confirmation").hidden = false;
      document.querySelector("#confirmation-message").textContent =
        `${message} Order ${order.id} — ${order.status.replace(/_/g, " ")}. Total: $${order.total.toFixed(2)}.`;
      document.querySelector("#order-confirmation").scrollIntoView({ block: "center" });
    }
  } catch (error) {
    document.querySelector("#checkout-status").textContent =
      `The saved order confirmation could not be loaded: ${error.message}`;
  }
}

async function handlePaymentReturn() {
  const params = new URLSearchParams(window.location.search);
  const provider = params.get("payment");
  const orderId = params.get("orderId");
  if (!provider || !orderId) return;
  const status = document.querySelector("#checkout-status");
  let verified = false;
  status.textContent = "Checking payment directly with the payment provider…";
  try {
    const result = await apiRequest("/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, provider })
    });
    verified = result.verified;
    status.textContent = result.verified
      ? "Payment verified by the provider."
      : `Payment is not confirmed (${result.paymentStatus}). No successful payment has been recorded.`;
    if (result.verified) showConfirmation(result.order, "Your payment was verified.");
    await loadOrderHistory();
  } catch (error) {
    status.textContent = `Payment verification failed: ${error.message}. Your order has not been marked paid.`;
  }
  if (verified) {
    window.history.replaceState({}, "", `${window.location.pathname}?order=${encodeURIComponent(orderId)}`);
  } else {
    window.history.replaceState({}, "", window.location.pathname);
    status.scrollIntoView({ block: "center" });
  }
}

loadSavedDesign();
renderToppingCollection();
render();
renderCart();
loadOrderHistory();
handlePaymentReturn();
handleOrderConfirmation();
document.querySelector("#delivery-date").min = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
  .toISOString().slice(0, 10);

apiRequest("/api/config")
  .then((config) => {
    document.querySelectorAll('input[name="payment"]').forEach((input) => {
      if (input.value !== "cod") input.disabled = !config.payments[input.value];
    });
    document.querySelector("#payment-notice").textContent =
      config.payments.esewa || config.payments.khalti
        ? "eSewa and Khalti charge in NPR using the shop's server-side exchange rate; the provider shows the converted amount. The server verifies payment before marking an order paid."
        : "Cash on delivery is available. eSewa and Khalti require server credentials and a public callback URL.";
  })
  .catch(() => {
    document.querySelector("#payment-notice").textContent =
      "The shop server is not connected. You can design and save cakes, but orders cannot be placed.";
    document.querySelector(".place-order-button").disabled = true;
  });

document.querySelector("#add-to-cart").addEventListener("click", () => {
  const design = copyState(state);
  cart.push({
    id: window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : `cart-${Date.now()}-${Math.random()}`,
    design,
    quantity: 1
  });
  saveCart();
  document.querySelector("#cart").scrollIntoView({ behavior: "smooth" });
});

document.querySelector("#cart-items").addEventListener("change", (event) => {
  if (event.target.dataset.cartAction !== "quantity") return;
  const item = cart.find((entry) => entry.id === event.target.dataset.cartId);
  if (!item) return;
  item.quantity = Math.max(1, Math.min(50, Number(event.target.value) || 1));
  saveCart();
});

document.querySelector("#cart-items").addEventListener("input", (event) => {
  if (event.target.dataset.cartAction !== "quantity" || event.target.value === "") return;
  const item = cart.find((entry) => entry.id === event.target.dataset.cartId);
  if (!item) return;
  item.quantity = Math.max(1, Math.min(50, Number(event.target.value) || 1));
  const itemPrice = event.target.closest(".cart-card").querySelector(".cart-item-price");
  itemPrice.textContent = `$${(calculateDesignPrice(item.design) * item.quantity).toFixed(2)}`;
  updateCartTotals(cart.reduce((total, entry) =>
    total + calculateDesignPrice(entry.design) * entry.quantity, 0));
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch (error) {
    document.querySelector("#checkout-status").textContent =
      "Your cart could not be saved in this browser. Check its storage settings.";
  }
});

document.querySelector("#cart-items").addEventListener("click", (event) => {
  const button = event.target.closest('[data-cart-action="remove"]');
  if (!button) return;
  cart = cart.filter((item) => item.id !== button.dataset.cartId);
  saveCart();
});

document.querySelector("#checkout-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const status = document.querySelector("#checkout-status");
  if (!cart.length) {
    status.textContent = "Add a cake to your cart before placing an order.";
    return;
  }
  const submitButton = event.currentTarget.querySelector('[type="submit"]');
  submitButton.disabled = true;
  status.textContent = "Saving your order securely…";
  try {
    const token = getCustomerToken();
    const formData = new FormData(event.currentTarget);
    const result = await apiRequest("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerToken: token,
        customer: {
          name: formData.get("name"),
          phone: formData.get("phone"),
          email: formData.get("email")
        },
        delivery: {
          address: formData.get("address"),
          date: formData.get("date"),
          time: formData.get("time"),
          instructions: formData.get("instructions")
        },
        paymentMethod: formData.get("payment"),
        items: cart.map((item) => ({ design: item.design, quantity: item.quantity }))
      })
    });
    if (result.redirect) {
      cart = [];
      saveCart();
      window.location.assign(result.redirect);
      return;
    }
    if (result.paymentForm) {
      cart = [];
      saveCart();
      const paymentForm = document.createElement("form");
      paymentForm.method = "POST";
      paymentForm.action = result.paymentForm.url;
      Object.entries(result.paymentForm.fields).forEach(([name, value]) => {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value;
        paymentForm.append(input);
      });
      document.body.append(paymentForm);
      paymentForm.submit();
      return;
    }
    cart = [];
    saveCart();
    showConfirmation(result.order, "Your order has been recorded. We will contact you to confirm delivery.");
    status.textContent = "Your order is saved. Payment will be collected on delivery.";
    await loadOrderHistory();
  } catch (error) {
    status.textContent = `We couldn't place this order: ${error.message}${error.orderId ? ` Order ${error.orderId}.` : ""}`;
  } finally {
    submitButton.disabled = false;
  }
});

document.querySelectorAll('input[name="payment"]').forEach((input) => {
  input.addEventListener("change", () => {
    document.querySelector(".place-order-button").textContent =
      input.value === "cod" ? "Place order" : `Continue with ${input.value === "esewa" ? "eSewa" : "Khalti"}`;
  });
});

document.querySelector("#admin-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const container = document.querySelector("#admin-orders");
  try {
    const result = await apiRequest("/api/admin/orders", {
      headers: { Authorization: `Bearer ${document.querySelector("#admin-key").value}` }
    });
    renderOrderCards(container, result.orders, true);
  } catch (error) {
    container.textContent = `Couldn't load shop orders: ${error.message}`;
  }
});

document.querySelectorAll("[data-option]").forEach((button) => {
  button.addEventListener("click", () => {
    const option = button.dataset.option;
    if (state[option] === button.dataset.value) return;
    recordHistory();
    state[option] = button.dataset.value;
    render();
  });
});

document.querySelector("#cake-size").addEventListener("change", (event) => {
  if (state.size === event.target.value) return;
  recordHistory();
  state.size = event.target.value;
  render();
});

document.querySelector("#cake-filling").addEventListener("change", (event) => {
  if (state.filling === event.target.value) return;
  recordHistory();
  state.filling = event.target.value;
  render();
});

document.querySelector("#cake-tiers").addEventListener("change", (event) => {
  const tiers = Number(event.target.value);
  if (state.tiers === tiers) return;
  recordHistory();
  state.tiers = tiers;
  render();
});

document.querySelector("#cake-message").addEventListener("focus", () => {
  messageStartState = copyState(state);
});

document.querySelector("#cake-message").addEventListener("input", (event) => {
  state.message = event.target.value;
  cake.querySelector("#cake-message-preview").textContent = state.message;
  document.querySelector("#total-price").textContent = `$${calculatePrice().toFixed(2)}`;
});

document.querySelector("#cake-message").addEventListener("change", () => {
  if (messageStartState && JSON.stringify(messageStartState) !== JSON.stringify(state)) {
    recordHistory(messageStartState);
  }
  messageStartState = null;
});

document.querySelector("#cake-flavor").addEventListener("change", (event) => {
  if (state.flavor === event.target.value) return;
  recordHistory();
  state.flavor = event.target.value;
  render();
});

document.querySelectorAll(".category-button").forEach((button) => {
  button.addEventListener("click", () => {
    activeCategory = button.dataset.category;
    document.querySelectorAll(".category-button").forEach((category) => {
      const active = category === button;
      category.classList.toggle("is-active", active);
      category.setAttribute("aria-pressed", String(active));
    });
    renderToppingCollection();
  });
});

toppingGrid.addEventListener("pointerdown", (event) => {
  const button = event.target.closest(".topping-card");
  if (button) startPalettePointer(event, button);
});

toppingGrid.addEventListener("keydown", (event) => {
  const button = event.target.closest(".topping-card");
  if (!button || (event.key !== "Enter" && event.key !== " ")) return;
  event.preventDefault();
  selectedToppingType = button.dataset.type;
  updateToppingCardSelection();
  addDecorationByKeyboard(selectedToppingType);
});

decorationLayer.addEventListener("pointerdown", (event) => {
  const button = event.target.closest(".decoration-item");
  if (button) startDecorationPointer(event, button);
});

decorationLayer.addEventListener("click", (event) => {
  const button = event.target.closest(".decoration-item");
  if (button && !activePointerAction) setSelectedDecoration(button.dataset.decorationId);
});

stage.addEventListener("click", (event) => {
  if (event.target.closest(".decoration-item")) return;
  if (!event.target.closest("#cake-top")) return;
  if (selectedToppingType) placeTopping(selectedToppingType, event.clientX, event.clientY);
});

stage.addEventListener("keydown", (event) => {
  if ((event.key === "Enter" || event.key === " ") && selectedToppingType) {
    event.preventDefault();
    addDecorationByKeyboard(selectedToppingType);
  }
});

window.addEventListener("pointermove", moveActivePointer);
window.addEventListener("pointerup", (event) => finishPointerAction(event, false));
window.addEventListener("pointercancel", (event) => finishPointerAction(event, true));

removeButton.addEventListener("click", () => {
  if (!getSelectedDecoration()) return;
  recordHistory();
  state.toppings = state.toppings.filter((item) => item.id !== selectedDecorationId);
  selectedDecorationId = null;
  render();
});

function rotateSelected(amount) {
  const selected = getSelectedDecoration();
  if (!selected) return;
  recordHistory();
  selected.rotation = (selected.rotation + amount + 360) % 360;
  render();
}

rotateLeftButton.addEventListener("click", () => rotateSelected(-15));
rotateRightButton.addEventListener("click", () => rotateSelected(15));

function beginRangeEdit() {
  if (!rangeStartState && getSelectedDecoration()) rangeStartState = copyState(state);
}

sizeInput.addEventListener("pointerdown", beginRangeEdit);
sizeInput.addEventListener("keydown", beginRangeEdit);
sizeInput.addEventListener("input", (event) => updateSelectedScale(event.target.value));
sizeInput.addEventListener("change", () => {
  if (rangeStartState && JSON.stringify(rangeStartState) !== JSON.stringify(state)) {
    recordHistory(rangeStartState);
  }
  rangeStartState = null;
  render();
});

undoButton.addEventListener("click", () => {
  if (!undoStack.length) return;
  redoStack.push(copyState(state));
  state = undoStack.pop();
  selectedDecorationId = null;
  render();
});

redoButton.addEventListener("click", () => {
  if (!redoStack.length) return;
  undoStack.push(copyState(state));
  state = redoStack.pop();
  selectedDecorationId = null;
  render();
});

document.querySelector("#reset-button").addEventListener("click", () => {
  recordHistory();
  state = copyState(DEFAULT_STATE);
  selectedDecorationId = null;
  selectedToppingType = null;
  document.querySelector("#preview-hint").textContent =
    "Drag a treat onto your cake, or tap a topping then tap the cake.";
  render();
});

document.querySelector("#save-button").addEventListener("click", () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    saveStatus.textContent = "Design saved in this browser. Come back anytime!";
  } catch (error) {
    saveStatus.textContent = "We couldn't save your design. Check your browser's storage settings.";
  }
});

document.querySelector("#preview-button").addEventListener("click", (event) => {
  const button = event.currentTarget;
  const isPreviewing = button.getAttribute("aria-pressed") !== "true";
  button.setAttribute("aria-pressed", String(isPreviewing));
  cake.classList.toggle("is-previewing", isPreviewing);
  button.innerHTML = isPreviewing
    ? '<span aria-hidden="true">◉</span> Editing'
    : '<span aria-hidden="true">◉</span> Preview';
});

decorationLayer.addEventListener("keydown", (event) => {
  const button = event.target.closest(".decoration-item");
  if (!button) return;
  const item = state.toppings.find((decoration) => decoration.id === button.dataset.decorationId);
  if (!item) return;

  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    setSelectedDecoration(item.id);
    removeButton.click();
    return;
  }

  const moves = {
    ArrowLeft: [-2, 0],
    ArrowRight: [2, 0],
    ArrowUp: [0, -2],
    ArrowDown: [0, 2]
  };
  if (moves[event.key]) {
    event.preventDefault();
    recordHistory();
    item.x = Math.max(5, Math.min(95, item.x + moves[event.key][0]));
    item.y = Math.max(5, Math.min(95, item.y + moves[event.key][1]));
    render();
    decorationLayer.querySelector(`[data-decoration-id="${item.id}"]`).focus();
  }
});

document.querySelector("#preview-button").setAttribute("aria-label", "Toggle cake preview");
