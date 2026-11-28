package com.anikamalhotra.listening_party.room;

// One song in a room's tracklist. Everything except the URI is just for display,
// so listeners can see the setlist without calling Spotify themselves.
public record Track(String uri, String name, String artists, String albumArtUrl, long durationMs) {}
