package com.anikamalhotra.listening_party.room;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

@Data
@Document("participants")
public class Participant {
    @Id
    private String id;
    private String roomId;
    private String spotifyUserId; // which Spotify account this is, so re-joining doesn't duplicate you
    private String displayName;
    private Role role;
}
