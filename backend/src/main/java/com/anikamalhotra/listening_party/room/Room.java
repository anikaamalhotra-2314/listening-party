package com.anikamalhotra.listening_party.room;

import java.time.Instant;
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
    private long currentPositionMs;
    private Instant lastUpdatedAt;
}
