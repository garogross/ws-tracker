// Injected script that runs in the page context to capture WebSocket messages
(function () {
  "use strict";

  // Store original WebSocket constructor
  const OriginalWebSocket = window.WebSocket;

  // Track all WebSocket connections
  let wsConnections = new Map();
  let connectionId = 0;

  // Helper function to send messages to content script
  function sendToExtension(type, data) {
    window.postMessage(
      {
        type: "WEBSOCKET_TRACKER",
        action: type,
        data: data,
        timestamp: Date.now(),
      },
      "*"
    );
  }

  // Override WebSocket constructor
  window.WebSocket = function (url, protocols) {
    const id = ++connectionId;
    const ws = new OriginalWebSocket(url, protocols);

    // Store connection info
    wsConnections.set(id, {
      id: id,
      url: url,
      protocols: protocols,
      readyState: ws.readyState,
      timestamp: Date.now(),
    });

    // Send connection established message
    sendToExtension("WS_CONNECTED", {
      id: id,
      url: url,
      protocols: protocols,
      readyState: ws.readyState,
    });

    // Override send method to capture outgoing messages
    const originalSend = ws.send.bind(ws);
    ws.send = function (data) {
      sendToExtension("WS_MESSAGE_SENT", {
        id: id,
        data: data,
        type: typeof data,
        size: data ? data.length || data.byteLength || 0 : 0,
      });
      return originalSend(data);
    };

    // Override onopen event
    const originalOnOpen = ws.onopen;
    ws.onopen = function (event) {
      const conn = wsConnections.get(id);
      if (conn) {
        conn.readyState = ws.readyState;
        sendToExtension("WS_OPENED", {
          id: id,
          url: conn.url,
          readyState: ws.readyState,
        });
      }
      if (originalOnOpen) {
        return originalOnOpen.call(this, event);
      }
    };

    // Override onmessage event
    const originalOnMessage = ws.onmessage;
    ws.onmessage = function (event) {
      sendToExtension("WS_MESSAGE_RECEIVED", {
        id: id,
        data: event.data,
        type: typeof event.data,
        size: event.data ? event.data.length || event.data.byteLength || 0 : 0,
      });
      if (originalOnMessage) {
        return originalOnMessage.call(this, event);
      }
    };

    // Override onclose event
    const originalOnClose = ws.onclose;
    ws.onclose = function (event) {
      const conn = wsConnections.get(id);
      if (conn) {
        conn.readyState = ws.readyState;
        sendToExtension("WS_CLOSED", {
          id: id,
          code: event.code,
          reason: event.reason,
          wasClean: event.wasClean,
          readyState: ws.readyState,
        });
      }
      if (originalOnClose) {
        return originalOnClose.call(this, event);
      }
    };

    // Override onerror event
    const originalOnError = ws.onerror;
    ws.onerror = function (event) {
      sendToExtension("WS_ERROR", {
        id: id,
        error: event.error || "Unknown error",
      });
      if (originalOnError) {
        return originalOnError.call(this, event);
      }
    };

    return ws;
  };

  // Copy static properties from original WebSocket
  Object.setPrototypeOf(window.WebSocket, OriginalWebSocket);
  Object.defineProperty(window.WebSocket, "prototype", {
    value: OriginalWebSocket.prototype,
    writable: false,
  });

  // Copy constants using defineProperty to avoid read-only errors
  try {
    Object.defineProperty(window.WebSocket, "CONNECTING", {
      value: OriginalWebSocket.CONNECTING,
      writable: false,
      configurable: true,
    });
    Object.defineProperty(window.WebSocket, "OPEN", {
      value: OriginalWebSocket.OPEN,
      writable: false,
      configurable: true,
    });
    Object.defineProperty(window.WebSocket, "CLOSING", {
      value: OriginalWebSocket.CLOSING,
      writable: false,
      configurable: true,
    });
    Object.defineProperty(window.WebSocket, "CLOSED", {
      value: OriginalWebSocket.CLOSED,
      writable: false,
      configurable: true,
    });
  } catch (error) {
    // Fallback: try direct assignment if defineProperty fails
    try {
      window.WebSocket.CONNECTING = OriginalWebSocket.CONNECTING;
      window.WebSocket.OPEN = OriginalWebSocket.OPEN;
      window.WebSocket.CLOSING = OriginalWebSocket.CLOSING;
      window.WebSocket.CLOSED = OriginalWebSocket.CLOSED;
    } catch (e) {
      console.warn(
        "WebSocket Message Tracker: Could not copy WebSocket constants:",
        e
      );
    }
  }

  // Send initialization message
  sendToExtension("WS_TRACKER_READY", {
    message: "WebSocket tracker initialized",
  });

  console.log("WebSocket Message Tracker: Initialized");
})();
