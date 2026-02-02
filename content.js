// Content script that bridges between injected script and service worker
(function () {
  "use strict";

  let isInjected = false;

  // Inject the WebSocket tracking script into the page context
  function injectScript() {
    if (isInjected) return;

    try {
      const script = document.createElement("script");
      script.src = chrome.runtime.getURL("injected.js");
      script.onload = function () {
        console.log(
          "WebSocket Message Tracker: Injected script loaded successfully"
        );
        this.remove();
      };
      script.onerror = function () {
        console.error(
          "WebSocket Message Tracker: Failed to load injected script"
        );
      };
      (document.head || document.documentElement).appendChild(script);
      isInjected = true;
    } catch (error) {
      console.error(
        "WebSocket Message Tracker: Error injecting script:",
        error
      );
    }
  }

  // Listen for messages from the injected script
  window.addEventListener("message", function (event) {
    if (event.source !== window) return;

    if (event.data && event.data.type === "WEBSOCKET_TRACKER") {
      // Forward the message to the service worker
      chrome.runtime.sendMessage({
        type: "WEBSOCKET_EVENT",
        action: event.data.action,
        data: event.data.data,
        timestamp: event.data.timestamp,
        url: window.location.href,
        title: document.title,
      });
    }
  });

  // Inject the script immediately if DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectScript);
  } else {
    injectScript();
  }

  // Listen for messages from popup
  chrome.runtime.onMessage.addListener(function (
    request,
    sender,
    sendResponse
  ) {
    if (request.action === "GET_TAB_INFO") {
      sendResponse({
        url: window.location.href,
        title: document.title,
        ready: isInjected,
      });
    }
  });

  console.log("WebSocket Message Tracker: Content script loaded");
})();
