document.getElementById("settings").onclick = async () => {
  await chrome.runtime.openOptionsPage();
  window.close();
};
