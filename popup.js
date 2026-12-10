document.getElementById("settings").onclick = async () => {
  await chrome.runtime.openOptionsPage();
  window.close();
};
// Paper trade box on Kite charts: on / off (off unless switched on). Open Kite tabs follow at once.
const paper = document.getElementById("paper");
// "Report" (the paper trade log page) shows only while Paper trade is on.
const report = document.getElementById("report");
const showReport = () => { report.hidden = !paper.checked; };
chrome.storage.local.get("paperOn").then((v) => { paper.checked = v.paperOn === true; showReport(); });
paper.onchange = () => { chrome.storage.local.set({ paperOn: paper.checked }); showReport(); };
report.onclick = async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL("report.html") });
  window.close();
};
