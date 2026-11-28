package com.anikamalhotra.listening_party.sync;

// Server → everyone on /topic/rooms/{id}/status: things about the room other than the music.
//   hostAway = the host disconnected and hasn't come back (playback is paused meanwhile)
//   ended    = the party is over
//   opened   = the host opened the room, so the waiting room lets everyone in
public record RoomStatusMessage(boolean hostAway, boolean ended, boolean opened) {}
