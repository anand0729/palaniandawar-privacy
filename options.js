const $ = (id) => document.getElementById(id);
const FIELDS = ["appId", "secret", "underlying", "strikeCount", "intervalSec", "layout", "opacity", "deltaMode"];
const DEF = { strikeCount: 10, intervalSec: 60, layout: "horizontal", opacity: 96, deltaMode: "5", underlying: "NIFTY" };

chrome.runtime.sendMessage({ type: "redirectUrl" }).then((r) => ($("redir").textContent = r?.url || "?"));

chrome.storage.local.get([...FIELDS, "autoDetect"]).then((v) => {
  for (const f of FIELDS) $(f).value = v[f] ?? DEF[f] ?? "";
  $("autoDetect").checked = v.autoDetect !== false;
  $("opv").textContent = $("opacity").value;
});

// look settings apply live
for (const f of ["layout", "opacity", "deltaMode"]) {
  $(f).addEventListener("input", () => {
    $("opv").textContent = $("opacity").value;
    chrome.storage.local.set({ [f]: f === "opacity" ? +$(f).value : $(f).value });
  });
}

$("save").onclick = async () => {
  await chrome.storage.local.set({
    appId: $("appId").value.trim(),
    secret: $("secret").value.trim(),
    underlying: $("underlying").value,
    autoDetect: $("autoDetect").checked,
    strikeCount: Math.min(50, Math.max(1, parseInt($("strikeCount").value, 10) || 10)),
    intervalSec: +$("intervalSec").value || 60,
    layout: $("layout").value,
    opacity: +$("opacity").value,
    deltaMode: $("deltaMode").value,
  });
  $("saved").textContent = "Saved ✓";
  setTimeout(() => ($("saved").textContent = ""), 2000);
};
