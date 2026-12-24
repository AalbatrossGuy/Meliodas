import {
  drawing,
  icon,
  label,
  loadArt,
  pointOn,
  shape,
} from "chrome://browser/content/meliodassync/syncMapParts.mjs";

export const SERVER = "server";

const SCENES = [
  { view: "0 0 960 200", server: [620, 70], devices: [[340, 70]] },
  {
    view: "0 0 960 200",
    server: [480, 70],
    devices: [
      [170, 70],
      [790, 70],
    ],
  },
  {
    view: "0 0 960 440",
    server: [480, 262],
    devices: [
      [480, 58],
      [160, 340],
      [800, 340],
      [150, 100],
      [810, 100],
    ],
    isFirstLabelBeside: true,
  },
];
const LOCK_SHARE = 0.47;
const NEAR_DEVICE = 0.16;
const NEAR_SERVER = 0.86;
const TRAVEL_MS = 1200;
const LONGEST_QUEUE = 4;
const TYPING_MS = 2400;

const prefersCalm = window.matchMedia("(prefers-reduced-motion: reduce)");

function sceneFor(deviceCount) {
  return SCENES[Math.min(deviceCount, SCENES.length) - 1];
}

function wirePath([x, y], [serverX, serverY]) {
  const bendX = x + (serverX - x) * 0.45;
  return `M${x} ${y}Q${bendX} ${serverY} ${serverX} ${serverY}`;
}

function eased(share) {
  return share < 0.5 ? 2 * share ** 2 : 1 - (2 - 2 * share) ** 2 / 2;
}

function clickable(node, onChoose) {
  node.setAttribute("tabindex", "0");
  node.setAttribute("role", "button");
  node.addEventListener("click", onChoose);
  node.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onChoose();
    }
  });
  return node;
}

export class SyncMap {
  #root;
  #onChoose;
  #wires = new Map();
  #nodes = new Map();
  #packets = shape("g", { class: "packets" });
  #queue = [];
  #isMoving = false;
  #drawn = "";

  constructor(root, onChoose) {
    this.#root = root;
    this.#onChoose = onChoose;
  }

  static async create(root, onChoose) {
    await loadArt();
    return new SyncMap(root, onChoose);
  }

  draw(devices, chosenId) {
    const looks = JSON.stringify([
      this.placeName,
      ...devices.map(({ id, title, note, art, isAway }) => [
        id,
        title,
        note,
        art,
        isAway,
      ]),
    ]);
    if (looks !== this.#drawn) {
      this.#drawn = looks;
      this.#build(devices);
    }
    this.choose(chosenId);
  }

  #build(devices) {
    const scene = sceneFor(devices.length);
    const shown = devices.slice(0, scene.devices.length);
    this.#wires.clear();
    this.#nodes.clear();
    const places = shown.map((device, index) => [device, scene.devices[index]]);
    const wires = places.map(([device, place]) =>
      this.#wire(device, place, scene.server)
    );
    const nodes = places.map(([device, place], index) =>
      this.#device(device, place, scene.isFirstLabelBeside && index === 0)
    );
    this.#root.setAttribute("viewBox", scene.view);
    this.#root.replaceChildren(
      ...wires,
      this.#packets,
      this.#server(scene.server),
      ...nodes
    );
    this.#addLocks();
  }

  setLink(link) {
    this.#root.dataset.link = link;
  }

  choose(id) {
    for (const [nodeId, node] of this.#nodes) {
      node.classList.toggle("chosen", nodeId === id);
      node.setAttribute("aria-pressed", String(nodeId === id));
    }
  }

  show({ kind, sent, received }) {
    if (prefersCalm.matches || document.hidden) {
      return;
    }
    const trips = [];
    if (sent) {
      trips.push({ kind, from: NEAR_DEVICE, to: NEAR_SERVER });
    }
    if (received) {
      trips.push({ kind, from: NEAR_SERVER, to: NEAR_DEVICE });
    }
    this.#queue = [...this.#queue, ...trips].slice(-LONGEST_QUEUE);
    this.#moveNext();
  }

  #wire({ id, isOwn }, place, server) {
    const wire = shape("path", {
      class: isOwn ? "wire own" : "wire",
      d: wirePath(place, server),
    });
    this.#wires.set(id, wire);
    return wire;
  }

  #addLocks() {
    const locks = [...this.#wires.values()].map(wire => {
      const { x, y } = pointOn(wire, LOCK_SHARE);
      return shape("g", { class: "lock", transform: `translate(${x} ${y})` }, [
        shape("circle", { r: 16 }),
        icon("lock", 15),
      ]);
    });
    this.#packets.before(...locks);
  }

  #server([x, y]) {
    const { element, height } = drawing(SERVER);
    const node = shape(
      "g",
      {
        class: "node server-node",
        transform: `translate(${x} ${y})`,
        "aria-label": this.placeName,
      },
      [
        element,
        label(this.placeName, { y: height / 2 + 26 }),
        label("sees only sealed data", {
          className: "quiet",
          y: height / 2 + 46,
        }),
      ]
    );
    this.#nodes.set(SERVER, node);
    return clickable(node, () => this.#onChoose(SERVER));
  }

  #device({ id, title, note, art, isAway }, [x, y], isLabelBeside) {
    const { element, width, height } = drawing(art);
    const place = isLabelBeside
      ? { x: width / 2 + 20, y: -4, anchor: "start" }
      : { x: 0, y: height / 2 + 26, anchor: "middle" };
    const node = shape(
      "g",
      {
        class: isAway ? "node away" : "node",
        transform: `translate(${x} ${y})`,
        "aria-label": `${title}, ${note}`,
      },
      [
        element,
        label(title, place),
        label(note, { ...place, className: "quiet", y: place.y + 20 }),
      ]
    );
    this.#nodes.set(id, node);
    return clickable(node, () => this.#onChoose(id));
  }

  #moveNext() {
    const wire = this.#root.querySelector(".wire.own");
    if (this.#isMoving || !this.#queue.length || !wire) {
      return;
    }
    const trip = this.#queue.shift();
    this.#isMoving = true;
    const packet = shape("g", { class: "packet" }, [
      shape("rect", { x: -15, y: -15, width: 30, height: 30, rx: 9 }),
      icon(trip.kind, 17),
      icon("sealed", 16),
    ]);
    this.#packets.append(packet);
    this.#travel(packet, wire, trip);
  }

  #travel(packet, wire, { from, to }) {
    const startedAt = performance.now();
    const step = now => {
      const progress = Math.min(1, (now - startedAt) / TRAVEL_MS);
      const share = from + (to - from) * eased(progress);
      const { x, y } = pointOn(wire, share);
      packet.setAttribute("transform", `translate(${x} ${y})`);
      packet.classList.toggle("sealed", share > LOCK_SHARE);
      if (progress < 1 && wire.isConnected) {
        requestAnimationFrame(step);
        return;
      }
      packet.remove();
      this.#isMoving = false;
      if (to === NEAR_DEVICE) {
        this.#typeOnOwnDevice();
      }
      this.#moveNext();
    };
    requestAnimationFrame(step);
  }

  #typeOnOwnDevice() {
    const [node] = [...this.#nodes.values()].filter(
      candidate => !candidate.classList.contains("server-node")
    );
    node.classList.add("typing");
    setTimeout(() => node.classList.remove("typing"), TYPING_MS);
  }
}
