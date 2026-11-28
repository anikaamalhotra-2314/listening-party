package com.anikamalhotra.listening_party.sync;

// Server → everyone: "track X was at position Y as of server time Z, and is/isn't playing".
// If playing, a client works out where it should be *now* as:
//     positionMs + (serverNow - serverTimeMs)
// Times are epoch milliseconds so the frontend can do the maths directly.
public record SyncMessage(String trackUri, long positionMs, boolean playing, long serverTimeMs) {}
