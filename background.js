importScripts("ip.js");

const CHECK_EVERY_MINUTES = 30;

async function setup() {
  chrome.alarms.create("check-ip", {
    delayInMinutes: 1,
    periodInMinutes: CHECK_EVERY_MINUTES,
  });
  // Badge is lost when Chrome restarts, so put it back if a change is still unseen.
  const { unseen } = await chrome.storage.local.get("unseen");
  if (unseen) await showBadge();
}

chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== "check-ip") return;
  try {
    const { ip } = await getIPv4();
    await recordIPv4(ip);
  } catch (_) {
    // offline — try again next time
  }
});
