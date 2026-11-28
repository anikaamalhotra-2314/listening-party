package com.anikamalhotra.listening_party.chat;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

// One chat message. Stored in Mongo so history survives a refresh, and also
// exactly what gets broadcast on /topic/rooms/{id}/chat.
@Data
@Document("messages")
public class ChatMessage {
    public enum Kind {
        MESSAGE,  // ordinary chat
        REACTION, // a single emoji from a listener in "reactions only" rooms
        QUESTION, // a listener's question in "q&a only" rooms; only the host (and the asker) see it until it's answered
        ANSWER    // the host's reply to a question, carrying a copy of the question so everyone sees both
    }

    @Id
    private String id;
    private String roomId;
    private String spotifyUserId;
    private String senderName;
    private String text;
    private long sentAtMs;
    private Kind kind = Kind.MESSAGE;

    private boolean answered; // QUESTION only: the host has replied

    // ANSWER only: the question being answered
    private String replyToId;
    private String replyToText;
    private String replyToName;
    private String replyToSpotifyUserId; // who asked, so their recap can say "your question: answered"
}
