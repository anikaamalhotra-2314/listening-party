package com.anikamalhotra.listening_party.room.dto;

import com.anikamalhotra.listening_party.room.ChatMode;
import com.anikamalhotra.listening_party.room.Role;
import com.anikamalhotra.listening_party.room.Track;
import java.time.Instant;
import java.util.List;

// What anyone with the invite link can see about a party, logged in or not: enough for the
// invite page and the end-of-party recap. No participant list, no chat.
// yourRole is null unless you're logged in and already in the room.
public record RoomPreview(
        String id,
        String name,
        String description,
        String hostName,
        Instant startsAt,
        boolean hasCover,
        List<Track> tracks,      // empty while the host keeps the tracklist hidden
        boolean tracklistHidden,
        int trackCount,          // shown even when the list itself is hidden
        long totalDurationMs,
        int capacity,
        long listenerCount,
        ChatMode chatMode,
        Instant openedAt,
        Instant firstPlayedAt,
        Instant endedAt,
        String closingNote,
        Role yourRole) {}
