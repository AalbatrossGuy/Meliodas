const TRACKER = "https://static.cloudflareinsights.com/beacon.min.js";
const menu = document.getElementById("menu");
const script = document.createElement("script");
script.src = TRACKER;
script.onload = () => {
  menu.textContent = "The menu works: Home, Books, Contact";
  menu.dataset.state = "good";
};
document.head.append(script);
