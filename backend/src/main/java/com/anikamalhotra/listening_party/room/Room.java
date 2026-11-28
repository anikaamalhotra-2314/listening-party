package com.anikamalhotra.listening_party.room;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

@Data
@Document("rooms")
public class Room {
    @Id
    private String id;
    private String hostId;
    private String currentTrackUri;
    private long currentPositionMs; // position as of lastUpdatedAt
    private boolean playing;
    private Instant lastUpdatedAt;
    private Instant endedAt; // set when the party is over; null while it's live

    // Details the host fills in when creating the party
    private String name;
    private String description;
    private Instant startsAt; // when the host said it starts; null means "start now"
    private List<Track> tracks = new ArrayList<>();
    private boolean hideTracklist; // listeners don't see the songs until the party ends
    private int capacity; // most listeners allowed in (the host doesn't count); 0 means no limit
    private ChatMode chatMode = ChatMode.OPEN;

    // For the end-of-party recap
    private Instant openedAt;      // when the host let everyone in from the waiting room (or first pressed play)
    private Instant firstPlayedAt; // when the host first pressed play
    private String closingNote;    // the host's goodbye message, left when ending the party

    // The cover image is served separately (GET /api/rooms/{id}/cover), so the room JSON that
    // listeners poll every few seconds doesn't carry the whole picture each time.
    @JsonIgnore
    private byte[] coverImage;
    @JsonIgnore
    private String coverImageType; // e.g. image/jpeg

    @JsonProperty("hasCover")
    public boolean hasCover() {
        return coverImage != null && coverImage.length > 0;
    }
}
