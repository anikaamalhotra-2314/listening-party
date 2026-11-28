package com.anikamalhotra.listening_party.sync;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import com.anikamalhotra.listening_party.room.Participant;
import com.anikamalhotra.listening_party.room.ParticipantRepository;
import com.anikamalhotra.listening_party.room.Role;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;

// Phase 7: what a listener could try from the browser console, frame by frame
class RoomAccessInterceptorTest {
    static final String ROOM = "room1";
    static final SpotifyUser LISTENER = new SpotifyUser("listener-id", "Listener");
    static final SpotifyUser STRANGER = new SpotifyUser("stranger-id", "Stranger");
    static final SpotifyUser HOST = new SpotifyUser("host-id", "Host");

    ParticipantRepository participants = mock(ParticipantRepository.class);
    RoomAccessInterceptor interceptor = new RoomAccessInterceptor(participants);

    {
        Participant listener = new Participant();
        listener.setRole(Role.LISTENER);
        when(participants.findByRoomIdAndSpotifyUserId(ROOM, LISTENER.id())).thenReturn(Optional.of(listener));
        when(participants.findByRoomIdAndSpotifyUserId(ROOM, STRANGER.id())).thenReturn(Optional.empty());
    }

    @Test
    void listenerCannotPublishAFakeSyncMessageStraightToEveryone() {
        // The hijack: skip /app/.../control (which checks for host) and publish to the topic directly
        assertThatThrownBy(() -> send(StompCommand.SEND, "/topic/rooms/" + ROOM + "/sync", LISTENER))
                .isInstanceOf(MessageDeliveryException.class);
    }

    @Test
    void listenerCannotPublishFakeChatOrStatusEither() {
        assertThatThrownBy(() -> send(StompCommand.SEND, "/topic/rooms/" + ROOM + "/chat", LISTENER))
                .isInstanceOf(MessageDeliveryException.class);
        assertThatThrownBy(() -> send(StompCommand.SEND, "/topic/rooms/" + ROOM + "/status", LISTENER))
                .isInstanceOf(MessageDeliveryException.class);
    }

    @Test
    void listenerCanSendToTheAppDestinations() {
        // Allowed through here; PlaybackService then rejects control messages from non-hosts
        assertThatCode(() -> send(StompCommand.SEND, "/app/rooms/" + ROOM + "/control", LISTENER)).doesNotThrowAnyException();
        assertThatCode(() -> send(StompCommand.SEND, "/app/rooms/" + ROOM + "/chat", LISTENER)).doesNotThrowAnyException();
    }

    @Test
    void strangersCannotListenInOrSendToARoomTheyHaventJoined() {
        assertThatThrownBy(() -> send(StompCommand.SUBSCRIBE, "/topic/rooms/" + ROOM + "/chat", STRANGER))
                .isInstanceOf(MessageDeliveryException.class);
        assertThatThrownBy(() -> send(StompCommand.SEND, "/app/rooms/" + ROOM + "/chat", STRANGER))
                .isInstanceOf(MessageDeliveryException.class);
    }

    @Test
    void onlyTheHostCanSeeUnansweredQuestions() {
        Participant host = new Participant();
        host.setRole(Role.HOST);
        when(participants.findByRoomIdAndSpotifyUserId(ROOM, HOST.id())).thenReturn(Optional.of(host));

        assertThatCode(() -> send(StompCommand.SUBSCRIBE, "/topic/rooms/" + ROOM + "/questions", HOST))
                .doesNotThrowAnyException();
        assertThatThrownBy(() -> send(StompCommand.SUBSCRIBE, "/topic/rooms/" + ROOM + "/questions", LISTENER))
                .isInstanceOf(MessageDeliveryException.class);
    }

    @Test
    void cannotConnectWithoutLoggingIn() {
        assertThatThrownBy(() -> send(StompCommand.CONNECT, null, null)).isInstanceOf(MessageDeliveryException.class);
    }

    @Test
    void cannotSendToMadeUpDestinations() {
        assertThatThrownBy(() -> send(StompCommand.SEND, "/topic/anything", LISTENER))
                .isInstanceOf(MessageDeliveryException.class);
    }

    private void send(StompCommand command, String destination, SpotifyUser user) {
        StompHeaderAccessor frame = StompHeaderAccessor.create(command);
        if (destination != null) frame.setDestination(destination);
        Map<String, Object> attrs = new HashMap<>();
        if (user != null) attrs.put(SpotifyUser.SESSION_KEY, user);
        frame.setSessionAttributes(attrs);
        frame.setLeaveMutable(true);
        Message<byte[]> message = MessageBuilder.createMessage(new byte[0], frame.getMessageHeaders());
        interceptor.preSend(message, null);
    }
}
