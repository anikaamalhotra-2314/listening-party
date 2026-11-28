package com.anikamalhotra.listening_party.sync;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import com.anikamalhotra.listening_party.room.Participant;
import com.anikamalhotra.listening_party.room.ParticipantRepository;
import com.anikamalhotra.listening_party.room.Role;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.stereotype.Component;

// Checks every STOMP frame a browser sends before Spring acts on it.
//
// Why this exists: Spring's simple broker will happily relay a client's SEND to
// /topic/rooms/{id}/sync straight to every subscriber. Without this, a listener could skip
// the host check entirely by publishing a fake sync message from the browser console.
//
// Rules:
//   CONNECT   → must be logged in
//   SEND      → only to /app/rooms/{id}/... (handled by our controllers), and only if you're in that room
//   SUBSCRIBE → only to rooms you're in; /questions (listeners' Q&A questions) is host-only
@Component
public class RoomAccessInterceptor implements ChannelInterceptor {
    private static final Pattern ROOM_DESTINATION = Pattern.compile("^/(topic|app)/rooms/([A-Za-z0-9]+)/[a-z]+$");

    private final ParticipantRepository participantRepository;

    public RoomAccessInterceptor(ParticipantRepository participantRepository) {
        this.participantRepository = participantRepository;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor frame = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (frame == null || frame.getCommand() == null) return message;

        switch (frame.getCommand()) {
            case CONNECT, STOMP -> requireUser(frame);
            case SEND -> {
                Matcher m = matchRoom(frame.getDestination());
                if (!m.group(1).equals("app")) {
                    throw new MessageDeliveryException("Clients can't publish to " + frame.getDestination());
                }
                requireParticipant(frame, m.group(2));
            }
            case SUBSCRIBE -> {
                Matcher m = matchRoom(frame.getDestination());
                Participant p = requireParticipant(frame, m.group(2));
                if (frame.getDestination().endsWith("/questions") && p.getRole() != Role.HOST) {
                    throw new MessageDeliveryException("Only the host can see unanswered questions");
                }
            }
            default -> { }
        }
        return message;
    }

    private Matcher matchRoom(String destination) {
        Matcher m = ROOM_DESTINATION.matcher(destination == null ? "" : destination);
        if (!m.matches()) throw new MessageDeliveryException("Unknown destination: " + destination);
        return m;
    }

    private SpotifyUser requireUser(StompHeaderAccessor frame) {
        try {
            return SpotifyUser.require(frame.getSessionAttributes());
        } catch (IllegalStateException e) {
            throw new MessageDeliveryException("Not logged in");
        }
    }

    private Participant requireParticipant(StompHeaderAccessor frame, String roomId) {
        SpotifyUser user = requireUser(frame);
        return participantRepository.findByRoomIdAndSpotifyUserId(roomId, user.id())
                .orElseThrow(() -> new MessageDeliveryException("Not in room " + roomId));
    }
}
