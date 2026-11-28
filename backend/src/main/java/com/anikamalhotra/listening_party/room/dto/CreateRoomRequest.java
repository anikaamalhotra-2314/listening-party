package com.anikamalhotra.listening_party.room.dto;

import com.anikamalhotra.listening_party.room.ChatMode;
import com.anikamalhotra.listening_party.room.Track;
import java.time.Instant;
import java.util.List;

// What the host fills in on the "create a listening party" screen.
// startsAt is null for "start now". coverImage is an optional data URL (data:image/jpeg;base64,...).
// capacity is the most listeners allowed (null means no limit); chatMode defaults to OPEN.
public record CreateRoomRequest(
        String name,
        String description,
        Instant startsAt,
        String coverImage,
        List<Track> tracks,
        Integer capacity,
        ChatMode chatMode,
        Boolean hideTracklist) {}
