const ipEl = document.getElementById("ip");
const btn = document.getElementById("copy");

fetch("https://api.ipify.org?format=json")
  .then((r) => r.json())
  .then(({ ip }) => {
    ipEl.textContent = ip;
    btn.disabled = false;
  })
  .catch(() => {
    ipEl.textContent = "Could not load";
  });

btn.addEventListener("click", async () => {
  await navigator.clipboard.writeText(ipEl.textContent);
  btn.textContent = "Copied!";
  setTimeout(() => (btn.textContent = "Copy"), 1500);
});
