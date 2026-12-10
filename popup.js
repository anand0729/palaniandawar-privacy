document.getElementById("settings").onclick = async () => {
  await chrome.runtime.openOptionsPage();
  window.close();
};
// Paper trade box on Kite charts: on / off (off unless switched on). Open Kite tabs follow at once.
const paper = document.getElementById("paper");
chrome.storage.local.get("paperOn").then((v) => { paper.checked = v.paperOn === true; });
paper.onchange = () => chrome.storage.local.set({ paperOn: paper.checked });
